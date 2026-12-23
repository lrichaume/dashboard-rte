// Application state: one serializable JSON object, owned by the backend, changed only by actions
// (actions.ts). The UI displays it; the assistant (J3) changes it with the same actions.

import type { DerivedTable } from "./derived.ts";
import type { SeriesColors } from "./seriesColors.ts";

export const STATE_VERSION = 1;

/**
 * Configuration of a <perspective-viewer>: the object returned by `viewer.save()`, without its `table`
 * key (the table is held by the block). Kept opaque here: it is checked by Perspective itself.
 */
export type ViewerConfig = Record<string, unknown>;

export type ChartBlock = {
  id: string;
  kind: "chart";
  /** Perspective table name (`memory.<view>`), see Sources. */
  table: string;
  config: ViewerConfig;
  /**
   * Incremented by every change that does not come from the viewer itself (assistant, table change):
   * the UI calls `viewer.restore()` only when it changes, to avoid a viewer -> state -> viewer loop.
   */
  revision: number;
  /** Colours of the series, by value (see seriesColors.ts); absent: the chart's own colours. */
  seriesColors?: SeriesColors;
};

/** Free text written by the user or the assistant: a small Markdown subset, rendered without any HTML. */
export type TextBlock = {
  id: string;
  kind: "text";
  text: string;
};

export type Block = ChartBlock | TextBlock;

/** Longest text of a text block, in characters. */
export const MAX_TEXT = 10_000;

/** Layout limits (shared by the actions' checks and the UI's resize handles). */
export const LAYOUT = {
  minHeight: 150,
  maxHeight: 3000,
  defaultHeight: 500,
  /** Smallest fixed height of a row of text blocks only (a chart needs minHeight). */
  minTextHeight: 50,
  /** Width of a block alone on its row, in % of the available width. */
  minWidth: 20,
  /** Share of the first block of a two-block row, in %. */
  minSplit: 15,
  maxSplit: 85,
} as const;

/** A row of a tab: one block, or two blocks side by side. Rows are stacked vertically. */
export type Row = {
  id: string;
  /**
   * Height in pixels; null = fits its content ("auto"), only for a row of text blocks only. A text row is
   * created "auto" and gets a fixed height when resized by hand or by the assistant.
   */
  height: number | null;
  /** One or two blocks. */
  blocks: Block[];
  /** One block: its width in % of the available width; null = full width. */
  width: number | null;
  /** Two blocks: share of the first one, in % (the second one takes the rest). */
  split: number;
};

/** True if every block of the row is a text block (its height may then be "auto", or below minHeight). */
export const isTextRow = (row: Row): boolean => row.blocks.every((b) => b.kind === "text");

export type Tab = { id: string; title: string; rows: Row[] };

export type AppState = {
  version: typeof STATE_VERSION;
  tabs: Tab[];
  activeTabId: string | null;
  /** Tables computed by the backend from the data files (see derived.ts), in creation order. */
  derived: DerivedTable[];
};

export function initialState(): AppState {
  return { version: STATE_VERSION, tabs: [], activeTabId: null, derived: [] };
}

/** Title given by nextTabTitle (the user or the assistant has not named the tab). */
export function isDefaultTabTitle(title: string): boolean {
  return /^Tab \d+$/.test(title);
}

/** Default title of a new tab: "Tab k", with the smallest k not used yet. */
export function nextTabTitle(state: AppState): string {
  const titles = new Set(state.tabs.map((t) => t.title));
  let k = 1;
  while (titles.has(`Tab ${k}`)) k++;
  return `Tab ${k}`;
}
