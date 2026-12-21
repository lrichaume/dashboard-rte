// Instructions for the assistant: the profiles of this computer (general instructions and colour codes, one
// profile active) and the instructions of the current session. Edited here as a draft, sent to the backend by
// Save. The assistant reads them at each request and never changes them.
import { useEffect, useState } from "react";
import {
  MAX_COLOR_LABEL,
  MAX_COLORS,
  MAX_PROFILE_NAME,
  MAX_PROFILE_TEXT,
  MAX_PROFILES,
  MAX_SESSION_INSTRUCTIONS,
  parseColor,
  rgbText,
  type InstructionProfile,
  type InstructionsInfo,
} from "../shared/instructions.ts";
import type { SessionInfo } from "../shared/session.ts";
import { api } from "./api.ts";
import { useBackdropClose } from "./backdrop.ts";

/** A colour row being edited: `input` is what the user typed (hexadecimal or rgb), checked by parseColor. */
type ColorRow = { label: string; input: string };
type DraftProfile = { name: string; text: string; colors: ColorRow[] };

const toDraft = (p: InstructionProfile): DraftProfile => ({ name: p.name, text: p.text, colors: p.colors.map((c) => ({ label: c.label, input: c.color })) });

/** The draft as the backend takes it, or the first problem found. */
function toProfile(d: DraftProfile): InstructionProfile | string {
  const colors = [];
  for (const [i, c] of d.colors.entries()) {
    if (c.label.trim() === "" && c.input.trim() === "") continue; // an empty row is dropped
    if (c.label.trim() === "") return `Colour ${i + 1} of profile "${d.name}" has no label.`;
    const color = parseColor(c.input);
    if (color === null) return `The colour of "${c.label}" (profile "${d.name}") is not a colour: use #rrggbb, #rgb or rgb(r, g, b).`;
    colors.push({ label: c.label.trim(), color });
  }
  if (d.name.trim() === "") return "A profile has no name.";
  return { name: d.name.trim(), text: d.text, colors };
}

function uniqueName(base: string, taken: string[]): string {
  const lower = new Set(taken.map((n) => n.toLowerCase()));
  if (!lower.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!lower.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

type Props = { info: InstructionsInfo; session: SessionInfo; onClose: () => void };

export function InstructionsDialog({ info, session, onClose }: Props) {
  const [tab, setTab] = useState<"profile" | "session">("profile");
  const [profiles, setProfiles] = useState<DraftProfile[]>(() => info.profiles.map(toDraft));
  /** Index of the active profile in `profiles`, -1: none. */
  const [active, setActive] = useState(() => info.profiles.findIndex((p) => p.name === info.active));
  const [sessionText, setSessionText] = useState(session.instructions);
  const [error, setError] = useState<string | undefined>(undefined);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const current = active >= 0 ? profiles[active] : undefined;
  const original = { profiles: info.profiles.map(toDraft), active: info.profiles.findIndex((p) => p.name === info.active), session: session.instructions };
  const dirty = JSON.stringify({ profiles, active, session: sessionText }) !== JSON.stringify(original);

  const close = () => {
    if (dirty && !confirmClose) {
      setConfirmClose(true);
      return;
    }
    onClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const edit = (change: Partial<DraftProfile>) => {
    setProfiles(profiles.map((p, i) => (i === active ? { ...p, ...change } : p)));
    setSaved(false);
    setConfirmClose(false);
  };
  const editColor = (index: number, change: Partial<ColorRow>) => current && edit({ colors: current.colors.map((c, i) => (i === index ? { ...c, ...change } : c)) });
  const addProfile = (p: DraftProfile) => {
    setProfiles([...profiles, p]);
    setActive(profiles.length);
    setSaved(false);
    setConfirmDelete(false);
  };
  const names = profiles.map((p) => p.name);

  const save = async () => {
    const checked = [];
    for (const d of profiles) {
      const p = toProfile(d);
      if (typeof p === "string") {
        setError(p);
        return;
      }
      checked.push(p);
    }
    setError(undefined);
    try {
      await api.request("setInstructions", { profiles: checked, active: active >= 0 ? (checked[active]?.name ?? null) : null });
      if (sessionText !== session.instructions) await api.request("setSessionInstructions", { instructions: sessionText });
      setProfiles(checked.map(toDraft));
      setSaved(true);
      setConfirmClose(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const backdrop = useBackdropClose(close);
  return (
    <div className="attachment-view-backdrop" {...backdrop}>
      <div className="instructions-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="attachment-view-header">
          <strong>Instructions for the assistant</strong>
          <div className="instructions-tabs">
            <button className={tab === "profile" ? "selected" : ""} onClick={() => setTab("profile")}>
              Profile{current !== undefined ? `: ${current.name}` : ""}
            </button>
            <button className={tab === "session" ? "selected" : ""} onClick={() => setTab("session")}>
              This session{sessionText.trim() !== "" ? " (in use)" : ""}
            </button>
          </div>
          <button onClick={close}>Close</button>
        </div>

        {tab === "profile" ? (
          <div className="instructions-body">
            <p className="hint">
              General instructions, kept on this computer for all your sessions: what your data means, how you want it shown, your colour codes. The assistant follows the
              active profile at each request; it never changes it.
            </p>
            <div className="instructions-profile-bar">
              <label>
                Active profile{" "}
                <select
                  value={active}
                  onChange={(e) => {
                    setActive(Number(e.target.value));
                    setSaved(false);
                    setConfirmDelete(false);
                  }}
                >
                  {profiles.map((p, i) => (
                    <option key={i} value={i}>
                      {p.name || "(no name)"}
                    </option>
                  ))}
                  <option value={-1}>None (no general instructions)</option>
                </select>
              </label>
              <button
                className="link"
                disabled={profiles.length >= MAX_PROFILES}
                onClick={() => addProfile({ name: uniqueName("New profile", names), text: "", colors: [] })}
              >
                New
              </button>
              <button
                className="link"
                disabled={current === undefined || profiles.length >= MAX_PROFILES}
                onClick={() => current && addProfile({ ...structuredClone(current), name: uniqueName(`${current.name} (copy)`, names) })}
              >
                Duplicate
              </button>
              <button
                className="link"
                disabled={current === undefined}
                title="Replace this profile's instructions and colours with the built-in ones"
                onClick={() => {
                  const d = toDraft(info.defaultProfile);
                  edit({ text: d.text, colors: d.colors });
                }}
              >
                Reset to default
              </button>
              <button
                className="link danger"
                disabled={current === undefined}
                onClick={() => {
                  if (!confirmDelete) return setConfirmDelete(true);
                  setProfiles(profiles.filter((_, i) => i !== active));
                  setActive(profiles.length > 1 ? 0 : -1);
                  setConfirmDelete(false);
                  setSaved(false);
                }}
              >
                {confirmDelete ? "Click again to delete" : "Delete"}
              </button>
            </div>
            {current !== undefined && (
              <>
                <label className="instructions-field">
                  Name
                  <input value={current.name} maxLength={MAX_PROFILE_NAME} onChange={(e) => edit({ name: e.target.value })} />
                </label>
                <label className="instructions-field grow">
                  General instructions
                  <textarea
                    value={current.text}
                    maxLength={MAX_PROFILE_TEXT}
                    placeholder="e.g. what the columns mean, how to treat scenarios, the units, how places are named..."
                    onChange={(e) => edit({ text: e.target.value })}
                  />
                </label>
                <div className="instructions-colors">
                  <div className="instructions-colors-title">
                    Colour codes <span className="hint">({current.colors.length}) the assistant gives these colours to the matching series when it can</span>
                  </div>
                  <div className="instructions-colors-list">
                    {current.colors.map((c, i) => {
                      const color = parseColor(c.input);
                      return (
                        <div className="instructions-color" key={i}>
                          <input
                            className="label"
                            value={c.label}
                            maxLength={MAX_COLOR_LABEL}
                            placeholder="What is shown (e.g. Nuclear)"
                            onChange={(e) => editColor(i, { label: e.target.value })}
                          />
                          <input type="color" value={color ?? "#000000"} title="Pick a colour" onChange={(e) => editColor(i, { input: e.target.value })} />
                          <input
                            className={color === null ? "code invalid" : "code"}
                            value={c.input}
                            placeholder="#rrggbb or rgb(r, g, b)"
                            title={color === null ? "Not a colour: #rrggbb, #rgb or rgb(r, g, b)" : `${color} = ${rgbText(color)}`}
                            onChange={(e) => editColor(i, { input: e.target.value })}
                            onBlur={() => color !== null && color !== c.input && editColor(i, { input: color })}
                          />
                          <button className="icon" title="Remove this colour" onClick={() => edit({ colors: current.colors.filter((_, j) => j !== i) })}>
                            ×
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    className="link"
                    disabled={current.colors.length >= MAX_COLORS}
                    onClick={() => edit({ colors: [...current.colors, { label: "", input: "#888888" }] })}
                  >
                    + Add a colour
                  </button>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="instructions-body">
            <p className="hint">
              Instructions for this dashboard only, saved in the session file (Session, Save) and read by whoever opens it. They come first when they differ from the
              profile&apos;s.
            </p>
            <label className="instructions-field grow">
              Session instructions
              <textarea
                value={sessionText}
                maxLength={MAX_SESSION_INSTRUCTIONS}
                placeholder="e.g. compare Simu 1 (reference) with Simu 2; show France and its neighbours only..."
                onChange={(e) => {
                  setSessionText(e.target.value);
                  setSaved(false);
                  setConfirmClose(false);
                }}
              />
            </label>
          </div>
        )}

        {error !== undefined && (
          <div className="error" onClick={() => setError(undefined)} title="Click to dismiss">
            {error}
          </div>
        )}
        <div className="instructions-footer">
          {confirmClose && <span className="hint warning">Unsaved changes: Save them, or Close again to drop them.</span>}
          {saved && !dirty && <span className="hint">Saved. The assistant uses them from your next message.</span>}
          <button className="primary" disabled={!dirty} onClick={() => void save()}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
