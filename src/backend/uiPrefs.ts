// Preferences of the interface (size of the assistant panel), kept by the backend. In Electron the page's origin
// changes at each launch (the backend listens on a free port), so the page's localStorage would start empty each
// time. Stored in a JSON file when one is given (Electron: the app's user data folder), in memory otherwise.
// Not part of the dashboard, of sessions or of the undo history.
import { readFileSync, writeFileSync } from "node:fs";
import type { UiPrefs } from "../shared/api.ts";

/** The known preferences of `raw`, checked (from the network or from the file); anything else is dropped. */
export function parseUiPrefs(raw: unknown): UiPrefs {
  const prefs: UiPrefs = {};
  if (typeof raw !== "object" || raw === null) return prefs;
  const r = raw as Record<string, unknown>;
  if (typeof r.chatWidth === "number" && Number.isFinite(r.chatWidth) && r.chatWidth > 0 && r.chatWidth < 10_000)
    prefs.chatWidth = Math.round(r.chatWidth);
  if (typeof r.chatCollapsed === "boolean") prefs.chatCollapsed = r.chatCollapsed;
  return prefs;
}

export class UiPrefsStore {
  private prefs: UiPrefs = {};
  private readonly file: string | undefined;

  constructor(file: string | undefined) {
    this.file = file;
    if (file === undefined) return;
    try {
      this.prefs = parseUiPrefs(JSON.parse(readFileSync(file, "utf8")));
    } catch {
      // first launch, or an unreadable file: defaults
    }
  }

  get(): UiPrefs {
    return { ...this.prefs };
  }

  set(update: unknown): void {
    this.prefs = { ...this.prefs, ...parseUiPrefs(update) };
    if (this.file === undefined) return;
    try {
      writeFileSync(this.file, JSON.stringify(this.prefs));
    } catch (e) {
      console.error("[backend] saving the interface preferences:", e);
    }
  }
}
