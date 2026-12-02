// Chart specification given by the LLM -> viewer config, checked in three layers before it reaches the state:
// 1. our own checks: plugin, columns of the table's schema, aggregates and filter operators supported by the
//    DuckDB virtual server for each column type, filter value types, aggregates required when grouping;
// 2. Perspective's `validate("viewer", ...)` (shape of the config only);
// 3. a dry run of the virtual server (`tableDescribe`: a DESCRIBE of the generated SQL, nothing is read),
//    which catches what DuckDB itself would refuse.
// No free `expressions` from the LLM (they are SQL run as is by the handler): it asks for derived columns
// ({name, column, part}) and the backend writes their SQL from fixed templates. Expressions already in a chart
// (made by the user in the viewer) are kept as they are unless `derived` replaces them.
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
  /** Dry run of a view config: the error message, if any, and the types of its expressions. */
  describe: (viewConfig: Record<string, unknown>) => Promise<{ error?: string; expressionSchema: Record<string, ColumnType> }>;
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

/**
 * Derived columns: DuckDB SQL templates applied to one date column (quoted by the backend). Integer parts are
 * cast to INTEGER (DuckDB returns BIGINT, which Perspective shows as a float).
 */
const DERIVED_PARTS: Record<string, { sql: (col: string) => string; types: ColumnType[] }> = {
  date: { sql: (c) => `CAST(${c} AS DATE)`, types: ["date", "datetime"] },
  hour: { sql: (c) => `CAST(hour(${c}) AS INTEGER)`, types: ["datetime"] },
  day_of_week: { sql: (c) => `CAST(isodow(${c}) AS INTEGER)`, types: ["date", "datetime"] },
  week: { sql: (c) => `CAST(week(${c}) AS INTEGER)`, types: ["date", "datetime"] },
  month: { sql: (c) => `CAST(month(${c}) AS INTEGER)`, types: ["date", "datetime"] },
  year: { sql: (c) => `CAST(year(${c}) AS INTEGER)`, types: ["date", "datetime"] },
};
const DERIVED_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
const MAX_DERIVED = 6;
const quoteColumn = (name: string) => `"${name.replaceAll('"', '""')}"`;
const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The chart keys the LLM can set (all optional for update_chart). */
export const SPEC_KEYS = ["plugin", "columns", "group_by", "split_by", "filter", "aggregates", "sort", "title", "derived"] as const;

/** JSON Schema of the chart specification, shared by add_chart and update_chart. */
export const SPEC_PROPERTIES: Record<string, unknown> = {
  plugin: { type: "string", enum: PLUGINS, description: 'Chart type. "Y Line" for time series, "Datagrid" for a table, "Heatmap" for a grid (group_by = X axis, split_by = Y axis).' },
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
  derived: {
    type: "array",
    description:
      "Columns computed from a date column, then used by their name in columns, group_by, split_by, filter or sort. " +
      'Parts: "date" (the calendar day, e.g. 2026-01-02: the date without the time), "hour" (0-23), "day_of_week" (1 = Monday ... 7 = Sunday), "week" (ISO week number), "month" (1-12), "year". ' +
      'E.g. [{"name": "day", "column": "view_date", "part": "date"}, {"name": "hour", "column": "view_date", "part": "hour"}]. ' +
      "Replaces all the computed columns of the chart: give the complete list.",
    items: {
      type: "object",
      properties: {
        name: { type: "string", description: "New column name (letters, digits, _), not an existing column." },
        column: { type: "string", description: "A date or datetime column of the table." },
        part: { type: "string", enum: Object.keys(DERIVED_PARTS) },
      },
      required: ["name", "column", "part"],
      additionalProperties: false,
    },
  },
};

/** Derived columns -> viewer expressions (DuckDB SQL written here, never by the LLM). Throws a ToolError. */
function derivedExpressions(v: unknown, ctx: ChartContext): Record<string, string> {
  if (!Array.isArray(v) || v.length > MAX_DERIVED) throw new ToolError(`"derived" must be a list of at most ${MAX_DERIVED} {name, column, part}`);
  const expressions: Record<string, string> = {};
  for (const d of v) {
    if (typeof d !== "object" || d === null || Array.isArray(d)) throw new ToolError(`each "derived" item must be {name, column, part}`);
    const { name, column, part, ...rest } = d as Record<string, unknown>;
    if (Object.keys(rest).length > 0) throw new ToolError(`"derived": unknown key(s) ${Object.keys(rest).join(", ")}; only name, column, part`);
    if (typeof name !== "string" || !DERIVED_NAME_RE.test(name)) throw new ToolError(`"derived": name ${JSON.stringify(name)} must be letters, digits and _ (at most 40)`);
    if (name in ctx.schema) throw new ToolError(`"derived": "${name}" is already a column of ${ctx.table}; choose another name`);
    if (name in expressions) throw new ToolError(`"derived": "${name}" is given twice`);
    if (typeof part !== "string" || !(part in DERIVED_PARTS)) throw new ToolError(`"derived": part must be one of: ${Object.keys(DERIVED_PARTS).join(", ")}`);
    const dates = Object.keys(ctx.schema).filter((c) => DERIVED_PARTS[part].types.includes(ctx.schema[c]));
    if (typeof column !== "string" || !dates.includes(column))
      throw new ToolError(`"derived": "${part}" needs one of these columns of ${ctx.table}: ${dates.join(", ") || "(none)"}; got ${JSON.stringify(column)}`);
    expressions[name] = DERIVED_PARTS[part].sql(quoteColumn(column));
  }
  return expressions;
}

/** Viewer expressions -> derived columns, for the LLM (an expression made by the user in the viewer is shown as is). */
function derivedOf(expressions: unknown): Record<string, unknown>[] {
  if (typeof expressions !== "object" || expressions === null) return [];
  return Object.entries(expressions as Record<string, unknown>).map(([name, sql]) => {
    for (const [part, { sql: template }] of Object.entries(DERIVED_PARTS)) {
      const [before, after] = template("\u0000").split("\u0000");
      const m = new RegExp(`^${escapeRe(before)}"((?:[^"]|"")+)"${escapeRe(after)}$`).exec(String(sql));
      if (m) return { name, column: m[1].replaceAll('""', '"'), part };
    }
    return { name, expression: sql };
  });
}

function strings(v: unknown, key: string, max: number): string[] {
  if (!Array.isArray(v) || v.length > max || !v.every((x) => typeof x === "string" && x !== ""))
    throw new ToolError(`"${key}" must be a list of at most ${max} column names`);
  return v as string[];
}

/** Builds the chart keys from the LLM's spec (only the keys it gives). Throws a ToolError. */
function specToConfig(spec: Record<string, unknown>, ctx: ChartContext): ViewerConfig {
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
  if (spec.derived !== undefined) config.expressions = derivedExpressions(spec.derived, ctx);
  if (spec.title !== undefined) {
    if (typeof spec.title !== "string" || spec.title.length > MAX_TITLE) throw new ToolError(`"title" must be a string of at most ${MAX_TITLE} characters`);
    config.title = spec.title;
  }
  return config;
}

/** Checks a complete chart config against the table. Returns the config, with filter values normalized. */
async function check(config: ViewerConfig, ctx: ChartContext): Promise<ViewerConfig> {
  const list = (key: string) => (Array.isArray(config[key]) ? (config[key] as unknown[]) : []);
  const expressions = (typeof config.expressions === "object" && config.expressions !== null ? config.expressions : {}) as Record<string, string>;
  // types of the computed columns: from a dry run of the expressions alone
  let expressionSchema: Record<string, ColumnType> = {};
  if (Object.keys(expressions).length > 0) {
    const computed = Object.keys(expressions);
    const probe = await ctx.describe({ columns: computed, group_by: [], split_by: [], filter: [], sort: [], aggregates: {}, expressions });
    if (probe.error !== undefined) throw new ToolError(`the data source refuses the computed columns (${computed.join(", ")}): ${probe.error.split("\n")[0]}`);
    expressionSchema = probe.expressionSchema;
  }
  const schema: Record<string, ColumnType> = { ...ctx.schema, ...expressionSchema };
  const names = Object.keys(schema);
  const typeOf = (column: unknown, where: string): ColumnType => {
    if (typeof column !== "string" || !(column in schema))
      throw new ToolError(`${where}: column "${String(column)}" does not exist in ${ctx.table} (columns: ${names.join(", ")})`);
    return schema[column];
  };

  if (typeof config.plugin !== "string" || !PLUGINS.includes(config.plugin)) throw new ToolError(`"plugin" is required, one of: ${PLUGINS.join(", ")}`);
  const columns = list("columns");
  if (columns.length === 0) throw new ToolError(`"columns" must list at least one column`);
  for (const key of ["columns", "group_by", "split_by"]) for (const c of list(key)) typeOf(c, `"${key}"`);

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

  const checked: ViewerConfig = { ...config, filter, sort, aggregates, expressions };
  try {
    await validate("viewer", checked);
  } catch (e) {
    throw new ToolError(`invalid chart settings: ${e instanceof Error ? e.message : String(e)}`);
  }
  const { error } = await ctx.describe({
    columns,
    group_by: list("group_by"),
    split_by: list("split_by"),
    filter,
    sort,
    aggregates,
    expressions,
  });
  if (error !== undefined) throw new ToolError(`the data source refuses these chart settings: ${error.split("\n")[0]}`);
  return checked;
}

/**
 * Viewer config for a new chart (`base` undefined) or a changed one (`base`: its current config, whose other
 * keys, such as styling, are kept). Throws a ToolError with a message meant for the LLM.
 */
export async function chartConfig(spec: Record<string, unknown>, ctx: ChartContext, base?: ViewerConfig): Promise<ViewerConfig> {
  const changes = specToConfig(spec, ctx);
  const config: ViewerConfig = { ...(base ?? {}), ...changes };
  // a new plugin reads columns differently: its own styling settings would not apply
  if (base !== undefined && changes.plugin !== undefined && changes.plugin !== base.plugin) delete config.plugin_config;
  delete config.table;
  return check(config, ctx);
}

/** The chart keys worth showing to the LLM (the rest is styling). */
export function chartSummary(config: ViewerConfig): Record<string, unknown> {
  const summary = Object.fromEntries(SPEC_KEYS.filter((k) => config[k] !== undefined).map((k) => [k, config[k]]));
  const derived = derivedOf(config.expressions);
  if (derived.length > 0) summary.derived = derived;
  return summary;
}
