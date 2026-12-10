// Provider for the Claude API (official SDK, Messages API with tools).
// - Thinking cannot be turned off on recent models (Claude Opus 5.5) and its blocks must be sent back
//   unchanged: the raw content of each answer is kept in `providerData` and replayed as is.
// - Prompt caching on the whole prefix (system prompt, tools, history): each tool turn resends the conversation.
// - Server-side fallback when the model declines for policy reasons.
// - Thinking blocks made invalid by the shortened tool results of earlier requests are dropped, not refused.
import Anthropic from "@anthropic-ai/sdk";
import type { BetaContentBlock, BetaContentBlockParam, BetaMessageParam, BetaToolResultBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { ProviderError, type ChatMessage, type ChatRequest, type ChatResponse, type FetchFn, type LlmProvider, type ProviderCheck, type ToolCall } from "./types.ts";

export const CLAUDE_DEFAULT_URL = "https://api.anthropic.com";
export const CLAUDE_DEFAULT_MODEL = "claude-opus-5-5";

const CHAT_TIMEOUT_MS = 180_000;
const CHECK_TIMEOUT_MS = 15_000;
/** Thinking counts in max_tokens: the cap used for the OpenAI-compatible server is too low here. */
const MIN_OUTPUT_TOKENS = 16_000;
const FALLBACK_BETA = "server-side-fallback-2026-07-01";
/**
 * Thinking blocks are bound to the conversation as it was when they were produced. The loop shortens the tool
 * results of earlier requests (fewer tokens), which changes that history: without this, the next request after
 * a long tool turn fails with "Invalid signature in thinking block". With "drop_block", the API drops the
 * thinking blocks written before the change (earlier requests only) and the request goes on.
 */
const THINKING_BINDING_BETA = "thinking-binding-controls-2026-08-01";

export type ClaudeSettings = { baseUrl: string; model: string; apiKey: string };

/** "https://api.anthropic.com/", ".../v1" or ".../v1/messages" -> "https://api.anthropic.com" (the SDK adds /v1). */
export function normalizeClaudeUrl(url: string): string {
  return url.trim().replace(/\/+$/, "").replace(/\/v1(\/messages)?$/, "");
}

/** Raw answer blocks, as returned by the API (kept to send thinking and fallback blocks back unchanged). */
function rawBlocks(data: unknown): BetaContentBlockParam[] | undefined {
  return Array.isArray(data) ? (data as BetaContentBlockParam[]) : undefined;
}

function isErrorResult(content: string): boolean {
  try {
    const v: unknown = JSON.parse(content);
    return typeof v === "object" && v !== null && !Array.isArray(v) && "error" in v;
  } catch {
    return false;
  }
}

/** Neutral messages -> Claude messages: consecutive tool results go into one user message. */
export function toClaudeMessages(messages: ChatMessage[]): BetaMessageParam[] {
  const out: BetaMessageParam[] = [];
  let results: BetaToolResultBlockParam[] = [];
  const flush = () => {
    if (results.length > 0) out.push({ role: "user", content: results });
    results = [];
  };
  for (const m of messages) {
    if (m.role === "tool") {
      results.push({ type: "tool_result", tool_use_id: m.toolCallId, content: m.content, ...(isErrorResult(m.content) ? { is_error: true } : {}) });
      continue;
    }
    flush();
    if (m.role === "user") {
      out.push({ role: "user", content: m.content });
      continue;
    }
    const blocks: BetaContentBlockParam[] = rawBlocks(m.providerData) ?? [
      ...(m.content !== "" ? [{ type: "text" as const, text: m.content }] : []),
      ...m.toolCalls.map((c) => ({ type: "tool_use" as const, id: c.id, name: c.name, input: (c.input ?? {}) as Record<string, unknown> })),
    ];
    // the API refuses an empty assistant message in the history
    if (blocks.length > 0) out.push({ role: "assistant", content: blocks });
  }
  flush();
  return out;
}

const STOP_REASONS: Record<string, string> = { end_turn: "stop", tool_use: "tool_calls", max_tokens: "length", model_context_window_exceeded: "length" };

/** Claude answer -> neutral response. Throws a readable error on a refusal. */
export function fromClaudeMessage(message: { content: BetaContentBlock[]; stop_reason: string | null; stop_details?: unknown; usage?: unknown }): ChatResponse {
  if (message.stop_reason === "refusal") {
    const category = (message.stop_details as { category?: unknown } | null | undefined)?.category;
    throw new ProviderError(`the model declined the request for safety reasons${typeof category === "string" ? ` (${category})` : ""}: rephrase it`);
  }
  const text = message.content
    .filter((b): b is Extract<BetaContentBlock, { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
  const toolCalls: ToolCall[] = message.content
    .filter((b): b is Extract<BetaContentBlock, { type: "tool_use" }> => b.type === "tool_use")
    .map((b) => ({ id: b.id, name: b.name, input: b.input ?? {}, raw: JSON.stringify(b.input ?? {}) }));
  const u = message.usage as { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | undefined;
  return {
    text,
    toolCalls,
    finishReason: STOP_REASONS[message.stop_reason ?? ""] ?? message.stop_reason ?? "",
    providerData: message.content,
    ...(typeof u?.input_tokens === "number" && typeof u.output_tokens === "number"
      ? { usage: { inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), outputTokens: u.output_tokens, cachedTokens: u.cache_read_input_tokens ?? 0 } }
      : {}),
  };
}

/** SDK errors -> readable ProviderErrors (never containing the key). */
function readable(e: unknown, signal: AbortSignal | undefined, timeoutMs: number): ProviderError {
  if (e instanceof ProviderError) return e;
  if (signal?.aborted || e instanceof Anthropic.APIUserAbortError) return new ProviderError("request cancelled");
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new ProviderError(`the Claude API did not answer within ${timeoutMs / 1000} s`);
  if (e instanceof Anthropic.APIConnectionError) {
    // the system error code (ENOTFOUND, ECONNREFUSED...) is a few causes down
    let code: string | undefined;
    for (let c: unknown = e.cause; c instanceof Error && code === undefined; c = c.cause) code = (c as Error & { code?: string }).code;
    return new ProviderError(`cannot reach the Claude API${code ? ` (${code})` : ""}: check the URL and the network`);
  }
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return new ProviderError(`the Claude API refused the API key (HTTP ${e.status})`);
  if (e instanceof Anthropic.NotFoundError) return new ProviderError("not found on the Claude API (HTTP 404): check the URL and the model name");
  if (e instanceof Anthropic.RateLimitError) return new ProviderError("the Claude API rate limit was reached (HTTP 429): wait a moment and try again");
  if (e instanceof Anthropic.APIError) return new ProviderError(`the Claude API returned HTTP ${e.status ?? "?"}: ${e.message.slice(0, 300)}`);
  return new ProviderError(`Claude API error: ${e instanceof Error ? e.message : String(e)}`);
}

export class ClaudeProvider implements LlmProvider {
  private readonly settings: ClaudeSettings;
  private readonly client: Anthropic;

  constructor(settings: ClaudeSettings, fetchFn: FetchFn) {
    // without an explicit key the SDK would look for credentials in the environment and on disk
    if (settings.apiKey === "") throw new ProviderError("the Claude API needs an API key");
    this.settings = { ...settings, baseUrl: normalizeClaudeUrl(settings.baseUrl) };
    this.client = new Anthropic({
      apiKey: settings.apiKey, // sent as "Authorization: Bearer" by the SDK
      baseURL: this.settings.baseUrl,
      // Electron: Chromium's network stack (system proxy and certificates)
      fetch: (input, init) => fetchFn(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, init ?? {}),
      maxRetries: 2,
    });
  }

  async chat(request: ChatRequest): Promise<ChatResponse> {
    try {
      const message = await this.client.beta.messages.create(
        {
          model: this.settings.model,
          max_tokens: Math.max(request.maxTokens ?? 0, MIN_OUTPUT_TOKENS),
          system: request.system,
          messages: toClaudeMessages(request.messages),
          ...(request.tools.length > 0
            ? { tools: request.tools.map((t) => ({ name: t.name, description: t.description, input_schema: { ...t.parameters, type: "object" as const } })) }
            : {}),
          thinking: { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } },
          output_config: { effort: "medium" },
          cache_control: { type: "ephemeral" },
          betas: [FALLBACK_BETA, THINKING_BINDING_BETA],
          fallbacks: "default",
        },
        { signal: request.signal, timeout: CHAT_TIMEOUT_MS },
      );
      return fromClaudeMessage(message);
    } catch (e) {
      throw readable(e, request.signal, CHAT_TIMEOUT_MS);
    }
  }

  async check(signal?: AbortSignal): Promise<ProviderCheck> {
    try {
      const page = await this.client.models.list({ limit: 100 }, { signal, timeout: CHECK_TIMEOUT_MS });
      const models = page.data.map((m) => m.id);
      return { models, modelFound: models.includes(this.settings.model) };
    } catch (e) {
      throw readable(e, signal, CHECK_TIMEOUT_MS);
    }
  }
}
