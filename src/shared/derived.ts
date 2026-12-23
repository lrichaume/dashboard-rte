// Derived tables: tables the backend computes from the data files, for what a chart cannot do by itself (a chart
// reads one table and aggregates it once): join of two tables, duration curve (sorted values), episodes (runs of
// consecutive time steps). The user or the assistant gives parameters; the SQL is written by the backend only
// (backend/derived.ts), after checking them against the tables' columns. They are part of the application state
// (undo, preview, sessions). This file: their types, and the check of their shape (untrusted input).

export type FilterValue = string | number | boolean;
export type DerivedFilter = { column: string; op: DerivedFilterOp; value?: FilterValue | FilterValue[] };
export const DERIVED_FILTER_OPS = ["==", "!=", ">", ">=", "<", "<=", "in", "not in", "is null", "is not null"] as const;
export type DerivedFilterOp = (typeof DERIVED_FILTER_OPS)[number];
export const JOIN_AGGREGATES = ["avg", "sum", "min", "max", "count"] as const;
export type JoinAggregate = (typeof JOIN_AGGREGATES)[number];

/**
 * The rows of `table`, with one more column (`as`): `aggregate` of `column` over the rows of `other` that match
 * `filter` and have the same values in the `on` columns. One value per key: no row of `table` is duplicated.
 */
export type JoinSpec = {
  kind: "join";
  table: string;
  other: string;
  on: string[];
  filter: DerivedFilter[];
  column: string;
  aggregate: JoinAggregate;
  as: string;
  /** "matched": only the rows of `table` found in `other`; "all": every row (`as` is empty when not found). */
  keep: "matched" | "all";
};

/**
 * The values of `measure` in decreasing order, sampled at `points` ranks, one curve per combination of `series`.
 * Columns: the series, `percent` (0 to 100: share of the values at or above the point) and `measure`.
 * `averagePer`: the values are first averaged per value of this column (e.g. the date: average of the scenarios);
 * null: all the rows are sorted together.
 */
export type DurationCurveSpec = {
  kind: "duration_curve";
  table: string;
  measure: string;
  filter: DerivedFilter[];
  series: string[];
  averagePer: string | null;
  points: number;
};

/**
 * Runs of consecutive time steps where `measure` `op` `value`, counted by duration, per combination of `series`.
 * `runs`: columns that identify independent histories (e.g. the scenario): an episode never spans two of them.
 * Columns: the series, `duration` (time steps), `episodes` (count) and `episodes_avg` (count / number of runs).
 */
export type EpisodesSpec = {
  kind: "episodes";
  table: string;
  measure: string;
  op: ">" | ">=" | "<" | "<=" | "==" | "!=";
  value: number;
  date: string;
  filter: DerivedFilter[];
  series: string[];
  runs: string[];
};

export type DerivedSpec = JoinSpec | DurationCurveSpec | EpisodesSpec;
export type DerivedKind = DerivedSpec["kind"];
export const DERIVED_KIND_LABELS: Record<DerivedKind, string> = { join: "Join", duration_curve: "Duration curve", episodes: "Episodes" };

/** `id`: safe identifier made from the first name, kept when the table is renamed (charts refer to it). */
export type DerivedTable = { id: string; name: string; spec: DerivedSpec };

/** Prefix of the DuckDB relations of the derived tables. */
export const DERIVED_PREFIX = "derived";
/** Perspective name of a derived table. */
export const derivedTableName = (id: string) => `memory.${DERIVED_PREFIX}__${id}`;

export const MAX_DERIVED = 50;
export const MAX_DERIVED_NAME = 60;
export const DEFAULT_POINTS = 1000;
export const POINTS_RANGE = { min: 10, max: 10_000 } as const;
const MAX_COLUMN = 200;
const MAX_TABLE = 300;
const MAX_LIST = 6;
const MAX_FILTERS = 20;
const MAX_VALUES = 200;
const MAX_TEXT_VALUE = 1000;
const EPISODE_OPS = [">", ">=", "<", "<=", "==", "!="] as const;
/** Name of the added column of a join. */
const COLUMN_NAME_RE = /^[A-Za-z_][A-Za-z0-9_ -]{0,39}$/;

export class DerivedError extends Error {}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function text(v: unknown, key: string, max: number): string {
  if (typeof v !== "string" || v.trim() === "" || v.length > max) throw new DerivedError(`"${key}" must be a non-empty text of at most ${max} characters`);
  return v;
}

function columns(v: unknown, key: string, min: number): string[] {
  if (!Array.isArray(v) || v.length < min || v.length > MAX_LIST) throw new DerivedError(`"${key}" must be a list of ${min} to ${MAX_LIST} column names`);
  return [...new Set(v.map((c) => text(c, key, MAX_COLUMN)))];
}

function oneOf<T extends string>(v: unknown, key: string, allowed: readonly T[]): T {
  if (typeof v !== "string" || !(allowed as readonly string[]).includes(v)) throw new DerivedError(`"${key}" must be one of: ${allowed.join(", ")}`);
  return v as T;
}

function filters(v: unknown): DerivedFilter[] {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > MAX_FILTERS) throw new DerivedError(`"filter" must be a list of at most ${MAX_FILTERS} conditions`);
  const one = (x: unknown): FilterValue => {
    if (typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length <= MAX_TEXT_VALUE)) return x;
    throw new DerivedError(`"filter": a value must be a text, a number or a boolean`);
  };
  return v.map((f: unknown) => {
    if (!isObject(f)) throw new DerivedError(`each condition of "filter" must be {column, op, value}`);
    const column = text(f.column, "filter column", MAX_COLUMN);
    const op = oneOf(f.op, "filter op", DERIVED_FILTER_OPS);
    if (op === "is null" || op === "is not null") return { column, op };
    if (op === "in" || op === "not in") {
      if (!Array.isArray(f.value) || f.value.length === 0 || f.value.length > MAX_VALUES) throw new DerivedError(`"filter" with "${op}" needs a list of 1 to ${MAX_VALUES} values`);
      return { column, op, value: f.value.map(one) };
    }
    return { column, op, value: one(f.value) };
  });
}

/** Checks the shape of the parameters of a derived table and keeps the known ones only. Throws a DerivedError. */
export function parseDerivedSpec(raw: unknown): DerivedSpec {
  if (!isObject(raw)) throw new DerivedError("the parameters of a derived table must be an object");
  const table = text(raw.table, "table", MAX_TABLE);
  switch (raw.kind) {
    case "join": {
      const as = text(raw.as, "as", 40).trim();
      if (!COLUMN_NAME_RE.test(as)) throw new DerivedError(`"as": the name of the new column must be letters, digits, spaces, _ or - (at most 40), starting with a letter`);
      return {
        kind: raw.kind,
        table,
        other: text(raw.other, "other", MAX_TABLE),
        on: columns(raw.on, "on", 1),
        filter: filters(raw.filter),
        column: text(raw.column, "column", MAX_COLUMN),
        aggregate: oneOf(raw.aggregate ?? "avg", "aggregate", JOIN_AGGREGATES),
        as,
        keep: oneOf(raw.keep ?? "matched", "keep", ["matched", "all"]),
      };
    }
    case "duration_curve": {
      const points = raw.points ?? DEFAULT_POINTS;
      if (typeof points !== "number" || !Number.isInteger(points) || points < POINTS_RANGE.min || points > POINTS_RANGE.max)
        throw new DerivedError(`"points" must be an integer between ${POINTS_RANGE.min} and ${POINTS_RANGE.max}`);
      return {
        kind: raw.kind,
        table,
        measure: text(raw.measure, "measure", MAX_COLUMN),
        filter: filters(raw.filter),
        series: columns(raw.series ?? [], "series", 0),
        averagePer: raw.averagePer === undefined || raw.averagePer === null ? null : text(raw.averagePer, "averagePer", MAX_COLUMN),
        points,
      };
    }
    case "episodes":
      if (typeof raw.value !== "number" || !Number.isFinite(raw.value)) throw new DerivedError(`"value" must be a number`);
      return {
        kind: raw.kind,
        table,
        measure: text(raw.measure, "measure", MAX_COLUMN),
        op: oneOf(raw.op, "op", EPISODE_OPS),
        value: raw.value,
        date: text(raw.date, "date", MAX_COLUMN),
        filter: filters(raw.filter),
        series: columns(raw.series ?? [], "series", 0),
        runs: columns(raw.runs ?? [], "runs", 0),
      };
    default:
      throw new DerivedError(`unknown kind of derived table "${String(raw.kind)}"`);
  }
}

export function parseDerivedName(v: unknown): string {
  return text(v, "name", MAX_DERIVED_NAME).trim();
}

/** A stored derived table (session file). */
export function parseDerivedTable(raw: unknown): DerivedTable {
  if (!isObject(raw)) throw new DerivedError("a derived table must be an object");
  if (typeof raw.id !== "string" || raw.id.length > 80 || !/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(raw.id)) throw new DerivedError("invalid identifier of a derived table");
  return { id: raw.id, name: parseDerivedName(raw.name), spec: parseDerivedSpec(raw.spec) };
}

/** Identifier for a new derived table, from its name: [a-z0-9_], not in `taken`. */
export function derivedId(name: string, taken: ReadonlySet<string>): string {
  const plain = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60).replace(/_$/, "");
  const base = plain === "" ? "table" : /^[a-z]/.test(plain) ? plain : `t_${plain}`;
  let id = base;
  for (let k = 2; taken.has(id); k++) id = `${base}_${k}`;
  return id;
}

/** Tables a derived table is computed from. */
export const derivedSources = (spec: DerivedSpec): string[] => (spec.kind === "join" ? [spec.table, spec.other] : [spec.table]);

/** Combined tables ("All simus"): their `simu` column is always a key or a series, so that simus never mix. */
export const isCombinedTable = (table: string) => table.startsWith("memory.all__");
export const withSimu = (table: string, list: string[]) => (isCombinedTable(table) && !list.includes("simu") ? ["simu", ...list] : list);

/** Chart made by a click on a derived table; undefined: the default grid (like any table). */
export function defaultChart(name: string, spec: DerivedSpec): Record<string, unknown> | undefined {
  if (spec.kind === "join") return undefined;
  const curve = spec.kind === "duration_curve";
  const value = curve ? spec.measure : spec.runs.length > 0 ? "episodes_avg" : "episodes";
  const series = withSimu(spec.table, spec.series);
  return {
    plugin: curve ? "Y Line" : "Y Bar",
    title: name.slice(0, 100),
    columns: [value],
    // bars: the series also in group_by puts them side by side. They would otherwise be stacked, or drawn one over
    // the other with the column setting "stack: false"
    group_by: curve ? ["percent"] : ["duration", ...series],
    split_by: series,
    aggregates: { [value]: curve ? "avg" : "sum" },
    group_rollup_mode: "flat",
  };
}
