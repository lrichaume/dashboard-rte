// One chart block: a <perspective-viewer> on a backend table, kept in sync with the application state.
// - mount: restore({table, ...config});
// - the user changes the viewer: its config is sent back as `update_chart` (origin "ui", debounced);
// - after restore(), the config as completed by the viewer is sent once with `baseline` (not a user change);
// - the block's revision changes (assistant, table change): the parent remounts this component (React key),
//   since restore() only updates the keys it is given; likewise when the backend connection changes;
// - the block is detached then re-attached to the page (React moves a row when rows are reordered): the
//   viewer is rebuilt, since the chart plugins drop their renderer when detached and only draw again on a
//   new query (the chart would stay blank otherwise);
// - series colours (block.seriesColors, enabled): after each draw, the series are read from the viewer's view and
//   the palette of each shown column is rebuilt so that each value gets its colour (Perspective colours series by
//   rank); this only re-reads the aggregated result, not the data files. A palette changed by hand in the viewer
//   turns the series colours off for this chart (in the same undo step).
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";

import "@perspective-dev/viewer";
import "@perspective-dev/viewer-datagrid";
import "@perspective-dev/viewer-charts";
import "@perspective-dev/viewer/dist/css/themes.css";

import type { ChartBlock as Block } from "../shared/state.ts";
import { seriesPalettes } from "../shared/seriesColors.ts";
import { dispatch } from "./api.ts";
import { getClient } from "./perspective.ts";

const SAVE_DELAY_MS = 300;

/** Perspective's default series colours (light theme, --psp-charts--series-N--color), for values without a code. */
const DEFAULT_SERIES = ["#0366d6", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf"];

type ColumnsConfig = Record<string, Record<string, unknown>>;
const columnsConfigOf = (config: Record<string, unknown>): ColumnsConfig =>
  (typeof config.columns_config === "object" && config.columns_config !== null ? config.columns_config : {}) as ColumnsConfig;

/**
 * Tells its block that it was moved in the page: `connectedCallback` runs again on each re-attachment.
 * (A chart plugin of Perspective destroys its renderer in its `disconnectedCallback` and does not rebuild it
 * when re-attached: `resize()` and a `restore()` without change leave it blank.)
 */
class ReattachWatch extends HTMLElement {
  onReattach: (() => void) | undefined;
  private attached = false;
  connectedCallback() {
    if (this.attached) this.onReattach?.();
    this.attached = true;
  }
}
if (customElements.get("reattach-watch") === undefined) customElements.define("reattach-watch", ReattachWatch);

/**
 * Blocks whose configuration panel is open: a viewer rebuilt (undo, assistant) keeps its panel open. The panel's
 * state (`settings`) is not part of the chart: it is never sent to the backend.
 */
const openPanels = new Set<string>();

/** The viewer's config as stored in the state: without its table (held by the block) nor its panel state. */
function chartConfig(saved: Record<string, unknown>): Record<string, unknown> {
  const config = { ...saved };
  delete config.table;
  delete config.settings;
  return config;
}

type Props = {
  block: Block;
  /** Backend connection number (the parent remounts the block when it changes). */
  session: string;
  label: string;
  onRemove: () => void;
  /** Drag handle of the header (reordering). */
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
  /** Extra header controls (layout menu). */
  controls?: ReactNode;
  /** Drawn over the viewer (drop targets while a block is dragged). */
  overlay?: ReactNode;
};

export function ChartBlock({ block, session, label, onRemove, onDragStart, onDragEnd, controls, overlay }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  // read when the viewer is built: later changes of the block come with a new revision, hence a remount
  const current = useRef({ block, session });
  useLayoutEffect(() => {
    current.current = { block, session };
  });
  /** Incremented when the block was moved in the page: the viewer is rebuilt (see ReattachWatch). */
  const [generation, setGeneration] = useState(0);
  /** Applies the series colours to the current viewer (set by the viewer's effect). */
  const applyColorsRef = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) return;
    const { id, table, config, revision } = current.current.block;
    let cancelled = false;
    /** restore() has finished: until then, the viewer only reports its own normalization of the config. */
    let restored = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = JSON.stringify(config);
    /** One visit of the configuration panel (open to closed): its changes make one undo step. */
    let group: string | undefined = openPanels.has(id) ? crypto.randomUUID().slice(0, 8) : undefined;
    /** Palettes last set from the series colours, by column (undefined: none yet). */
    let applied: Record<string, string> | undefined;
    /** Our own restore() of the palettes is running: its config events are not the user's. */
    let applying = false;
    let colorsRun = 0;

    const viewer = document.createElement("perspective-viewer");
    container.appendChild(viewer);
    const watch = document.createElement("reattach-watch") as ReattachWatch;
    watch.onReattach = () => {
      if (!cancelled) setGeneration((g) => g + 1);
    };
    container.appendChild(watch);

    viewer.addEventListener("perspective-config-update", (e) => {
      // a viewer replaced by a newer revision (e.g. changed by the assistant) can still finish its restore()
      // and emit its config: sent back, that outdated config would overwrite the newer one
      if (cancelled || !restored || applying) return;
      // getConfig() is only valid during the event dispatch
      const saved = e.detail.getConfig() as Record<string, unknown>;
      // opening or closing the panel is not a change of the chart; it starts or ends a visit
      if (saved.settings === true) {
        openPanels.add(id);
        group ??= crypto.randomUUID().slice(0, 8);
      } else if (saved.settings === false) {
        openPanels.delete(id);
        group = undefined;
      }
      const text = JSON.stringify(chartConfig(saved));
      if (text === last) return;
      last = text;
      // a palette that is no longer the one computed from the series colours: chosen by hand
      const colors = current.current.block.seriesColors;
      const own = columnsConfigOf(saved);
      const byHand =
        colors?.enabled === true && applied !== undefined && Object.entries(applied).some(([column, palette]) => own[column]?.palette !== undefined && own[column]?.palette !== palette);
      if (byHand) applied = undefined;
      clearTimeout(timer);
      const visit = group;
      timer = setTimeout(() => {
        if (cancelled) return;
        const sent = dispatch({ type: "update_chart", blockId: id, config: JSON.parse(text) as Record<string, unknown>, origin: "ui", revision }, visit);
        const after = byHand ? sent.then(() => dispatch({ type: "set_series_colors", blockId: id, enabled: false }, visit)) : sent.then(() => applyColors());
        after.catch((err: unknown) => console.error(err));
      }, SAVE_DELAY_MS);
    });

    /** Rebuilds the palettes from the series of the chart as drawn (see the comment at the top). */
    const applyColors = async () => {
      const colors = current.current.block.seriesColors;
      if (cancelled || !restored || colors === undefined) return;
      const run = ++colorsRun;
      await viewer.flush();
      let paths: (string | number | boolean | null)[][];
      try {
        const view = await viewer.getView({ mode: "live" });
        paths = await view.column_paths();
      } catch {
        return; // no view yet (or replaced meanwhile): the next draw will do it
      }
      if (cancelled || run !== colorsRun) return;
      const config = JSON.parse(last) as Record<string, unknown>;
      const splitLevels = Array.isArray(config.split_by) ? config.split_by.length : 0;
      const palettes = seriesPalettes(paths, splitLevels, colors.colors, DEFAULT_SERIES);
      const own = columnsConfigOf(config);
      const next: ColumnsConfig = { ...own };
      let changed = false;
      if (colors.enabled) {
        applied = palettes;
        for (const [column, palette] of Object.entries(palettes))
          if (own[column]?.palette !== palette) {
            next[column] = { ...own[column], palette };
            changed = true;
          }
      } else {
        // turned off: the palettes set from the codes are removed (the chart's own colours come back); a palette
        // chosen by hand differs from them and stays
        applied = undefined;
        for (const [column, palette] of Object.entries(palettes))
          if (own[column]?.palette === palette) {
            const rest = { ...own[column] };
            delete rest.palette;
            next[column] = rest;
            changed = true;
          }
      }
      if (!changed) return;
      applying = true;
      try {
        await viewer.restore({ columns_config: next } as Parameters<typeof viewer.restore>[0]);
        if (cancelled) return;
        const normalized = chartConfig(await viewer.save());
        last = JSON.stringify(normalized);
        // derived from the series colours: like the viewer's normalization, not a change of the dashboard
        await dispatch({ type: "update_chart", blockId: id, config: normalized, origin: "ui", revision, baseline: true });
      } finally {
        applying = false;
      }
    };
    applyColorsRef.current = () => void applyColors().catch((e: unknown) => console.error(e));

    const load = async () => {
      const client = await getClient(current.current.session);
      if (cancelled) return;
      await viewer.load(client);
      if (cancelled) return;
      await viewer.restore({ ...config, table, settings: openPanels.has(id) });
      if (cancelled) return;
      // the viewer completes the stored config with its defaults: sent as a "baseline", which is not a change
      // of the dashboard (a session just opened must not show unsaved changes)
      const normalized = chartConfig(await viewer.save());
      restored = true;
      const text = JSON.stringify(normalized);
      if (cancelled) return;
      if (text !== last) {
        last = text;
        await dispatch({ type: "update_chart", blockId: id, config: normalized, origin: "ui", revision, baseline: true });
      }
      await applyColors();
    };
    load().catch((e: unknown) => {
      if (!cancelled) setError(e instanceof Error ? e.message : String(e));
    });

    return () => {
      cancelled = true;
      applyColorsRef.current = undefined;
      clearTimeout(timer);
      watch.remove();
      viewer.remove();
      // unmounted before <perspective-viewer> was defined (async WASM init, StrictMode double mount):
      // the element was never upgraded and nothing was loaded in it
      if (typeof (viewer as Partial<typeof viewer>).delete === "function")
        viewer.delete().catch((e: unknown) => console.error(e));
    };
  }, [generation]);

  // series colours changed (assistant, menu): applied to the current viewer, without rebuilding it
  const colorsKey = JSON.stringify(block.seriesColors ?? null);
  useEffect(() => {
    applyColorsRef.current?.();
  }, [colorsKey]);

  return (
    <div className="block">
      <div className="block-header">
        <span className="drag-handle" draggable title="Drag to move this chart" onDragStart={onDragStart} onDragEnd={onDragEnd}>
          ⠿
        </span>
        <span className="block-title" title={block.table}>
          {label}
        </span>
        {controls}
        <button className="close" title="Remove chart" onClick={onRemove}>
          ×
        </button>
      </div>
      {error !== undefined && <div className="block-error">{error}</div>}
      <div className="block-body">
        <div ref={containerRef} className="block-viewer" />
        {overlay}
      </div>
    </div>
  );
}
