// Common interface of the LLM providers (OpenAI-compatible server, Claude API).
// The assistant loop only sees these types: each provider converts them to its own protocol.
import type { ProviderCheck } from "../../shared/api.ts";

export type { ProviderCheck };

/** A tool call requested by the model. */
export type ToolCall = {
  id: string;
  name: string;
  /** Parsed arguments; undefined when the model sent invalid JSON (the loop then reports the error). */
  input: unknown;
  /** Arguments as sent by the model (kept to send the conversation back unchanged). */
  raw: string;
};

export type ChatMessage =
  | { role: "user"; content: string }
  /** `providerData`: the raw answer, opaque to the loop, sent back as is by the provider that produced it. */
  | { role: "assistant"; content: string; toolCalls: ToolCall[]; providerData?: unknown }
  /** Result of one tool call, as JSON text. */
  | { role: "tool"; toolCallId: string; content: string };

/** A tool offered to the model: `parameters` is a JSON Schema object. */
export type ToolDefinition = { name: string; description: string; parameters: Record<string, unknown> };

export type ChatRequest = {
  system: string;
  messages: ChatMessage[];
  tools: ToolDefinition[];
  /** Cap on the generated tokens, reasoning included: a model stuck in its reasoning stops instead of hanging. */
  maxTokens?: number;
  signal?: AbortSignal;
};

export type ChatResponse = {
  /**
   * Text answer, trimmed ("" when the model only calls tools). The model's reasoning is dropped, except when it holds
   * the whole answer (OpenAI-compatible servers: no content, no tool call).
   */
  text: string;
  toolCalls: ToolCall[];
  /** Why the model stopped ("stop", "tool_calls", "length"...), as reported by the server. */
  finishReason: string;
  /** Token counts as reported by the server; `cachedTokens` (part of `inputTokens`) were read from its prompt cache. */
  usage?: { inputTokens: number; outputTokens: number; cachedTokens?: number };
  /** Raw answer to keep in the history (Claude: thinking blocks that must be sent back unchanged). */
  providerData?: unknown;
};

export interface LlmProvider {
  chat(request: ChatRequest): Promise<ChatResponse>;
  /** Checks the URL and the key without using the model (lists the models when the server can). */
  check(signal?: AbortSignal): Promise<ProviderCheck>;
}

/** `fetch` used for LLM requests: Node's, or Electron's `net.fetch` (system proxy and certificates). */
export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

/** Error meant to be shown to the user as is (never contains the API key). */
export class ProviderError extends Error {}
