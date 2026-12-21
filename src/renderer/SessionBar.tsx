// Saved sessions: menu (New, Open..., Save, Save as...), Ctrl+S / Ctrl+Shift+S, session name and unsaved-changes
// mark, report of the last session opened, and the session description (shown or hidden, edited in place).
// File paths are chosen in native dialogs by the backend (desktop application only).
import { useEffect, useRef, useState } from "react";
import type { OpenSessionReport, SessionInfo } from "../shared/session.ts";
import { MAX_DESCRIPTION } from "../shared/session.ts";
import { api } from "./api.ts";

type Props = { session: SessionInfo; onError: (e: unknown) => void };

type Notice = { kind: "info" | "warning"; lines: string[] };

function openNotice(report: OpenSessionReport): Notice {
  const lines = [`Session "${report.name}" opened.`];
  if (report.missingFolders.length > 0)
    lines.push(`Folders not found next to the session file: ${report.missingFolders.join(", ")}. Their charts show "Unknown table".`);
  // they may come from a colleague: the user should know what the assistant will follow
  if (report.hasInstructions) lines.push(`This session has instructions for the assistant: read them in the assistant panel (Instructions).`);
  for (const r of report.removedExpressions) lines.push(`Computed column "${r.name}" (tab "${r.tab}") removed: ${r.reason}`);
  return { kind: report.missingFolders.length > 0 || report.removedExpressions.length > 0 ? "warning" : "info", lines };
}

const OUTSIDE_ROOT: Notice = {
  kind: "warning",
  lines: ["Saved outside the data root: when this session is opened, its folder becomes the data root. Keep session files next to the simulation folders."],
};

export function SessionBar({ session, onError }: Props) {
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const [showDescription, setShowDescription] = useState(false);
  const busy = useRef(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const run = <T,>(p: () => Promise<T>, then?: (result: T) => void) => {
    setOpen(false);
    if (busy.current) return;
    busy.current = true;
    setNotice(undefined);
    p()
      .then((result) => then?.(result))
      .catch(onError)
      .finally(() => (busy.current = false));
  };
  const save = (saveAs: boolean) => {
    // a field being edited (text block, description) is committed when it loses the focus: before the save
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    run(
      () => api.request("saveSession", { saveAs }),
      (r) => r.saved && r.outsideRoot && setNotice(OUTSIDE_ROOT),
    );
  };
  // the latest save(), for the keyboard shortcut (registered once)
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });

  // Ctrl+S: save; Ctrl+Shift+S: save as (capture phase: before the viewers and the text editors)
  useEffect(() => {
    if (!session.available) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      e.stopPropagation();
      saveRef.current(e.shiftKey);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [session.available]);

  if (!session.available) return null;

  const title = session.name ?? (session.dirty ? "Unsaved dashboard" : "New dashboard");
  return (
    <div className="session">
      <div className="session-bar">
        <div className="menu" ref={ref}>
          <button onClick={() => setOpen(!open)}>Session ▾</button>
          {open && (
            <div className="menu-popup left">
              <button onClick={() => run(() => api.request("newSession", {}))}>New</button>
              <button onClick={() => run(() => api.request("openSession", {}), (r) => r !== null && setNotice(openNotice(r)))}>Open...</button>
              <button className="with-key" onClick={() => save(false)}>
                Save <kbd>Ctrl+S</kbd>
              </button>
              <button className="with-key" onClick={() => save(true)}>
                Save as... <kbd>Ctrl+Shift+S</kbd>
              </button>
              <p className="hint">A session keeps the tabs, the charts and texts, the description, and the simulation folders to open. Save it in the data root, next to the simulation folders: the file name is the session name.</p>
            </div>
          )}
        </div>
        <span className="session-name" title={session.file ?? undefined}>
          {title}
          {session.dirty && session.name !== null && <span title="Unsaved changes"> •</span>}
        </span>
      </div>
      {notice !== undefined && (
        <div className={`session-notice ${notice.kind}`} onClick={() => setNotice(undefined)} title="Click to dismiss">
          {notice.lines.map((l, i) => (
            <p key={i}>{l}</p>
          ))}
        </div>
      )}
      <button className="link session-toggle" onClick={() => setShowDescription(!showDescription)} title={showDescription ? "Hide the description" : "Show and edit the description"}>
        {showDescription ? "▾" : "▸"} Description
        {!showDescription && session.description !== "" && <span className="session-preview"> : {session.description.split("\n")[0]}</span>}
      </button>
      {showDescription && (
        <textarea
          // rebuilt when the session or its description changes elsewhere (session opened, new session)
          key={`${session.file ?? ""}|${session.description}`}
          className="session-description"
          rows={4}
          maxLength={MAX_DESCRIPTION}
          placeholder="What this session shows, for you and your colleagues"
          defaultValue={session.description}
          onBlur={(e) => {
            if (e.target.value !== session.description)
              api.request("setSessionDescription", { description: e.target.value }).catch((err: unknown) => onError(err));
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.currentTarget.value = session.description;
              e.currentTarget.blur();
            }
          }}
        />
      )}
    </div>
  );
}
