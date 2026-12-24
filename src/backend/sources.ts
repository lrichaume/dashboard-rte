// Data sources: the simulation folders opened by the user, all direct subfolders of the data root.
// - one DuckDB view per data file (read_parquet / read_csv: nothing is loaded in memory);
// - one combined view per view type (same file name) across the opened folders, with a `simu` column:
//   `UNION ALL BY NAME`, since column order differs between files (and types may differ: DuckDB promotes
//   them, e.g. BIGINT and VARCHAR give VARCHAR).
// View names are safe identifiers ([a-z0-9_]); Perspective exposes them as `memory.<name>`.
import { readdirSync, realpathSync, type Dirent } from "node:fs";
import path from "node:path";
import type { CombinedInfo, DerivedInfo, FolderInfo, Sources } from "../shared/api.ts";
import { DERIVED_PREFIX, DerivedError, derivedSources, derivedTableName, type DerivedSpec, type DerivedTable } from "../shared/derived.ts";
import { commonDimensions, derivedSql, equalities, readableSource, type Column, type Schemas } from "./derived.ts";
import type { Json } from "@duckdb/node-api";
import { sqlIdent, sqlString, type NodeApiConnection } from "./duckdb.ts";

const READERS: Record<string, string> = { ".parquet": "read_parquet", ".csv": "read_csv" };
const COMBINED_PREFIX = "all";

type OpenFile = { view: string; file: string; base: string };
type OpenFolder = { name: string; id: string; files: OpenFile[] };

/** Safe identifier part: lowercase, [a-z0-9_], starting with a letter. */
function identPart(s: string): string {
  const id = s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(id) ? id : `s_${id}`;
}

function unique(id: string, taken: Set<string>): string {
  let out = id;
  for (let k = 2; taken.has(out); k++) out = `${id}_${k}`;
  return out;
}

const PERSPECTIVE_SCHEMA = "memory.";
const perspectiveTable = (view: string) => `${PERSPECTIVE_SCHEMA}${view}`;
const DESCRIBE_TIMEOUT_MS = 10_000;

export type ColumnInfo = { name: string; type: string };

/** Floating-point and decimal columns hold measures (e.g. metric_value): their values are never listed. */
export const isMeasureType = (type: string) => /^(DOUBLE|FLOAT|REAL|DECIMAL)/i.test(type);

/** Date and timestamp columns: their range (first and last value) is given with the schema. */
export const isDateType = (type: string) => /^(DATE|TIMESTAMP)/i.test(type);

/** First and last value of a date column, as text ("2026-01-01 00:00:00"). */
export type DateRange = { min: string | null; max: string | null };
type Equalities = { column: string; values: (string | number | boolean)[] }[];
/** `span` and `step` in milliseconds: length of the period, mean distance between two dates. */
type CoveringTable = { table: string; rows: number; range: DateRange | undefined; span: number; step: number };

/** `better`: the table to use instead (the one with the most rows), unless the filter asks for a period. */
export type PeriodWarning = { text: string; better?: string };

/** Columns a table must have to take the place of the source that a derived table filters. */
const neededColumns = (spec: DerivedSpec): string[] => [
  ...spec.filter.map((f) => f.column),
  ...(spec.kind === "join" ? [spec.column, ...spec.on] : [spec.measure, ...(spec.kind === "episodes" ? [spec.date] : [])]),
];

const span = (r: DateRange | undefined): number => (r?.min && r.max ? Date.parse(r.max) - Date.parse(r.min) : 0);
const periodText = (t: CoveringTable) => (t.range?.min ? `${t.table} (${t.range.min} to ${t.range.max})` : t.table);
const RANGE_TIMEOUT_MS = 20_000;

function dataFiles(dir: string): Dirent[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() in READERS)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** A derived table in DuckDB. `key`: its parameters and the content of its sources; it is rebuilt when they change. */
type DerivedEntry = { info: DerivedInfo; spec: DerivedSpec; key: string; relation?: "VIEW" | "TABLE"; build: Promise<void>; conn?: NodeApiConnection; readable?: string };

/** Keys of a join (one row per key of its second table under the filter), kept in memory: at most this many. */
const MAX_JOIN_KEYS = 50_000_000;
/** Two underscores: no identifier of a derived table has them. */
const keysTableOf = (id: string) => `${DERIVED_PREFIX}__${id}__keys`;

/** Checks of a join before it is made (counts under its filters): beyond this, no suggestion nor warning. */
const DERIVED_CHECK_TIMEOUT_MS = 10_000;

export class SourceRegistry {
  readonly root: string;
  private readonly conn: NodeApiConnection;
  private readonly folders: OpenFolder[] = [];
  private combined: CombinedInfo[] = [];
  /** Date ranges of the per-file views (their files do not change while open), by view then column. */
  private readonly ranges = new Map<string, Promise<Record<string, DateRange>>>();
  /** DDL statements are serialized: two concurrent openFolder calls would race on the combined views. */
  private queue: Promise<unknown> = Promise.resolve();

  private derivedWanted: DerivedTable[] = [];
  private readonly derived = new Map<string, DerivedEntry>();
  /** One derived table is computed at a time (each one uses all the cores). */
  private derivedQueue: Promise<unknown> = Promise.resolve();
  private derivedVersion = 0;
  private closed = false;
  /** Called when the state of a derived table changes (computing, ready, error). */
  onDerivedChange: () => void = () => undefined;

  private readonly connect: () => Promise<NodeApiConnection>;

  /**
   * `conn` should be a dedicated connection (views it creates are visible to the handler's connection);
   * `connect` opens a short-lived connection for read queries (schema, distinct values), which then never
   * wait behind a DDL statement or a chart's query.
   */
  constructor(conn: NodeApiConnection, root: string, connect: () => Promise<NodeApiConnection>) {
    this.conn = conn;
    this.root = realpathSync.native(root);
    this.connect = connect;
  }

  /** Columns of an exposed table, in file order, with their DuckDB types. */
  async schema(table: string): Promise<ColumnInfo[]> {
    const view = this.viewOf(table);
    const rows = await this.read((c) => c.rows(`DESCRIBE SELECT * FROM ${sqlIdent(view)}`), DESCRIBE_TIMEOUT_MS);
    return rows.map((r) => ({ name: r.column_name as string, type: r.column_type as string }));
  }

  /**
   * DuckDB's parse tree of a SQL statement (json_serialize_sql: parsing only, nothing is bound or run) and
   * the SQL regenerated from that tree (no comments, canonical quoting). The text is a bound parameter.
   */
  async parseSql(sql: string): Promise<{ ast: Record<string, unknown>; canonical: string | undefined }> {
    return this.read(async (c) => {
      const text = (await c.rows("SELECT json_serialize_sql(?) AS ast", [sql]))[0].ast as string;
      const ast = JSON.parse(text) as Record<string, unknown>;
      if (ast.error !== false) return { ast, canonical: undefined }; // syntax error: described in `ast`
      const canonical = (await c.rows("SELECT json_deserialize_sql(?::JSON) AS s", [text]))[0].s as string;
      return { ast, canonical };
    }, DESCRIBE_TIMEOUT_MS);
  }

  /**
   * Distinct values of one column (at most `limit`, sorted), optionally among the rows where other columns
   * equal given values. Only for dimension columns: measures (floating-point or decimal columns) are refused,
   * as their values are confidential. Stops after `timeoutMs` on very large tables.
   */
  async distinctValues(
    table: string,
    column: string,
    where: { column: string; value: string | number | boolean }[],
    limit: number,
    timeoutMs: number,
  ): Promise<{ values: Json[]; truncated: boolean; total: number }> {
    const source = this.readable(table);
    const columns = (await this.schema(table)).filter((c) => !this.computedColumns(table).has(c.name));
    const typeOf = (name: string) => {
      const col = columns.find((c) => c.name === name);
      if (col === undefined) throw new Error(`column "${name}" does not exist in ${table} (columns: ${columns.map((c) => c.name).join(", ")})`);
      return col.type;
    };
    if (isMeasureType(typeOf(column))) throw new Error(`column "${column}" holds measures (${typeOf(column)}): its values cannot be listed`);
    const conditions = where.map((w) => {
      if (isMeasureType(typeOf(w.column))) throw new Error(`column "${w.column}" holds measures: it cannot be used as a condition`);
      // compared as text: the value comes from the LLM and the column type may differ between files
      return `CAST(${sqlIdent(w.column)} AS VARCHAR) = ?`;
    });
    // the number of distinct values comes with them (window over the distinct values: one read of the data)
    const sql =
      `SELECT v, count(*) OVER () AS total FROM (SELECT DISTINCT ${sqlIdent(column)} AS v FROM ${source}` +
      (conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "") +
      `) ORDER BY 1 NULLS LAST LIMIT ${limit}`;
    const rows = await this.read((c) => c.rows(sql, where.map((w) => String(w.value))), timeoutMs);
    const total = rows.length === 0 ? 0 : Number(rows[0].total);
    return { values: rows.map((r) => r.v), truncated: total > rows.length, total };
  }

  /**
   * Number of distinct values of each of `columns` (dimension columns) among the rows where each `where`
   * column takes one of the given values. Counts only: no value is returned. Names must be columns of the
   * table (the caller checks them against the schema); values are bound parameters, compared as text.
   * Also returns the number of those rows (`rows`), e.g. 0 when a filter value does not exist.
   */
  async distinctCounts(
    table: string,
    columns: string[],
    where: { column: string; values: (string | number | boolean)[] }[],
    timeoutMs: number,
    samplePercent?: number,
  ): Promise<{ counts: Record<string, number>; rows: number }> {
    const view = this.readable(table);
    const conditions = where.map((w) => `CAST(${sqlIdent(w.column)} AS VARCHAR) IN (${w.values.map(() => "?").join(", ")})`);
    // samplePercent: a sample of the row groups (a very large table; files are often sorted, so the first rows
    // would hold one place only): counts are then lower bounds
    const source = samplePercent === undefined ? view : `(SELECT * FROM ${view} TABLESAMPLE ${Number(samplePercent)}% (system))`;
    const sql =
      `SELECT ${[...columns.map((c, i) => `count(DISTINCT ${sqlIdent(c)}) AS c${i}`), "count(*) AS n"].join(", ")} FROM ${source}` +
      (conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : "");
    const [row] = await this.read((c) => c.rows(sql, where.flatMap((w) => w.values.map(String))), timeoutMs);
    return { counts: Object.fromEntries(columns.map((c, i) => [c, Number(row[`c${i}`])])), rows: Number(row.n) };
  }

  /**
   * Runs computed columns (DuckDB SQL, already checked by the caller) on the first `rows` rows of a table, to
   * catch the errors DuckDB raises only at execution (e.g. a regular expression it does not support), which a
   * DESCRIBE does not. The values are read and dropped: only the error message, if any, is returned. A check
   * stopped after `timeoutMs` is not conclusive and returns undefined, like a success.
   */
  async runExpressions(table: string, expressions: string[], rows: number, timeoutMs: number): Promise<string | undefined> {
    if (expressions.length === 0) return undefined;
    const view = this.viewOf(table);
    const sql = `SELECT ${expressions.map((e, i) => `(${e}) AS c${i}`).join(", ")} FROM (SELECT * FROM ${sqlIdent(view)} LIMIT ${rows})`;
    try {
      await this.read((c) => c.rows(sql), timeoutMs);
      return undefined;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return message.startsWith("query stopped after") ? undefined : message;
    }
  }

  /**
   * Range of each date column of a table. Computed per file (Parquet statistics make it fast) and kept while the
   * file is open; a combined table merges the ranges of its files.
   */
  async dateRanges(table: string): Promise<Record<string, DateRange>> {
    const spec = this.derivedOf(table)?.spec;
    // a join has the dates of its first table (its own could depend on measure values); the others have no date
    if (spec !== undefined) return spec.kind === "join" ? this.dateRanges(spec.table) : {};
    const view = this.viewOf(table);
    // a combined table: the files of the same name in the opened folders (its label is that name)
    const combined = this.combined.find((c) => c.table === table);
    const parts = combined === undefined ? [view] : this.folders.flatMap((f) => f.files.filter((x) => x.base === combined.label).map((x) => x.view));
    const results = await Promise.all(parts.map((v) => this.fileRanges(v)));
    const out: Record<string, DateRange> = {};
    const pick = (a: string | null, b: string | null, f: (x: string, y: string) => boolean) => (a === null ? b : b === null ? a : f(a, b) ? a : b);
    for (const r of results)
      for (const [column, range] of Object.entries(r)) {
        const prev = out[column];
        out[column] = prev === undefined ? range : { min: pick(prev.min, range.min, (x, y) => x <= y), max: pick(prev.max, range.max, (x, y) => x >= y) };
      }
    return out;
  }

  private fileRanges(view: string): Promise<Record<string, DateRange>> {
    let p = this.ranges.get(view);
    if (p === undefined) {
      p = this.read(async (c) => {
        const columns = (await c.rows(`DESCRIBE SELECT * FROM ${sqlIdent(view)}`))
          .filter((r) => isDateType(r.column_type as string))
          .map((r) => r.column_name as string);
        if (columns.length === 0) return {};
        const select = columns.map((col, i) => `CAST(min(${sqlIdent(col)}) AS VARCHAR) AS lo${i}, CAST(max(${sqlIdent(col)}) AS VARCHAR) AS hi${i}`).join(", ");
        const [row] = await c.rows(`SELECT ${select} FROM ${sqlIdent(view)}`);
        const text = (v: unknown) => (typeof v === "string" ? v : null); // CAST(... AS VARCHAR)
        return Object.fromEntries(columns.map((col, i) => [col, { min: text(row[`lo${i}`]), max: text(row[`hi${i}`]) }]));
      }, RANGE_TIMEOUT_MS);
      this.ranges.set(view, p);
      // a failure (timeout) is not kept: tried again next time
      p.catch(() => this.ranges.delete(view));
    }
    return p;
  }

  /** Runs a read query on a short-lived connection, interrupted after `timeoutMs`. */
  private async read<T>(fn: (c: NodeApiConnection) => Promise<T>, timeoutMs: number): Promise<T> {
    const c = await this.connect();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      c.interrupt();
    }, timeoutMs);
    try {
      return await fn(c);
    } catch (e) {
      if (timedOut) throw new Error(`query stopped after ${timeoutMs / 1000} s (table too large): add conditions to narrow it`, { cause: e });
      throw e;
    } finally {
      clearTimeout(timer);
      c.close();
    }
  }

  /** DuckDB view of an exposed Perspective table (`memory.<view>`); throws if it is not exposed. */
  private viewOf(table: string): string {
    const derived = this.derivedOf(table);
    if (derived !== undefined && derived.info.status !== "ready") throw new Error(`table "${table}" is not available: ${derived.info.error ?? "it is being computed"}`);
    if (!this.tables().has(table)) throw new Error(`table "${table}" does not exist (is its folder open? see list_sources)`);
    return table.slice(PERSPECTIVE_SCHEMA.length);
  }

  /** Direct subfolders of the root that contain at least one data file. */
  available(): string[] {
    return readdirSync(this.root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && dataFiles(path.join(this.root, e.name)).length > 0)
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  }

  get(): Omit<Sources, "epoch" | "canChooseRoot"> {
    return {
      root: this.root,
      available: this.available(),
      folders: this.folders.map((f) => this.folderInfo(f)),
      combined: this.combined,
      derived: this.derivedWanted.flatMap((d) => this.derived.get(d.id)?.info ?? []),
    };
  }

  openFolder(requested: string): Promise<FolderInfo> {
    return this.serialize(async () => {
      const dir = this.resolveFolder(requested);
      const name = path.basename(dir); // actual case on disk (Windows names are case-insensitive)
      const existing = this.folders.find((f) => f.name === name);
      if (existing) return this.folderInfo(existing);

      const folder: OpenFolder = { name, id: unique(identPart(name), new Set([COMBINED_PREFIX, DERIVED_PREFIX, ...this.folders.map((f) => f.id)])), files: [] };
      const views = new Set<string>();
      try {
        for (const entry of dataFiles(dir)) {
          const ext = path.extname(entry.name).toLowerCase();
          const base = path.basename(entry.name, path.extname(entry.name));
          const view = unique(`${folder.id}__${identPart(base)}`, views);
          views.add(view);
          await this.conn.run(`CREATE VIEW ${sqlIdent(view)} AS SELECT * FROM ${READERS[ext]}(${sqlString(path.join(dir, entry.name))})`);
          folder.files.push({ view, file: entry.name, base });
        }
      } catch (e) {
        for (const f of folder.files) await this.conn.run(`DROP VIEW IF EXISTS ${sqlIdent(f.view)}`);
        throw new Error(`cannot open folder "${name}": ${e instanceof Error ? e.message : String(e)}`, { cause: e });
      }
      this.folders.push(folder);
      await this.rebuildCombined();
      this.refreshDerived();
      return this.folderInfo(folder);
    });
  }

  closeFolder(name: string): Promise<null> {
    return this.serialize(async () => {
      const index = this.folders.findIndex((f) => f.name === name);
      if (index < 0) throw new Error(`folder "${name}" is not open`);
      const [folder] = this.folders.splice(index, 1);
      // combined views first: they reference the per-file views
      await this.rebuildCombined();
      for (const f of folder.files) {
        await this.conn.run(`DROP VIEW IF EXISTS ${sqlIdent(f.view)}`);
        this.ranges.delete(f.view);
      }
      this.refreshDerived();
      return null;
    });
  }

  /** Names of the tables of the data files (per file and combined). */
  dataTables(): Set<string> {
    return new Set([
      ...this.folders.flatMap((f) => f.files.map((x) => perspectiveTable(x.view))),
      ...this.combined.map((c) => c.table),
    ]);
  }

  /** Names of all the tables exposed to Perspective (per file, combined, and the derived ones without error). */
  tables(): Set<string> {
    const tables = this.dataTables();
    for (const d of this.derived.values()) if (d.info.status !== "error") tables.add(d.info.table);
    return tables;
  }

  // --- derived tables (state.derived): created, rebuilt and dropped to follow the state and the open folders

  /** The derived tables the state holds now. Returns at once: they are computed one after the other. */
  setDerived(tables: DerivedTable[]) {
    if (tables === this.derivedWanted) return;
    this.derivedWanted = tables;
    this.refreshDerived();
  }

  /** Resolves when the derived table is ready; rejects with its error. */
  async derivedReady(id: string): Promise<void> {
    await this.derived.get(id)?.build;
    const info = this.derived.get(id)?.info;
    if (info?.status !== "ready") throw new Error(info?.error ?? "the derived table was removed");
  }

  /** Stops the running computation (data root change, shutdown). */
  async close() {
    this.closed = true;
    for (const d of this.derived.values()) d.conn?.interrupt();
    await this.derivedQueue;
  }

  /** Checks parameters against the open tables, without computing anything. Throws a DerivedError. */
  async checkDerived(spec: DerivedSpec): Promise<void> {
    const { sql } = derivedSql(spec, await this.derivedSchemas(spec));
    await this.read((c) => c.rows(`DESCRIBE ${sql}`), DESCRIBE_TIMEOUT_MS);
  }

  /** Common columns with several values in `other` under the filter: the keys a join needs. Null: too long to say. */
  async suggestJoinKeys(table: string, other: string, filter: Extract<DerivedSpec, { kind: "join" }>["filter"]): Promise<string[] | null> {
    const [a, b] = [await this.schema(table), await this.schema(other)];
    const common = commonDimensions(a, b, table);
    try {
      const { counts } = await this.distinctCounts(other, common.map((c) => c.name), equalities(filter, b), DERIVED_CHECK_TIMEOUT_MS);
      return common.map((c) => c.name).filter((c) => counts[c] > 1);
    } catch {
      return null;
    }
  }

  /**
   * What the user (or the LLM) should know about the parameters: cases mixed together, keys that do not match. Based
   * on dimension columns and dimension filters only: nothing here depends on a measure value. Never throws.
   */
  async derivedWarnings(spec: DerivedSpec): Promise<string[]> {
    const out: string[] = [];
    out.push(...(await this.periodWarnings(spec)).map((w) => w.text));
    const quoted = (names: [string, number][]) => names.map(([c, n]) => `"${c}" (${n} values)`).join(", ");
    try {
      const source = spec.kind === "join" ? spec.other : spec.table;
      const columns = await this.schema(source);
      const where = equalities(spec.filter, columns);
      const used = new Set(spec.kind === "join" ? ["simu", ...spec.on] : ["simu", ...spec.series, ...(spec.kind === "episodes" ? spec.runs : [])]);
      const candidates = columns.filter((c) => !isMeasureType(c.type) && !isDateType(c.type) && !used.has(c.name)).map((c) => c.name);
      const { counts, rows } = await this.distinctCounts(source, candidates, where, DERIVED_CHECK_TIMEOUT_MS);
      if (rows === 0) {
        const others = await this.tablesWith(source, neededColumns(spec), where);
        return [`no row of ${source} matches the filter: check its values${others.length === 0 ? "" : `. Tables that have rows for this filter: ${others.map(periodText).join(", ")}`}`];
      }
      const mixed = Object.entries(counts).filter(([, n]) => n > 1);
      if (spec.kind === "join") {
        const own = new Set((await this.schema(spec.table)).map((c) => c.name));
        const keys = mixed.filter(([c]) => own.has(c));
        const others = mixed.filter(([c]) => !own.has(c));
        if (keys.length > 0)
          out.push(`${quoted(keys)}: also in ${spec.table}, but not in the join columns: the ${spec.aggregate} mixes these values, and every row gets the same one. Join on it (e.g. scenarios), or filter one value.`);
        if (others.length > 0) out.push(`the ${spec.aggregate} mixes several values of ${quoted(others)} of ${spec.other}: filter one value if they are different cases.`);
        const dates = columns.filter((c) => isDateType(c.type) && !spec.on.includes(c.name) && own.has(c.name)).map((c) => c.name);
        if (dates.length > 0) out.push(`the join does not use the date ${dates.map((d) => `"${d}"`).join(", ")}: all the time steps of ${spec.other} are aggregated together.`);
      } else if (mixed.length > 0)
        out.push(
          spec.kind === "duration_curve"
            ? `the rows of ${quoted(mixed)} are ${spec.averagePer === null ? "sorted together in one curve" : "averaged before the sort"}: right for scenarios, not for different cases (places, technologies, statistics): filter one value or add the column to the series.`
            : `several values of ${quoted(mixed)} are taken as one history: put the scenarios in "runs", and filter one value (or add a series) for different cases (places, technologies).`,
        );
    } catch {
      // too long to check, or a table closed meanwhile: no warning
    }
    return out;
  }

  /**
   * A chart read from a table that covers a short period, while another table has the same rows over a longer one.
   * `needed`: columns the chart uses; `dates`: values its filters compare the date with (all inside the table's
   * period: that period is asked for). Never throws.
   */
  async chartPeriodWarning(table: string, needed: string[], where: Equalities, dates: { column: string; value: unknown }[]): Promise<PeriodWarning | undefined> {
    try {
      if (where.length === 0 || !this.dataTables().has(table)) return undefined;
      const date = (await this.schema(table)).find((c) => isDateType(c.type))?.name;
      const range = date === undefined ? undefined : (await this.dateRanges(table))[date];
      if (date === undefined || !range?.min || !range.max) return undefined;
      const [min, max] = [Date.parse(range.min), Date.parse(range.max) + 86_400_000];
      const bounds = dates.filter((d) => d.column === date).map((d) => Date.parse(String(d.value)));
      if (bounds.length > 0 && bounds.every((t) => t >= min && t <= max)) return undefined;
      return (await this.shortPeriodWarning(table, date, where, [...new Set([...needed, date])]))[0];
    } catch {
      return undefined;
    }
  }

  /**
   * For a sum read from a table with one row per day (or per few days): the table that has the same rows (same filter,
   * same period) with a finer time step, if any. A daily row may be the mean of its hours: adding the days up is then
   * not a total (seen on 24/12: 17,000 GWh instead of 410,000). Never throws.
   */
  async finerTable(table: string, needed: string[], where: Equalities): Promise<string | undefined> {
    try {
      if (where.length === 0 || !this.dataTables().has(table)) return undefined;
      const date = (await this.schema(table)).find((c) => isDateType(c.type))?.name;
      if (date === undefined) return undefined;
      const period = span((await this.dateRanges(table))[date]);
      const { counts } = await this.distinctCounts(table, [date], where, DERIVED_CHECK_TIMEOUT_MS);
      const step = period / Math.max(1, counts[date] - 1);
      if (step < 20 * 3_600_000 || step > 8 * 86_400_000) return undefined;
      return (await this.tablesWith(table, [...new Set([...needed, date])], where, date, 0.9 * period)).filter((t) => t.step > 0 && t.step <= step / 2).sort((a, b) => a.step - b.step).at(0)?.table;
    } catch {
      return undefined;
    }
  }

  /** Period of the source compared with the other tables. Never throws. */
  async periodWarnings(spec: DerivedSpec): Promise<PeriodWarning[]> {
    try {
      const source = spec.kind === "join" ? spec.other : spec.table;
      const columns = await this.schema(source);
      const where = equalities(spec.filter, columns);
      const dates = columns.filter((c) => isDateType(c.type)).map((c) => c.name);
      const chosen = spec.filter.some((f) => dates.includes(f.column)); // the period is asked for
      if (spec.kind === "join") {
        const keys = dates.filter((d) => spec.on.includes(d));
        const found = await this.timeStepWarning(spec.table, source, keys, where, neededColumns(spec));
        // a table joined with itself: both cover the same period, which may be shorter than another table's
        if (found.length === 0 && !chosen && spec.table === spec.other && keys.length > 0) return await this.shortPeriodWarning(source, keys[0], where, neededColumns(spec));
        return chosen ? found.map(({ text }) => ({ text })) : found;
      }
      if (chosen) return [];
      const date = spec.kind === "episodes" ? spec.date : dates[0];
      return date === undefined ? [] : await this.shortPeriodWarning(source, date, where, neededColumns(spec));
    } catch {
      return []; // too long to check, or a table closed meanwhile
    }
  }

  /**
   * The date of the join differs in the two tables: `other` covers a shorter period (then the tables that cover more
   * of it are named: without them, on 24/12 the model tried the tables one by one), or has other time steps.
   */
  private async timeStepWarning(table: string, other: string, dates: string[], where: Equalities, needed: string[]): Promise<PeriodWarning[]> {
    if (dates.length === 0) return [];
    try {
      const [a, b, ownRanges, otherRanges] = await Promise.all([
        this.distinctCounts(table, dates, [], DERIVED_CHECK_TIMEOUT_MS),
        this.distinctCounts(other, dates, where, DERIVED_CHECK_TIMEOUT_MS),
        this.dateRanges(table),
        this.dateRanges(other),
      ]);
      const out: PeriodWarning[] = [];
      for (const d of dates) {
        if (Math.max(a.counts[d], b.counts[d]) < 2 * Math.min(a.counts[d], b.counts[d])) continue;
        const [own, short] = [ownRanges[d], otherRanges[d]];
        if (span(own) < 2 * span(short)) {
          out.push({ text: `"${d}" has ${a.counts[d]} different dates in ${table} and ${b.counts[d]} in ${other}: different time steps or periods, so only the dates they share are joined.` });
          continue;
        }
        const longer = await this.longerTables(other, needed, where, d, span(short), b.counts[d]);
        out.push({
          better: longer.at(0)?.table,
          text:
            `${other} only covers ${short.min} to ${short.max}, while ${table} covers ${own.min} to ${own.max}: only the rows of that shorter period are joined. ` +
            (longer.length === 0
              ? "No other open table was found with rows for this filter over a longer period and the same time step: the result covers that short period only."
              : `Over a longer period, this filter has rows in ${longer.map(periodText).join(", ")}: use it as the second table instead, unless the short period is wanted.`),
        });
      }
      return out;
    } catch {
      return [];
    }
  }

  /** Tables with rows for the same filter over a period at least twice as long, with the same time step. */
  private async longerTables(table: string, needed: string[], where: Equalities, date: string, period: number, dates: number): Promise<CoveringTable[]> {
    const step = period / Math.max(1, dates - 1);
    return (await this.tablesWith(table, needed, where, date, 2 * period)).filter((t) => t.span >= 2 * period && t.step < 2 * step && t.step > step / 2);
  }

  /** A duration curve or episodes read from a table that covers a short period, when another one covers more. */
  private async shortPeriodWarning(table: string, date: string, where: Equalities, needed: string[]): Promise<PeriodWarning[]> {
    try {
      const range = (await this.dateRanges(table))[date];
      const { counts } = await this.distinctCounts(table, [date], where, DERIVED_CHECK_TIMEOUT_MS);
      const longer = await this.longerTables(table, needed, where, date, span(range), counts[date]);
      if (span(range) === 0 || longer.length === 0) return [];
      return [{ better: longer[0].table, text: `${table} only covers ${range.min} to ${range.max}. Over a longer period, this filter has rows in ${longer.map(periodText).join(", ")}: use it instead, unless the short period is wanted.` }];
    } catch {
      return [];
    }
  }

  /** Other tables of the same folder (or other combined tables) with the `needed` columns and rows matching `where`. */
  private async tablesWith(table: string, needed: string[], where: Equalities, date?: string, minSpan = 0): Promise<CoveringTable[]> {
    const folder = this.folders.find((f) => f.files.some((x) => perspectiveTable(x.view) === table));
    const siblings = folder === undefined ? this.combined.map((c) => c.table) : folder.files.map((x) => perspectiveTable(x.view));
    const found = await Promise.all(
      siblings
        .filter((t) => t !== table)
        .map(async (t): Promise<CoveringTable[]> => {
          try {
            const columns = await this.schema(t);
            if (!needed.every((n) => columns.some((c) => c.name === n))) return [];
            const day = date ?? columns.find((c) => isDateType(c.type))?.name;
            // the ranges first: they are kept per file, while counting reads the table
            if (minSpan > 0 && day !== undefined && span((await this.dateRanges(t))[day]) < minSpan) return [];
            const { counts, rows } = await this.distinctCounts(t, day === undefined ? [] : [day], where, DERIVED_CHECK_TIMEOUT_MS);
            if (rows === 0) return [];
            const range = day === undefined ? undefined : (await this.dateRanges(t))[day];
            const length = range === undefined ? 0 : span(range);
            return [{ table: t, rows, range, span: length, step: day === undefined ? 0 : length / Math.max(1, counts[day] - 1) }];
          } catch {
            return []; // too long to check: not proposed
          }
        }),
    );
    return found.flat().sort((a, b) => b.rows - a.rows);
  }

  private derivedOf(table: string): DerivedEntry | undefined {
    for (const d of this.derived.values()) if (d.info.table === table) return d;
    return undefined;
  }

  /** Columns of a derived table that depend on measure values without being measures (added by a join). */
  computedColumns(table: string): Set<string> {
    const spec = this.derivedOf(table)?.spec;
    return new Set(spec?.kind === "join" ? [spec.as] : []);
  }

  /** What the reads whose result goes to the LLM read for a table: see readableSource (derived.ts). */
  private readable(table: string): string {
    const view = this.viewOf(table);
    return this.derivedOf(table)?.readable ?? sqlIdent(view);
  }

  private async derivedSchemas(spec: DerivedSpec): Promise<Schemas> {
    const data = this.dataTables();
    const columns = new Map<string, Column[]>();
    for (const t of new Set(derivedSources(spec))) {
      if (!data.has(t)) throw new DerivedError(t.startsWith(`${PERSPECTIVE_SCHEMA}${DERIVED_PREFIX}__`) ? `a derived table cannot be computed from another one (${t})` : `table "${t}" is not open`);
      columns.set(t, await this.schema(t));
    }
    const folderOf = (t: string) => this.folders.find((f) => f.files.some((x) => perspectiveTable(x.view) === t))?.name;
    return {
      columns: (t) => columns.get(t) ?? [],
      view: (t) => t.slice(PERSPECTIVE_SCHEMA.length),
      group: (t) => folderOf(t) ?? COMBINED_PREFIX,
    };
  }

  /** The content of a source as far as derived tables are concerned: closed, open, or its list of simus. */
  private sourceKey(table: string): string {
    const c = this.combined.find((x) => x.table === table);
    return c !== undefined ? c.simus.join("|") : this.dataTables().has(table) ? "open" : "closed";
  }

  private refreshDerived() {
    const wanted = new Set(this.derivedWanted.map((d) => d.id));
    let changed = false;
    for (const [id, entry] of this.derived)
      if (!wanted.has(id)) {
        changed = true;
        this.derived.delete(id);
        entry.conn?.interrupt();
        void this.enqueueDerived(() => this.dropDerived(id, entry));
      }
    for (const { id, name, spec } of this.derivedWanted) {
      const old = this.derived.get(id);
      const key = JSON.stringify([spec, derivedSources(spec).map((t) => this.sourceKey(t))]);
      if (old?.key === key) {
        if (old.info.name !== name) {
          old.info = { ...old.info, name };
          changed = true;
        }
        continue;
      }
      changed = true;
      old?.conn?.interrupt();
      const entry: DerivedEntry = { info: { id, table: derivedTableName(id), name, kind: spec.kind, status: "computing", version: ++this.derivedVersion }, spec, key, build: Promise.resolve() };
      this.derived.set(id, entry);
      entry.build = this.enqueueDerived(async () => {
        if (old !== undefined) await this.dropDerived(id, old);
        if (this.derived.get(id) === entry) await this.buildDerived(id, entry);
      });
    }
    if (changed) this.onDerivedChange();
  }

  private enqueueDerived(fn: () => Promise<void>): Promise<void> {
    const run = this.derivedQueue.then(() => (this.closed ? undefined : fn())).catch((e: unknown) => console.error("[backend] derived table:", e));
    this.derivedQueue = run;
    return run;
  }

  private async dropDerived(id: string, entry: DerivedEntry) {
    if (entry.relation === undefined) return;
    const { relation } = entry;
    entry.relation = undefined;
    const c = await this.connect();
    try {
      await c.run(`DROP TABLE IF EXISTS ${sqlIdent(keysTableOf(id))}`);
      await c.run(`DROP ${relation} IF EXISTS ${sqlIdent(`${DERIVED_PREFIX}__${id}`)}`);
    } finally {
      c.close();
    }
  }

  private async buildDerived(id: string, entry: DerivedEntry) {
    const c = await this.connect();
    entry.conn = c;
    try {
      const schemas = await this.derivedSchemas(entry.spec);
      const { sql, stored, keys } = derivedSql(entry.spec, schemas, keysTableOf(id));
      const relation = stored ? "TABLE" : "VIEW";
      if (this.derived.get(id) !== entry || this.closed) return;
      if (keys !== undefined) {
        const table = sqlIdent(keysTableOf(id));
        await c.run(`CREATE OR REPLACE TABLE ${table} AS ${keys} LIMIT ${MAX_JOIN_KEYS + 1}`);
        const [{ n }] = await c.rows(`SELECT count(*) AS n FROM ${table}`);
        if (Number(n) > MAX_JOIN_KEYS) {
          await c.run(`DROP TABLE ${table}`);
          throw new DerivedError(`the other table has more than ${MAX_JOIN_KEYS / 1e6} million keys under the filter: add conditions (e.g. one measure, one place)`);
        }
      }
      await c.run(`CREATE ${relation} ${sqlIdent(`${DERIVED_PREFIX}__${id}`)} AS ${sql}`);
      entry.relation = relation;
      entry.readable = readableSource(entry.spec, schemas);
      entry.info = { ...entry.info, status: "ready" };
    } catch (e) {
      entry.info = { ...entry.info, status: "error", error: e instanceof Error ? e.message.split("\n")[0] : String(e) };
    } finally {
      entry.conn = undefined;
      c.close();
    }
    if (this.derived.get(id) === entry) this.onDerivedChange();
  }

  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** `name` must be a direct subfolder of the root: no separator, no "..", no link out of the root. */
  private resolveFolder(name: string): string {
    if (typeof name !== "string" || name === "" || name === "." || name === ".." || /[\\/:]/.test(name))
      throw new Error(`invalid folder name "${String(name)}"`);
    let real: string;
    try {
      real = realpathSync.native(path.join(this.root, name));
    } catch {
      throw new Error(`folder "${name}" not found in the data root`);
    }
    if (path.dirname(real) !== this.root) throw new Error(`folder "${name}" is outside the data root`);
    if (dataFiles(real).length === 0) throw new Error(`folder "${name}" contains no .parquet or .csv file`);
    return real;
  }

  private folderInfo(f: OpenFolder): FolderInfo {
    return { name: f.name, tables: f.files.map((x) => ({ table: perspectiveTable(x.view), label: x.base, file: x.file })) };
  }

  /** (Re)creates one combined view per file name present in at least one opened folder; drops the others. */
  private async rebuildCombined() {
    const byBase = new Map<string, { simu: string; view: string }[]>();
    for (const folder of this.folders)
      for (const f of folder.files) byBase.set(f.base, [...(byBase.get(f.base) ?? []), { simu: folder.name, view: f.view }]);

    const next: CombinedInfo[] = [];
    const taken = new Set<string>();
    for (const [base, parts] of [...byBase].sort(([a], [b]) => a.localeCompare(b))) {
      const view = unique(`${COMBINED_PREFIX}__${identPart(base)}`, taken);
      taken.add(view);
      const select = parts.map((p) => `SELECT ${sqlString(p.simu)} AS simu, * FROM ${sqlIdent(p.view)}`).join(" UNION ALL BY NAME ");
      await this.conn.run(`CREATE OR REPLACE VIEW ${sqlIdent(view)} AS ${select}`);
      next.push({ table: perspectiveTable(view), label: base, simus: parts.map((p) => p.simu) });
    }
    const kept = new Set(next.map((c) => c.table));
    for (const old of this.combined)
      if (!kept.has(old.table)) await this.conn.run(`DROP VIEW IF EXISTS ${sqlIdent(old.table.slice(PERSPECTIVE_SCHEMA.length))}`);
    this.combined = next;
  }
}
