// Chart settings as models naturally write them -> as the tools define them, before any check. Measured on 24/12:
// most of Qwen's refused calls wrote an expression where a name is expected (group_by ["hour(view_date)"]), or an
// aggregate inside a computed column ({"P5": "p5(metric_value)"}). What is meant is not ambiguous: rewriting it saves
// a round or more. Expressions are still checked by the allowlist afterwards (expressions.ts).
import { AGGREGATES } from "./chartSpec.ts";
import { QUANTILE_AGGREGATES } from "../duckdb.ts";

type Spec = Record<string, unknown>;
type Known = { /** Columns of the table. */ columns: string[]; /** Its measures. */ measures: string[]; /** Computed columns and windows the chart already has. */ computed: string[] };

const isObject = (v: unknown): v is Spec => typeof v === "object" && v !== null && !Array.isArray(v);

/** Other usual names of an aggregate. */
const sameAggregate = (a: string) => ({ mean: "avg", average: "avg", p50: "median", q50: "median" })[a.toLowerCase()] ?? (a.toLowerCase() in QUANTILE_AGGREGATES || a.toLowerCase() === "median" ? a.toLowerCase() : a);
const isQuantile = (a: unknown) => a === "median" || (typeof a === "string" && a in QUANTILE_AGGREGATES);

/** "avg(metric_value)", "p5("metric_value")", "quantile_cont(metric_value, 0.05)" -> the aggregate and its column. */
function aggregateCall(text: string, columns: string[]): { aggregate: string; column: string } | undefined {
  const m = /^\s*([a-z_0-9]+)\s*\(\s*"?([^"(),]+?)"?\s*(?:,\s*([\d.]+)\s*)?\)\s*$/i.exec(text);
  if (m === null) return undefined;
  const [, name, column, level] = m;
  if (!columns.includes(column)) return undefined;
  const fn = name.toLowerCase();
  if (level === undefined) {
    const aggregate = sameAggregate(fn);
    return AGGREGATES.includes(aggregate) ? { aggregate, column } : undefined;
  }
  if (!/^(quantile|quantile_cont|percentile_cont)$/.test(fn)) return undefined;
  const aggregate = Number(level) === 0.5 ? "median" : Object.entries(QUANTILE_AGGREGATES).find(([, q]) => q === Number(level))?.[0];
  return aggregate === undefined ? undefined : { aggregate, column };
}

/** hour("view_date") -> "hour", or "hour view_date" when that name is taken (names: letters, digits, spaces, _ -). */
function readableName(text: string, taken: ReadonlySet<string>): string | undefined {
  const words = text.replace(/[^A-Za-z0-9_-]+/g, " ").trim();
  const short = /^([a-z_]+)\s*\(\s*"?[a-z0-9_]+"?\s*\)$/i.exec(text.trim())?.[1];
  return [short, words.slice(0, 40).trim(), `${words.slice(0, 36).trim()} 2`].find((n) => n !== undefined && /^[A-Za-z]/.test(n) && !taken.has(n));
}

/** An axis computed by a CASE without ELSE: empty for the rows that match no WHEN. */
const isOpenCase = (e: unknown) => typeof e === "string" && /^\s*\(?\s*CASE\b/i.test(e) && (!/\bELSE\b/i.test(e) || /\bELSE\s*\(?\s*NULL\b/i.test(e));

/**
 * Filters that Perspective cannot take or that the model forgets, on the final expressions of the chart:
 * - "in" / "not in" on numbers (e.g. month in [1, 7]) -> a true / false computed column;
 * - an axis computed by a CASE without ELSE -> its empty rows are left out (seen on 24/12: January, July, and a third
 *   curve without a name for the ten other months).
 */
export function completeFilters(config: Spec, schema: Record<string, string>): { filter: unknown[]; added: Record<string, string> } | undefined {
  const expressions = isObject(config.expressions) ? config.expressions : {};
  const before: unknown[] = Array.isArray(config.filter) ? config.filter : [];
  const added: Record<string, string> = {};
  const filter = before.map((f): unknown => {
    if (!Array.isArray(f)) return f;
    const [column, op, values] = f as [unknown, unknown, unknown];
    if (typeof column !== "string" || (op !== "in" && op !== "not in") || !Array.isArray(values) || values.length === 0 || !values.every((v) => typeof v === "number" && Number.isFinite(v))) return f;
    if (schema[column] === "string") return f;
    const source = column in schema ? `"${column.replaceAll('"', '""')}"` : expressions[column];
    if (typeof source !== "string") return f;
    const name = `${column} ${op} ${values.join(" ")}`.replace(/[^A-Za-z0-9_-]+/g, " ").slice(0, 40).trim();
    added[name] = `(${source}) ${op.toUpperCase()} (${values.join(", ")})`;
    return [name, "==", true];
  });
  const filtered = new Set(before.map((f) => (Array.isArray(f) ? String(f[0]) : "")));
  for (const key of ["group_by", "split_by"])
    for (const axis of (Array.isArray(config[key]) ? config[key] : []) as unknown[])
      if (typeof axis === "string" && !filtered.has(axis) && isOpenCase(expressions[axis])) {
        filter.push([axis, "is not null"]);
        filtered.add(axis);
      }
  return Object.keys(added).length === 0 && filter.length === before.length ? undefined : { filter, added };
}

/** Returns the rewritten spec, and the computed columns to add to those the chart has. */
export function naturalSpec(spec: Spec, known: Known): { spec: Spec; added: Record<string, string> } {
  const out: Spec = { ...spec };
  const added: Record<string, string> = {};
  const aggregates: Spec = isObject(spec.aggregates) ? Object.fromEntries(Object.entries(spec.aggregates).map(([c, a]) => [c, typeof a === "string" ? sameAggregate(a) : a])) : {};
  const quoted = (column: string) => `"${column.replaceAll('"', '""')}"`;

  // {"P5": "p5(metric_value)"}: the column, with that aggregate
  if (isObject(spec.expressions)) {
    const expressions: Spec = { ...spec.expressions };
    for (const [name, text] of Object.entries(expressions)) {
      const call = typeof text === "string" ? aggregateCall(text, known.columns) : undefined;
      if (call === undefined) continue;
      expressions[name] = quoted(call.column);
      aggregates[name] = call.aggregate;
    }
    out.expressions = expressions;
  }
  const windows = isObject(spec.windows) ? Object.keys(spec.windows) : [];
  const names = new Set([...known.columns, ...known.computed, ...windows, ...(isObject(out.expressions) ? Object.keys(out.expressions) : [])]);

  // the same expression under another writing (quotes, spaces) or already given in "expressions": one column
  const same = (text: string) => text.replace(/["\s]/g, "").toLowerCase();
  const byText = new Map<string, string>(isObject(out.expressions) ? Object.entries(out.expressions).flatMap(([n, e]) => (typeof e === "string" && e.includes("(") ? [[same(e), n] as const] : [])) : []);
  const renamed = new Map<string, string>();
  /** The name to use for `text`, where a column name is expected. */
  const nameOf = (text: unknown, shown: boolean): unknown => {
    if (typeof text !== "string" || names.has(text)) return text;
    const before = renamed.get(text) ?? byText.get(same(text));
    if (before !== undefined) return before;
    const name = readableName(text, names);
    if (name === undefined) return text;
    const call = shown ? aggregateCall(text, known.columns) : undefined;
    // columns ["p5"], or a new name with a quantile in aggregates: that quantile of the measure, when the table has one measure only
    const own = shown && known.measures.length === 1 && (isQuantile(sameAggregate(name)) || isQuantile(aggregates[text])) ? known.measures[0] : undefined;
    if (call !== undefined) added[name] = quoted(call.column);
    else if (own !== undefined) added[name] = quoted(own);
    else if (text.includes("(")) added[name] = text;
    else return text;
    if (call !== undefined || own !== undefined) aggregates[name] ??= aggregates[text] ?? call?.aggregate ?? sameAggregate(name);
    names.add(name);
    renamed.set(text, name);
    if (text.includes("(")) byText.set(same(text), name);
    return name;
  };
  if (Array.isArray(spec.columns)) out.columns = spec.columns.map((c: unknown) => nameOf(c, true));
  for (const key of ["group_by", "split_by"]) if (Array.isArray(spec[key])) out[key] = (spec[key] as unknown[]).map((c) => nameOf(c, false));
  for (const key of ["filter", "sort"])
    if (Array.isArray(spec[key])) out[key] = (spec[key] as unknown[]).map((f) => (isObject(f) ? { ...f, column: nameOf(f.column, false) } : f));
  for (const [text, name] of renamed)
    if (text !== name && text in aggregates) {
      aggregates[name] ??= aggregates[text];
      delete aggregates[text];
    }
  if (Object.keys(aggregates).length > 0 || spec.aggregates !== undefined) out.aggregates = spec.aggregates !== undefined && !isObject(spec.aggregates) ? spec.aggregates : aggregates;
  return { spec: out, added };
}
