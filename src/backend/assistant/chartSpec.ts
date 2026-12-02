// Chart specification given by the LLM -> viewer config, checked in three layers before it reaches the state:
// 1. our own checks: plugin, columns of the table's schema, aggregates and filter operators supported by the
//    DuckDB virtual server for each column type, filter value types, aggregates required when grouping;
// 2. Perspective's `validate("viewer", ...)` (shape of the config only);
// 3. a dry run of the virtual server (`tableDescribe`: a DESCRIBE of the generated SQL, nothing is read),
//    which catches what DuckDB itself would refuse.
// No `expressions` (they would be SQL run as is by the handler): every column must exist in the table.
import { validate } from "@perspective-dev/client";
import type { ViewerConfig } from "../../shared/state.ts";
import { ToolError } from "./errors.ts";

/** Perspective column types, as reported by the virtual server's tableSchema. */
export type ColumnType = "integer" | "float" | "string" | "boolean" | "date" | "datetime";

/** What the checks need about the table and the virtual server. */
export type ChartContext = {
  table: string;
  /** Column name -> Perspective type. */
  schema: Record<string, ColumnType>;
  /** Per column type: supported aggregates and filter operators (virtual server features). */
  aggregates: Partial<Record<ColumnType, string[]>>;
  filterOps: Partial<Record<ColumnType, string[]>>;
  /** Dry run of a view config; resolves to the error message, if any. */
  describe: (viewConfig: Record<string, unknown>) => Promise<string | undefined>;
};

/** Plugins registered by the UI (viewer-datagrid, viewer-charts) that make sense here. */
export const PLUGINS = ["Datagrid", "Y Line", "Y Bar", "X Bar", "Y Area", "Y Scatter", "X/Y Line", "X/Y Scatter", "Heatmap", "Treemap", "Sunburst"];
/** Aggregates offered to the LLM (the virtual server supports more; those are checked per type). */
export const AGGREGATES = ["sum", "avg", "min", "max", "count", "any_value", "last"];
const NO_VALUE_OPS = new Set(["is null", "is not null"]);
const LIST_OPS = new Set(["in", "not in"]);
const MAX_GROUP_BY = 3;
const MAX_SPLIT_BY = 2;
const MAX_COLUMNS = 20;
const MAX_FILTERS = 10;
const MAX_LIST = 200;
const MAX_TITLE = 100;
/** Dates in filters: "2026-01-02", "2026-01-02 13:00" or "2026-01-02 13:00:00" (UTC, as shown by the charts). */
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?)?$/;

/** The chart keys the LLM can set (all optional for update_chart). */
export const SPEC_KEYS = ["plugin", "columns", "group_by", "split_by", "filter", "aggregates", "sort", "title"] as const;

/** JSON Schema of the chart specification, shared by add_chart and update_chart. */
export const SPEC_PROPERTIES: Record<string, unknown> = {
  plugin: { type: "string", enum: PLUGINS, description: 'Chart type. "Y Line" for time series, "Datagrid" for a table.' },
  columns: {
    type: "array",
    items: { type: "string" },
    description: 'Columns shown: for a chart, the measure(s) to plot, e.g. ["metric_value"]; for a Datagrid, the columns to display.',
  },
  group_by: { type: "array", items: { type: "string" }, description: 'Row grouping, e.g. ["view_date"] for the x axis of a time series.' },
  split_by: { type: "array", items: { type: "string" }, description: 'One series per value, e.g. ["simu"] for one line per simulation.' },
  filter: {
    type: "array",
    description: 'Conditions, all required (AND). Dates as "YYYY-MM-DD" or "YYYY-MM-DD HH:MM".',
    items: {
      type: "object",
      properties: {
        column: { type: "string" },
        op: { type: "string", description: '"==", "!=", ">", ">=", "<", "<=", "in", "not in", "contains", "is null"...' },
        value: { description: 'A string, number or boolean; a list for "in" / "not in"; omitted for "is null".' },
      },
      required: ["column", "op"],
      additionalProperties: false,
    },
  },
  aggregates: {
    type: "object",
    additionalProperties: { type: "string", enum: AGGREGATES },
    description: 'Aggregate per shown column, REQUIRED for every column when group_by is set, e.g. {"metric_value": "sum"}.',
  },
  sort: {
    type: "array",
    items: {
      type: "object",
      properties: { column: { type: "string" }, direction: { type: "string", enum: ["asc", "desc"] } },
      required: ["column", "direction"],
      additionalProperties: false,
    },
  },
  title: { type: "string", description: "Chart title." },
};

function strings(v: unknown, key: string, max: number): string[] {
  if (!Array.isArray(v) || v.length > max || !v.every((x) => typeof x === "string" && x !== ""))
    throw new ToolError(`"${key}" must be a list of at most ${max} column names`);
  return v as string[];
}

/** Builds the chart keys from the LLM's spec (only the keys it gives). Throws a ToolError. */
function specToConfig(spec: Record<string, unknown>): ViewerConfig {
  const config: ViewerConfig = {};
  for (const key of Object.keys(spec)) if (!(SPEC_KEYS as readonly string[]).includes(key)) throw new ToolError(`unknown chart setting "${key}"`);
  if (spec.plugin !== undefined) {
    if (typeof spec.plugin !== "string" || !PLUGINS.includes(spec.plugin)) throw new ToolError(`"plugin" must be one of: ${PLUGINS.join(", ")}`);
    config.plugin = spec.plugin;
  }
  if (spec.columns !== undefined) config.columns = strings(spec.columns, "columns", MAX_COLUMNS);
  if (spec.group_by !== undefined) config.group_by = strings(spec.group_by, "group_by", MAX_GROUP_BY);
  if (spec.split_by !== undefined) config.split_by = strings(spec.split_by, "split_by", MAX_SPLIT_BY);
  if (spec.aggregates !== undefined) {
    const a = spec.aggregates;
    if (typeof a !== "object" || a === null || Array.isArray(a)) throw new ToolError(`"aggregates" must be an object {column: aggregate}`);
    config.aggregates = { ...(a as Record<string, unknown>) };
  }
  if (spec.filter !== undefined) {
    if (!Array.isArray(spec.filter) || spec.filter.length > MAX_FILTERS) throw new ToolError(`"filter" must be a list of at most ${MAX_FILTERS} conditions`);
    config.filter = spec.filter.map((f: unknown) => {
      if (typeof f !== "object" || f === null) throw new ToolError(`each filter must be {column, op, value}`);
      const { column, op, value } = f as Record<string, unknown>;
      return value === undefined ? [column, op] : [column, op, value];
    });
  }
  if (spec.sort !== undefined) {
    if (!Array.isArray(spec.sort) || spec.sort.length > MAX_COLUMNS) throw new ToolError(`"sort" must be a list of {column, direction}`);
    config.sort = spec.sort.map((s: unknown) => {
      if (typeof s !== "object" || s === null) throw new ToolError(`each sort must be {column, direction}`);
      const { column, direction } = s as Record<string, unknown>;
      return [column, direction];
    });
  }
  if (spec.title !== undefined) {
    if (typeof spec.title !== "string" || spec.title.length > MAX_TITLE) throw new ToolError(`"title" must be a string of at most ${MAX_TITLE} characters`);
    config.title = spec.title;
  }
  return config;
}

/** Checks a complete chart config against the table. Returns the config, with filter values normalized. */
async function check(config: ViewerConfig, ctx: ChartContext): Promise<ViewerConfig> {
  const names = Object.keys(ctx.schema);
  const typeOf = (column: unknown, where: string): ColumnType => {
    if (typeof column !== "string" || !(column in ctx.schema))
      throw new ToolError(`${where}: column "${String(column)}" does not exist in ${ctx.table} (columns: ${names.join(", ")})`);
    return ctx.schema[column];
  };
  const list = (key: string) => (Array.isArray(config[key]) ? (config[key] as unknown[]) : []);

  if (typeof config.plugin !== "string" || !PLUGINS.includes(config.plugin)) throw new ToolError(`"plugin" is required, one of: ${PLUGINS.join(", ")}`);
  const columns = list("columns");
  if (columns.length === 0) throw new ToolError(`"columns" must list at least one column`);
  for (const key of ["columns", "group_by", "split_by"]) for (const c of list(key)) typeOf(c, `"${key}"`);
  if (config.expressions !== undefined && Object.keys(config.expressions as object).length > 0)
    throw new ToolError("computed columns (expressions) are not supported");

  const aggregates = (config.aggregates ?? {}) as Record<string, unknown>;
  for (const [column, agg] of Object.entries(aggregates)) {
    const type = typeOf(column, `"aggregates"`);
    const allowed = (ctx.aggregates[type] ?? []).filter((a) => AGGREGATES.includes(a) || a === agg);
    if (typeof agg !== "string" || !(ctx.aggregates[type] ?? []).includes(agg))
      throw new ToolError(`"aggregates": "${String(agg)}" is not valid for column "${column}" (${type}); use one of: ${allowed.join(", ")}`);
  }
  // the DuckDB virtual server's default aggregate is not a sum (any value of the group): always explicit
  if (list("group_by").length > 0) {
    const missing = columns.filter((c) => typeof c === "string" && aggregates[c] === undefined);
    if (missing.length > 0) throw new ToolError(`"aggregates" must give an aggregate for every shown column when group_by is set (missing: ${missing.join(", ")})`);
  }

  const filter = list("filter").map((f) => {
    const [column, op, value] = f as unknown[];
    const type = typeOf(column, `"filter"`);
    const ops = ctx.filterOps[type] ?? [];
    if (typeof op !== "string" || !ops.includes(op)) throw new ToolError(`"filter" on "${String(column)}" (${type}): operator "${String(op)}" is not valid; use one of: ${ops.join(", ")}`);
    if (NO_VALUE_OPS.has(op)) return [column, op];
    const one = (v: unknown): unknown => {
      if (type === "string") {
        if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
      } else if (type === "integer" || type === "float") {
        if (typeof v === "number" && Number.isFinite(v)) return v;
        if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
      } else if (type === "boolean") {
        if (typeof v === "boolean") return v;
      } else if (typeof v === "string" && (type === "date" ? DATE_RE : DATETIME_RE).test(v.trim())) {
        return v.trim().replace("T", " ");
      }
      const expected = type === "date" ? 'a date "YYYY-MM-DD"' : type === "datetime" ? 'a date "YYYY-MM-DD" or "YYYY-MM-DD HH:MM"' : `a ${type}`;
      throw new ToolError(`"filter" on "${String(column)}": value ${JSON.stringify(v)} must be ${expected}`);
    };
    if (LIST_OPS.has(op)) {
      if (!Array.isArray(value) || value.length === 0 || value.length > MAX_LIST) throw new ToolError(`"filter" with "${op}" needs a list of values`);
      return [column, op, value.map(one)];
    }
    if (value === undefined) throw new ToolError(`"filter" on "${String(column)}" with "${op}" needs a value`);
    return [column, op, one(value)];
  });

  const sort = list("sort").map((s) => {
    const [column, direction] = s as unknown[];
    typeOf(column, `"sort"`);
    if (direction !== "asc" && direction !== "desc") throw new ToolError(`"sort" direction must be "asc" or "desc"`);
    return [column, direction];
  });

  const checked: ViewerConfig = { ...config, filter, sort, aggregates };
  try {
    await validate("viewer", checked);
  } catch (e) {
    throw new ToolError(`invalid chart settings: ${e instanceof Error ? e.message : String(e)}`);
  }
  const error = await ctx.describe({
    columns,
    group_by: list("group_by"),
    split_by: list("split_by"),
    filter,
    sort,
    aggregates,
    expressions: {},
  });
  if (error !== undefined) throw new ToolError(`the data source refuses these chart settings: ${error.split("\n")[0]}`);
  return checked;
}

/**
 * Viewer config for a new chart (`base` undefined) or a changed one (`base`: its current config, whose other
 * keys, such as styling, are kept). Throws a ToolError with a message meant for the LLM.
 */
export async function chartConfig(spec: Record<string, unknown>, ctx: ChartContext, base?: ViewerConfig): Promise<ViewerConfig> {
  const changes = specToConfig(spec);
  const config: ViewerConfig = { ...(base ?? {}), ...changes };
  // a new plugin reads columns differently: its own styling settings would not apply
  if (base !== undefined && changes.plugin !== undefined && changes.plugin !== base.plugin) delete config.plugin_config;
  delete config.table;
  return check(config, ctx);
}

/** The chart keys worth showing to the LLM (the rest is styling). */
export function chartSummary(config: ViewerConfig): Record<string, unknown> {
  return Object.fromEntries(SPEC_KEYS.filter((k) => config[k] !== undefined).map((k) => [k, config[k]]));
}
