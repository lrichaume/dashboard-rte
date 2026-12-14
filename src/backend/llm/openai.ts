// Provider for OpenAI-compatible servers (POST /chat/completions with `tools`, GET /models).
// Checked against the internal Qwen server (scripts/probe-llm.mjs): several tool calls per response,
// reasoning in a separate `reasoning` field (dropped here), content starting with blank lines (trimmed).
// Qwen sometimes ends with its whole answer in `reasoning` and no content (seen in a long conversation, 14/12):
// that reasoning is then taken as the answer, rather than an empty one.
import { ProviderError, type ChatMessage, type ChatRequest, type ChatResponse, type FetchFn, type LlmProvider, type ProviderCheck, type ToolCall } from "./types.ts";

const CHAT_TIMEOUT_MS = 180_000;
const CHECK_TIMEOUT_MS = 15_000;

export type OpenAiSettings = { baseUrl: string; model: string; apiKey: string };

type WireToolCall = { id?: unknown; type?: unknown; function?: { name?: unknown; arguments?: unknown } };
type WireMessage = { content?: unknown; reasoning?: unknown; reasoning_content?: unknown; tool_calls?: WireToolCall[] };
type WireResponse = {
  choices?: { message?: WireMessage; finish_reason?: unknown }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; prompt_tokens_details?: { cached_tokens?: unknown } | null };
};

/** "https://host/v1/" or "https://host/v1/chat/completions" -> "https://host/v1". */
export function normalizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}

function parseArguments(raw: string): unknown {
  if (raw.trim() === "") return {};
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function toWire(message: ChatMessage): Record<string, unknown> {
  switch (message.role) {
    case "user":
      return { role: "user", content: message.content };
    case "assistant":
      return {
        role: "assistant",
        content: message.content === "" ? null : message.content,
        ...(message.toolCalls.length > 0
          ? { tool_calls: message.toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.raw } })) }
          : {}),
      };
    case "tool":
      return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  }
}

export class OpenAiProvider implements LlmProvider {
  private readonly settings: OpenAiSettings;
  private readonly fetchFn: FetchFn;

  constructor(settings: OpenAiSettings, fetchFn: FetchFn) {
    this.settings = { ...settings, baseUrl: normalizeBaseUrl(settings.baseUrl) };
    this.fetchFn = fetchFn;
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    const body = {
      model: this.settings.model,
      temperature: 0,
      ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
      messages: [{ role: "system", content: request.system }, ...request.messages.map(toWire)],
      ...(request.tools.length > 0
        ? {
            tools: request.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } })),
            tool_choice: "auto",
          }
        : {}),
    };
    const json = (await this.request("/chat/completions", body, CHAT_TIMEOUT_MS, request.signal)) as WireResponse;
    const choice = json.choices?.[0];
    if (choice?.message === undefined) throw new ProviderError("the LLM server returned no message");
    const message = choice.message;
    const toolCalls: ToolCall[] = (message.tool_calls ?? []).map((c, i) => {
      const raw = typeof c.function?.arguments === "string" ? c.function.arguments : JSON.stringify(c.function?.arguments ?? {});
      return {
        id: typeof c.id === "string" && c.id !== "" ? c.id : `call_${i}`,
        name: typeof c.function?.name === "string" ? c.function.name : "",
        input: parseArguments(raw),
        raw,
      };
    });
    const usage = json.usage;
    const finishReason = typeof choice.finish_reason === "string" ? choice.finish_reason : "";
    let text = typeof message.content === "string" ? message.content.trim() : "";
    if (text === "" && toolCalls.length === 0 && finishReason === "stop") {
      const reasoning = typeof message.reasoning === "string" ? message.reasoning : message.reasoning_content;
      if (typeof reasoning === "string") text = reasoning.trim();
    }
    return {
      text,
      toolCalls,
      finishReason,
      ...(typeof usage?.prompt_tokens === "number" && typeof usage.completion_tokens === "number"
        ? {
            usage: {
              inputTokens: usage.prompt_tokens,
              outputTokens: usage.completion_tokens,
              ...(typeof usage.prompt_tokens_details?.cached_tokens === "number" ? { cachedTokens: usage.prompt_tokens_details.cached_tokens } : {}),
            },
          }
        : {}),
    };
  }

  async check(signal?: AbortSignal): Promise<ProviderCheck> {
    const json = (await this.request("/models", undefined, CHECK_TIMEOUT_MS, signal)) as { data?: { id?: unknown }[] };
    const models = (json.data ?? []).map((m) => m.id).filter((id): id is string => typeof id === "string");
    return { models, modelFound: models.length > 0 ? models.includes(this.settings.model) : undefined };
  }

  /** JSON request; errors become readable ProviderErrors (the key is never part of them). */
  private async request(path: string, body: unknown, timeoutMs: number, signal: AbortSignal | undefined): Promise<unknown> {
    const signals = [AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])];
    let res: Response;
    try {
      res = await this.fetchFn(this.settings.baseUrl + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(this.settings.apiKey !== "" ? { Authorization: `Bearer ${this.settings.apiKey}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.any(signals),
      });
    } catch (e) {
      if (signal?.aborted) throw new ProviderError("request cancelled");
      if (e instanceof Error && e.name === "TimeoutError") throw new ProviderError(`the LLM server did not answer within ${timeoutMs / 1000} s`);
      const cause = e instanceof Error && e.cause instanceof Error ? ` (${(e.cause as Error & { code?: string }).code ?? e.cause.message})` : "";
      throw new ProviderError(`cannot reach the LLM server: ${e instanceof Error ? e.message : String(e)}${cause}`);
    }
    const text = await res.text();
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) throw new ProviderError(`the LLM server refused the API key (HTTP ${res.status})`);
      if (res.status === 404) throw new ProviderError(`not found on the LLM server (HTTP 404): check the URL (usually ending with /v1) and the model name`);
      throw new ProviderError(`the LLM server returned HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new ProviderError("the LLM server did not return JSON: check the URL (usually ending with /v1)");
    }
  }
}
