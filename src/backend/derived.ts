// SQL of the derived tables (shared/derived.ts). The parameters come from the UI, the LLM or a session file: every
// column is checked against the schema of its table and quoted, every value is converted to the type of its column
// and written as a literal (a view cannot have bound parameters). Nothing else of the input reaches the SQL.
// - join: a view (nothing is copied; the filters of the charts are pushed down to the files);
// - duration curve, episodes: a table (small result, computed once).
import { DerivedError, isCombinedTable, withSimu, type DerivedFilter, type DerivedSpec, type FilterValue } from "../shared/derived.ts";
import { sqlIdent } from "./duckdb.ts";

export type Column = { name: string; type: string };
export type Schemas = {
  /** Columns of a data table (throws if it is not open). */
  columns: (table: string) => Column[];
  /** DuckDB relation of a data table. */
  view: (table: string) => string;
  /** The data set of a table: its folder, or "all" for a combined table. */
  group: (table: string) => string;
};

const isMeasure = (type: string) => /^(DOUBLE|FLOAT|REAL|DECIMAL)/i.test(type);
const isNumber = (type: string) => isMeasure(type) || /^U?(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT)$/i.test(type);
const isDate = (type: string) => /^DATE$/i.test(type);
const isTimestamp = (type: string) => /^TIMESTAMP/i.test(type);
const isTime = (type: string) => isDate(type) || isTimestamp(type);
const isBoolean = (type: string) => /^BOOL/i.test(type);

/** SQL text literal (not duckdb.ts sqlString, which is for paths: it changes the backslashes). */
export const sqlText = (s: string) => `'${s.replaceAll("'", "''")}'`;

/** Column finder with a readable error. */
function finder(table: string, columns: Column[]) {
  return (name: string, where: string): Column => {
    const c = columns.find((x) => x.name === name);
    if (c === undefined) throw new DerivedError(`"${where}": column "${name}" does not exist in ${table} (columns: ${columns.map((x) => x.name).join(", ")})`);
    return c;
  };
}

function literal(v: FilterValue, c: Column): string {
  const bad = (expected: string): never => {
    throw new DerivedError(`"filter" on "${c.name}": value ${JSON.stringify(v)} must be ${expected}`);
  };
  if (isNumber(c.type)) {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    return Number.isFinite(n) ? `(${String(n)})` : bad("a number");
  }
  if (isBoolean(c.type)) {
    if (v === true || v === "true") return "TRUE";
    return v === false || v === "false" ? "FALSE" : bad("true or false");
  }
  if (isTime(c.type)) {
    const m = typeof v === "string" ? /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(:\d{2})?)?$/.exec(v.trim()) : null;
    if (m === null || Number.isNaN(Date.parse(`${m[1]}T${m[2] ?? "00:00"}${m[3] ?? ":00"}Z`))) return bad('a date "YYYY-MM-DD" or "YYYY-MM-DD HH:MM"');
    return `TIMESTAMP '${m[1]} ${m[2] ?? "00:00"}${m[3] ?? ":00"}'`;
  }
  return sqlText(String(v));
}

const SQL_OPS: Record<string, string> = { "==": "=", "!=": "<>", ">": ">", ">=": ">=", "<": "<", "<=": "<=" };

function condition(f: DerivedFilter, c: Column): string {
  const col = sqlIdent(c.name);
  if (f.op === "is null" || f.op === "is not null") return `${col} ${f.op.toUpperCase()}`;
  if (Array.isArray(f.value)) return `${col} ${f.op === "in" ? "IN" : "NOT IN"} (${f.value.map((v) => literal(v, c)).join(", ")})`;
  if (f.value === undefined) throw new DerivedError(`"filter" on "${c.name}" needs a value`);
  return `${col} ${SQL_OPS[f.op]} ${literal(f.value, c)}`;
}

const whereOf = (parts: string[]) => (parts.length === 0 ? "" : ` WHERE ${parts.join(" AND ")}`);

/** Conditions of a filter; `dimensionsOnly` leaves out those on measures (see readableSource). */
function conditions(filter: DerivedFilter[], find: ReturnType<typeof finder>, dimensionsOnly = false): string[] {
  return filter.flatMap((f) => {
    const c = find(f.column, "filter");
    return dimensionsOnly && isMeasure(c.type) ? [] : [condition(f, c)];
  });
}

function dimensions(names: string[], key: string, find: ReturnType<typeof finder>): Column[] {
  return names.map((n) => {
    const c = find(n, key);
    if (isMeasure(c.type)) throw new DerivedError(`"${key}": "${n}" holds measures (${c.type}); give a dimension column`);
    return c;
  });
}

function numeric(name: string, key: string, find: ReturnType<typeof finder>): Column {
  const c = find(name, key);
  if (!isNumber(c.type)) throw new DerivedError(`"${key}": "${name}" is not a number (${c.type})`);
  return c;
}

/** Same comparison on both sides of a join: as text when the types are of different kinds (BIGINT / VARCHAR). */
function kindOf(type: string): string {
  return isNumber(type) ? "number" : isTime(type) ? "time" : isBoolean(type) ? "boolean" : "text";
}

/**
 * Checks the parameters against the tables and writes the SELECT of the derived table. Throws a DerivedError.
 * `stored`: the result is stored in a table; otherwise it is a view.
 */
export function derivedSql(spec: DerivedSpec, schemas: Schemas): { sql: string; stored: boolean } {
  const find = finder(spec.table, schemas.columns(spec.table));
  const from = sqlIdent(schemas.view(spec.table));

  if (spec.kind === "join") {
    if (schemas.group(spec.table) !== schemas.group(spec.other))
      throw new DerivedError(`"other" must be a table of the same simulation as "table" (or both "All simus" tables): ${spec.table} and ${spec.other} are not`);
    const findOther = finder(spec.other, schemas.columns(spec.other));
    const on = withSimu(spec.table, spec.on);
    const keys = dimensions(on, "on", find).map((a, i) => {
      const [b] = dimensions([on[i]], "on", findOther);
      const asText = kindOf(a.type) !== kindOf(b.type);
      const cast = (sql: string) => (asText ? `CAST(${sql} AS VARCHAR)` : sql);
      return { left: cast(`a.${sqlIdent(a.name)}`), right: cast(sqlIdent(b.name)) };
    });
    if (schemas.columns(spec.table).some((c) => c.name.toLowerCase() === spec.as.toLowerCase())) throw new DerivedError(`"as": "${spec.as}" is already a column of ${spec.table}; choose another name`);
    const column = findOther(spec.column, "column");
    if (["avg", "sum"].includes(spec.aggregate)) numeric(spec.column, "column", findOther);
    // a count, or a value computed from measures, is a DOUBLE: a measure for the rest of the application
    const value = spec.aggregate === "count" ? `CAST(count(${sqlIdent(column.name)}) AS DOUBLE)` : `${spec.aggregate}(${sqlIdent(column.name)})`;
    const inner =
      `SELECT ${[...keys.map((k, i) => `${k.right} AS k${i}`), `${value} AS v`].join(", ")} FROM ${sqlIdent(schemas.view(spec.other))}` +
      `${whereOf(conditions(spec.filter, findOther))} GROUP BY ${keys.map((_, i) => i + 1).join(", ")}`;
    const sql =
      `SELECT a.*, b.v AS ${sqlIdent(spec.as)} FROM ${from} a ${spec.keep === "all" ? "LEFT JOIN" : "JOIN"} (${inner}) b ` +
      `ON ${keys.map((k, i) => `${k.left} = b.k${i}`).join(" AND ")}`;
    return { sql, stored: false };
  }

  const series = dimensions(withSimu(spec.table, spec.series), "series", find).map((c) => sqlIdent(c.name));
  const measure = numeric(spec.measure, "measure", find);
  const m = sqlIdent(measure.name);
  const filter = conditions(spec.filter, find);
  const list = (names: string[]) => names.map((n) => `${n}, `).join("");
  const partition = (names: string[]) => (names.length === 0 ? "" : `PARTITION BY ${names.join(", ")} `);

  if (spec.kind === "duration_curve") {
    if (measure.name === "percent" || spec.series.includes("percent")) throw new DerivedError(`a column named "percent" cannot be used in a duration curve`);
    if (spec.series.includes(spec.measure)) throw new DerivedError(`"series" cannot hold the measure`);
    const where = whereOf([...filter, `${m} IS NOT NULL`]);
    const per = spec.averagePer === null ? undefined : sqlIdent(dimensions([spec.averagePer], "averagePer", find)[0].name);
    const groups = [...series, ...(per === undefined || series.includes(per) ? [] : [per])];
    const values =
      per === undefined ? `SELECT ${list(series)}CAST(${m} AS DOUBLE) AS __v FROM ${from}${where}` : `SELECT ${list(series)}CAST(avg(${m}) AS DOUBLE) AS __v FROM ${from}${where} GROUP BY ${groups.join(", ")}`;
    // point b (0 to last) takes the rank 1 + b * (n - 1) // last: every curve has the same points, whatever its
    // number of values, and holds its largest and smallest values. A row gives the points lo <= b < hi.
    const last = spec.points - 1;
    const ceil = (x: string) => `((${x}) + __n - 2) // (__n - 1)`;
    const sql =
      `WITH ranked AS (SELECT ${list(series)}__v, row_number() OVER (${partition(series)}ORDER BY __v DESC) AS __r, count(*) OVER (${partition(series).trim()}) AS __n FROM (${values})), ` +
      `points AS (SELECT ${list(series)}__v, CASE WHEN __n = 1 THEN 0 ELSE ${ceil(`(__r - 1) * ${last}`)} END AS __lo, CASE WHEN __n = 1 THEN ${spec.points} ELSE least(${ceil(`__r * ${last}`)}, ${spec.points}) END AS __hi FROM ranked) ` +
      `SELECT ${list(series)}100.0::DOUBLE * __b / ${last} AS percent, __v AS ${m} FROM (SELECT ${list(series)}__v, unnest(range(__lo, __hi)) AS __b FROM points WHERE __hi > __lo) ORDER BY ${list(series)}__b`;
    return { sql, stored: true };
  }

  const date = find(spec.date, "date");
  if (!isTime(date.type)) throw new DerivedError(`"date": "${spec.date}" is not a date (${date.type})`);
  const runs = dimensions(spec.runs.filter((r) => !withSimu(spec.table, spec.series).includes(r)), "runs", find).map((c) => sqlIdent(c.name));
  for (const reserved of ["duration", "episodes", "episodes_avg"]) if (spec.series.includes(reserved)) throw new DerivedError(`a column named "${reserved}" cannot be used in "series"`);
  const keys = [...series, ...runs];
  // consecutive = with no other time step of the same run in between: the difference between the rank among all the
  // steps and the rank among those in the state is constant within an episode
  const sql =
    `WITH steps AS (SELECT ${list(keys)}${sqlIdent(date.name)} AS __d, coalesce(bool_or(${m} ${SQL_OPS[spec.op]} (${String(spec.value)})), FALSE) AS __hit FROM ${from}${whereOf(filter)} GROUP BY ${[...keys, sqlIdent(date.name)].join(", ")}), ` +
    `marked AS (SELECT ${list(keys)}__hit, row_number() OVER (${partition(keys)}ORDER BY __d) - row_number() OVER (${partition([...keys, "__hit"])}ORDER BY __d) AS __g FROM steps), ` +
    `found AS (SELECT ${list(keys)}count(*) AS __len FROM marked WHERE __hit GROUP BY ${[...keys, "__g"].join(", ")}), ` +
    `total AS (SELECT ${list(series)}${runs.length === 0 ? "1" : `count(DISTINCT (${runs.map((r) => `coalesce(CAST(${r} AS VARCHAR), '')`).join(", ")}))`} AS __n FROM steps${series.length === 0 ? "" : ` GROUP BY ${series.join(", ")}`}) ` +
    `SELECT ${series.map((s) => `f.${s}, `).join("")}CAST(f.__len AS DOUBLE) AS duration, CAST(count(*) AS DOUBLE) AS episodes, CAST(count(*) AS DOUBLE) / any_value(t.__n) AS episodes_avg ` +
    `FROM found f JOIN total t ON ${series.length === 0 ? "TRUE" : series.map((s) => `f.${s} IS NOT DISTINCT FROM t.${s}`).join(" AND ")} GROUP BY ${[...series.map((s) => `f.${s}`), "f.__len"].join(", ")} ORDER BY ALL`;
  return { sql, stored: true };
}

/**
 * What the LLM's read tools may read instead of a derived table, whose rows can depend on measure values (a filter
 * such as "LOLD > 0"): the source table for a join, its series under the dimension filters for the others.
 */
export function readableSource(spec: DerivedSpec, schemas: Schemas): string {
  const from = sqlIdent(schemas.view(spec.table));
  if (spec.kind === "join") return from;
  const find = finder(spec.table, schemas.columns(spec.table));
  const series = withSimu(spec.table, spec.series).map(sqlIdent);
  return `(SELECT ${series.length === 0 ? "1 AS one" : series.join(", ")} FROM ${from}${whereOf(conditions(spec.filter, find, true))})`;
}

/** The part of a filter that narrows dimension columns to given values (== and in). */
export function equalities(filter: DerivedFilter[], columns: Column[]): { column: string; values: FilterValue[] }[] {
  return filter.flatMap((f) => {
    const c = columns.find((x) => x.name === f.column);
    if (c === undefined || isMeasure(c.type) || isTime(c.type) || f.value === undefined || (f.op !== "==" && f.op !== "in")) return [];
    return [{ column: f.column, values: Array.isArray(f.value) ? f.value : [f.value] }];
  });
}

/** Columns of `other` that can be join keys: dimension columns that both tables have, `simu` aside (always a key). */
export function commonDimensions(a: Column[], b: Column[], table: string): Column[] {
  return b.filter((c) => !isMeasure(c.type) && a.some((x) => x.name === c.name && !isMeasure(x.type)) && !(isCombinedTable(table) && c.name === "simu"));
}
