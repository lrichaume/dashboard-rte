// Saved sessions: menu (New, Open..., Save, Save as...), session name and unsaved-changes mark, and the report
// of the last session opened. File paths are chosen in native dialogs by the backend (desktop application only).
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
  for (const r of report.removedExpressions) lines.push(`Computed column "${r.name}" (tab "${r.tab}") removed: ${r.reason}`);
  return { kind: lines.length > 1 ? "warning" : "info", lines };
}

export function SessionBar({ session, onError }: Props) {
  const [open, setOpen] = useState(false);
  /** "Save as" form: name (default file name) and description. */
  const [form, setForm] = useState<{ name: string; description: string } | undefined>(undefined);
  const [notice, setNotice] = useState<Notice | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false);
        setForm(undefined);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  if (!session.available) return null;

  const run = <T,>(p: () => Promise<T>, then?: (result: T) => void) => {
    setOpen(false);
    setForm(undefined);
    setNotice(undefined);
    setBusy(true);
    p()
      .then((result) => then?.(result))
      .catch(onError)
      .finally(() => setBusy(false));
  };
  const saved = (r: { saved: boolean; outsideRoot: boolean }) => {
    if (r.saved && r.outsideRoot)
      setNotice({
        kind: "warning",
        lines: ["Saved outside the data root: when this session is opened, its folder becomes the data root. Keep session files next to the simulation folders."],
      });
  };
  const saveAs = () => setForm({ name: session.name ?? "", description: session.description });

  const title = session.name ?? (session.dirty ? "Unsaved dashboard" : "New dashboard");
  return (
    <div className="session">
      <div className="session-bar">
        <div className="menu" ref={ref}>
          <button disabled={busy} onClick={() => (open ? (setOpen(false), setForm(undefined)) : setOpen(true))}>
            Session ▾
          </button>
          {open && (
            <div className="menu-popup left">
              {form === undefined ? (
                <>
                  <button onClick={() => run(() => api.request("newSession", {}))}>New</button>
                  <button onClick={() => run(() => api.request("openSession", {}), (r) => r !== null && setNotice(openNotice(r)))}>Open...</button>
                  <button onClick={() => (session.file === null ? saveAs() : run(() => api.request("saveSession", { saveAs: false }), saved))}>Save</button>
                  <button onClick={saveAs}>Save as...</button>
                  <p className="hint">A session keeps the tabs, the charts and texts, and the simulation folders to open. Save it in the data root, next to the simulation folders.</p>
                </>
              ) : (
                <form
                  className="session-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => api.request("saveSession", { saveAs: true, name: form.name, description: form.description }), saved);
                  }}
                >
                  <label>
                    Name
                    <input autoFocus value={form.name} maxLength={100} placeholder="Session" onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </label>
                  <label className="column">
                    Description (optional)
                    <textarea rows={3} value={form.description} maxLength={MAX_DESCRIPTION} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                  </label>
                  <p className="hint">The name is the file name, chosen in the next window.</p>
                  <div className="buttons">
                    <button type="button" onClick={() => setForm(undefined)}>
                      Cancel
                    </button>
                    <button type="submit">Save...</button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
        <span className="session-name" title={[session.file, session.description].filter(Boolean).join("\n") || undefined}>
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
    </div>
  );
}
