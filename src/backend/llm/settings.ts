// LLM provider settings, entered by the user and kept in the backend's memory only (never on disk, never
// in the code). The API key never leaves the backend: the UI only learns whether one is set.
import type { ProviderInfo, ProviderInput, ProviderKind } from "../../shared/api.ts";
import { ClaudeProvider, normalizeClaudeUrl } from "./claude.ts";
import { normalizeBaseUrl, OpenAiProvider } from "./openai.ts";
import { ProviderError, type FetchFn, type LlmProvider } from "./types.ts";

const MAX_URL = 500;
const MAX_MODEL = 200;
const MAX_KEY = 2000;

type Settings = { kind: ProviderKind; baseUrl: string; model: string; apiKey: string };

function text(raw: Record<string, unknown>, key: string, max: number): string {
  const v = raw[key];
  if (typeof v !== "string" || v.trim() === "" || v.length > max) throw new ProviderError(`"${key}" must be a non-empty string of at most ${max} characters`);
  return v.trim();
}

function checkUrl(value: string, kind: ProviderKind): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ProviderError(`"${value}" is not a valid URL`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new ProviderError("the URL must start with https:// (or http://)");
  if (url.username !== "" || url.password !== "") throw new ProviderError("the URL must not contain a user name or password: use the API key field");
  return kind === "claude" ? normalizeClaudeUrl(value) : normalizeBaseUrl(value);
}

export class ProviderStore {
  private settings: Settings | undefined;
  private readonly fetchFn: FetchFn;

  /** `initial`: settings given at startup (development only: environment variables). */
  constructor(fetchFn: FetchFn, initial?: ProviderInput) {
    this.fetchFn = fetchFn;
    if (initial !== undefined) this.set(initial);
  }

  info(): ProviderInfo | null {
    const s = this.settings;
    return s === undefined ? null : { kind: s.kind, baseUrl: s.baseUrl, model: s.model, hasKey: s.apiKey !== "" };
  }

  /** Checks and replaces the settings (untrusted input). Throws a ProviderError with a readable message. */
  set(input: unknown): ProviderInfo {
    if (typeof input !== "object" || input === null) throw new ProviderError("provider settings must be an object");
    const raw = input as Record<string, unknown>;
    if (raw.kind !== "openai" && raw.kind !== "claude") throw new ProviderError(`unknown provider kind "${String(raw.kind)}"`);
    const kind: ProviderKind = raw.kind;
    const baseUrl = checkUrl(text(raw, "baseUrl", MAX_URL), kind);
    const model = text(raw, "model", MAX_MODEL);
    let apiKey: string;
    if (raw.apiKey === undefined) {
      // keep the current key, but never send it to another server
      apiKey = this.settings?.baseUrl === baseUrl && this.settings.kind === kind ? this.settings.apiKey : "";
    } else {
      if (typeof raw.apiKey !== "string" || raw.apiKey.length > MAX_KEY) throw new ProviderError(`"apiKey" must be a string of at most ${MAX_KEY} characters`);
      apiKey = raw.apiKey.trim();
    }
    this.settings = { kind, baseUrl, model, apiKey };
    return this.info() as ProviderInfo;
  }

  /** Provider built from the current settings. */
  provider(): LlmProvider {
    if (this.settings === undefined) throw new ProviderError("no LLM provider is configured: set its URL, model and key first");
    return this.settings.kind === "claude" ? new ClaudeProvider(this.settings, this.fetchFn) : new OpenAiProvider(this.settings, this.fetchFn);
  }
}
