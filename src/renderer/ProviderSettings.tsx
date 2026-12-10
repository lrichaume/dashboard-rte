// LLM provider settings (URL, model, API key), kept in the backend's memory only. The key typed here is sent
// once to the backend; it never comes back (the backend only says whether one is set).
import { useEffect, useState, type FormEvent } from "react";
import type { ProviderInfo, ProviderKind } from "../shared/api.ts";
import { api } from "./api.ts";

type Props = {
  provider: ProviderInfo | null;
  onSaved: (provider: ProviderInfo) => void;
  /** Called after a successful test (the panel can close). */
  onTested: () => void;
  onClose?: () => void;
};

type Status = { kind: "ok" | "error" | "busy"; text: string } | undefined;

/** Defaults filled in when the provider kind changes (the user can edit them). */
const DEFAULTS: Record<ProviderKind, { baseUrl: string; model: string; hint: string }> = {
  openai: { baseUrl: "", model: "", hint: "OpenAI-compatible server (chat completions with tools)." },
  claude: { baseUrl: "https://api.anthropic.com", model: "claude-opus-5-5", hint: "Claude API (Anthropic). Each request is billed to the key's account." },
};

export function ProviderSettings({ provider, onSaved, onTested, onClose }: Props) {
  const [kind, setKind] = useState<ProviderKind>(provider?.kind ?? "openai");
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? "");
  const [model, setModel] = useState(provider?.model ?? "");
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState<Status>(undefined);
  // preconfigured providers (local profiles file, demo aid): usually none
  const [profiles, setProfiles] = useState<string[]>([]);
  useEffect(() => {
    api.request("getProviderProfiles", {}).then(setProfiles, () => setProfiles([]));
  }, []);
  const sameUrl = provider !== null && provider.kind === kind && provider.baseUrl === baseUrl.trim().replace(/\/+$/, "");

  const changeKind = (next: ProviderKind) => {
    setKind(next);
    // back to the saved provider's kind: its values; otherwise the new kind's defaults (another server's URL
    // must not be kept by mistake: the key would be sent to it)
    const saved = provider?.kind === next ? provider : undefined;
    setBaseUrl(saved?.baseUrl ?? DEFAULTS[next].baseUrl);
    setModel(saved?.model ?? DEFAULTS[next].model);
  };

  // the settings are always tested once saved (the test is free: it only lists the server's models); they
  // stay saved when the test fails (e.g. offline), and the error is shown here
  const save = (profile?: string) =>
    run(() =>
      profile !== undefined
        ? api.request("useProviderProfile", { name: profile })
        : // empty key field: the backend keeps the current key, unless the URL changed
          api.request("setProvider", { kind, baseUrl, model, ...(apiKey === "" ? {} : { apiKey }) }),
    );

  const run = async (apply: () => Promise<ProviderInfo>) => {
    setStatus({ kind: "busy", text: "Saving and testing..." });
    try {
      const saved = await apply();
      setApiKey("");
      // a profile fills the form with its values (never its key)
      setKind(saved.kind);
      setBaseUrl(saved.baseUrl);
      setModel(saved.model);
      onSaved(saved);
      const check = await api.request("testProvider", {});
      if (check.modelFound === false)
        setStatus({ kind: "error", text: `Connected, but model "${saved.model}" is not on this server (models: ${check.models.join(", ")}).` });
      else {
        setStatus({ kind: "ok", text: check.modelFound ? `Connected: model "${saved.model}" found.` : "Connected (the server does not list its models)." });
        onTested();
      }
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save();
  };

  return (
    <form className="provider-settings" onSubmit={onSubmit}>
      {profiles.length > 0 && (
        <label>
          Preconfigured
          <select value={provider?.profile ?? ""} onChange={(e) => e.target.value !== "" && void save(e.target.value)} disabled={status?.kind === "busy"}>
            <option value="">(settings below)</option>
            {profiles.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Provider
        <select value={kind} onChange={(e) => changeKind(e.target.value as ProviderKind)}>
          <option value="openai">OpenAI-compatible server</option>
          <option value="claude">Claude API</option>
        </select>
      </label>
      <p className="hint">{DEFAULTS[kind].hint} Kept in memory only: enter it again after a restart.</p>
      <label>
        URL
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder={kind === "claude" ? DEFAULTS.claude.baseUrl : "https://server/v1"} spellCheck={false} required />
      </label>
      <label>
        Model
        <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="model name" spellCheck={false} required />
      </label>
      <label>
        API key
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={provider?.hasKey && sameUrl ? "set (leave empty to keep it)" : "API key"}
          autoComplete="off"
        />
      </label>
      <div className="buttons">
        <button type="submit" disabled={status?.kind === "busy"}>
          Save and test
        </button>
        {onClose && (
          <button type="button" className="link" onClick={onClose}>
            Close
          </button>
        )}
      </div>
      {status !== undefined && <p className={`status ${status.kind}`}>{status.text}</p>}
    </form>
  );
}
