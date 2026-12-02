// LLM provider settings (URL, model, API key), kept in the backend's memory only. The key typed here is sent
// once to the backend; it never comes back (the backend only says whether one is set).
import { useState, type FormEvent } from "react";
import type { ProviderInfo } from "../shared/api.ts";
import { api } from "./api.ts";

type Props = {
  provider: ProviderInfo | null;
  onSaved: (provider: ProviderInfo) => void;
  onClose?: () => void;
};

type Status = { kind: "ok" | "error" | "busy"; text: string } | undefined;

export function ProviderSettings({ provider, onSaved, onClose }: Props) {
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? "");
  const [model, setModel] = useState(provider?.model ?? "");
  const [apiKey, setApiKey] = useState("");
  const [status, setStatus] = useState<Status>(undefined);
  const sameUrl = provider !== null && provider.baseUrl === baseUrl.trim().replace(/\/+$/, "");

  const save = async (test: boolean) => {
    setStatus({ kind: "busy", text: test ? "Saving and testing..." : "Saving..." });
    try {
      // empty key field: the backend keeps the current key, unless the URL changed
      const saved = await api.request("setProvider", { kind: "openai", baseUrl, model, ...(apiKey === "" ? {} : { apiKey }) });
      setApiKey("");
      onSaved(saved);
      if (!test) {
        setStatus({ kind: "ok", text: "Saved." });
        return;
      }
      const check = await api.request("testProvider", {});
      if (check.modelFound === false)
        setStatus({ kind: "error", text: `Connected, but model "${saved.model}" is not on this server (models: ${check.models.join(", ")}).` });
      else setStatus({ kind: "ok", text: check.modelFound ? `Connected: model "${saved.model}" found.` : "Connected (the server does not list its models)." });
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof Error ? e.message : String(e) });
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save(true);
  };

  return (
    <form className="provider-settings" onSubmit={onSubmit}>
      <p className="hint">OpenAI-compatible server (chat completions with tools). Kept in memory only: enter it again after a restart.</p>
      <label>
        URL
        <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://server/v1" spellCheck={false} required />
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
        <button type="button" disabled={status?.kind === "busy"} onClick={() => void save(false)}>
          Save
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
