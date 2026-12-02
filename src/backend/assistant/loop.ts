// The assistant: one conversation in the backend's memory, and the tool-calling loop.
// A user message starts a run: the model is called with the tools, its tool calls are run in order (each one
// through the same checks and actions as the UI), the results go back to the model, until it answers with
// text. The UI follows the run through the conversation's entries (user, assistant, action, error).
import type { AssistantInfo, ChatEntry } from "../../shared/api.ts";
import type { ChatMessage, LlmProvider } from "../llm/types.ts";
import { actionLabel } from "./labels.ts";
import { SYSTEM_PROMPT } from "./prompt.ts";
import { runTool, type Tool, type ToolHost } from "./tools.ts";

const MAX_TURNS = 20;
const MAX_TOOL_CALLS = 60;
const MAX_USER_TEXT = 5000;

/**
 * A run stopped between a tool call and its result (cancelled, error): the server would refuse the next
 * request, so every tool call without a result gets one.
 */
function closeToolCalls(messages: ChatMessage[]) {
  const answered = new Set(messages.flatMap((m) => (m.role === "tool" ? [m.toolCallId] : [])));
  const last = messages.findLastIndex((m) => m.role === "assistant");
  const message = messages[last];
  if (message?.role !== "assistant") return;
  const missing = message.toolCalls.filter((c) => !answered.has(c.id));
  for (const c of missing) messages.push({ role: "tool", toolCallId: c.id, content: JSON.stringify({ error: "not run: the user stopped the assistant" }) });
}

export class Assistant {
  private messages: ChatMessage[] = [];
  private entries: ChatEntry[] = [];
  private run: AbortController | undefined;
  private readonly tools: Tool[];
  private readonly host: ToolHost;
  private readonly provider: () => LlmProvider;
  private readonly onChange: (info: AssistantInfo) => void;

  /** `provider`: built from the current settings (throws a readable error if none is set). */
  constructor(tools: Tool[], host: ToolHost, provider: () => LlmProvider, onChange: (info: AssistantInfo) => void) {
    this.tools = tools;
    this.host = host;
    this.provider = provider;
    this.onChange = onChange;
  }

  info(): AssistantInfo {
    return { entries: this.entries, busy: this.run !== undefined };
  }

  /** Starts a run; resolves when it has started (the run itself goes on in the background). */
  send(raw: unknown): void {
    if (typeof raw !== "string" || raw.trim() === "" || raw.length > MAX_USER_TEXT)
      throw new Error(`the message must be a non-empty text of at most ${MAX_USER_TEXT} characters`);
    if (this.run !== undefined) throw new Error("the assistant is already working: wait or stop it");
    const provider = this.provider(); // no provider: refused before anything is added to the conversation
    const text = raw.trim();
    const controller = new AbortController();
    this.run = controller;
    this.messages.push({ role: "user", content: text });
    this.add({ kind: "user", text });
    // entries of a run that a reset has cancelled do not reach the new conversation
    const messages = this.messages;
    const emit = (entry: ChatEntry) => {
      if (this.messages === messages) this.add(entry);
    };
    void this.loop(provider, messages, emit, controller.signal)
      .catch((e: unknown) => {
        emit({ kind: "error", text: controller.signal.aborted ? "Stopped." : e instanceof Error ? e.message : String(e) });
      })
      .finally(() => {
        closeToolCalls(messages);
        if (this.run === controller) this.run = undefined;
        this.changed();
      });
  }

  stop(): void {
    this.run?.abort();
  }

  /** New conversation: the current run is cancelled and forgotten. */
  reset(): void {
    this.run?.abort();
    this.run = undefined;
    this.messages = [];
    this.entries = [];
    this.changed();
  }

  private async loop(provider: LlmProvider, messages: ChatMessage[], emit: (entry: ChatEntry) => void, signal: AbortSignal) {
    const definitions = this.tools.map((t) => t.definition);
    let calls = 0;
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const response = await provider.chat({ system: SYSTEM_PROMPT, messages, tools: definitions, signal });
      if (signal.aborted) throw new Error("stopped");
      messages.push({ role: "assistant", content: response.text, toolCalls: response.toolCalls });
      if (response.toolCalls.length === 0) {
        if (response.text !== "") emit({ kind: "assistant", text: response.text });
        else emit({ kind: "error", text: `The model returned an empty answer (${response.finishReason || "no reason given"}).` });
        return;
      }
      // a short text alongside tool calls (e.g. "Let me check the sources") is shown too
      if (response.text !== "") emit({ kind: "assistant", text: response.text });
      for (const call of response.toolCalls) {
        if (signal.aborted) throw new Error("stopped");
        calls++;
        const outcome =
          call.input === undefined
            ? ({ ok: false, error: "the arguments are not valid JSON" } as const)
            : await runTool(this.tools, call.name, call.input, this.host);
        messages.push({ role: "tool", toolCallId: call.id, content: JSON.stringify(outcome.ok ? outcome.result : { error: outcome.error }) });
        emit({
          kind: "action",
          tool: call.name,
          label: actionLabel(call.name, call.input, outcome, this.host),
          ok: outcome.ok,
          ...(outcome.ok ? {} : { error: outcome.error }),
          ...(outcome.ok && typeof (outcome.result as { warning?: unknown } | null)?.warning === "string"
            ? { warning: (outcome.result as { warning: string }).warning }
            : {}),
        });
      }
      if (calls >= MAX_TOOL_CALLS) {
        emit({ kind: "error", text: `Stopped after ${calls} tool calls (limit reached). Ask again to continue.` });
        return;
      }
    }
    emit({ kind: "error", text: `Stopped after ${MAX_TURNS} rounds with the model (limit reached). Ask again to continue.` });
  }

  private add(entry: ChatEntry) {
    this.entries = [...this.entries, entry];
    this.changed();
  }

  private changed() {
    this.onChange(this.info());
  }
}
