// The assistant: one conversation in the backend's memory, and the tool-calling loop.
// A user message starts a run: the model is called with the tools, its tool calls are run in order (each one
// through the same checks and actions as the UI), the results go back to the model, until it answers with
// text. The UI follows the run through the conversation's entries (user, assistant, action, error).
import type { AssistantInfo, AssistantPause, ChatEntry, TokenUsage } from "../../shared/api.ts";
import type { ChangeSource } from "../appState.ts";
import type { ChatMessage, ChatResponse, LlmProvider } from "../llm/types.ts";
import { attachmentMessage, readAttachment, type Attachment } from "./attachment.ts";
import { actionLabel } from "./labels.ts";
import { systemPrompt } from "./prompt.ts";
import { runTool, type Tool, type ToolHost } from "./tools.ts";

/**
 * A run pauses after this many rounds with the model, or tool calls, since it started or since the user let it
 * go on, and asks the user whether to continue (no hard limit: reproducing a report section takes about one
 * round per chart with Qwen). Guards against a model going round in circles without the user knowing.
 */
const ROUNDS_PER_PAUSE = 30;
const CALLS_PER_PAUSE = 60;
/**
 * Per model answer, reasoning included. Normal answers measured with Qwen: up to ~1,000 tokens (~100 tokens/s);
 * the plan of a report section (one line per chart) is longer, and 4,096 cut 5 answers out of 82 on 10/12.
 */
const MAX_OUTPUT_TOKENS = 8192;
const CUT_NUDGE =
  "(Automatic note: your previous answer was cut because it was too long. Think briefly, then act now: " +
  "call the tools you need, or answer and say plainly what is not possible with the tools.)";
const SUMMARY_NUDGE = "(Automatic note: your answer was empty. Tell the user briefly what you did and the assumptions you made.)";
const OUTSIDE_NOTE =
  "(Automatic note: since my previous message, the dashboard was changed outside your tool calls: by me, by an undo, or because I rejected your changes. " +
  "Call get_dashboard before changing existing tabs or blocks.)";
const MAX_USER_TEXT = 5000;
/** Tool results of earlier requests keep this many characters (see compactToolResults). */
const KEPT_RESULT_CHARS = 300;
const SHORTENED = "... (result of an earlier request, shortened: call the tool again if you need it)";

const noUsage = (): TokenUsage => ({ calls: 0, input: 0, output: 0, cached: 0, missing: 0 });

/** Adds one model answer's token counts. */
function count(usage: TokenUsage, response: ChatResponse): void {
  usage.calls++;
  if (response.usage === undefined) {
    usage.missing++;
    return;
  }
  usage.input += response.usage.inputTokens;
  usage.output += response.usage.outputTokens;
  usage.cached += response.usage.cachedTokens ?? 0;
}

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

/**
 * Before a new user message, the tool results of the previous requests are shortened. The whole conversation
 * is sent at every round with the model, and long results (lists of values, get_dashboard) made each round
 * slower and costlier, while the model rarely needs them again (it can call the tool again). The start of a
 * result is kept: identifiers (tab_id, block_id) come first. The model's own messages are kept as they are
 * (Claude's reasoning blocks must be sent back unchanged), and so are the user's (attached file included).
 */
function compactToolResults(messages: ChatMessage[]): void {
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m.role === "tool" && m.content.length > KEPT_RESULT_CHARS + SHORTENED.length && !m.content.endsWith(SHORTENED))
      messages[i] = { ...m, content: m.content.slice(0, KEPT_RESULT_CHARS) + SHORTENED };
  }
}

export class Assistant {
  private messages: ChatMessage[] = [];
  private entries: ChatEntry[] = [];
  /** Tokens of the whole conversation. */
  private usage = noUsage();
  private run: AbortController | undefined;
  /** File attached to the next message. */
  private attachment: Attachment | undefined;
  /** The current run waits for the user (continue: true, stop: false). */
  private pause: { info: AssistantPause; answer: (go: boolean) => void } | undefined;
  /** Current run, for the undo history (one step per run) and the preview. */
  private runId = 0;
  private runPrompt = "";
  /** host.outsideChanges() at the previous user message (undefined: new conversation). */
  private seenOutside: number | undefined;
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

  /** Who makes the changes of the current run (tool calls). */
  changeSource(): ChangeSource {
    return { kind: "assistant", run: this.runId, prompt: this.runPrompt };
  }

  info(): AssistantInfo {
    return {
      entries: this.entries,
      busy: this.run !== undefined,
      usage: { ...this.usage },
      attachment: this.attachment?.info ?? null,
      paused: this.pause?.info ?? null,
    };
  }

  /** Attaches a file to the next message (untrusted name and content, checked by readAttachment). */
  attach(name: unknown, content: unknown) {
    this.attachment = readAttachment(name, content);
    this.changed();
    return this.attachment.info;
  }

  detach(): void {
    this.attachment = undefined;
    this.changed();
  }

  /** What the model will receive for the attached file. */
  attachmentText(paragraphs: boolean): string {
    if (this.attachment === undefined) throw new Error("no file is attached");
    return attachmentMessage(this.attachment, paragraphs);
  }

  /** Starts a run; resolves when it has started (the run itself goes on in the background). */
  send(raw: unknown, paragraphs = false): void {
    if (typeof raw !== "string" || raw.trim() === "" || raw.length > MAX_USER_TEXT)
      throw new Error(`the message must be a non-empty text of at most ${MAX_USER_TEXT} characters`);
    if (this.run !== undefined) throw new Error("the assistant is already working: wait or stop it");
    const provider = this.provider(); // no provider: refused before anything is added to the conversation
    const text = raw.trim();
    const controller = new AbortController();
    this.run = controller;
    this.runId++;
    this.runPrompt = text;
    // the model's picture of the dashboard (identifiers, contents) may be outdated: it is told so
    const outside = this.host.outsideChanges();
    const changed = this.seenOutside !== undefined && outside !== this.seenOutside;
    this.seenOutside = outside;
    const attached = this.attachment;
    this.attachment = undefined;
    const parts = [...(changed ? [OUTSIDE_NOTE] : []), text, ...(attached ? [attachmentMessage(attached, paragraphs)] : [])];
    compactToolResults(this.messages);
    this.messages.push({ role: "user", content: parts.join("\n\n") });
    this.add({ kind: "user", text, ...(attached ? { attachment: attached.info.name } : {}) });
    // entries of a run that a reset has cancelled do not reach the new conversation
    const messages = this.messages;
    const emit = (entry: ChatEntry) => {
      if (this.messages === messages) this.add(entry);
    };
    const total = this.usage;
    const usage = noUsage();
    const counted = (response: ChatResponse) => {
      count(usage, response);
      if (this.usage === total) count(total, response);
    };
    void this.loop(provider, messages, emit, counted, usage, controller.signal)
      .catch((e: unknown) => {
        emit({ kind: "error", text: controller.signal.aborted ? "Stopped." : e instanceof Error ? e.message : String(e) });
      })
      .finally(() => {
        closeToolCalls(messages);
        if (usage.calls > 0) emit({ kind: "usage", usage });
        if (this.run === controller) this.run = undefined;
        this.changed();
      });
  }

  /** A line of the conversation for the user only (the model learns about outside changes at the next message). */
  notice(text: string): void {
    if (this.entries.length > 0) this.add({ kind: "notice", text });
  }

  stop(): void {
    this.run?.abort();
  }

  /** Lets the paused run go on. */
  resume(): void {
    if (this.pause === undefined) throw new Error("the assistant is not waiting for an answer");
    this.pause.answer(true);
  }

  /** Waits for the user's answer (continue or stop); a stop, a reset or an abort answers false. */
  private askToContinue(info: AssistantPause, signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      const answer = (go: boolean) => {
        signal.removeEventListener("abort", onAbort);
        if (this.pause?.answer === answer) this.pause = undefined;
        resolve(go);
        this.changed();
      };
      const onAbort = () => answer(false);
      if (signal.aborted) return resolve(false);
      signal.addEventListener("abort", onAbort);
      this.pause = { info, answer };
      this.changed();
    });
  }

  /** New conversation: the current run is cancelled and forgotten. */
  reset(): void {
    this.run?.abort();
    this.run = undefined;
    this.pause = undefined;
    this.messages = [];
    this.entries = [];
    this.attachment = undefined;
    this.usage = noUsage();
    this.seenOutside = undefined;
    this.changed();
  }

  private async loop(
    provider: LlmProvider,
    messages: ChatMessage[],
    emit: (entry: ChatEntry) => void,
    counted: (response: ChatResponse) => void,
    usage: TokenUsage,
    signal: AbortSignal,
  ) {
    const definitions = this.tools.map((t) => t.definition);
    const system = systemPrompt(this.host.plugins(), this.host.instructions());
    let calls = 0;
    let cut = false;
    let askedSummary = false;
    let nextRounds = ROUNDS_PER_PAUSE;
    let nextCalls = CALLS_PER_PAUSE;
    for (let turn = 0; ; turn++) {
      if (turn >= nextRounds || calls >= nextCalls) {
        const go = await this.askToContinue({ rounds: turn, actions: calls, tokens: usage.input + usage.output }, signal);
        if (!go) throw new Error("stopped");
        nextRounds = turn + ROUNDS_PER_PAUSE;
        nextCalls = calls + CALLS_PER_PAUSE;
      }
      const response = await provider.chat({ system, messages, tools: definitions, maxTokens: MAX_OUTPUT_TOKENS, signal });
      counted(response); // used tokens, even when the answer is then dropped (stopped, cut)
      if (signal.aborted) throw new Error("stopped");
      // cut by the cap (usually reasoning that goes round in circles): the answer is dropped (its last tool
      // call may be incomplete) and the model is asked once to act or to say what blocks it
      if (response.finishReason === "length") {
        if (cut) {
          emit({ kind: "error", text: "The model's answer was too long and was cut twice in a row. Rephrase the request, or split it into smaller steps." });
          return;
        }
        cut = true;
        messages.push({ role: "user", content: CUT_NUDGE });
        continue;
      }
      cut = false; // only two cuts in a row end the request (a long request may have one now and then)
      messages.push({ role: "assistant", content: response.text, toolCalls: response.toolCalls, providerData: response.providerData });
      if (response.toolCalls.length === 0) {
        // empty answer after some actions (seen with Qwen): ask once for the summary the user needs
        if (response.text === "" && calls > 0 && !askedSummary) {
          askedSummary = true;
          messages.push({ role: "user", content: SUMMARY_NUDGE });
          continue;
        }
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
    }
  }

  private add(entry: ChatEntry) {
    this.entries = [...this.entries, entry];
    this.changed();
  }

  private changed() {
    this.onChange(this.info());
  }
}
