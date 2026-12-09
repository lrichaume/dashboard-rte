// Data sources: the simulation folders opened by the user, all direct subfolders of the data root.
// - one DuckDB view per data file (read_parquet / read_csv: nothing is loaded in memory);
// - one combined view per view type (same file name) across the opened folders, with a `simu` column:
//   `UNION ALL BY NAME`, since column order differs between files (and types may differ: DuckDB promotes
//   them, e.g. BIGINT and VARCHAR give VARCHAR).
// View names are safe identifiers ([a-z0-9_]); Perspective exposes them as `memory.<name>`.
import { readdirSync, realpathSync, type Dirent } from "node:fs";
import path from "node:path";
import type { CombinedInfo, FolderInfo, Sources } from "../shared/api.ts";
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
const RANGE_TIMEOUT_MS = 20_000;

function dataFiles(dir: string): Dirent[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() in READERS)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export class SourceRegistry {
  readonly root: string;
  private readonly conn: NodeApiConnection;
  private readonly folders: OpenFolder[] = [];
  private combined: CombinedInfo[] = [];
  /** Date ranges of the per-file views (their files do not change while open), by view then column. */
  private readonly ranges = new Map<string, Promise<Record<string, DateRange>>>();
  /** DDL statements are serialized: two concurrent openFolder calls would race on the combined views. */
  private queue: Promise<unknown> = Promise.resolve();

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
    const view = this.viewOf(table);
    const columns = await this.schema(table);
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
      `SELECT v, count(*) OVER () AS total FROM (SELECT DISTINCT ${sqlIdent(column)} AS v FROM ${sqlIdent(view)}` +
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
    const view = this.viewOf(table);
    const conditions = where.map((w) => `CAST(${sqlIdent(w.column)} AS VARCHAR) IN (${w.values.map(() => "?").join(", ")})`);
    // samplePercent: a sample of the row groups (a very large table; files are often sorted, so the first rows
    // would hold one place only): counts are then lower bounds
    const source = samplePercent === undefined ? sqlIdent(view) : `(SELECT * FROM ${sqlIdent(view)} TABLESAMPLE ${Number(samplePercent)}% (system))`;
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
    };
  }

  openFolder(requested: string): Promise<FolderInfo> {
    return this.serialize(async () => {
      const dir = this.resolveFolder(requested);
      const name = path.basename(dir); // actual case on disk (Windows names are case-insensitive)
      const existing = this.folders.find((f) => f.name === name);
      if (existing) return this.folderInfo(existing);

      const folder: OpenFolder = { name, id: unique(identPart(name), new Set(this.folders.map((f) => f.id))), files: [] };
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
      return null;
    });
  }

  /** Names of all the tables exposed to Perspective (per file and combined). */
  tables(): Set<string> {
    return new Set([
      ...this.folders.flatMap((f) => f.files.map((x) => perspectiveTable(x.view))),
      ...this.combined.map((c) => c.table),
    ]);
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
