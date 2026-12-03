// Right panel: conversation with the assistant (our own panel, not the viewer's built-in agent). The run
// happens in the backend; this panel sends messages and shows the entries pushed by the backend.
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ChatEntry, ProviderInfo } from "../shared/api.ts";
import { api, useAssistant } from "./api.ts";
import { ProviderSettings } from "./ProviderSettings.tsx";

/** Minimal inline formatting of the model's answers: **bold** and `code` (text only, no HTML). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
      <code key={i}>{part.slice(1, -1)}</code>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function Entry({ entry }: { entry: ChatEntry }) {
  switch (entry.kind) {
    case "user":
      return <div className="chat-user">{entry.text}</div>;
    case "assistant":
      return <div className="chat-assistant">{inline(entry.text)}</div>;
    case "error":
      return <div className="chat-error">{entry.text}</div>;
    case "action":
      return (
        <div className={`chat-action ${entry.ok ? "ok" : "failed"}`}>
          <span className="mark">{entry.ok ? "✓" : "✗"}</span>
          <span>
            {entry.label}
            {entry.error !== undefined && <span className="detail">Refused: {entry.error}</span>}
            {entry.warning !== undefined && (
              // the full text is meant for the model: show its first clause, the rest on hover
              <span className="detail warning" title={entry.warning}>
                Warning: {entry.warning.split(":")[0].replace(/^under this chart's filters, /, "mixes values (") + ")"}
              </span>
            )}
          </span>
        </div>
      );
  }
}

export function ChatPanel() {
  const assistant = useAssistant();
  const [provider, setProvider] = useState<ProviderInfo | null | undefined>(undefined);
  const [showSettings, setShowSettings] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const listRef = useRef<HTMLDivElement | null>(null);
  const busy = assistant?.busy ?? false;
  const entries = assistant?.entries ?? [];

  useEffect(() => {
    // no provider yet: the settings open by themselves, and stay open until a successful test
    api.request("getProvider", {}).then(
      (p) => {
        setProvider(p);
        if (p === null) setShowSettings(true);
      },
      () => {
        setProvider(null);
        setShowSettings(true);
      },
    );
  }, []);

  // keep the latest entry in view
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [entries.length]);

  const run = (p: Promise<unknown>) => {
    setError(undefined);
    p.catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  const send = () => {
    const message = text.trim();
    if (message === "" || busy) return;
    run(api.request("assistantSend", { text: message }).then(() => setText("")));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const configured = provider !== null && provider !== undefined;
  const settingsOpen = showSettings;

  return (
    <aside className="chat">
      <div className="chat-header">
        <h2>Assistant</h2>
        <span className="hint" title={configured ? `${provider.model} at ${provider.baseUrl}` : undefined}>
          {provider === undefined ? "" : configured ? provider.model : "not configured"}
        </span>
        <button className="link" title="LLM provider settings" onClick={() => setShowSettings(!showSettings)}>
          Settings
        </button>
        <button className="link" title="Start a new conversation" disabled={entries.length === 0} onClick={() => run(api.request("assistantReset", {}))}>
          New
        </button>
      </div>
      {settingsOpen && (
        <ProviderSettings
          provider={provider ?? null}
          onSaved={setProvider}
          onTested={() => setTimeout(() => setShowSettings(false), 1500)}
          onClose={configured ? () => setShowSettings(false) : undefined}
        />
      )}
      <div className="chat-list" ref={listRef}>
        {entries.length === 0 && !settingsOpen && (
          <p className="hint">
            Ask for a dashboard, e.g. “Open Simu 1 and Simu 2 and make one tab per country with the LOAD consumption of both simulations.”
          </p>
        )}
        {entries.map((entry, i) => (
          <Entry key={i} entry={entry} />
        ))}
        {busy && <div className="chat-busy">Working...</div>}
      </div>
      {error !== undefined && (
        <div className="error" onClick={() => setError(undefined)} title="Click to dismiss">
          {error}
        </div>
      )}
      <div className="chat-input">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={configured ? "Message (Enter to send, Shift+Enter for a new line)" : "Configure the LLM provider first"}
          disabled={!configured}
          rows={3}
        />
        {busy ? (
          <button onClick={() => run(api.request("assistantStop", {}))}>Stop</button>
        ) : (
          <button onClick={send} disabled={!configured || text.trim() === ""}>
            Send
          </button>
        )}
      </div>
    </aside>
  );
}
