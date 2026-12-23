// Saved sessions: the dashboard (tabs and blocks) and the simulation folders it uses, in a JSON file that users
// share with the data folders. No local path is stored: folders are named relative to the data root, which is
// the folder of the session file when it is opened.
// A session file may come from someone else: parseSessionFile checks it entirely (shape, limits) and rebuilds
// the state from the checked values only, with new identifiers. The backend then checks the SQL expressions.
import { ActionError, viewerConfig } from "./actions.ts";
import { DerivedError, MAX_DERIVED, parseDerivedTable, type DerivedTable } from "./derived.ts";
import { parseSessionInstructions } from "./instructions.ts";
import { parseSeriesColors, SeriesColorsError } from "./seriesColors.ts";
import { initialState, isTextRow, LAYOUT, MAX_TEXT, STATE_VERSION, type AppState, type Block, type Row, type Tab } from "./state.ts";

export const SESSION_FORMAT = "dashboard-rte-session";
export const SESSION_VERSION = 1;
export const SESSION_EXTENSION = "rtedash";
/** Largest session file read, in bytes. */
export const MAX_SESSION_BYTES = 5_000_000;
export const MAX_DESCRIPTION = 2_000;
const MAX_NAME = 100;
const MAX_TABS = 100;
const MAX_ROWS = 200;
const MAX_FOLDERS = 50;
const MAX_TITLE = 100;
const MAX_TABLE = 300;

export type SessionFile = {
  format: typeof SESSION_FORMAT;
  version: typeof SESSION_VERSION;
  name: string;
  description: string;
  /** Instructions for the assistant in this session (absent before 0.5.0: none). */
  instructions?: string;
  /** ISO date. */
  savedAt: string;
  appVersion: string;
  /** Simulation folders opened when the session was saved (subfolders of the data root), in opening order. */
  folders: string[];
  /** `derived`: absent before 0.5.0 (none). */
  state: Pick<AppState, "tabs" | "activeTabId"> & { derived?: DerivedTable[] };
};

/** A checked session, ready to be applied. */
export type LoadedSession = { name: string; description: string; instructions: string; savedAt: string | undefined; folders: string[]; state: AppState };

/** Current session, as shown to the UI. */
export type SessionInfo = {
  /** Null: never saved and not opened from a file. */
  name: string | null;
  description: string;
  /** Instructions for the assistant in this session. */
  instructions: string;
  /** File name of the session (no folder), null if none. */
  file: string | null;
  /** The dashboard has changed since it was saved or opened (or it is not empty and was never saved). */
  dirty: boolean;
  /** Sessions can be saved and opened here (Electron: native file dialogs). */
  available: boolean;
};

/** What happened when a session was opened. */
export type OpenSessionReport = {
  name: string;
  /** The session has instructions for the assistant (they may come from someone else: the UI shows them). */
  hasInstructions: boolean;
  /** Folders of the session not found in the data root (their charts show "Unknown table"). */
  missingFolders: string[];
  /** Computed columns removed because they did not pass the checks. */
  removedExpressions: { tab: string; name: string; reason: string }[];
};

export class SessionError extends Error {}

/** Folder name of a session: a direct subfolder of the root (same rules as SourceRegistry.openFolder). */
export function isFolderName(name: unknown): name is string {
  return typeof name === "string" && name.length > 0 && name.length <= 255 && name !== "." && name !== ".." && !/[\\/:]/.test(name);
}

/** File contents of the current session. */
export function serializeSession(meta: { name: string; description: string; instructions: string; appVersion: string }, folders: string[], state: AppState): string {
  const file: SessionFile = {
    format: SESSION_FORMAT,
    version: SESSION_VERSION,
    name: meta.name,
    description: meta.description,
    ...(meta.instructions === "" ? {} : { instructions: meta.instructions }),
    savedAt: new Date().toISOString(),
    appVersion: meta.appVersion,
    folders,
    state: { tabs: state.tabs, activeTabId: state.activeTabId, ...(state.derived.length === 0 ? {} : { derived: state.derived }) },
  };
  return JSON.stringify(file, null, 2) + "\n";
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function fail(where: string, why: string): never {
  throw new SessionError(`${where}: ${why}`);
}

function str(v: unknown, where: string, max: number, allowEmpty = false): string {
  if (typeof v !== "string" || v.length > max || (!allowEmpty && v.trim() === "")) fail(where, `must be a ${allowEmpty ? "" : "non-empty "}text of at most ${max} characters`);
  return v;
}

function num(v: unknown, where: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) fail(where, `must be a number between ${min} and ${max}`);
  return Math.round(v * 10) / 10;
}

function block(v: unknown, where: string, newId: () => string): Block {
  if (!isObject(v)) fail(where, "must be an object");
  if (v.kind === "chart") {
    let config;
    try {
      config = viewerConfig(v.config);
    } catch (e) {
      fail(where, e instanceof ActionError ? e.message : "invalid chart configuration");
    }
    let seriesColors;
    try {
      seriesColors = v.seriesColors === undefined ? undefined : parseSeriesColors(v.seriesColors, `${where}.seriesColors`);
    } catch (e) {
      fail(where, e instanceof SeriesColorsError ? e.message : "invalid series colours");
    }
    return { id: newId(), kind: "chart", table: str(v.table, `${where}.table`, MAX_TABLE), config, revision: 0, ...(seriesColors === undefined ? {} : { seriesColors }) };
  }
  if (v.kind === "text") return { id: newId(), kind: "text", text: str(v.text, `${where}.text`, MAX_TEXT, true) };
  fail(`${where}.kind`, `must be "chart" or "text"`);
}

function row(v: unknown, where: string, newId: () => string): Row {
  if (!isObject(v)) fail(where, "must be an object");
  if (!Array.isArray(v.blocks) || v.blocks.length < 1 || v.blocks.length > 2) fail(`${where}.blocks`, "must hold one or two blocks");
  const blocks = v.blocks.map((b, i) => block(b, `${where}.blocks[${i}]`, newId));
  const out: Row = { id: newId(), height: null, blocks, width: null, split: 50 };
  const text = isTextRow(out);
  if (v.height === null) {
    if (!text) fail(`${where}.height`, "must be a number for a row with a chart");
  } else out.height = Math.round(num(v.height, `${where}.height`, text ? LAYOUT.minTextHeight : LAYOUT.minHeight, LAYOUT.maxHeight));
  if (v.width !== null && v.width !== undefined) out.width = num(v.width, `${where}.width`, LAYOUT.minWidth, 100);
  if (v.split !== undefined) out.split = num(v.split, `${where}.split`, LAYOUT.minSplit, LAYOUT.maxSplit);
  return out;
}

/**
 * Checks the text of a session file (untrusted) and rebuilds its state with new identifiers (a session opened
 * twice must not reuse the identifiers of the open one: the UI would not rebuild its viewers).
 * Throws a SessionError with a readable message.
 */
export function parseSessionFile(text: string, newId: () => string): LoadedSession {
  if (text.length > MAX_SESSION_BYTES) fail("session file", "too large");
  let raw: unknown;
  try {
    raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    fail("session file", "not valid JSON");
  }
  if (!isObject(raw) || raw.format !== SESSION_FORMAT) fail("session file", "not a Dashboard RTE session");
  if (raw.version !== SESSION_VERSION) fail("session file", `version ${String(raw.version)} is not supported (this application reads version ${SESSION_VERSION})`);
  const name = str(raw.name, "name", MAX_NAME);
  const description = raw.description === undefined ? "" : str(raw.description, "description", MAX_DESCRIPTION, true);
  let instructions: string;
  try {
    instructions = parseSessionInstructions(raw.instructions);
  } catch (e) {
    fail("instructions", e instanceof Error ? e.message : "invalid");
  }
  const savedAt = typeof raw.savedAt === "string" && raw.savedAt.length <= 40 ? raw.savedAt : undefined;

  if (!Array.isArray(raw.folders) || raw.folders.length > MAX_FOLDERS) fail("folders", `must be a list of at most ${MAX_FOLDERS} folder names`);
  const folders: string[] = [];
  for (const f of raw.folders) {
    if (!isFolderName(f)) fail("folders", `invalid folder name ${JSON.stringify(f)}`);
    if (!folders.includes(f)) folders.push(f);
  }

  const st = raw.state;
  if (!isObject(st) || !Array.isArray(st.tabs) || st.tabs.length > MAX_TABS) fail("state.tabs", `must be a list of at most ${MAX_TABS} tabs`);
  let activeTabId: string | null = null;
  const tabs: Tab[] = st.tabs.map((t, i) => {
    const where = `state.tabs[${i}]`;
    if (!isObject(t)) fail(where, "must be an object");
    if (!Array.isArray(t.rows) || t.rows.length > MAX_ROWS) fail(`${where}.rows`, `must be a list of at most ${MAX_ROWS} rows`);
    const tab: Tab = { id: newId(), title: str(t.title, `${where}.title`, MAX_TITLE).trim(), rows: t.rows.map((r, j) => row(r, `${where}.rows[${j}]`, newId)) };
    if (t.id !== undefined && t.id === st.activeTabId) activeTabId = tab.id;
    return tab;
  });
  const derived: DerivedTable[] = [];
  if (st.derived !== undefined) {
    if (!Array.isArray(st.derived) || st.derived.length > MAX_DERIVED) fail("state.derived", `must be a list of at most ${MAX_DERIVED} derived tables`);
    for (const [i, raw] of st.derived.entries()) {
      let d;
      try {
        d = parseDerivedTable(raw);
      } catch (e) {
        fail(`state.derived[${i}]`, e instanceof DerivedError ? e.message : "invalid");
      }
      if (derived.some((x) => x.id === d.id || x.name.toLowerCase() === d.name.toLowerCase())) fail(`state.derived[${i}]`, "duplicate derived table");
      derived.push(d);
    }
  }
  return { name, description, instructions, savedAt, folders, state: { ...initialState(), version: STATE_VERSION, tabs, activeTabId: activeTabId ?? tabs[0]?.id ?? null, derived } };
}
