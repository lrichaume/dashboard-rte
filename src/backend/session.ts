// Saved sessions (see shared/session.ts): save the dashboard and its opened folders to a file, open one.
// Paths only come from native dialogs (Electron), never from the UI or the LLM. Opening a session makes the
// folder of its file the data root, then reopens the session's folders by name.
import { randomUUID } from "node:crypto";
import { readFile, realpath, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { derivedTableName, type DerivedTable } from "../shared/derived.ts";
import { parseSessionInstructions } from "../shared/instructions.ts";
import type { OpenSessionReport, SessionInfo } from "../shared/session.ts";
import { MAX_DESCRIPTION, MAX_SESSION_BYTES, parseSessionFile, SESSION_EXTENSION, SessionError, serializeSession } from "../shared/session.ts";
import { initialState, type AppState, type Block, type Tab, type ViewerConfig } from "../shared/state.ts";
import type { AppStateStore } from "./appState.ts";
import { checkSessionExpressions } from "./assistant/expressions.ts";
import type { SourceRegistry } from "./sources.ts";

/** Native dialogs (Electron). */
export type SessionDialogs = {
  /** Where to save; undefined = cancelled. */
  saveFile: (defaultPath: string) => Promise<string | undefined>;
  /** Session file to open; undefined = cancelled. */
  openFile: (defaultDir: string) => Promise<string | undefined>;
  /** The dashboard has unsaved changes: true = discard them and go on. */
  confirmDiscard: (next: "open" | "new") => Promise<boolean>;
};

export type SessionHost = {
  state: AppStateStore;
  sources: () => SourceRegistry;
  /** New data root (new DuckDB instance, no folder open); throws if it cannot be opened (the current one stays). */
  switchRoot: (root: string) => Promise<void>;
  openFolder: (name: string) => Promise<unknown>;
  /** Called after a session is opened or a new one started (the conversation refers to blocks that no longer exist). */
  resetAssistant: () => void;
  onChange: (info: SessionInfo) => void;
  dialogs: SessionDialogs | undefined;
  appVersion: string;
};

const newId = () => randomUUID().slice(0, 8);
const EXT = `.${SESSION_EXTENSION}`;

/** What "unsaved changes" compares: the tabs and derived tables, without the revisions (a viewer rebuild is not a change). */
function snapshot(tabs: Tab[], derived: DerivedTable[]): string {
  return JSON.stringify([tabs, derived], (key, value: unknown) => (key === "revision" ? undefined : value));
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Default file name from a session name: no character Windows refuses in a file name. */
function fileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are not allowed in file names
  const base = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").trim().slice(0, 100);
  return (base === "" ? "Session" : base) + EXT;
}

/** Names referring to removed expressions are taken out of the rest of the configuration. */
function withoutColumns(config: ViewerConfig, names: Set<string>): ViewerConfig {
  const keep = (v: unknown) => !(typeof v === "string" && names.has(v));
  const out: ViewerConfig = { ...config };
  for (const key of ["columns", "group_by", "split_by"]) if (Array.isArray(out[key])) out[key] = (out[key] as unknown[]).filter(keep);
  for (const key of ["filter", "sort"]) if (Array.isArray(out[key])) out[key] = (out[key] as unknown[]).filter((f) => !Array.isArray(f) || keep(f[0]));
  for (const key of ["aggregates", "columns_config"]) {
    const v = out[key];
    if (typeof v === "object" && v !== null && !Array.isArray(v)) out[key] = Object.fromEntries(Object.entries(v).filter(([k]) => keep(k)));
  }
  return out;
}

export class SessionManager {
  private name: string | null = null;
  private description = "";
  private instructions = "";
  /** Full path of the session file (never sent to the UI). */
  private file: string | null = null;
  /** Tabs as saved or opened (reference of the unsaved-changes check), and the description saved with them. */
  private savedTabs: Tab[] = [];
  private savedDerived: DerivedTable[] = [];
  private savedDescription = "";
  private savedInstructions = "";
  private lastSent = "";
  private busy = false;
  private readonly host: SessionHost;

  constructor(host: SessionHost) {
    this.host = host;
  }

  dirty(): boolean {
    return this.description !== this.savedDescription || this.instructions !== this.savedInstructions || snapshot(this.host.state.get().tabs, this.host.state.get().derived) !== snapshot(this.savedTabs, this.savedDerived);
  }

  private markSaved(state: AppState) {
    this.savedTabs = structuredClone(state.tabs);
    this.savedDerived = state.derived;
    this.savedDescription = this.description;
    this.savedInstructions = this.instructions;
  }

  /**
   * A viewer reports its normalization of a stored config (defaults filled in after a restore): when the saved
   * reference still has the config the chart had, it takes the normalized one too, so that it does not count as
   * a change. Returns a function that undoes it (if the action is then refused).
   */
  rebase(blockId: string, before: ViewerConfig, after: ViewerConfig): () => void {
    for (const tab of this.savedTabs)
      for (const row of tab.rows)
        for (const block of row.blocks)
          if (block.id === blockId && block.kind === "chart" && sameJson(block.config, before)) {
            block.config = structuredClone(after);
            return () => (block.config = before);
          }
    return () => undefined;
  }

  /** The description is part of the session: changing it is an unsaved change. */
  setDescription(description: unknown) {
    if (typeof description !== "string" || description.length > MAX_DESCRIPTION) throw new Error(`the description must be a text of at most ${MAX_DESCRIPTION} characters`);
    this.description = description;
    this.stateChanged();
  }

  /** Instructions for the assistant in this session: part of the session, like the description. */
  setInstructions(instructions: unknown) {
    this.instructions = parseSessionInstructions(instructions);
    this.stateChanged();
  }

  /** Read by the assistant at each request. */
  currentInstructions(): string {
    return this.instructions;
  }

  info(): SessionInfo {
    return {
      name: this.name,
      description: this.description,
      instructions: this.instructions,
      file: this.file === null ? null : path.basename(this.file),
      dirty: this.dirty(),
      available: this.host.dialogs !== undefined,
    };
  }

  /** After every state change: tells the UI when the session info changes (e.g. it becomes unsaved). */
  stateChanged() {
    const info = this.info();
    const text = JSON.stringify(info);
    if (text === this.lastSent) return;
    this.lastSent = text;
    this.host.onChange(info);
  }

  private dialogs(): SessionDialogs {
    if (this.host.dialogs === undefined) throw new Error("sessions can only be saved and opened in the desktop application");
    return this.host.dialogs;
  }

  /** One session operation at a time (each one may wait on a dialog). */
  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Error("another session operation is in progress");
    this.busy = true;
    try {
      return await fn();
    } finally {
      this.busy = false;
    }
  }

  /**
   * Saves the session: to its file, or (`saveAs`, or never saved) to a file chosen in a dialog that opens in the
   * data root. The session name is the file name. Returns saved: false if cancelled, and whether the file is
   * outside the data root (opening it would then use another folder as data root).
   */
  save(params: { saveAs: boolean }): Promise<{ saved: boolean; outsideRoot: boolean }> {
    return this.exclusive(async () => {
      const dialogs = this.dialogs();
      const description = this.description;
      const instructions = this.instructions;
      const sources = this.host.sources();
      let file = this.file;
      if (params.saveAs || file === null) {
        const name = this.name ?? "Session";
        const picked = await dialogs.saveFile(path.join(file === null ? sources.root : path.dirname(file), fileName(name)));
        if (picked === undefined) return { saved: false, outsideRoot: false };
        file = picked.toLowerCase().endsWith(EXT) ? picked : picked + EXT;
      }
      const name = path.basename(file, path.extname(file));
      const state = this.host.state.get();
      const text = serializeSession({ name, description, instructions, appVersion: this.host.appVersion }, sources.get().folders.map((f) => f.name), state);
      // a temporary file then a rename: an interrupted save does not leave a truncated session
      const tmp = `${file}.${newId()}.tmp`;
      await writeFile(tmp, text, "utf8");
      await rename(tmp, file);
      this.file = file;
      this.name = name;
      this.markSaved(state);
      this.stateChanged();
      const dir = await realpath(path.dirname(file));
      return { saved: true, outsideRoot: dir.toLowerCase() !== sources.root.toLowerCase() };
    });
  }

  /**
   * Opens a session file chosen in a dialog. Checked entirely before anything changes; then its folder becomes
   * the data root, the session's folders are opened by name, and the expressions of its charts are checked.
   * Null if cancelled.
   */
  open(): Promise<OpenSessionReport | null> {
    return this.exclusive(async () => {
      const dialogs = this.dialogs();
      if (this.dirty() && !(await dialogs.confirmDiscard("open"))) return null;
      const file = await dialogs.openFile(this.file === null ? this.host.sources().root : path.dirname(this.file));
      if (file === undefined) return null;

      let loaded;
      try {
        if ((await stat(file)).size > MAX_SESSION_BYTES) throw new SessionError("the file is too large to be a session");
        loaded = parseSessionFile(await readFile(file, "utf8"), newId);
      } catch (e) {
        const why = e instanceof SessionError ? e.message : e instanceof Error && "code" in e ? `cannot read the file (${String(e.code)})` : String(e);
        throw new Error(`Cannot open ${path.basename(file)}: ${why}`, { cause: e });
      }

      await this.host.switchRoot(path.dirname(file));
      const missingFolders: string[] = [];
      for (const folder of loaded.folders) {
        try {
          await this.host.openFolder(folder);
        } catch {
          missingFolders.push(folder);
        }
      }

      const removedExpressions: OpenSessionReport["removedExpressions"] = [];
      const sources = this.host.sources();
      const tables = sources.tables();
      const parse = (sql: string) => sources.parseSql(sql);
      const checkBlock = async (block: Block, tab: string): Promise<Block> => {
        if (block.kind !== "chart" || block.config.expressions === undefined) return block;
        // a derived table is not computed yet: only the form of its charts' expressions is checked
        const columns = tables.has(block.table) && !loaded.state.derived.some((d) => derivedTableName(d.id) === block.table) ? (await sources.schema(block.table)).map((c) => c.name) : undefined;
        const { expressions, removed } = await checkSessionExpressions(block.config.expressions, columns, parse);
        for (const r of removed) removedExpressions.push({ tab, ...r });
        const config = { ...block.config, expressions };
        return { ...block, config: removed.length === 0 ? config : withoutColumns(config, new Set(removed.map((r) => r.name))) };
      };
      const tabs = [];
      for (const tab of loaded.state.tabs) {
        const rows = [];
        for (const row of tab.rows) rows.push({ ...row, blocks: await Promise.all(row.blocks.map((b) => checkBlock(b, tab.title))) });
        tabs.push({ ...tab, rows });
      }
      const state = { ...loaded.state, tabs };

      this.host.resetAssistant();
      this.host.state.replace(state);
      this.file = file;
      this.name = path.basename(file, path.extname(file));
      this.description = loaded.description;
      this.instructions = loaded.instructions;
      this.markSaved(state);
      this.stateChanged();
      return { name: this.name, hasInstructions: loaded.instructions.trim() !== "", missingFolders, removedExpressions };
    });
  }

  /** Empty dashboard (the data root and the opened folders stay). False if cancelled. */
  startNew(): Promise<boolean> {
    return this.exclusive(async () => {
      if (this.dirty() && !(await this.dialogs().confirmDiscard("new"))) return false;
      this.host.resetAssistant();
      this.host.state.replace(initialState());
      this.file = null;
      this.name = null;
      this.description = "";
      this.instructions = "";
      this.markSaved(initialState());
      this.stateChanged();
      return true;
    });
  }
}
