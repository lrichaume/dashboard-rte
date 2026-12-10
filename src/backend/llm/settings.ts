// LLM provider settings, entered by the user and kept in the backend's memory only (never on disk, never
// in the code). The API key never leaves the backend: the UI only learns whether one is set.
import { readFileSync } from "node:fs";
import type { ProviderInfo, ProviderInput, ProviderKind } from "../../shared/api.ts";
import { ClaudeProvider, normalizeClaudeUrl } from "./claude.ts";
import { normalizeBaseUrl, OpenAiProvider } from "./openai.ts";
import { ProviderError, type FetchFn, type LlmProvider } from "./types.ts";

const MAX_URL = 500;
const MAX_MODEL = 200;
const MAX_KEY = 2000;

type Settings = { kind: ProviderKind; baseUrl: string; model: string; apiKey: string; profile?: string };

/**
 * Preconfigured providers (demo aid), read from a local file outside the app (DASHBOARD_LLM_PROFILES): the user
 * picks one by name, its key stays here like a typed key. Never bundled in the exe.
 */
export type ProviderProfiles = { profiles: { name: string; provider: ProviderInput }[]; default?: string };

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

/**
 * Reads a profiles file: {"default"?: name, "profiles": [{"name", "kind", "baseUrl", "model", "apiKey"}]}.
 * The providers themselves are checked by the ProviderStore.
 */
export function loadProviderProfiles(file: string): ProviderProfiles {
  const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
  const list = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>).profiles : undefined;
  if (!Array.isArray(list)) throw new Error(`${file}: "profiles" must be an array`);
  const profiles = list.map((p: unknown, i) => {
    const name = typeof p === "object" && p !== null ? (p as Record<string, unknown>).name : undefined;
    if (typeof name !== "string" || name.trim() === "" || name.length > 40) throw new Error(`${file}: profile ${i + 1} needs a "name" of at most 40 characters`);
    return { name: name.trim(), provider: p as ProviderInput };
  });
  const def = (raw as Record<string, unknown>).default;
  if (def !== undefined && typeof def !== "string") throw new Error(`${file}: "default" must be a profile name`);
  return { profiles, ...(def === undefined ? {} : { default: def }) };
}

export class ProviderStore {
  private settings: Settings | undefined;
  private readonly fetchFn: FetchFn;
  private readonly profiles = new Map<string, Settings>();

  /**
   * `initial`: settings given at startup (development only: environment variables). `profiles`: preconfigured
   * providers, each checked like a typed one (a bad profile stops the startup with its name).
   */
  constructor(fetchFn: FetchFn, initial?: ProviderInput, profiles?: ProviderProfiles) {
    this.fetchFn = fetchFn;
    for (const { name, provider } of profiles?.profiles ?? []) {
      try {
        this.profiles.set(name, { ...this.check(provider), profile: name });
      } catch (e) {
        throw new Error(`LLM profile "${name}": ${e instanceof Error ? e.message : String(e)}`, { cause: e });
      }
    }
    if (initial !== undefined) this.set(initial);
    if (profiles?.default !== undefined) this.useProfile(profiles.default);
  }

  info(): ProviderInfo | null {
    const s = this.settings;
    return s === undefined ? null : { kind: s.kind, baseUrl: s.baseUrl, model: s.model, hasKey: s.apiKey !== "", ...(s.profile === undefined ? {} : { profile: s.profile }) };
  }

  /** Names of the preconfigured providers (empty without a profiles file). */
  profileNames(): string[] {
    return [...this.profiles.keys()];
  }

  /** Switches to a preconfigured provider (untrusted name). */
  useProfile(name: unknown): ProviderInfo {
    const s = typeof name === "string" ? this.profiles.get(name) : undefined;
    if (s === undefined) throw new ProviderError(`unknown provider profile "${String(name)}" (profiles: ${this.profileNames().join(", ") || "none"})`);
    this.settings = { ...s };
    return this.info() as ProviderInfo;
  }

  /** Checks and replaces the settings (untrusted input). Throws a ProviderError with a readable message. */
  set(input: unknown): ProviderInfo {
    this.settings = this.check(input, this.settings);
    return this.info() as ProviderInfo;
  }

  /** Checked settings; `apiKey` omitted keeps the key of `current` if the server is the same. */
  private check(input: unknown, current?: Settings): Settings {
    if (typeof input !== "object" || input === null) throw new ProviderError("provider settings must be an object");
    const raw = input as Record<string, unknown>;
    if (raw.kind !== "openai" && raw.kind !== "claude") throw new ProviderError(`unknown provider kind "${String(raw.kind)}"`);
    const kind: ProviderKind = raw.kind;
    const baseUrl = checkUrl(text(raw, "baseUrl", MAX_URL), kind);
    const model = text(raw, "model", MAX_MODEL);
    let apiKey: string;
    if (raw.apiKey === undefined) {
      // keep the current key, but never send it to another server
      apiKey = current?.baseUrl === baseUrl && current.kind === kind ? current.apiKey : "";
    } else {
      if (typeof raw.apiKey !== "string" || raw.apiKey.length > MAX_KEY) throw new ProviderError(`"apiKey" must be a string of at most ${MAX_KEY} characters`);
      apiKey = raw.apiKey.trim();
    }
    return { kind, baseUrl, model, apiKey };
  }

  /** Provider built from the current settings. */
  provider(): LlmProvider {
    if (this.settings === undefined) throw new ProviderError("no LLM provider is configured: set its URL, model and key first");
    return this.settings.kind === "claude" ? new ClaudeProvider(this.settings, this.fetchFn) : new OpenAiProvider(this.settings, this.fetchFn);
  }
}
