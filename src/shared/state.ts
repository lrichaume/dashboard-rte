// Application state: one serializable JSON object, owned by the backend, changed only by actions
// (actions.ts). The UI displays it; the assistant (J3) changes it with the same actions.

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
};

/** Text blocks will come later. */
export type Block = ChartBlock;

export type Tab = { id: string; title: string; blocks: Block[] };

export type AppState = {
  version: typeof STATE_VERSION;
  tabs: Tab[];
  activeTabId: string | null;
};

export function initialState(): AppState {
  return { version: STATE_VERSION, tabs: [], activeTabId: null };
}
