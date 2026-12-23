// Holder of the application state (in memory; saved to a file by session.ts). Every change goes through
// dispatch(), for the UI (/api) and for the assistant's tools.
// It also keeps:
// - the undo / redo history: whole states (actions build new states and share what they do not change, so a
//   step costs little). select_tab and a viewer's normalization of its config ("baseline") are not steps;
//   successive changes of one viewer, and all the changes of one assistant run, make one step each;
// - the assistant's preview: the state before the assistant's first change ("base"), kept until the user
//   validates (the changes stay) or rejects them (back to the base, in one undo step that reopens the preview).
import { randomUUID } from "node:crypto";
import { applyAction, parseAction, type Action, type ActionOutput } from "../shared/actions.ts";
import type { HistoryInfo, PreviewInfo } from "../shared/api.ts";
import { initialState, type AppState, type Block, type ChartBlock, type Tab, type ViewerConfig } from "../shared/state.ts";

const newId = () => randomUUID().slice(0, 8);

/** Undo steps kept. */
const MAX_HISTORY = 100;
/** Changes of one viewer closer than this make one undo step (the user is adjusting the chart). */
const VIEWER_MERGE_MS = 1500;

/**
 * Who makes a change: the user (UI) or the assistant (one run: its id and the user's message). `group` (viewer
 * changes): one visit of the viewer's configuration panel, which makes one undo step however long it lasts.
 */
export type ChangeSource = { kind: "ui"; group?: string } | { kind: "assistant"; run: number; prompt: string };

/**
 * One undo (redo) step: the state to go back (forward) to, and what the step did. `preview` (rejecting the
 * assistant's changes, and undoing that): the preview's base once there (null: no preview).
 */
type Step = { state: AppState; label: string; preview?: AppState | null };

const LABELS: Record<Action["type"], string> = {
  create_tab: "new tab",
  rename_tab: "rename tab",
  remove_tab: "remove tab",
  select_tab: "select tab",
  add_chart: "add chart",
  update_chart: "change chart",
  add_text: "add text",
  update_text: "edit text",
  remove_block: "remove block",
  resize_row: "resize",
  move_block: "move block",
  set_series_colors: "series colours",
  add_derived: "new derived table",
  update_derived: "change derived table",
  remove_derived: "remove derived table",
};

function shortPrompt(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 40 ? `${line.slice(0, 40)}...` : line;
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function allBlocks(state: AppState): Map<string, Block> {
  return new Map(state.tabs.flatMap((t) => t.rows.flatMap((r) => r.blocks.map((b) => [b.id, b] as const))));
}

/** What the user sees of a block (its revision only drives the viewer's rebuild). */
function blockContent(b: Block): string {
  return b.kind === "chart" ? JSON.stringify([b.table, b.config, b.seriesColors ?? null]) : JSON.stringify(b.text);
}

/** A tab as the user sees it: title, layout and blocks, without the revisions. */
function tabContent(t: Tab): string {
  return JSON.stringify(t, (key, value: unknown) => (key === "revision" ? undefined : value));
}

/** Replaces the config of the chart `blockId` in `state` when it is `before` (the same state if not). */
function rebaseChart(state: AppState, blockId: string, before: ViewerConfig, after: ViewerConfig): AppState {
  let changed = false;
  const tabs = state.tabs.map((t) => {
    const rows = t.rows.map((r) => {
      const blocks = r.blocks.map((b) => {
        if (b.id !== blockId || b.kind !== "chart" || !sameJson(b.config, before)) return b;
        changed = true;
        return { ...b, config: after };
      });
      return blocks.some((b, i) => b !== r.blocks[i]) ? { ...r, blocks } : r;
    });
    return rows.some((r, i) => r !== t.rows[i]) ? { ...t, rows } : t;
  });
  return changed ? { ...state, tabs } : state;
}

/**
 * `target` made the current state, as seen from `current`: a chart whose table or config changes gets a new
 * revision, higher than both, so that its viewer is rebuilt (restore()) and a pending change of the old viewer
 * is refused as outdated; an unchanged chart keeps its current revision (no rebuild).
 */
function withRevisions(current: AppState, target: AppState): AppState {
  const now = allBlocks(current);
  const fix = (b: Block): Block => {
    const cur = now.get(b.id);
    if (b.kind !== "chart" || cur?.kind !== "chart") return b;
    const revision = blockContent(cur) === blockContent(b) ? cur.revision : Math.max(cur.revision, b.revision) + 1;
    return revision === b.revision ? b : ({ ...b, revision } satisfies ChartBlock);
  };
  return { ...target, tabs: target.tabs.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, blocks: r.blocks.map(fix) })) })) };
}

/** What changed between the preview's base and the current state. */
function previewInfo(base: AppState, current: AppState): PreviewInfo {
  const before = allBlocks(base);
  const after = allBlocks(current);
  const addedBlocks: string[] = [];
  const changedBlocks: string[] = [];
  for (const [id, b] of after) {
    const old = before.get(id);
    if (old === undefined) addedBlocks.push(id);
    else if (blockContent(old) !== blockContent(b)) changedBlocks.push(id);
  }
  const baseTabs = new Map(base.tabs.map((t) => [t.id, t]));
  const addedTabs: string[] = [];
  const changedTabs: string[] = [];
  for (const t of current.tabs) {
    const old = baseTabs.get(t.id);
    if (old === undefined) addedTabs.push(t.id);
    else if (tabContent(old) !== tabContent(t)) changedTabs.push(t.id);
  }
  const ids = new Set(current.tabs.map((t) => t.id));
  const baseDerived = new Map(base.derived.map((d) => [d.id, d]));
  const changedDerived = current.derived.filter((d) => baseDerived.get(d.id) !== d).length;
  const removedDerived = base.derived.filter((d) => !current.derived.some((x) => x.id === d.id)).length;
  return {
    addedTabs,
    changedTabs,
    removedTabs: base.tabs.filter((t) => !ids.has(t.id)).length,
    addedBlocks,
    changedBlocks,
    removedBlocks: [...before.keys()].filter((id) => !after.has(id)).length,
    derivedTables: changedDerived + removedDerived,
  };
}

export class AppStateStore {
  private state: AppState;
  private undoSteps: Step[] = [];
  private redoSteps: Step[] = [];
  /** Merges the next change into the last undo step when it has the same key (same viewer soon after, same run). */
  private lastKey: string | undefined;
  private lastAt = 0;
  /** The assistant's preview: the state before its first change, until validated or rejected. */
  private base: AppState | undefined;
  /** Changes not made by the assistant (UI, undo, redo, reject, session): it is told about them. */
  private outside = 0;
  private readonly tables: () => ReadonlySet<string>;
  private readonly onChange: (state: AppState) => void;

  /** `tables`: Perspective tables that currently exist; `onChange`: called after every change. */
  constructor(tables: () => ReadonlySet<string>, onChange: (state: AppState) => void) {
    this.tables = tables;
    this.onChange = onChange;
    // no tab at startup: a click on a table creates one (and the assistant creates its own)
    this.state = initialState();
  }

  get(): AppState {
    return this.state;
  }

  /** Number of changes not made by the assistant so far (it compares two values to know if it must look again). */
  outsideChanges(): number {
    return this.outside;
  }

  /** Replaces the whole state (session opened, new session): already checked by the caller. History and preview are cleared. */
  replace(state: AppState) {
    this.state = state;
    this.undoSteps = [];
    this.redoSteps = [];
    this.lastKey = undefined;
    this.base = undefined;
    this.outside++;
    this.onChange(this.state);
  }

  /**
   * Checks and applies an untrusted action. Throws an Error with a readable message if it is refused.
   * `source`: the UI by default.
   */
  dispatch(raw: unknown, source: ChangeSource = { kind: "ui" }): ActionOutput {
    const action = parseAction(raw);
    const result = applyAction(this.state, action, { tables: this.tables(), newId });
    if (!result.ok) throw new Error(result.error);
    const before = this.state;
    const after = result.state;
    if (action.type === "update_chart" && action.baseline === true) {
      // the viewer's normalization of the config it was given: the history and the preview's base take it too,
      // so that going back to them does not rebuild the viewer for nothing
      const block = allBlocks(before).get(action.blockId);
      if (block?.kind === "chart") {
        // the same state gives the same object: the preview's base is found in the history by identity
        const done = new Map<AppState, AppState>();
        const rebase = (s: AppState) => {
          let r = done.get(s);
          if (r === undefined) done.set(s, (r = rebaseChart(s, block.id, block.config, action.config)));
          return r;
        };
        const rebaseStep = (s: Step): Step => ({ ...s, state: rebase(s.state), ...(s.preview ? { preview: rebase(s.preview) } : {}) });
        this.undoSteps = this.undoSteps.map(rebaseStep);
        this.redoSteps = this.redoSteps.map(rebaseStep);
        if (this.base !== undefined) this.base = rebase(this.base);
      }
    } else if (action.type !== "select_tab") {
      this.record(before, action, source);
    }
    this.state = after;
    this.onChange(this.state);
    return result.output;
  }

  /** A new undo step for the change from `before` (or merged into the last one). */
  private record(before: AppState, action: Action, source: ChangeSource) {
    const now = Date.now();
    let key: string | undefined;
    let label: string;
    if (source.kind === "assistant") {
      key = `run:${source.run}`;
      label = `assistant: ${shortPrompt(source.prompt)}`;
      // the assistant's first change opens the preview
      this.base ??= before;
    } else {
      this.outside++;
      // a colour change made in a viewer (series colours turned off) goes with that viewer's change
      const viewer = (action.type === "update_chart" && action.origin === "ui" && action.table === undefined) || action.type === "set_series_colors";
      key = viewer ? `viewer:${action.blockId}${source.group === undefined ? "" : `:${source.group}`}` : undefined;
      label = LABELS[action.type];
    }
    // a run, or a visit of a viewer's panel: one step, however long; other viewer changes: merged when close in time
    const grouped = source.kind === "assistant" || source.group !== undefined;
    const mergeable = key !== undefined && key === this.lastKey && (grouped || now - this.lastAt < VIEWER_MERGE_MS);
    if (!mergeable) {
      this.undoSteps.push({ state: before, label });
      if (this.undoSteps.length > MAX_HISTORY) this.undoSteps.shift();
    }
    this.redoSteps = [];
    this.lastKey = key;
    this.lastAt = now;
  }

  /**
   * Goes back one step (or forward with `redo`). Throws if there is none. Returns true if that step was the rejection
   * of the assistant's changes (undone: they are back, in a preview again; redone: rejected again).
   */
  undo(redo = false): boolean {
    const from = redo ? this.redoSteps : this.undoSteps;
    const to = redo ? this.undoSteps : this.redoSteps;
    const step = from.pop();
    if (step === undefined) throw new Error(redo ? "nothing to redo" : "nothing to undo");
    to.push({ state: this.state, label: step.label, ...(step.preview === undefined ? {} : { preview: this.base ?? null }) });
    // a rejection undone (redone) reopens (closes) the preview; back to the preview's base, the preview is over
    if (step.preview !== undefined) this.base = step.preview ?? undefined;
    else if (step.state === this.base) this.base = undefined;
    this.state = withRevisions(this.state, step.state);
    this.lastKey = undefined;
    this.outside++;
    this.onChange(this.state);
    return step.preview !== undefined;
  }

  /** The assistant's changes are kept: the preview ends (they stay in the undo history). */
  validatePreview() {
    if (this.base === undefined) throw new Error("no assistant changes to validate");
    this.base = undefined;
    this.lastKey = undefined;
    this.onChange(this.state);
  }

  /**
   * Back to the state before the assistant's changes, including the user's own changes made since. One undo step:
   * undoing it brings everything back at once and reopens the preview.
   */
  rejectPreview() {
    const base = this.base;
    if (base === undefined) throw new Error("no assistant changes to reject");
    this.undoSteps.push({ state: this.state, label: "reject assistant changes", preview: base });
    if (this.undoSteps.length > MAX_HISTORY) this.undoSteps.shift();
    this.redoSteps = [];
    this.base = undefined;
    this.state = withRevisions(this.state, base);
    this.lastKey = undefined;
    this.outside++;
    this.onChange(this.state);
  }

  history(): HistoryInfo {
    const undo = this.undoSteps.at(-1);
    const redo = this.redoSteps.at(-1);
    return {
      ...(undo === undefined ? {} : { undo: undo.label }),
      ...(redo === undefined ? {} : { redo: redo.label }),
      preview: this.base === undefined ? null : previewInfo(this.base, this.state),
    };
  }
}
