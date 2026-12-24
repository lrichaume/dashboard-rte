// Tools offered to the LLM. Each tool checks its (untrusted) input, then calls the backend: the same source
// registry and the same state actions as the UI. Nothing here builds SQL from LLM text except through the
// source registry, which only takes table and column names it knows and binds values as parameters.
// What goes back to the LLM: folder and table names, schemas, distinct values of dimension columns and the
// dashboard layout. Never measure values (metric_value), never the local path of the data root.
import type { Action, ActionOutput } from "../../shared/actions.ts";
import type { FolderInfo } from "../../shared/api.ts";
import type { PluginCatalog } from "../../shared/plugins.ts";
import { parseColor } from "../../shared/instructions.ts";
import { parseColorMap, SeriesColorsError } from "../../shared/seriesColors.ts";
import type { UserInstructions } from "./prompt.ts";
import { DEFAULT_POINTS, DERIVED_FILTER_OPS, DERIVED_KIND_LABELS, derivedTableName, isCombinedTable, JOIN_AGGREGATES, parseDerivedSpec, POINTS_RANGE, withSimu, type DerivedSpec } from "../../shared/derived.ts";
import { QUANTILE_AGGREGATES } from "../duckdb.ts";
import { LAYOUT, MAX_TEXT, type AppState, type Block, type ChartBlock } from "../../shared/state.ts";
import type { ToolDefinition } from "../llm/types.ts";
import { isMeasureType, type DateRange, type SourceRegistry } from "../sources.ts";
import { styleSchema } from "./catalog.ts";
import { chartConfig, chartSummary, SPEC_PROPERTIES, SPEC_PROPERTIES_SHORT, type ChartContext } from "./chartSpec.ts";
import { ToolError } from "./errors.ts";

export { ToolError };

/** What the tools need from the backend. */
export type ToolHost = {
  sources: () => SourceRegistry;
  /** Opens a folder of the data root and tells the UI (same path as the UI's Open button). */
  openFolder: (name: string) => Promise<FolderInfo>;
  state: () => AppState;
  /** Applies a state action, like the UI does; throws an Error with a readable message if it is refused. */
  dispatch: (action: Action) => ActionOutput;
  /** Same, for the actions on derived tables (their parameters are first checked against the tables). */
  dispatchDerived: (action: Action) => Promise<ActionOutput>;
  /** What the chart checks need about a table (schema and virtual server features, dry run). */
  chartContext: (table: string) => Promise<ChartContext>;
  /** Plugin catalog sent by the UI (undefined until a UI has connected). */
  plugins: () => PluginCatalog | undefined;
  /** The user's instructions (active profile, session), read at each request for the system prompt. */
  instructions: () => UserInstructions;
  /** Count of the dashboard changes not made by the assistant (UI, undo, rejected preview, session opened). */
  outsideChanges: () => number;
};

export type Tool = {
  definition: ToolDefinition;
  run: (input: Record<string, unknown>, host: ToolHost) => Promise<unknown>;
  /** Other names accepted for an argument: {given: expected}. */
  aliases?: Record<string, string>;
};

const DISTINCT_DEFAULT = 100;
const DISTINCT_MAX = 200;
const DISTINCT_TIMEOUT_MS = 20_000;
const MAX_WHERE = 5;
/** Long values (e.g. breakdown_properties) are cut: they are only meant to be recognized. */
const MAX_VALUE_CHARS = 200;

function str(input: Record<string, unknown>, key: string, max = 200): string {
  const v = input[key];
  if (typeof v !== "string" || v.trim() === "" || v.length > max) throw new ToolError(`"${key}" must be a non-empty string`);
  return v.trim();
}

const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const tableParam = { type: "string", description: 'Table name as given by list_sources, e.g. "memory.simu_1__view_hour_area" (one simulation) or "memory.all__view_hour_area" (several simulations compared).' };

/**
 * Period of each table (its first date column), so that the model can pick a table that covers what a chart
 * needs: on 10/12 it took a one-week table for yearly profiles without looking at the others. From the Parquet
 * statistics (kept per file); a table whose range cannot be read in time just has none.
 */
async function withPeriods(host: ToolHost, tables: { table: string; file?: string }[]): Promise<Record<string, unknown>[]> {
  return Promise.all(
    tables.map(async (t) => {
      const ranges = await host.sources().dateRanges(t.table).catch((): Record<string, DateRange> => ({}));
      const first = Object.entries(ranges).find(([, r]) => r.min !== null);
      return { ...t, ...(first === undefined ? {} : { period: `${first[0]}: ${first[1].min} to ${first[1].max}` }) };
    }),
  );
}

/** Parameters of a derived table, for the model. */
function derivedSummary(host: ToolHost, id: string): Record<string, unknown> {
  const spec = host.state().derived.find((d) => d.id === id)?.spec;
  return spec === undefined ? {} : { ...spec, kind: DERIVED_KIND_LABELS[spec.kind].toLowerCase() };
}

const listSources: Tool = {
  definition: {
    name: "list_sources",
    description:
      "Lists the simulation folders that can be opened, the opened ones with their tables (one per data file), and the " +
      'combined tables ("all__<view>"): the same view type across all opened folders, with an extra "simu" column holding the folder name. ' +
      "Use a combined table only to compare simulations in one chart; a chart about one simulation uses that folder's own table. " +
      "Also the derived tables made before (joins, duration curves, episodes) with their parameters.",
    parameters: object({}),
  },
  run: async (_input, host) => {
    const s = host.sources().get();
    return {
      available_folders: s.available,
      open_folders: await Promise.all(s.folders.map(async (f) => ({ folder: f.name, tables: await withPeriods(host, f.tables.map((t) => ({ table: t.table, file: t.file }))) }))),
      combined_tables: s.combined.map((c) => ({ table: c.table, view_type: c.label, simus: c.simus })),
      ...(s.derived.length === 0 ? {} : { derived_tables: s.derived.map((d) => ({ table: d.table, name: d.name, ...derivedSummary(host, d.id), ...(d.status === "ready" ? {} : { status: d.error ?? d.status }) })) }),
    };
  },
};

const openFolder: Tool = {
  definition: {
    name: "open_folder",
    description: "Opens a simulation folder (one of available_folders from list_sources): its files become tables, and the combined tables are updated.",
    parameters: object({ folder: { type: "string", description: "Folder name, exactly as listed." } }, ["folder"]),
  },
  run: async (input, host) => {
    const folder = str(input, "folder");
    const available = host.sources().available();
    if (!available.includes(folder)) throw new ToolError(`folder "${folder}" is not available (available: ${available.join(", ") || "none"})`);
    const info = await host.openFolder(folder);
    return { folder: info.name, tables: await withPeriods(host, info.tables.map((t) => ({ table: t.table }))), combined_tables: host.sources().get().combined.map((c) => c.table) };
  },
};

const getSchema: Tool = {
  definition: {
    name: "get_schema",
    description:
      'Columns of a table with their types. "measure" columns (floating-point) hold the values to plot (aggregate them); ' +
      '"dimension" columns can be used in group_by, split_by and filters, and their values listed with distinct_values. ' +
      "Date and timestamp columns come with their range (first and last value): read the years of the data there.",
    parameters: object({ table: tableParam }, ["table"]),
  },
  run: async (input, host) => {
    const table = str(input, "table");
    const sources = host.sources();
    const columns = await sources.schema(table);
    // the range is a help: a table too large to read in time still gets its schema
    const ranges: Record<string, DateRange> = await sources.dateRanges(table).catch(() => ({}));
    return {
      table,
      columns: columns.map((c) => ({
        name: c.name,
        type: c.type,
        role: isMeasureType(c.type) ? "measure" : "dimension",
        ...(c.name in ranges ? { range: ranges[c.name] } : {}),
      })),
    };
  },
};

const distinctValues: Tool = {
  definition: {
    name: "distinct_values",
    description:
      "Distinct values of a dimension column (sorted, at most `limit`) and their exact number (`count`, even when more values exist than are listed), " +
      'optionally only among the rows where other columns equal given values (e.g. metric_location values where metric_id = "LOAD"). ' +
      "Use `count` to answer \"how many\" questions (e.g. how many scenarios in each simu: one call per simu on the combined table, where simu = <name>). " +
      "Not available for measure columns. Slow on very large tables: prefer narrowing conditions.",
    parameters: object(
      {
        table: tableParam,
        column: { type: "string" },
        where: {
          type: "array",
          description: "Equality conditions, all required (AND).",
          items: object({ column: { type: "string" }, value: { type: ["string", "number", "boolean"] } }, ["column", "value"]),
        },
        limit: { type: "integer", minimum: 1, maximum: DISTINCT_MAX, description: `Default ${DISTINCT_DEFAULT}.` },
      },
      ["table", "column"],
    ),
  },
  // the other tools call their conditions "filter": models use that name here too
  aliases: { filter: "where" },
  run: async (input, host) => {
    const table = str(input, "table");
    const column = str(input, "column");
    const rawWhere = input.where ?? [];
    if (!Array.isArray(rawWhere) || rawWhere.length > MAX_WHERE) throw new ToolError(`"where" must be a list of at most ${MAX_WHERE} conditions`);
    const where = rawWhere.map((w: unknown) => {
      if (typeof w !== "object" || w === null) throw new ToolError(`each condition of "where" must be {column, value}`);
      const c = w as Record<string, unknown>;
      if (c.op !== undefined && c.op !== "==" && c.op !== "=") throw new ToolError(`"where" only takes equalities: {column, value}`);
      const value = c.value;
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
        throw new ToolError(`the value of a condition must be a string, a number or a boolean`);
      return { column: str(c, "column"), value };
    });
    const limit = input.limit === undefined ? DISTINCT_DEFAULT : input.limit;
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > DISTINCT_MAX)
      throw new ToolError(`"limit" must be an integer between 1 and ${DISTINCT_MAX}`);
    const { values, truncated, total } = await host.sources().distinctValues(table, column, where, limit, DISTINCT_TIMEOUT_MS);
    return {
      table,
      column,
      count: total,
      values: values.map((v) => (typeof v === "string" && v.length > MAX_VALUE_CHARS ? `${v.slice(0, MAX_VALUE_CHARS)}...` : v)),
      ...(truncated ? { truncated: true, note: `${total} distinct values in all; only the first ${values.length} are listed` } : {}),
    };
  },
};


/** Start of a text block shown by get_dashboard (the whole text would be sent again at every call). */
const TEXT_PREVIEW = 300;

function blockSummary(b: Block) {
  if (b.kind === "text")
    return { block_id: b.id, kind: "text", length: b.text.length, text: b.text.length > TEXT_PREVIEW ? `${b.text.slice(0, TEXT_PREVIEW)}...` : b.text };
  const sc = b.seriesColors;
  // as the model gave them: the label when there is one, else the colour
  const colors = sc === undefined ? {} : { series_colors: Object.fromEntries(Object.entries(sc.colors).map(([v, c]) => [v, sc.labels?.[v] ?? c])), use_series_colors: sc.enabled };
  return { block_id: b.id, kind: "chart", table: b.table, chart: chartSummary(b.config), ...colors };
}

const getDashboard: Tool = {
  definition: {
    name: "get_dashboard",
    description:
      "Current dashboard: tabs (the active one is marked), their rows from top to bottom (one block, or two side by side), the size of each row " +
      "(height in px, or \"auto\" for a row of texts that fits its content; width in % of a block alone on its row, absent = full width; split = % of the left block of a pair) and each block: " +
      `a chart (its table and settings) or a text (its length and its first ${TEXT_PREVIEW} characters). ` +
      "Use it to find tab and block identifiers before changing them.",
    parameters: object({}),
  },
  run: (_input, host) => {
    const state = host.state();
    return Promise.resolve({
      tabs: state.tabs.map((t) => ({
        tab_id: t.id,
        title: t.title,
        ...(t.id === state.activeTabId ? { active: true } : {}),
        rows: t.rows.map((r) => ({
          row_id: r.id,
          height: r.height ?? "auto",
          ...(r.blocks.length === 2 ? { split: r.split } : r.width === null ? {} : { width: r.width }),
          blocks: r.blocks.map(blockSummary),
        })),
      })),
    });
  },
};

const getStyleSchema: Tool = {
  definition: {
    name: "get_style_schema",
    description:
      "Styling settings of a plugin: plugin_config (legend, axes, line width, fonts...) and columns_config per column position and type " +
      "(number format, colors, bars in a Datagrid, chart type of a series...). Call it before setting plugin_config or columns_config.",
    parameters: object({ plugin: { type: "string", description: 'Plugin name, e.g. "Y Line" or "Datagrid".' } }, ["plugin"]),
  },
  run: (input, host) => {
    const catalog = host.plugins();
    if (catalog === undefined) throw new ToolError("styling settings are not available yet (the application window has not sent the plugin list)");
    const name = str(input, "plugin");
    const plugin = catalog.find((p) => p.name === name);
    if (plugin === undefined) throw new ToolError(`plugin "${name}" does not exist (plugins: ${catalog.map((p) => p.name).join(", ")})`);
    return Promise.resolve(styleSchema(plugin));
  },
};

export const READ_TOOLS: Tool[] = [listSources, openFolder, getSchema, distinctValues, getDashboard, getStyleSchema];

// --- write tools: every change goes through the same state actions as the UI

function findBlock(state: AppState, blockId: string): Block {
  for (const tab of state.tabs)
    for (const row of tab.rows) {
      const block = row.blocks.find((b) => b.id === blockId);
      if (block) return block;
    }
  throw new ToolError(`block "${blockId}" does not exist (see get_dashboard)`);
}

function findChart(state: AppState, blockId: string): ChartBlock {
  const block = findBlock(state, blockId);
  if (block.kind !== "chart") throw new ToolError(`block "${blockId}" is a text block, not a chart: use update_text`);
  return block;
}

/** Only the spec keys of the tool input (the others are the tool's own parameters). */
/** Series colours of add_chart / update_chart (kept with the chart, applied by the UI: see shared/seriesColors.ts). */
const SERIES_COLOR_PARAMS = {
  series_colors: {
    type: ["object", "null"],
    additionalProperties: { type: "string" },
    description:
      'Colour of each series of split_by, by value: the label of the user\'s colour codes that names this value, copied exactly, e.g. {"nuclear": "Nucleaire", "gas": "Gaz"} ' +
      '(keys: the exact values of the split_by column, computed ones included); "#rrggbb" only for a colour the user asked for in the request. ' +
      "The application takes the colour of the label, keeps it with the chart and applies it whatever the order of the series; the user sees which label each value got. " +
      "A value that no label names is left out. "+
      'With several split_by columns, give the values of one of them (a series takes the colour of one of its values); "<v1>|<v2>" colours one combination only. ' +
      "Replaces all of them; null removes them.",
  },
  use_series_colors: { type: "boolean", description: "false: this chart keeps its own colours (the user does not want the colour codes on it); true: apply series_colors again." },
};

type SeriesColorsInput = { colors?: Record<string, string> | null; labels?: Record<string, string>; enabled?: boolean };

/**
 * The series colours action for a chart, checked before anything changes (undefined: none asked). Each value
 * names a label of the active profile's colour codes (its colour is taken from there and the label kept, for the
 * user to check the matching), or is a colour the user asked for.
 */
function seriesColorsOf(input: Record<string, unknown>, host: ToolHost): SeriesColorsInput | undefined {
  if (input.series_colors === undefined && input.use_series_colors === undefined) return undefined;
  const out: SeriesColorsInput = {};
  if (input.series_colors === null) out.colors = null;
  else if (input.series_colors !== undefined) {
    const raw = input.series_colors;
    if (typeof raw !== "object" || Array.isArray(raw)) throw new ToolError('"series_colors" must be an object {"<value>": "<label of the colour codes>"}');
    const codes = new Map((host.instructions().profile?.colors ?? []).map((c) => [c.label.trim().toLowerCase(), c] as const));
    const colors: Record<string, string> = {};
    const labels: Record<string, string> = {};
    const unknown: string[] = [];
    for (const [value, given] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof given !== "string") throw new ToolError(`"series_colors": the entry of "${value}" must be a label of the colour codes`);
      const code = codes.get(given.trim().toLowerCase());
      if (code !== undefined) {
        colors[value] = code.color;
        labels[value] = code.label;
        continue;
      }
      const color = parseColor(given);
      if (color === null) unknown.push(`"${given}" (for "${value}")`);
      else colors[value] = color;
    }
    if (unknown.length > 0)
      throw new ToolError(
        `"series_colors": ${unknown.join(", ")} ${unknown.length > 1 ? "are not labels" : "is not a label"} of the user's colour codes: copy a label exactly as listed under "Colour codes", or leave the value out (it keeps a default colour)`,
      );
    try {
      out.colors = parseColorMap(colors, '"series_colors"');
    } catch (e) {
      throw new ToolError(e instanceof SeriesColorsError ? e.message : String(e));
    }
    if (Object.keys(labels).length > 0) out.labels = labels;
  }
  if (input.use_series_colors !== undefined) {
    if (typeof input.use_series_colors !== "boolean") throw new ToolError('"use_series_colors" must be true or false');
    out.enabled = input.use_series_colors;
  }
  return out;
}

/** A note for the model when series colours cannot show (no split_by, facets). */
function seriesColorsNote(config: Record<string, unknown>, block: { seriesColors?: { enabled: boolean } } | undefined): string | undefined {
  if (block?.seriesColors?.enabled !== true) return undefined;
  const split = Array.isArray(config.split_by) ? config.split_by : [];
  if (split.length === 0)
    return "series_colors only colour the series of a split_by: this chart has none, so they do not show (a category of group_by cannot have its own colour: put it in split_by instead).";
  const pluginConfig = (typeof config.plugin_config === "object" && config.plugin_config !== null ? config.plugin_config : {}) as Record<string, unknown>;
  const facets = pluginConfig.facet_mode;
  // in facets, the charting library gives every small chart the first colour of the palette (checked on 21/12)
  if (facets === "grid" || facets === "last_group_by_grid")
    return `with plugin_config.facet_mode "${String(facets)}" (one small chart per series), every series takes the same colour: series_colors do not show. Use the default facet_mode (overlay) for the colours, or tell the user that facets and colour codes do not go together.`;
  return undefined;
}

function specOf(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.keys(SPEC_PROPERTIES).filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));
}

const MIXING_TIMEOUT_MS = 10_000;
const MIXING_SAMPLE_PERCENT = 0.1;
// the sample may also be slow while other charts are computing on the same table (seen on 10/12)
const MIXING_SAMPLE_TIMEOUT_MS = 30_000;

/** Whether an expression mentions a column, quoted or not (a mention inside a text constant also counts: fewer warnings). */
function mentions(expression: string, column: string): boolean {
  const name = column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![A-Za-z0-9_])"?${name}"?(?![A-Za-z0-9_])`).test(expression);
}

/**
 * Generic check of a grouped chart (no business rule): a dimension column that is neither grouped, split
 * nor filtered to one value, and has several values under the chart's filters, is mixed into each point by
 * the aggregate (e.g. two scenarios summed). Returns a warning for the model, or undefined. Only `==` and
 * `in` filters narrow the rows here (others are ignored: the check may then over-warn). Date columns are not
 * checked (a total over the period is not a mix). Never fails the call.
 */
async function mixingWarning(table: string, config: Record<string, unknown>, host: ToolHost): Promise<string | undefined> {
  const list = (key: string) => (Array.isArray(config[key]) ? (config[key] as unknown[]) : []);
  // without group_by nor split_by, a chart shows the rows as they are; with split_by only, too, one row per
  // point of each series: several cases under the filters (e.g. statistics) make several points per series
  const flat = list("group_by").length === 0;
  if (flat && list("split_by").length === 0) return undefined;
  try {
    const schema = await host.sources().schema(table);
    const inTable = new Set(schema.map((c) => c.name));
    // a filter on a measure column is never used to narrow the counts: the warning (present or not) would
    // tell the model something about measure values (e.g. whether rows with metric_value == x exist)
    const measures = new Set(schema.filter((c) => isMeasureType(c.type)).map((c) => c.name));
    const where: { column: string; values: (string | number | boolean)[] }[] = [];
    const single = new Set<string>();
    for (const f of list("filter")) {
      const [column, op, value] = f as [string, string, unknown];
      if (!inTable.has(column)) continue; // a computed column: not counted
      if (measures.has(column)) continue; // confidential values: see above
      const values = op === "==" ? [value] : op === "in" && Array.isArray(value) ? value : undefined;
      if (values === undefined || !values.every((v) => ["string", "number", "boolean"].includes(typeof v))) continue;
      where.push({ column, values: values as (string | number | boolean)[] });
      if (values.length === 1) single.add(column);
    }
    const used = new Set([...list("group_by"), ...list("split_by")].map(String));
    // a computed column in group_by / split_by (e.g. day, hour) uses the column it is computed from; so does
    // a shown computed column (e.g. CASE WHEN simu = 'Simu 1' THEN metric_value END: one column per case)
    const expressions = (typeof config.expressions === "object" && config.expressions !== null ? config.expressions : {}) as Record<string, unknown>;
    for (const name of [...used, ...list("columns").map(String)])
      if (typeof expressions[name] === "string") for (const c of inTable) if (mentions(expressions[name], c)) used.add(c);
    const computed = host.sources().computedColumns(table);
    // dates are a time axis, not different cases: summing over them is a total over the period
    const isTime = (type: string) => /^(DATE|TIME)/i.test(type);
    const candidates = schema.filter((c) => !isMeasureType(c.type) && !isTime(c.type) && !used.has(c.name) && !single.has(c.name) && !computed.has(c.name)).map((c) => c.name);
    // a very large table (billions of rows) is not counted in time: then a sample of it, which still shows a
    // column with several values (seen on 10/12: countries mixed, no warning on a 7-billion-row table)
    let sampled = false;
    const { counts, rows } = await host.sources().distinctCounts(table, candidates, where, MIXING_TIMEOUT_MS).catch(() => {
      sampled = true;
      return host.sources().distinctCounts(table, candidates, where, MIXING_SAMPLE_TIMEOUT_MS, MIXING_SAMPLE_PERCENT);
    });
    if (sampled && rows === 0) return undefined; // a sample with no row proves nothing
    // a filter value that does not exist (e.g. a guessed metric_id) gives an empty chart: say so
    if (rows === 0)
      return "no row of the table matches this chart's filters: the chart is empty. A filter value probably does not exist: " +
        "check the exact values with distinct_values (without that filter), fix the chart with update_chart, and never guess a value.";
    const mixed = Object.entries(counts).filter(([, n]) => n > 1);
    if (mixed.length === 0) return undefined;
    if (flat)
      return (
        `this chart has no group_by, so it shows the rows of the table one by one; under its filters, ${mixed.map(([c, n]) => `"${c}" has ${n} values`).join(", ")}: ` +
        "each series has one bar or point per row, side by side, not one value. For each such column, filter one value (e.g. one statistic, see distinct_values) " +
        "or, for scenarios, group the rows (e.g. the split_by column also in group_by) with the right aggregate (see Scenarios and statistics), with update_chart. Tell the user what the chart shows."
      );
    // the aggregates shown tell the model what the chart does now (a plain sum adds the cases up)
    const aggregates = (typeof config.aggregates === "object" && config.aggregates !== null ? config.aggregates : {}) as Record<string, unknown>;
    // a chart that already averages (avg, or sum of a column divided by a number, e.g. "metric_value" / 1220):
    // with one mixed column, it is taken to be the scenarios and gets no warning (otherwise the model takes its
    // right fix for a mistake and undoes it); with several, the others are other cases (places, technologies,
    // statistics) averaged together, which an average hid before (seen on 10/12: profiles of all countries)
    const averages = (c: string) =>
      ["avg", "mean", "median", ...Object.keys(QUANTILE_AGGREGATES)].includes(String(aggregates[c])) ||
      (aggregates[c] === "sum" && typeof expressions[c] === "string" && /\/\s*\(?\s*\d/.test(expressions[c]));
    const twice = doubleAverageWarning(config, counts);
    if (twice !== undefined) return twice;
    if (list("columns").length > 0 && list("columns").map(String).every(averages)) {
      if (mixed.length < 2) return undefined;
      return (
        `each point of this chart averages (or takes a quantile) over ${mixed.map(([c, n]) => `"${c}" (${n} values)`).join(", ")}. ` +
        "Averaging over the scenarios is right, but averaging over other cases (places, technologies, statistics...) mixes them: " +
        "for each of these columns that does not hold scenarios, filter one value (see distinct_values) or add it to group_by or split_by, with update_chart. " +
        "Tell the user what the chart shows."
      );
    }
    const shown = list("columns").map(String).map((c) => `${typeof aggregates[c] === "string" ? aggregates[c] : "default"} of ${c}`);
    return (
      `under this chart's filters, ${mixed.map(([c, n]) => `"${c}" has ${n} values`).join(", ")}: ` +
      `each point aggregates all of them together (${shown.join(", ")}; a sum adds them up: it is not an average). ` +
      "If they are scenarios: unless the user asked otherwise, the chart must average over them, with aggregate \"avg\" when each point has one row per scenario, " +
      "otherwise aggregate \"sum\" of a computed column \"metric_value\" / N, N = number of scenarios (see Scenarios and statistics); fix it with update_chart unless it already does that. " +
      "If they are other cases (e.g. statistics): filter one value (see distinct_values) or add the column to split_by. Tell the user what the chart shows."
    );
  } catch {
    if (flat) return undefined;
    // not checked in time (a very large table, busy with other charts): a plain sum is still worth a caution,
    // since it adds up every case under the filters (seen on 10/12: a sum over 1,220 scenarios, no warning)
    const aggregates = (typeof config.aggregates === "object" && config.aggregates !== null ? config.aggregates : {}) as Record<string, unknown>;
    const expressions = (typeof config.expressions === "object" && config.expressions !== null ? config.expressions : {}) as Record<string, unknown>;
    const plainSum = list("columns").map(String).some((c) => aggregates[c] === "sum" && typeof expressions[c] !== "string");
    if (!plainSum) return undefined;
    return (
      "the application could not check this chart in time (the table is too large). A plain sum adds up every row under the filters: " +
      "if several scenarios, statistics, places or technologies remain, each point adds them all up. For scenarios: aggregate \"avg\", " +
      "or \"sum\" of a computed column \"metric_value\" / N (N = number of scenarios); for the other columns: filter one value or add the column to group_by or split_by, with update_chart. Tell the user what the chart shows."
    );
  }
}

/**
 * Generic check (a Perspective constraint, not a data rule): text categories are sorted alphabetically, so an
 * axis computed as month or weekday names comes out as APR, AUG, DEC... (seen on 10/12). Detected from the
 * expression only: monthname / dayname, strftime with a name format (%b %B %a %A) and no number before it,
 * or a CASE on month / weekday that returns words, one per month or day (7 branches or more).
 */
function textOrderWarning(config: Record<string, unknown>): string | undefined {
  const expressions = (typeof config.expressions === "object" && config.expressions !== null ? config.expressions : {}) as Record<string, unknown>;
  const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
  const axes = [...listOf(config.group_by), ...listOf(config.split_by)].map(String);
  const bad = axes.filter((a) => {
    const e = expressions[a];
    if (typeof e !== "string") return false;
    if (/\b(monthname|dayname)\s*\(/i.test(e)) return true;
    for (const m of e.matchAll(/strftime\s*\([^']*'([^']*)'/gi)) {
      const fmt = m[1];
      const name = fmt.search(/%[bBaA]/);
      if (name >= 0 && !/%[mdjuwYyHV]/.test(fmt.slice(0, name))) return true;
    }
    // a CASE on month or weekday returning words, one branch per month or day (a season label is fine)
    return /CASE[\s\S]*\b(month|dayofweek|isodow|dow|weekday)\b[\s\S]*THEN\s*\(?\s*'[A-Za-z]/i.test(e) && (e.match(/\bTHEN\b/gi) ?? []).length >= 7;
  });
  if (bad.length === 0) return undefined;
  return (
    `${bad.map((a) => `"${a}"`).join(", ")} is text, sorted alphabetically (e.g. APR, AUG, DEC... for months), not in time order: ` +
    "give it a zero-padded number prefix, e.g. strftime(\"view_date\", '%m-%b') (\"01-Jan\"...), with update_chart."
  );
}

/**
 * Generic check (about time steps, not about any measure): an "avg" whose points hold several time steps (no
 * raw date column on an axis: a month, an hour of the day, or no time axis at all) gives a mean per time step.
 * Right for a level (power, price), wrong for an amount that builds up (energy, hours): seen on 10/12, hours of
 * failure averaged into shares of hours. Worded as a question, so that a right "avg" (a price) is kept.
 */
async function timeAverageWarning(table: string, config: Record<string, unknown>, host: ToolHost): Promise<string | undefined> {
  const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
  const aggregates = (typeof config.aggregates === "object" && config.aggregates !== null ? config.aggregates : {}) as Record<string, unknown>;
  const used = listOf(config.columns).map((c) => String(aggregates[String(c)]));
  const quantiles = used.some((a) => a === "median" || a in QUANTILE_AGGREGATES);
  if (!quantiles && !used.some((a) => a === "avg" || a === "mean")) return undefined;
  try {
    const ranges = await host.sources().dateRanges(table);
    const dates = Object.entries(ranges).filter(([, r]) => r.min !== null && r.min !== r.max).map(([c]) => c);
    if (dates.length === 0) return undefined;
    const axes = [...listOf(config.group_by), ...listOf(config.split_by)].map(String);
    if (axes.some((a) => dates.includes(a))) return undefined; // one point per time step
    // seen on 24/12: "hour by hour in January, over the scenarios" made as 24 hours of the day, days mixed in
    if (quantiles)
      return (
        `each point takes its quantiles over several dates together (e.g. every day of the month), not only over the scenarios. If the request is quantiles over the scenarios, or a value "hour by hour" ` +
        `("heure par heure") or day by day over a period, the axis must be the date: group_by [${JSON.stringify(dates[0])}], with update_chart. If it is the spread of the days for each hour, month..., keep it.`
      );
    return (
      "each point of this chart averages several time steps (e.g. all the hours of a month), so its values are means per time step. " +
      "That is right for a level (a power, a price, a filling level). If this measure is an amount that builds up over time (an energy, a number of hours, a count of events), " +
      "the chart needs aggregate \"sum\" of a computed column \"metric_value\" / N (N = number of scenarios) instead: fix it with update_chart. Otherwise keep it."
    );
  } catch {
    return undefined;
  }
}

/**
 * Generic check: bars split by simu are stacked by default, so the bar's height adds the simulations up, which are
 * compared, never added (seen on 23/12: the model announced "side by side" bars that were stacked).
 */
export function stackedSimusWarning(config: Record<string, unknown>): string | undefined {
  const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
  if (config.plugin !== "Y Bar" && config.plugin !== "X Bar") return undefined;
  const groups = listOf(config.group_by).map(String);
  if (groups.length === 0 || !listOf(config.split_by).includes("simu") || groups.includes("simu")) return undefined;
  return (
    "the bars of the simulations are stacked on each other: their height adds the simulations up. To compare them side by side, " +
    `keep split_by and put "simu" last in group_by too: group_by ${JSON.stringify([...groups, "simu"])}, group_rollup_mode "flat", with update_chart (not columns_config stack: false, which hides bars behind others).`
  );
}

/**
 * Generic check: "avg" of a column already divided by the number of values of a dimension divides twice (seen on
 * 24/12: avg of "metric_value" / 1220 with 1,220 scenarios). Only when the divisor is exactly that number: another one
 * may be a change of unit (/ 1000).
 */
export function doubleAverageWarning(config: Record<string, unknown>, counts: Record<string, number>): string | undefined {
  const record = (v: unknown) => (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const [aggregates, expressions] = [record(config.aggregates), record(config.expressions)];
  for (const c of (Array.isArray(config.columns) ? (config.columns as unknown[]) : []).map(String)) {
    const expression = expressions[c];
    if (!["avg", "mean"].includes(String(aggregates[c])) || typeof expression !== "string") continue;
    const divisor = Number(/\/\s*\(?\s*(\d+(?:\.\d+)?)/.exec(expression)?.[1]);
    const column = Object.entries(counts).find(([, n]) => n > 1 && n === divisor)?.[0];
    if (column !== undefined)
      return (
        `"${c}" is averaged twice: it is divided by ${divisor}, the number of values of "${column}", and "avg" divides again, so the values are ${divisor} times too small. ` +
        'With update_chart: for a level (a power, a price), show the measure itself with "avg"; for an amount that builds up, keep the division with "sum".'
      );
  }
  return undefined;
}

/**
 * Generic check: a join that keeps the matching rows only holds scattered time steps. With the raw date on the axis,
 * they come one after the other over the whole period, not as the mean profile often asked for (seen on 24/12: 4
 * charts out of 6 titled "mean hourly profile" had the date on their axis). Conditional: the chronology may be wanted.
 */
export function scatteredDatesWarning(spec: DerivedSpec | undefined, dates: string[], config: Record<string, unknown>): string | undefined {
  const axis = Array.isArray(config.group_by) ? (config.group_by as unknown[]).map(String) : [];
  const date = axis.find((c) => dates.includes(c));
  if (date === undefined) return undefined;
  if (spec?.kind !== "join" || spec.keep !== "matched" || !spec.on.includes(date)) {
    // series that are parts of the same date (e.g. one per month) never share a point of that axis
    const expressions = (typeof config.expressions === "object" && config.expressions !== null ? config.expressions : {}) as Record<string, unknown>;
    const series = (Array.isArray(config.split_by) ? (config.split_by as unknown[]).map(String) : []).find((c) => typeof expressions[c] === "string" && mentions(expressions[c], date));
    if (series !== undefined)
      return (
        `the axis is the date "${date}" and the series "${series}" is a part of that same date: the series come one after the other and never overlap, so they cannot be compared. ` +
        `To compare them, the axis must be a smaller part of the date, with update_chart: e.g. expressions {"hour": "hour(\\"${date}\\")"}, group_by ["hour"] for a profile by hour (keep the other expressions).`
      );
    // any table: the title announces a profile (French or English)
    if (typeof config.title !== "string" || !/\bprofile?s?\b/i.test(config.title)) return undefined;
    return (
      `the title says a profile, but the axis is the date "${date}" itself: the chart shows the values one after the other over the period. ` +
      `For a profile (a mean or typical day, "by hour"), use a part of the date, with update_chart: e.g. expressions {"hour": "hour(\\"${date}\\")"}, group_by ["hour"]. For the chronology, change the title.`
    );
  }
  return (
    `the axis is the date "${date}" itself: the chart shows, one after the other over the whole period, the time steps kept by the join, not a profile. ` +
    `If the request is a profile (a mean or typical day, "by hour", "by month"), use a part of the date, with update_chart: e.g. expressions {"hour": "hour(\\"${date}\\")"}, group_by ["hour"]. If it is the chronology, keep it.`
  );
}

/**
 * Generic check: the counts of an episodes table without the duration on an axis are numbers of episodes, not a time
 * (seen on 24/12: shown as "hours of failure per year").
 */
export function episodeCountWarning(spec: DerivedSpec | undefined, config: Record<string, unknown>): string | undefined {
  const listOf = (v: unknown): string[] => (Array.isArray(v) ? (v as unknown[]).map(String) : []);
  if (spec?.kind !== "episodes" || !listOf(config.columns).some((c) => c === "episodes" || c === "episodes_avg")) return undefined;
  if ([...listOf(config.group_by), ...listOf(config.split_by)].includes("duration")) return undefined;
  return (
    "these values are numbers of episodes (of any duration), not a number of hours or time steps. For the time spent in the situation, make the chart on the data table itself instead " +
    `(${spec.table}: the sum of the measure if it counts the hours, divided by the number of scenarios for their mean), and remove this chart.`
  );
}

// "may" is left out: also an English verb
const MONTH_NAME = /(?<!\p{L})(janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre|january|february|march|april|june|july|august|september|october|november|december)(?!\p{L})/iu;

/**
 * Generic check: the title names a month, but nothing in the chart depends on the date except, at most, the date on
 * its axis: the whole period is shown (seen on 24/12: 5 charts out of 18 titled "January" over the year).
 * `ranges`: periods of the table's date columns; one that is about a month long anyway is not checked.
 */
export function titlePeriodWarning(config: Record<string, unknown>, ranges: Record<string, DateRange>): string | undefined {
  const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
  const month = typeof config.title === "string" ? MONTH_NAME.exec(config.title)?.[1] : undefined;
  const long = Object.entries(ranges).filter(([, r]) => r.min !== null && r.max !== null && Date.parse(r.max) - Date.parse(r.min) > 32 * 86_400_000).map(([c]) => c);
  if (month === undefined || long.length === 0) return undefined;
  const expressions = (typeof config.expressions === "object" && config.expressions !== null ? config.expressions : {}) as Record<string, unknown>;
  const ofDate = (c: string) => typeof expressions[c] === "string" && long.some((d) => mentions(expressions[c] as string, d));
  if (listOf(config.filter).some((f) => ofDate(String((f as unknown[])[0])) || long.includes(String((f as unknown[])[0])))) return undefined;
  // an axis or series by month: the title may name the first and last ones
  if ([...listOf(config.group_by), ...listOf(config.split_by)].map(String).some((c) => ofDate(c) && /month|%[mbB]/i.test(String(expressions[c])))) return undefined;
  const { min, max } = ranges[long[0]];
  return (
    `the title says "${month}", but no filter limits the date: the chart shows the whole period (${min} to ${max}). Add the period to the filters with update_chart (keep the other filters): ` +
    `two conditions on "${long[0]}", ">=" the first day and "<" the day after the last one.`
  );
}

/** Warnings for the model on a chart just made or changed (generic checks; none fails the call). */
async function chartWarnings(table: string, config: Record<string, unknown>, host: ToolHost): Promise<string | undefined> {
  const derived = host.state().derived.find((d) => derivedTableName(d.id) === table)?.spec;
  const ranges: Record<string, DateRange> = await host.sources().dateRanges(table).catch(() => ({}));
  const dates = Object.keys(ranges);
  // a derived table filtered on the date already holds that period
  const limited = derived?.filter.some((f) => dates.includes(f.column)) === true;
  const warnings = [await mixingWarning(table, config, host), textOrderWarning(config), stackedSimusWarning(config), scatteredDatesWarning(derived, dates, config), episodeCountWarning(derived, config), limited ? undefined : titlePeriodWarning(config, ranges), await timeAverageWarning(table, config, host)].filter((w) => w !== undefined);
  return warnings.length === 0 ? undefined : warnings.join(" Also: ");
}

/**
 * A new chart read from a table that covers a short period, when another table has the same rows over a longer one:
 * refused, like for a derived table (on 24/12, "in January" charted from a table of one week, without a word). Also a
 * sum over a daily table when an hourly one has the same rows: right in the hourly table whatever a daily row holds.
 */
async function refuseWrongTable(table: string, config: Record<string, unknown>, host: ToolHost, checks: { period: boolean; total: boolean }): Promise<void> {
  const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : []);
  const expressions = Object.values((config.expressions ?? {}) as Record<string, unknown>).map(String);
  const filters = listOf(config.filter) as [string, string, unknown][];
  const used = new Set([...listOf(config.columns), ...listOf(config.group_by), ...listOf(config.split_by), ...filters.map(([c]) => c)].map(String));
  const schema = await host.sources().schema(table);
  const needed = schema.map((c) => c.name).filter((c) => used.has(c) || expressions.some((e) => mentions(e, c)));
  const dimensions = new Set(schema.filter((c) => !isMeasureType(c.type) && !/^(DATE|TIME)/i.test(c.type)).map((c) => c.name));
  const where = filters
    .filter(([c, op]) => dimensions.has(c) && (op === "==" || op === "in"))
    .map(([column, , v]) => ({ column, values: (Array.isArray(v) ? v : [v]) as (string | number | boolean)[] }));
  if (checks.total) {
    const aggregates = (config.aggregates ?? {}) as Record<string, unknown>;
    const finer = listOf(config.columns).some((c) => aggregates[String(c)] === "sum") ? await host.sources().finerTable(table, needed, where) : undefined;
    if (finer !== undefined)
      throw new ToolError(
        `not made: ${table} has one row per day (or more), which may be the mean of its hours: a sum of these rows is then not a total. ` +
          `Make the same call again with "table": "${finer}", which has the same data with a finer time step. Only if the user asked for the daily table: aggregate "avg", and say that the values are daily means.`,
      );
  }
  if (!checks.period) return;
  const short = await host.sources().chartPeriodWarning(table, needed, where, filters.filter(([, , v]) => typeof v === "string").map(([column, , value]) => ({ column, value })));
  if (short?.better === undefined) return;
  throw new ToolError(
    `not made: ${short.text} Make the same call again with "table": "${short.better}". ` +
      "Only if the user asked for this table or this short period: keep it, and filter the date column within that period.",
  );
}

/** The settings that make two charts the same picture (the viewer adds defaults to the stored config). */
const SAME_CHART_KEYS = ["plugin", "columns", "group_by", "split_by", "filter", "aggregates", "expressions", "title", "sort"];
const sameChartKey = (table: string, config: Record<string, unknown>) =>
  JSON.stringify([table, ...SAME_CHART_KEYS.map((k) => {
    const v = config[k];
    return Array.isArray(v) && v.length === 0 ? undefined : v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0 ? undefined : v;
  })]);

const tabIdParam = { type: "string", description: "tab_id from create_tab or get_dashboard." };
const blockIdParam = { type: "string", description: "block_id from add_chart, add_text or get_dashboard." };
const besideParam = { type: "string", description: "Optional: block_id of a block (chart or text) alone on its row, to put this one beside it." };
const beforeRowParam = { type: "string", description: "Optional: row_id (see get_dashboard) of the row to put this block's new row just above." };
const afterRowParam = { type: "string", description: "Optional: row_id (see get_dashboard) of the row to put this block's new row just below." };
const placementParams = { beside_block_id: besideParam, before_row_id: beforeRowParam, after_row_id: afterRowParam };

/** beside_block_id / before_row_id / after_row_id of an add tool: at most one; none = new row at the bottom. */
function placementOf(input: Record<string, unknown>): { beside?: string; before?: string; after?: string } {
  const out = {
    ...(input.beside_block_id === undefined ? {} : { beside: str(input, "beside_block_id") }),
    ...(input.before_row_id === undefined ? {} : { before: str(input, "before_row_id") }),
    ...(input.after_row_id === undefined ? {} : { after: str(input, "after_row_id") }),
  };
  if (Object.keys(out).length > 1) throw new ToolError("give at most one of beside_block_id, before_row_id, after_row_id");
  return out;
}

const createTab: Tool = {
  definition: {
    name: "create_tab",
    description:
      "Creates a dashboard tab (it becomes the active one) and returns its tab_id. An empty tab with a default title (\"Tab 1\"...) is reused instead: renamed and moved to the end.",
    parameters: object({ title: { type: "string" } }, ["title"]),
  },
  run: (input, host) => {
    const out = host.dispatch({ type: "create_tab", title: str(input, "title", 100), reuseEmpty: true });
    return Promise.resolve({ tab_id: out.tabId, ...(out.reused ? { reused_empty_tab: true } : {}) });
  },
};

const renameTab: Tool = {
  definition: { name: "rename_tab", description: "Renames a tab.", parameters: object({ tab_id: tabIdParam, title: { type: "string" } }, ["tab_id", "title"]) },
  run: (input, host) => {
    host.dispatch({ type: "rename_tab", tabId: str(input, "tab_id"), title: str(input, "title", 100) });
    return Promise.resolve({ done: true });
  },
};

const selectTab: Tool = {
  definition: { name: "select_tab", description: "Shows a tab (makes it the active one).", parameters: object({ tab_id: tabIdParam }, ["tab_id"]) },
  run: (input, host) => {
    host.dispatch({ type: "select_tab", tabId: str(input, "tab_id") });
    return Promise.resolve({ done: true });
  },
};

const removeTab: Tool = {
  definition: { name: "remove_tab", description: "Removes a tab and its blocks (charts and texts).", parameters: object({ tab_id: tabIdParam }, ["tab_id"]) },
  run: (input, host) => {
    host.dispatch({ type: "remove_tab", tabId: str(input, "tab_id") });
    return Promise.resolve({ done: true });
  },
};

const addChart: Tool = {
  definition: {
    name: "add_chart",
    description:
      "Adds a chart to a tab: on a new row at the bottom, or on a new row just above (before_row_id) or below (after_row_id) a row, " +
      "or beside a block that is alone on its row (at most two per row). " +
      'Example, one line per simulation of the LOAD metric at one location: {table: "memory.all__view_hour_area", plugin: "Y Line", ' +
      'columns: ["metric_value"], group_by: ["view_date"], split_by: ["simu"], aggregates: {"metric_value": "avg"}, ' +
      'filter: [{column: "metric_id", op: "==", value: "LOAD"}, {column: "metric_location", op: "==", value: "fr_node"}]}. ' +
      "The settings are checked against the table: fix the call from the error message if it is refused.",
    parameters: object(
      { tab_id: tabIdParam, table: tableParam, ...placementParams, ...SPEC_PROPERTIES, ...SERIES_COLOR_PARAMS },
      ["tab_id", "table", "plugin", "columns"],
    ),
  },
  run: async (input, host) => {
    const tabId = str(input, "tab_id");
    const table = str(input, "table");
    const place = placementOf(input);
    if (!host.state().tabs.some((t) => t.id === tabId)) throw new ToolError(`tab "${tabId}" does not exist (see get_dashboard)`);
    const config = await chartConfig(specOf(input), await host.chartContext(table));
    const colors = seriesColorsOf(input, host);
    await refuseWrongTable(table, config, host, { period: true, total: true });
    // the same chart twice is a loop of the model (seen on 10/12: 45 identical charts), never a request
    const key = sameChartKey(table, config);
    for (const tab of host.state().tabs)
      for (const row of tab.rows)
        for (const b of row.blocks)
          if (b.kind === "chart" && sameChartKey(b.table, b.config) === key)
            throw new ToolError(`this chart already exists (block_id "${b.id}" in tab "${tab.title}"): do not add it again; change it with update_chart if needed`);
    const out = host.dispatch({ type: "add_chart", tabId, table, config, ...place });
    if (colors !== undefined && out.blockId !== undefined) host.dispatch({ type: "set_series_colors", blockId: out.blockId, ...colors });
    const added = out.blockId === undefined ? undefined : findChart(host.state(), out.blockId);
    const warning = [await chartWarnings(table, config, host), seriesColorsNote(config, added)].filter((w) => w !== undefined).join(" ") || undefined;
    return { tab_id: out.tabId, block_id: out.blockId, chart: chartSummary(config), ...(warning === undefined ? {} : { warning }) };
  },
};

const updateChart: Tool = {
  definition: {
    name: "update_chart",
    description:
      "Changes a chart: only the given settings are replaced (e.g. only `filter`), the others are kept. `table` moves the chart to another table. " +
      "A list setting is replaced as a whole: give the complete new list. The settings mean the same as in add_chart.",
    // the settings are those of add_chart: their descriptions are not repeated (shorter tool list for the model)
    parameters: object(
      { block_id: blockIdParam, table: { ...tableParam, description: "Optional: new table." }, ...SPEC_PROPERTIES_SHORT, ...SERIES_COLOR_PARAMS },
      ["block_id"],
    ),
  },
  run: async (input, host) => {
    const blockId = str(input, "block_id");
    const block = findChart(host.state(), blockId);
    const table = input.table === undefined ? block.table : str(input, "table");
    const spec = specOf(input);
    const colors = seriesColorsOf(input, host);
    if (Object.keys(spec).length === 0 && table === block.table && colors === undefined)
      throw new ToolError("nothing to change: give at least one chart setting, a table or series colours");
    const config = Object.keys(spec).length === 0 && table === block.table ? block.config : await chartConfig(spec, await host.chartContext(table), block.config);
    // not for a change of something else on a chart the user made that way
    if (spec.aggregates !== undefined || table !== block.table) await refuseWrongTable(table, config, host, { period: false, total: true });
    if (config !== block.config) host.dispatch({ type: "update_chart", blockId, config, origin: "assistant", ...(table === block.table ? {} : { table }) });
    if (colors !== undefined) host.dispatch({ type: "set_series_colors", blockId, ...colors });
    // colours only: the chart's own warnings were given when it changed
    const warning = [config === block.config ? undefined : await chartWarnings(table, config, host), seriesColorsNote(config, findChart(host.state(), blockId))].filter((w) => w !== undefined).join(" ") || undefined;
    return { block_id: blockId, table, chart: chartSummary(config), ...(warning === undefined ? {} : { warning }) };
  },
};

/** Text of a text block from the LLM: not empty, at most MAX_TEXT characters (kept as is). */
function textOf(input: Record<string, unknown>): string {
  const v = input.text;
  if (typeof v !== "string" || v.trim() === "") throw new ToolError(`"text" must be a non-empty string`);
  if (v.length > MAX_TEXT) throw new ToolError(`"text" is too long (${v.length} characters, at most ${MAX_TEXT})`);
  return v;
}

const textParam = {
  type: "string",
  description:
    `At most ${MAX_TEXT} characters. Markdown subset: "# ", "## ", "### " headings, "- " and "1. " lists, **bold**, *italic*, \`code\`, ` +
    "a blank line between paragraphs. No HTML, links or images (shown as plain text).",
};

const addText: Tool = {
  definition: {
    name: "add_text",
    description:
      "Adds a text block to a tab (a title, a comment, an explanation): on a new row (lower than a chart's) at the bottom, " +
      "or just above (before_row_id) or below (after_row_id) a row, e.g. a title above a chart with before_row_id = the chart's row_id; " +
      "or beside a block that is alone on its row (at most two per row). Returns its block_id.",
    parameters: object({ tab_id: tabIdParam, text: textParam, ...placementParams }, ["tab_id", "text"]),
  },
  run: (input, host) => {
    const out = host.dispatch({ type: "add_text", tabId: str(input, "tab_id"), text: textOf(input), ...placementOf(input) });
    return Promise.resolve({ tab_id: out.tabId, block_id: out.blockId, row_id: out.rowId });
  },
};

const updateText: Tool = {
  definition: {
    name: "update_text",
    description: "Replaces the whole text of a text block (give the complete new text: get_dashboard only shows its beginning).",
    parameters: object({ block_id: blockIdParam, text: textParam }, ["block_id", "text"]),
  },
  run: (input, host) => {
    const blockId = str(input, "block_id");
    if (findBlock(host.state(), blockId).kind !== "text") throw new ToolError(`block "${blockId}" is a chart, not a text block: use update_chart`);
    const text = textOf(input);
    host.dispatch({ type: "update_text", blockId, text });
    return Promise.resolve({ block_id: blockId, length: text.length });
  },
};

const removeBlock: Tool = {
  definition: { name: "remove_block", description: "Removes a block (chart or text).", parameters: object({ block_id: blockIdParam }, ["block_id"]) },
  run: (input, host) => {
    host.dispatch({ type: "remove_block", blockId: str(input, "block_id") });
    return Promise.resolve({ done: true });
  },
};

const moveBlock: Tool = {
  definition: {
    name: "move_block",
    description:
      "Moves a block (chart or text), within its tab or to another tab; its content and settings are kept (prefer it to removing and re-adding a block). " +
      "With beside_block_id: next to that block (on `side`, default right), which must be alone on its row (at most two blocks per row). " +
      "Otherwise the block gets its own row: just above the row before_row_id, just below the row after_row_id, or at the end of the tab with before_row_id \"end\", " +
      "or, with neither, just below its current row (this puts two side-by-side blocks one under the other), or at the end of tab_id when it is another tab. " +
      "A tab emptied by a move stays: remove it with remove_tab if it is no longer needed.",
    parameters: object(
      {
        block_id: blockIdParam,
        tab_id: { type: "string", description: "Optional: destination tab (default: the block's tab, or the tab of beside_block_id)." },
        beside_block_id: { type: "string", description: "Optional: put the block beside this one." },
        side: { type: "string", enum: ["left", "right"], description: "With beside_block_id: on which side (default right)." },
        before_row_id: { type: "string", description: 'Optional: row_id (see get_dashboard) of the row to put the block just above, or "end".' },
        after_row_id: { type: "string", description: "Optional: row_id (see get_dashboard) of the row to put the block just below." },
      },
      ["block_id"],
    ),
  },
  run: (input, host) => {
    const blockId = str(input, "block_id");
    const opt = (key: string) => (input[key] === undefined ? undefined : str(input, key));
    const beside = opt("beside_block_id");
    const before = opt("before_row_id");
    const after = opt("after_row_id");
    const tabId = opt("tab_id");
    const side = opt("side");
    if (side !== undefined && beside === undefined) throw new ToolError(`"side" needs beside_block_id`);
    if ([beside, before, after].filter((v) => v !== undefined).length > 1) throw new ToolError("give at most one of beside_block_id, before_row_id, after_row_id");
    const out = host.dispatch({
      type: "move_block",
      blockId,
      ...(tabId === undefined ? {} : { tabId }),
      ...(beside === undefined ? {} : { beside, side: side === "left" ? "left" : "right" }),
      ...(before === undefined ? {} : { before: before === "end" ? null : before }),
      ...(after === undefined ? {} : { after }),
    });
    return Promise.resolve({ block_id: blockId, tab_id: out.tabId, row_id: out.rowId });
  },
};

const resizeBlock: Tool = {
  definition: {
    name: "resize_block",
    description:
      `Changes the size of a block's row (chart or text): height in px (${LAYOUT.minHeight} to ${LAYOUT.maxHeight} for a row with a chart, default ${LAYOUT.defaultHeight}; ` +
      `${LAYOUT.minTextHeight} to ${LAYOUT.maxHeight} for a row of texts only; both blocks of a pair share it), or "auto" for a row of texts only: ` +
      `it fits its content (the default for a new text; only set a height for a text when the user asks); ` +
      `width in % of the tab (${LAYOUT.minWidth} to 100), only for a block alone on its row, or "full"; ` +
      `split: % of the width given to the left block of a pair (${LAYOUT.minSplit} to ${LAYOUT.maxSplit}).`,
    parameters: object(
      {
        block_id: blockIdParam,
        height: { anyOf: [{ type: "number" }, { type: "string", enum: ["auto"] }] },
        width: { anyOf: [{ type: "number" }, { type: "string", enum: ["full"] }] },
        split: { type: "number" },
      },
      ["block_id"],
    ),
  },
  run: (input, host) => {
    const blockId = str(input, "block_id");
    const row = host
      .state()
      .tabs.flatMap((t) => t.rows)
      .find((r) => r.blocks.some((b) => b.id === blockId));
    if (row === undefined) throw new ToolError(`block "${blockId}" does not exist (see get_dashboard)`);
    const pair = row.blocks.length === 2;
    if (input.width !== undefined && pair) throw new ToolError("width applies to a block alone on its row; for a pair, use split");
    if (input.split !== undefined && !pair) throw new ToolError("split applies to two blocks side by side; for a block alone, use width");
    const num = (key: string) => {
      const v = input[key];
      if (typeof v !== "number" || !Number.isFinite(v)) throw new ToolError(`"${key}" must be a number`);
      return v;
    };
    host.dispatch({
      type: "resize_row",
      rowId: row.id,
      ...(input.height === undefined ? {} : { height: input.height === "auto" ? null : num("height") }),
      ...(input.width === undefined ? {} : { width: input.width === "full" ? null : num("width") }),
      ...(input.split === undefined ? {} : { split: num("split") }),
    });
    const updated = host.state().tabs.flatMap((t) => t.rows).find((r) => r.id === row.id);
    return Promise.resolve({ block_id: blockId, row_id: row.id, height: updated?.height ?? "auto", ...(pair ? { split: updated?.split } : { width: updated?.width ?? "full" }) });
  },
};

// --- derived tables: the model gives parameters, the backend writes the SQL (backend/derived.ts)

const filterParam = (table: string) => ({
  type: "array",
  description: `Conditions on the columns of ${table}, all required (AND), e.g. [{"column": "metric_id", "op": "==", "value": "LOAD"}]. Dates as "YYYY-MM-DD" or "YYYY-MM-DD HH:MM".`,
  items: object({ column: { type: "string" }, op: { type: "string", enum: DERIVED_FILTER_OPS }, value: { description: 'A list for "in" / "not in"; omitted for "is null".' } }, ["column", "op"]),
});
const columnList = (description: string) => ({ type: "array", items: { type: "string" }, description });
const nameParam = { type: "string", description: "Readable name, shown to the user in the Sources panel; not the name of another derived table." };
const replaceParam = { type: "boolean", description: "true: change the derived table that already has this name (e.g. to fix its filter); its charts follow." };
const sourceParam = { ...tableParam, description: `${tableParam.description} Not a derived table.` };

/**
 * Definitions made by the assistant's own calls. One that no chart uses yet may be corrected under the same name
 * without `replace` (on 24/12 the refusal cost a round each time, or left unused tables behind); a table made or
 * edited by the user, or already charted, still needs it. By identity: an edit makes a new definition.
 */
const ownSpecs = new WeakSet<DerivedSpec>();

/** Creates (or replaces) a derived table, waits until it is computed, and describes it to the model. */
async function makeDerived(input: Record<string, unknown>, raw: Record<string, unknown>, host: ToolHost, use: (spec: DerivedSpec) => string): Promise<unknown> {
  const name = str(input, "name", 60);
  const spec = parseDerivedSpec(raw);
  const all = host.state().derived;
  // the same parameters under another name: that table is given back (on 24/12, up to 3 identical tables in one run)
  const twin = all.find((d) => JSON.stringify(d.spec) === JSON.stringify(spec));
  const existing = twin ?? all.find((d) => d.name.toLowerCase() === name.toLowerCase());
  const existingTable = existing === undefined ? "" : derivedTableName(existing.id);
  const charted = host.state().tabs.some((t) => t.rows.some((r) => r.blocks.some((b) => "table" in b && b.table === existingTable)));
  const same = twin !== undefined;
  if (existing !== undefined && !same && input.replace !== true && (charted || !ownSpecs.has(existing.spec)))
    throw new ToolError(`a derived table named "${name}" already exists with other parameters (${existingTable}): choose another name, or make the same call again with replace: true to change it and its charts`);
  // refused rather than warned: the model read such a warning and kept the short table, 2 times out of 4 (24/12)
  // or took the way out when it was offered one, 4 times out of 6. A condition on the date says the period is wanted.
  if (!same) {
    const short = (await host.sources().periodWarnings(spec)).find((w) => w.better !== undefined);
    if (short !== undefined)
      throw new ToolError(
        `not made: ${short.text} Make the same call again with "${spec.kind === "join" ? (spec.table === spec.other ? 'table" and "other' : "other") : "table"}": "${short.better}". ` +
          "Only if the user asked for this table or this short period: keep it, and add the period to the filter (conditions on the date column).",
      );
  }
  const out = twin !== undefined ? { derivedId: twin.id, table: existingTable } : await host.dispatchDerived(existing === undefined ? { type: "add_derived", name, spec } : { type: "update_derived", id: existing.id, name: existing.name, spec });
  const id = out.derivedId ?? "";
  try {
    await host.sources().derivedReady(id);
  } catch (e) {
    // a table that cannot be computed is not left behind
    if (existing === undefined && host.state().derived.some((d) => d.id === id)) await host.dispatchDerived({ type: "remove_derived", id });
    throw e;
  }
  const made = host.state().derived.find((d) => d.id === id)?.spec;
  if (!same && made !== undefined) ownSpecs.add(made);
  const table = out.table ?? "";
  if (twin !== undefined)
    return { table, unchanged: `nothing was made: the table "${twin.name}" already has exactly these parameters, and it is complete. Do not make it again: the next step is the chart (create_tab, add_chart on this table).`, how_to_use: use(spec) };
  const warnings = await host.sources().derivedWarnings(spec);
  return {
    table,
    columns: (await host.sources().schema(table)).map((c) => `${c.name} (${c.type})`),
    how_to_use: use(spec),
    ...(warnings.length === 0 ? {} : { warning: warnings.join(" Also: ") }),
  };
}

const createJoin: Tool = {
  definition: {
    name: "create_join",
    description:
      "Makes a derived table that combines two tables of the same simulation: the rows of `table`, with one more column computed from `other` for the same key (e.g. same date and scenario). " +
      "Use it to show a measure of one table in the situation described by another one. By default only the rows of `table` whose key is found in `other` under its filter are kept: " +
      'e.g. the flows at the times when a place is in failure: {name: "Flows during failures", table: "memory.simu_1__view_hour_link", other: "memory.simu_1__view_hour_area", ' +
      'filter: [{column: "metric_id", op: "==", value: "LOLD"}, {column: "metric_location", op: "==", value: "fr_node"}, {column: "metric_value", op: ">", value: 0}], column: "metric_value", aggregate: "max", as: "failure"}. ' +
      "Then make charts on the returned table, with filters on the columns of `table` as usual. Use tables with the same time step (hourly with hourly).",
    parameters: object(
      {
        name: nameParam,
        table: { ...sourceParam, description: `The table whose rows are shown. ${sourceParam.description}` },
        other: { ...sourceParam, description: "The table that gives the condition or the extra column; same folder as `table` (or both combined tables). May be the same table." },
        on: columnList(
          "Columns with the same value in both tables. Leave it out: the application takes every common column that has several values in `other` under the filter (the date, the scenario...). Columns you forget are added.",
        ),
        filter: filterParam("`other`"),
        column: { type: "string", description: "Column of `other` added to each row." },
        aggregate: { type: "string", enum: JOIN_AGGREGATES, description: "One value per key when `other` has several rows for it. Default avg." },
        as: { type: "string", description: 'Name of the added column, e.g. "failure"; not a column of `table`.' },
        keep: { type: "string", enum: ["matched", "all"], description: '"matched" (default): only the rows of `table` whose key is found in `other` under the filter; "all": every row, the added column being empty when not found.' },
        replace: replaceParam,
      },
      ["name", "table", "other", "filter", "column", "as"],
    ),
  },
  run: async (input, host) => {
    const raw: Record<string, unknown> = { ...input, kind: "join", on: Array.isArray(input.on) && input.on.length > 0 ? input.on : ["-"] };
    if (Array.isArray(input.on) && input.on.length > 0) {
      // a forgotten key (the scenario, seen on 24/12) would give every scenario the situation of the others
      const draft = parseDerivedSpec(raw);
      if (draft.kind === "join") raw.on = [...new Set([...draft.on, ...((await host.sources().suggestJoinKeys(draft.table, draft.other, draft.filter).catch(() => null)) ?? [])])];
    } else {
      const draft = parseDerivedSpec(raw);
      if (draft.kind !== "join") throw new ToolError("not a join");
      const keys = await host.sources().suggestJoinKeys(draft.table, draft.other, draft.filter);
      if (keys === null) throw new ToolError(`the join columns could not be found in time: give "on" (the date column and every common column that identifies a case, such as the scenario)`);
      if (keys.length === 0 && !isCombinedTable(draft.table)) {
        const [reason] = await host.sources().derivedWarnings({ ...draft, on: [] });
        throw new ToolError(reason?.startsWith("no row") ? reason : `no common column has several values in ${draft.other} under this filter: check its values with distinct_values, or give "on"`);
      }
      raw.on = keys.length === 0 ? ["simu"] : keys;
    }
    return makeDerived(input, raw, host, (spec) =>
      spec.kind === "join"
        ? `Joined on ${withSimu(spec.table, spec.on).join(", ")}. Chart it like ${spec.table}: same columns, plus "${spec.as}"${spec.keep === "matched" ? "; only the matching rows are in it, so no filter on the situation is needed" : ""}. The table is complete: next, add_chart on it. Choosing places or categories, and computed columns such as the hour, are done in the chart (filter, expressions), not with another join.`
        : "",
    );
  },
};

const createDurationCurve: Tool = {
  definition: {
    name: "create_duration_curve",
    description:
      'Makes a derived table with the values of a measure in decreasing order (duration curve, "monotone" in French), sampled at `points` ranks, one curve per combination of `series`. ' +
      "Its columns: the series, percent (0 to 100: share of the values at or above the point) and the measure. By default the values of all the scenarios are sorted together (each hour of each scenario is one value). " +
      'E.g. {name: "Load duration curve FR", table: "memory.simu_1__view_hour_area", measure: "metric_value", filter: [{column: "metric_id", op: "==", value: "LOAD"}, {column: "metric_location", op: "==", value: "fr_node"}]}.',
    parameters: object(
      {
        name: nameParam,
        table: sourceParam,
        measure: { type: "string", description: "Measure column to sort." },
        filter: filterParam("the table"),
        series: columnList('One curve per value of these columns (e.g. ["metric_location"]); a combined table always has one per simu.'),
        average_per: { type: "string", description: "Optional, only if the user asks for the curve of the average scenario: the date column; the values are then averaged per date (over the scenarios) before the sort, which flattens the peaks." },
        points: { type: "integer", minimum: POINTS_RANGE.min, maximum: POINTS_RANGE.max, description: `Points per curve, default ${DEFAULT_POINTS}.` },
        replace: replaceParam,
      },
      ["name", "table", "measure", "filter"],
    ),
  },
  run: (input, host) =>
    makeDerived(input, { ...input, kind: "duration_curve", averagePer: input.average_per }, host, (spec) =>
      spec.kind === "duration_curve"
        ? `Y Line, group_by ["percent"], columns ["${spec.measure}"], aggregates {"${spec.measure}": "avg"}${withSimu(spec.table, spec.series).length > 0 ? `, split_by ${JSON.stringify(withSimu(spec.table, spec.series))}` : ""}. The filters are already applied: none on the chart.`
        : "",
    ),
};

const createEpisodes: Tool = {
  definition: {
    name: "create_episodes",
    description:
      "Makes a derived table counting the episodes (runs of consecutive time steps) where a measure meets a condition, by duration. Its columns: the series, duration (number of time steps: hours for an hourly table), " +
      "episodes (total count) and episodes_avg (count / number of runs, i.e. the mean per scenario). Not for a total number of hours: sum the measure of the data table for that. " +
      'E.g. {name: "Failure episodes FR", table: "memory.simu_1__view_hour_area", measure: "metric_value", op: ">", value: 0, date: "view_date", runs: ["scenario_id"], filter: [{column: "metric_id", op: "==", value: "LOLD"}, {column: "metric_location", op: "==", value: "fr_node"}]}.',
    parameters: object(
      {
        name: nameParam,
        table: sourceParam,
        measure: { type: "string", description: "Measure column tested at each time step." },
        op: { type: "string", enum: [">", ">=", "<", "<=", "==", "!="] },
        value: { type: "number", description: "Threshold of the condition." },
        date: { type: "string", description: "Date column that orders the time steps." },
        runs: columnList("Columns that identify independent histories: the scenario column. An episode never spans two of them."),
        filter: filterParam("the table"),
        series: columnList("One result per value of these columns; a combined table always has one per simu."),
        replace: replaceParam,
      },
      ["name", "table", "measure", "op", "value", "date", "runs", "filter"],
    ),
  },
  run: (input, host) =>
    makeDerived(input, { ...input, kind: "episodes" }, host, (spec) => {
      const series = spec.kind === "episodes" ? withSimu(spec.table, spec.series) : [];
      const bars = series.length === 0 ? 'group_by ["duration"]' : `group_by ${JSON.stringify(["duration", ...series])}, split_by ${JSON.stringify(series)} (the series in both: bars side by side, not stacked)`;
      return `Y Bar, ${bars}, columns ["episodes_avg"], aggregates {"episodes_avg": "sum"}, group_rollup_mode "flat". The filters are already applied: none on the chart.`;
    }),
};

const removeDerived: Tool = {
  definition: { name: "remove_derived_table", description: "Removes a derived table made before (its charts would then show no data: change or remove them too).", parameters: object({ table: { type: "string", description: "Table name, as given by list_sources." } }, ["table"]) },
  run: async (input, host) => {
    const table = str(input, "table");
    const d = host.sources().get().derived.find((x) => x.table === table);
    if (d === undefined) throw new ToolError(`"${table}" is not a derived table (see list_sources)`);
    await host.dispatchDerived({ type: "remove_derived", id: d.id });
    return { done: true };
  },
};

export const WRITE_TOOLS: Tool[] = [createJoin, createDurationCurve, createEpisodes, removeDerived, createTab, renameTab, selectTab, removeTab, addChart, updateChart, addText, updateText, removeBlock, moveBlock, resizeBlock];
export const ALL_TOOLS: Tool[] = [...READ_TOOLS, ...WRITE_TOOLS];

/** Result of a tool call, as sent back to the LLM (JSON text). */
export type ToolOutcome = { ok: true; result: unknown } | { ok: false; error: string };

/**
 * Runs a tool call from the LLM. Every failure becomes an error result for the LLM (wrong input, unknown
 * table...), never an exception: the conversation goes on and the model can fix its call.
 */
export async function runTool(tools: Tool[], name: string, input: unknown, host: ToolHost): Promise<ToolOutcome> {
  const tool = tools.find((t) => t.definition.name === name);
  if (tool === undefined) return { ok: false, error: `unknown tool "${name}" (tools: ${tools.map((t) => t.definition.name).join(", ")})` };
  if (input === undefined || typeof input !== "object" || input === null || Array.isArray(input))
    return { ok: false, error: "the tool arguments must be a JSON object" };
  const args: Record<string, unknown> = { ...input };
  for (const [alias, key] of Object.entries(tool.aliases ?? {}))
    if (alias in args && !(key in args)) {
      args[key] = args[alias];
      delete args[alias];
    }
  // an unknown argument is refused, not ignored: the model must not believe it was applied (e.g. "expressions")
  const known = Object.keys((tool.definition.parameters.properties ?? {}));
  const unknown = Object.keys(args).filter((k) => !known.includes(k));
  if (unknown.length > 0)
    return { ok: false, error: `unknown argument(s) ${unknown.map((k) => `"${k}"`).join(", ")}; ${name} accepts: ${known.join(", ") || "no argument"}` };
  try {
    return { ok: true, result: await tool.run(args, host) };
  } catch (e) {
    return { ok: false, error: withoutRoot(e instanceof Error ? e.message : String(e), host.sources().root) };
  }
}

/** DuckDB errors may quote file paths: the local path of the data root is not sent to the LLM. */
function withoutRoot(message: string, root: string): string {
  let out = message;
  for (const variant of [root, root.replaceAll("\\", "/")]) out = out.split(variant).join("<data root>");
  return out;
}
