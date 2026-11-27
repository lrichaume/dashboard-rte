// Serveur virtuel Perspective sur DuckDB natif (@duckdb/node-api), expose au navigateur par WebSocket.
// DuckDBHandler est ecrit pour @duckdb/duckdb-wasm : on lui donne une connexion "deguisee"
// qui imite les deux methodes qu'il utilise (query -> table Arrow, useUnsafe/runQuery -> octets Arrow IPC).
// Usage : node duckdb_native_server.mjs "<SQL de creation de la vue t>" [port]
import { wasmModule } from "@perspective-dev/client";
import { makeHandler } from "./handlers.mjs";
import { DuckDBInstance } from "@duckdb/node-api";
import * as arrow from "apache-arrow";
import { WebSocketServer } from "ws";

function arrowType(duckType) {
  const t = duckType.toString().toUpperCase();
  if (t === "VARCHAR") return new arrow.Utf8();
  if (t === "DOUBLE" || t.startsWith("DECIMAL")) return new arrow.Float64();
  if (t === "FLOAT") return new arrow.Float32();
  if (t === "BOOLEAN") return new arrow.Bool();
  if (["TINYINT", "SMALLINT", "INTEGER", "UTINYINT", "USMALLINT"].includes(t)) return new arrow.Int32();
  if (["BIGINT", "UBIGINT", "HUGEINT", "UINTEGER"].includes(t)) return new arrow.Float64(); // nombre JS
  if (t.startsWith("TIMESTAMP")) return new arrow.TimestampMillisecond();
  if (t === "DATE") return new arrow.DateMillisecond();
  return new arrow.Utf8();
}

function toArrowTable(reader) {
  const names = reader.columnNames();
  const types = reader.columnTypes();
  const cols = reader.getColumnsJS();
  const vectors = {};
  names.forEach((name, i) => {
    const type = arrowType(types[i]);
    let values = cols[i];
    if (type instanceof arrow.Float64) values = values.map((v) => (v === null ? null : Number(v)));
    else if (type instanceof arrow.TimestampMillisecond || type instanceof arrow.DateMillisecond) values = values.map((v) => (v === null ? null : v.getTime()));
    else if (type instanceof arrow.Utf8) values = values.map((v) => (v === null ? null : String(v)));
    vectors[name] = arrow.vectorFromArray(values, type);
  });
  return new arrow.Table(vectors);
}

export class NodeApiConnection {
  constructor(conn) { this.conn = conn; this.log = process.env.SQL_LOG === "1"; }
  async query(sql) {
    const t0 = performance.now();
    const table = toArrowTable(await this.conn.runAndReadAll(sql));
    if (this.log) console.log(`[sql ${(performance.now() - t0).toFixed(0)} ms] ${sql.slice(0, 160)}`);
    return table;
  }
  async useUnsafe(fn) {
    return fn({ runQuery: async (_id, sql) => arrow.tableToIPC(await this.query(sql), "stream") }, 0);
  }
}

const createSql = process.argv[2];
const port = Number(process.argv[3] ?? 8081);
const instance = await DuckDBInstance.create(":memory:", { threads: "2", ...(process.env.DUCK_MEM ? { memory_limit: process.env.DUCK_MEM } : {}) });
console.log("memory_limit :", (await (await instance.connect()).runAndReadAll("SELECT current_setting('memory_limit') AS m")).getRowObjectsJS()[0].m);
const conn = await instance.connect();
await conn.run("SET default_null_order='NULLS_FIRST_ON_ASC_LAST_ON_DESC'");
const t0 = performance.now();
await conn.run(createSql);
console.log(`vue creee en ${(performance.now() - t0).toFixed(0)} ms`);
const mode = process.env.MODE ?? "stock";
const dbc = new NodeApiConnection(conn);
const handler = makeHandler(mode, dbc, wasmModule.GenericSQLVirtualServerModel, wasmModule);
console.log("mode du handler :", mode);
console.log("tables exposees :", await handler.getHostedTables());
const vs = new wasmModule.VirtualServer(handler);
const wss = new WebSocketServer({ port });
wss.on("connection", (ws) => {
  ws.on("message", async (data) => {
    try {
      const resp = await vs.handleRequest(new Uint8Array(data));
      ws.send(resp);
    } catch (e) {
      console.error("erreur de requete :", e);
    }
  });
});
console.log(`serveur virtuel DuckDB natif sur ws://localhost:${port}`);
