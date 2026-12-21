// Right panel: conversation with the assistant (our own panel, not the viewer's built-in agent). The run
// happens in the backend; this panel sends messages and shows the entries pushed by the backend.
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from "react";
import type { AttachmentInfo, ChatEntry, ProviderInfo, TokenUsage } from "../shared/api.ts";
import { api, useAssistant, useInstructions, useSessionInfo } from "./api.ts";
import { useBackdropClose } from "./backdrop.ts";
import { InstructionsDialog } from "./InstructionsDialog.tsx";
import { Markdown } from "./markdown.tsx";
import { ProviderSettings } from "./ProviderSettings.tsx";

/** 950, 18.2k, 1.25M */
function short(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

/** Exact counts, for the tooltip. */
function details(usage: TokenUsage): string {
  const lines = [
    `${usage.calls} call${usage.calls > 1 ? "s" : ""} to the model`,
    `Input: ${usage.input.toLocaleString("en-US")} tokens${usage.cached > 0 ? ` (${usage.cached.toLocaleString("en-US")} read from the server's cache)` : ""}`,
    `Output: ${usage.output.toLocaleString("en-US")} tokens (reasoning included)`,
  ];
  if (usage.missing > 0) lines.push(`No counts given by the server for ${usage.missing} call${usage.missing > 1 ? "s" : ""}`);
  return lines.join("\n");
}

/**
 * Average input per model call above which the conversation counts as long: every call sends it all again (slower,
 * dearer with a paid provider), and a new conversation is suggested. A short question costs about 9k per call.
 */
const LONG_CONVERSATION_TOKENS = 40_000;

/** The last request's average input per model call is large (undefined: no counts yet). */
function isLong(entries: ChatEntry[]): boolean {
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e?.kind !== "usage") continue;
    const counted = e.usage.calls - e.usage.missing;
    return counted > 0 && e.usage.input / counted > LONG_CONVERSATION_TOKENS;
  }
  return false;
}

function UsageLine({ usage }: { usage: TokenUsage }) {
  const counted = usage.calls > usage.missing;
  return (
    <div className="chat-usage" title={details(usage)}>
      {usage.calls} call{usage.calls > 1 ? "s" : ""} · {counted ? `${short(usage.input)} in · ${short(usage.output)} out` : "tokens n/a"}
      {counted && usage.missing > 0 ? " (incomplete)" : ""}
    </div>
  );
}

function Entry({ entry }: { entry: ChatEntry }) {
  switch (entry.kind) {
    case "user":
      return (
        <div className="chat-user">
          {entry.attachment !== undefined && <div className="chat-user-attachment">📎 {entry.attachment}</div>}
          {entry.text}
        </div>
      );
    case "assistant":
      return <div className="chat-assistant"><Markdown text={entry.text} /></div>;
    case "error":
      return <div className="chat-error">{entry.text}</div>;
    case "notice":
      return <div className="chat-notice">{entry.text}</div>;
    case "usage":
      return <UsageLine usage={entry.usage} />;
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

/** Same limit as the backend (backend/assistant/attachment.ts). */
const MAX_ATTACHMENT_MB = 30;
const ACCEPTED_FILES = ".html,.htm,.txt,.md";

/** The file attached to the next message, above the message box. */
function AttachmentChip(props: {
  attachment: AttachmentInfo;
  paragraphs: boolean;
  setParagraphs: (on: boolean) => void;
  external: boolean;
  onView: () => void;
  onRemove: () => void;
}) {
  const { attachment: a, paragraphs } = props;
  const tokens = a.kind === "html" && paragraphs ? a.tokensWithParagraphs : a.tokens;
  return (
    <div className="chat-attachment">
      <div className="chat-attachment-line">
        <span className="chat-attachment-name" title={a.name}>
          📎 {a.name}
        </span>
        <button className="link" title="See exactly what will be sent to the model" onClick={props.onView}>
          View
        </button>
        <button className="icon" title="Remove the attached file" onClick={props.onRemove}>
          ✕
        </button>
      </div>
      <div className="hint">
        {a.kind === "html"
          ? `Report outline: ${a.charts} chart${a.charts === 1 ? "" : "s"}, ${a.tables} table${a.tables === 1 ? "" : "s"}, structure only (no values)`
          : "Text sent as is"}{" "}
        · ~{short(tokens)} tokens
      </div>
      {a.kind === "html" && (
        <label className="hint chat-attachment-option" title="Comments of the report, with every number replaced by #">
          <input type="checkbox" checked={paragraphs} onChange={(e) => props.setParagraphs(e.target.checked)} /> Include the paragraphs (numbers masked)
        </label>
      )}
      {props.external && <div className="chat-attachment-warning">Sent to an external provider (Claude API) with the message.</div>}
    </div>
  );
}

/** What the model receives for the attached file. */
function AttachmentView({ text, onClose }: { text: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const backdrop = useBackdropClose(onClose);
  return (
    <div className="attachment-view-backdrop" {...backdrop}>
      <div className="attachment-view" onClick={(e) => e.stopPropagation()}>
        <div className="attachment-view-header">
          <strong>Sent to the model with your message</strong>
          <button onClick={onClose}>Close</button>
        </div>
        <pre>{text}</pre>
      </div>
    </div>
  );
}

// Panel size: a preference of this browser (or of the Electron app), not part of the dashboard or of sessions.
// Kept in localStorage (read at once) and by the backend: in Electron the page's origin, hence its localStorage,
// changes at each launch, so the backend's copy wins once received.
const DEFAULT_WIDTH = 360;
const MIN_WIDTH = 280;
const MAX_SHARE = 0.7;
const WIDE_SHARE = 0.5;
const WIDTH_KEY = "chat.width";
const COLLAPSED_KEY = "chat.collapsed";

function storedWidth(): number {
  const n = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isFinite(n) && n >= MIN_WIDTH ? n : DEFAULT_WIDTH;
}

/** Room kept for the sources panel (250 px) and the dashboard. */
const KEEP_LEFT = 600;

/** Width within the limits of the current window. */
function clamp(width: number): number {
  const max = Math.min(window.innerWidth * MAX_SHARE, window.innerWidth - KEEP_LEFT);
  return Math.round(Math.max(MIN_WIDTH, Math.min(width, max)));
}

export function ChatPanel() {
  const assistant = useAssistant();
  const [provider, setProvider] = useState<ProviderInfo | null | undefined>(undefined);
  const [showSettings, setShowSettings] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const instructions = useInstructions();
  const session = useSessionInfo();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | undefined>(undefined);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [width, setWidth] = useState(storedWidth);
  /** Width before the ⤢ button widened the panel (undefined: not widened). */
  const [beforeWide, setBeforeWide] = useState<number | undefined>(undefined);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === "true");
  const [, setWindowWidth] = useState(window.innerWidth);
  const busy = assistant?.busy ?? false;
  const entries = assistant?.entries ?? [];
  const usage = assistant?.usage;
  const attachment = assistant?.attachment ?? null;
  const paused = assistant?.paused ?? null;
  const configured = provider !== null && provider !== undefined;
  /** Include the HTML report's paragraphs (numbers masked) with the attached file. */
  const [paragraphs, setParagraphs] = useState(false);
  const [viewText, setViewText] = useState<string | undefined>(undefined);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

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

  // the width limit follows the window
  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  /** The backend's preferences have been received: until then, the local values are not sent to it. */
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  useEffect(() => {
    api.request("getUiPrefs", {}).then(
      (p) => {
        if (p.chatWidth !== undefined) setWidth(p.chatWidth);
        if (p.chatCollapsed !== undefined) setCollapsed(p.chatCollapsed);
        setPrefsLoaded(true);
      },
      () => setPrefsLoaded(true),
    );
  }, []);
  useEffect(() => localStorage.setItem(WIDTH_KEY, String(width)), [width]);
  useEffect(() => localStorage.setItem(COLLAPSED_KEY, String(collapsed)), [collapsed]);
  // to the backend once the size has settled (not at each step of a drag)
  useEffect(() => {
    if (!prefsLoaded) return;
    const timer = setTimeout(() => {
      api.request("setUiPrefs", { chatWidth: width, chatCollapsed: collapsed }).catch((e: unknown) => console.error(e));
    }, 500);
    return () => clearTimeout(timer);
  }, [prefsLoaded, width, collapsed]);

  // the message box grows with its text (up to a third of the window: CSS max-height), then scrolls
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (input === null) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + 2}px`;
  }, [text, width, collapsed]);

  // keep the latest entry in view
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [entries.length, collapsed]);

  const run = (p: Promise<unknown>) => {
    setError(undefined);
    p.catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  };
  const send = () => {
    const message = text.trim();
    if (message === "" || busy) return;
    run(api.request("assistantSend", { text: message, paragraphs }).then(() => setText("")));
  };
  const attach = (file: File) => {
    if (file.size > MAX_ATTACHMENT_MB * 1024 * 1024) {
      setError(`"${file.name}" is too large (${MAX_ATTACHMENT_MB} MB at most)`);
      return;
    }
    run(
      file.text().then((content) =>
        api.request("assistantAttach", { name: file.name, content }).then(() => {
          setParagraphs(false);
          inputRef.current?.focus();
        }),
      ),
    );
  };
  const isFileDrag = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDragOver(true);
  };
  const onDrop = (e: DragEvent<HTMLElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file !== undefined && configured) attach(file);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const settingsOpen = showSettings;

  // dragging the left edge: the panel is the rightmost one, its width is the distance to the window's right edge
  const onResizeStart = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (m: globalThis.PointerEvent) => setWidth(clamp(window.innerWidth - m.clientX));
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      document.body.classList.remove("resizing-chat");
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    document.body.classList.add("resizing-chat");
    setBeforeWide(undefined);
  };
  const toggleWide = () => {
    if (beforeWide === undefined) {
      setBeforeWide(width);
      setWidth(clamp(window.innerWidth * WIDE_SHARE));
    } else {
      setWidth(beforeWide);
      setBeforeWide(undefined);
    }
  };

  if (collapsed)
    return (
      <aside className="chat collapsed">
        <button title="Show the assistant" onClick={() => setCollapsed(false)}>
          «
        </button>
        <span className="chat-collapsed-label" onClick={() => setCollapsed(false)}>
          Assistant{paused !== null ? " (waiting for you)" : busy ? " (working...)" : ""}
        </span>
      </aside>
    );

  return (
    <aside
      className={dragOver ? "chat drag-over" : "chat"}
      style={{ width: clamp(width) }}
      onDragOver={onDragOver}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false);
      }}
      onDrop={onDrop}
    >
      <div
        className="chat-resize"
        title="Drag to resize the assistant panel (double-click: default width)"
        onPointerDown={onResizeStart}
        onDoubleClick={() => {
          setWidth(DEFAULT_WIDTH);
          setBeforeWide(undefined);
        }}
      />
      <div className="chat-header">
        <h2>Assistant</h2>
        <span className="hint" title={configured ? `${provider.model} at ${provider.baseUrl}` : undefined}>
          {provider === undefined ? "" : configured ? provider.model : "not configured"}
        </span>
        {usage !== undefined && usage.calls > usage.missing && (
          <span className="hint chat-total" title={`Since the start of the conversation:\n${details(usage)}`}>
            Σ {short(usage.input + usage.output)} tokens
          </span>
        )}
        <button
          className="link"
          title={`Instructions the assistant follows: profile ${instructions?.active === null ? "none" : `"${instructions?.active ?? ""}"`}${session?.instructions.trim() ? ", and this session's" : ""}`}
          disabled={instructions === undefined || session === undefined}
          onClick={() => setShowInstructions(true)}
        >
          Instructions
        </button>
        <button className="link" title="LLM provider settings" onClick={() => setShowSettings(!showSettings)}>
          Settings
        </button>
        <button className="link" title="Start a new conversation" disabled={entries.length === 0} onClick={() => run(api.request("assistantReset", {}))}>
          New
        </button>
        <button className="icon" title={beforeWide === undefined ? "Widen the assistant panel" : "Restore the assistant panel's width"} onClick={toggleWide}>
          ⤢
        </button>
        <button className="icon" title="Hide the assistant panel" onClick={() => setCollapsed(true)}>
          »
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
        {paused !== null ? (
          // a long run waits for the user instead of stopping by itself
          <div className="chat-pause">
            <div>
              The assistant is still working on this request: {paused.rounds} exchanges with the model and {paused.actions} actions so far
              {paused.tokens > 0 ? ` (${short(paused.tokens)} tokens)` : ""}. Let it continue?
            </div>
            <div className="chat-pause-buttons">
              <button className="primary" onClick={() => run(api.request("assistantContinue", {}))}>
                Continue
              </button>
              <button onClick={() => run(api.request("assistantStop", {}))}>Stop</button>
            </div>
          </div>
        ) : (
          busy && <div className="chat-busy">Working...</div>
        )}
      </div>
      {!busy && paused === null && isLong(entries) && (
        <div className="chat-long">
          Long conversation: each request sends it all again, so it gets slower
          {provider?.kind === "claude" ? " and costs more" : ""}. If your next request does not need it,{" "}
          <button className="link" onClick={() => run(api.request("assistantReset", {}))}>
            start a new one
          </button>{" "}
          (the tabs stay).
        </div>
      )}
      {error !== undefined && (
        <div className="error" onClick={() => setError(undefined)} title="Click to dismiss">
          {error}
        </div>
      )}
      {attachment !== null && (
        <AttachmentChip
          attachment={attachment}
          paragraphs={paragraphs}
          setParagraphs={setParagraphs}
          external={provider?.kind === "claude"}
          onView={() => run(api.request("assistantAttachmentText", { paragraphs }).then(setViewText))}
          onRemove={() => run(api.request("assistantDetach", {}))}
        />
      )}
      {showInstructions && instructions !== undefined && session !== undefined && (
        <InstructionsDialog info={instructions} session={session} onClose={() => setShowInstructions(false)} />
      )}
      {viewText !== undefined && <AttachmentView text={viewText} onClose={() => setViewText(undefined)} />}
      <div className="chat-input">
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPTED_FILES}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file !== undefined) attach(file);
          }}
        />
        <button
          className="chat-attach"
          title="Attach a file: an HTML report (its structure is sent, never its values), or a text or Markdown file. You can also drop it on this panel."
          disabled={!configured}
          onClick={() => fileRef.current?.click()}
        >
          📎
        </button>
        <textarea
          ref={inputRef}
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
