// Native DuckDB (@duckdb/node-api) behind the connection interface expected by Perspective's DuckDBHandler.
// DuckDBHandler is written for @duckdb/duckdb-wasm: it only calls `query(sql)` (-> Arrow table) and
// `useUnsafe((bindings, id) => bindings.runQuery(id, sql))` (-> Arrow IPC bytes). This adapter mimics both.
// Ported from reference/spike/duckdb_native_server.mjs (tested on 2 billion rows, undocumented by Perspective).
import os from "node:os";
import path from "node:path";
import { DuckDBInstance, type DuckDBConnection, type DuckDBResultReader, type DuckDBType, type Json } from "@duckdb/node-api";
import * as arrow from "apache-arrow";

export type DuckDBOptions = {
  /** Only these directories (and their subdirectories) can be read by SQL. */
  allowedDirectories: string[];
  threads?: number;
  /** DuckDB size string, e.g. "4GB". DuckDB's default (80 % of RAM) when omitted. */
  memoryLimit?: string;
};

/** DuckDB type -> Arrow type understood by Perspective. 64-bit integers become JS numbers (float). */
function arrowType(duckType: DuckDBType): arrow.DataType {
  const t = duckType.toString().toUpperCase();
  if (t === "VARCHAR") return new arrow.Utf8();
  if (t === "DOUBLE" || t.startsWith("DECIMAL")) return new arrow.Float64();
  if (t === "FLOAT") return new arrow.Float32();
  if (t === "BOOLEAN") return new arrow.Bool();
  if (["TINYINT", "SMALLINT", "INTEGER", "UTINYINT", "USMALLINT"].includes(t)) return new arrow.Int32();
  if (["BIGINT", "UBIGINT", "HUGEINT", "UINTEGER"].includes(t)) return new arrow.Float64();
  if (t.startsWith("TIMESTAMP")) return new arrow.TimestampMillisecond();
  if (t === "DATE") return new arrow.DateMillisecond();
  return new arrow.Utf8();
}

function toArrowTable(reader: DuckDBResultReader): arrow.Table {
  const names = reader.columnNames();
  const types = reader.columnTypes();
  const columns = reader.getColumnsJS();
  const vectors: Record<string, arrow.Vector> = {};
  names.forEach((name, i) => {
    const type = arrowType(types[i]);
    let values: unknown[] = columns[i];
    if (type instanceof arrow.Float64) values = values.map((v) => (v === null ? null : Number(v)));
    else if (type instanceof arrow.TimestampMillisecond || type instanceof arrow.DateMillisecond)
      values = values.map((v) => (v instanceof Date ? v.getTime() : null));
    else if (type instanceof arrow.Utf8) values = values.map((v) => (v === null ? null : String(v as string)));
    vectors[name] = arrow.vectorFromArray(values, type);
  });
  return new arrow.Table(vectors);
}

/** Connection with the two methods DuckDBHandler uses. */
export class NodeApiConnection {
  private readonly conn: DuckDBConnection;
  private readonly log = process.env.SQL_LOG === "1";

  constructor(conn: DuckDBConnection) {
    this.conn = conn;
  }

  async query(sql: string): Promise<arrow.Table> {
    const t0 = performance.now();
    const table = toArrowTable(await this.conn.runAndReadAll(sql));
    if (this.log) console.log(`[sql ${(performance.now() - t0).toFixed(0)} ms] ${sql.slice(0, 160)}`);
    return table;
  }

  async useUnsafe<T>(fn: (bindings: { runQuery: (id: number, sql: string) => Promise<Uint8Array> }, id: number) => Promise<T>): Promise<T> {
    return fn({ runQuery: async (_id, sql) => arrow.tableToIPC(await this.query(sql), "stream") }, 0);
  }

  /** Runs a statement built by the backend (never by the LLM). */
  async run(sql: string): Promise<void> {
    await this.conn.run(sql);
  }

  /**
   * Rows as JSON objects, for the backend's own small queries (schema, distinct values). The SQL is built by
   * the backend; values from outside (LLM, UI) are passed as bound parameters, never in the SQL text.
   */
  async rows(sql: string, values: (string | number | boolean)[] = []): Promise<Record<string, Json>[]> {
    const t0 = performance.now();
    const reader = await this.conn.runAndReadAll(sql, values);
    if (this.log) console.log(`[sql ${(performance.now() - t0).toFixed(0)} ms] ${sql.slice(0, 160)}`);
    return reader.getRowObjectsJson();
  }

  /** Stops the running query, if any (it then fails). */
  interrupt(): void {
    this.conn.interrupt();
  }

  close(): void {
    this.conn.closeSync();
  }
}

/** SQL string literal; DuckDB accepts forward slashes on Windows. */
export const sqlString = (s: string) => `'${s.replaceAll("\\", "/").replaceAll("'", "''")}'`;
export const sqlIdent = (s: string) => `"${s.replaceAll('"', '""')}"`;

/**
 * Quantile aggregates added to those of Perspective: DuckDB macros, since the SQL builder writes `name(column)`.
 * "p95": the value that 95 % of the rows do not exceed (interpolated). `median` is DuckDB's own.
 */
export const QUANTILE_AGGREGATES: Record<string, number> = { p1: 0.01, p5: 0.05, p10: 0.1, p25: 0.25, p75: 0.75, p90: 0.9, p95: 0.95, p99: 0.99 };

export type Database = { instance: DuckDBInstance; connection: NodeApiConnection };

/**
 * Opens an in-memory DuckDB restricted to `allowedDirectories`: view expressions are executed as-is by the
 * handler, so SQL must not be able to read anything else. The configuration is then locked.
 * Note: allowed_directories cannot change afterwards (DuckDB refuses it once external access is disabled).
 */
export async function openDatabase(options: DuckDBOptions): Promise<Database> {
  const instance = await DuckDBInstance.create(":memory:", {
    ...(options.threads ? { threads: String(options.threads) } : {}),
    ...(options.memoryLimit ? { memory_limit: options.memoryLimit } : {}),
  });
  const conn = await instance.connect();
  const dirs = options.allowedDirectories.map((d) => sqlString(path.resolve(d) + path.sep)).join(", ");
  const tempDir = path.join(os.tmpdir(), "dashboard-rte-duckdb");
  for (const sql of [
    `SET temp_directory = ${sqlString(tempDir)}`,
    `SET allowed_directories = [${dirs}]`,
    "SET enable_external_access = false",
    "SET autoinstall_known_extensions = false",
    "SET autoload_known_extensions = false",
    ...Object.entries(QUANTILE_AGGREGATES).map(([name, q]) => `CREATE MACRO ${name}(x) AS quantile_cont(x, ${q})`),
    // same null ordering as Perspective (from the spike)
    "SET default_null_order = 'NULLS_FIRST_ON_ASC_LAST_ON_DESC'",
    "SET lock_configuration = true",
  ]) {
    await conn.run(sql);
  }
  return { instance, connection: new NodeApiConnection(conn) };
}
