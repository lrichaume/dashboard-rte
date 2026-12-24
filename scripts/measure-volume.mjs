// Step 5: volume test against the packaged exe (DuckDB in Electron's main process).
// npm run package, then: node scripts/measure-volume.mjs <exe> <label> [memoryLimit] [threads]
// Data: `npm run gen:volume -- --out=C:\rte-volume` (outside the repo). Results in docs/POC_PLAN.md (J2).
// Drives the backend like the UI does: /api (open folders) and Perspective (views of the viewers).
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
const repo = path.resolve(import.meta.dirname, "..");
const [exe, label, memoryLimit = "", threads = ""] = process.argv.slice(2);
const require = createRequire(repo + "/package.json");
const { WebSocket } = require("ws");
const { make_client } = await import(pathToFileURL(require.resolve("@perspective-dev/client")).href);

const ROOT = "C:\\rte-volume";
const TEMP = path.join(os.tmpdir(), "dashboard-rte-duckdb");
const results = [];
const t = () => performance.now();
const sec = (ms) => (ms / 1000).toFixed(2);

// --- launch the exe on the volume root
const child = spawn(exe, [], {
  env: { ...process.env, DASHBOARD_DATA_ROOT: ROOT, DASHBOARD_DUCKDB_MEMORY: memoryLimit, DASHBOARD_DUCKDB_THREADS: threads },
  stdio: ["ignore", "pipe", "pipe"],
});
const t0 = t();
const url = await new Promise((resolve, reject) => {
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d;
    const m = /backend (http:\/\/127\.0\.0\.1:\d+)/.exec(buf);
    if (m) resolve(m[1]);
  });
  child.on("exit", (c) => reject(new Error("exe exited " + c)));
  setTimeout(() => reject(new Error("no backend line: " + buf)), 60000);
});
console.log(`[${label}] exe pid ${child.pid}, backend ${url} after ${sec(t() - t0)} s`);

// --- sampler: memory of the main process (DuckDB lives there) and size of DuckDB's temp directory
const samples = [];
const sampler = spawn("powershell", ["-NoProfile", "-Command", `
  while ($true) {
    $p = Get-Process -Id ${child.pid} -ErrorAction SilentlyContinue; if (-not $p) { break }
    $tmp = 0; if (Test-Path '${TEMP}') { $tmp = (Get-ChildItem '${TEMP}' -Recurse -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum).Sum }
    "$($p.WorkingSet64) $($p.PrivateMemorySize64) $([int64]$tmp)"
    Start-Sleep -Milliseconds 500
  }`], { stdio: ["ignore", "pipe", "ignore"] });
let sbuf = "";
let phase = "start";
sampler.stdout.on("data", (d) => {
  sbuf += d;
  const lines = sbuf.split(/\r?\n/);
  sbuf = lines.pop();
  for (const l of lines) {
    const [ws, priv, tmp] = l.trim().split(" ").map(Number);
    if (Number.isFinite(ws)) samples.push({ phase, ws, priv, tmp: tmp || 0 });
  }
});
const peak = (ph) => {
  const s = samples.filter((x) => ph === undefined || x.phase === ph);
  const gb = (v) => (v / 2 ** 30).toFixed(2);
  return s.length === 0 ? "-" : `WS ${gb(Math.max(...s.map((x) => x.ws)))} Gio, privé ${gb(Math.max(...s.map((x) => x.priv)))} Gio, temp ${gb(Math.max(...s.map((x) => x.tmp)))} Gio`;
};

// --- channels, with the backend's own origin (the backend refuses other origins)
const open = (p) => new Promise((resolve, reject) => {
  const ws = new WebSocket(url.replace("http", "ws") + p, { origin: url, maxPayload: 2 ** 31 - 1 });
  ws.binaryType = "arraybuffer";
  ws.on("open", () => resolve(ws));
  ws.on("error", reject);
});
const api = await open("/api");
let nextId = 1;
const pending = new Map();
api.on("message", (d) => { const m = JSON.parse(d); if (!("event" in m)) pending.get(m.id)(m); });
const call = (method, params = {}) => new Promise((r) => { const id = nextId++; pending.set(id, r); api.send(JSON.stringify({ id, method, params })); });

async function newClient() {
  const ws = await open("/ws");
  const client = make_client(async (buf) => ws.send(buf));
  ws.on("message", (d) => void client.handle_response(new Uint8Array(d)));
  return { client, ws };
}

async function step(name, fn) {
  phase = name;
  const s = t();
  let detail = "";
  try {
    detail = (await fn()) ?? "";
  } catch (e) {
    detail = "ERREUR " + (e?.message ?? e);
  }
  const ms = t() - s;
  results.push({ name, s: Number(sec(ms)), detail, mem: peak(name) });
  console.log(`[${label}] ${name}: ${sec(ms)} s ${detail} | ${peak(name)}`);
}

/** What a viewer does: open the table, schema, view, size, first screen of rows. */
async function viewerFirstScreen(client, table, config) {
  const tbl = await client.open_table(table);
  const schema = await tbl.schema();
  // like the viewer: explicit columns (all of them by default)
  const view = await tbl.view({ columns: Object.keys(schema), ...config });
  const rows = await view.num_rows();
  const cols = await view.to_columns({ start_row: 0, end_row: 60 });
  return { view, rows, ncols: Object.keys(cols).length };
}

// --- measurements
await step("ouverture Simu 1", async () => { const r = await call("openFolder", { name: "Simu 1" }); return r.error ?? `${r.result.tables.length} tables`; });
await step("ouverture Simu 2", async () => { const r = await call("openFolder", { name: "Simu 2" }); return r.error ?? `${r.result.tables.length} tables`; });

const { client } = await newClient();
let flat;
await step("à plat all__view_hour_area (1er écran)", async () => {
  flat = await viewerFirstScreen(client, "memory.all__view_hour_area", {});
  return `view.num_rows() = ${flat.rows}`;
});
await step("taille de la table (count) all__view_hour_area", async () => {
  flat.size = await (await client.open_table("memory.all__view_hour_area")).size();
  return `${flat.size.toLocaleString("fr-FR")} lignes`;
});
for (const frac of [0.25, 0.5, 0.999]) {
  await step(`défilement à ${frac * 100} %`, async () => {
    const start = Math.floor(flat.size * frac);
    const c = await flat.view.to_columns({ start_row: start, end_row: start + 60 });
    return `${Object.values(c)[0].length} lignes lues`;
  });
}
await flat?.view.delete();

const series = (table, extra = {}) => ({
  group_by: ["view_date"],
  filter: [["metric_id", "==", "LOAD"], ["metric_location", "==", "de_node"]],
  columns: ["metric_value"],
  aggregates: { metric_value: "sum" },
  ...extra,
});
await step("série LOAD de_node, simu_1__view_hour_area", async () => {
  const r = await viewerFirstScreen(client, "memory.simu_1__view_hour_area", series());
  await r.view.delete();
  return `${r.rows} lignes`;
});
await step("série LOAD de_node par simu (split_by), all__view_hour_area", async () => {
  const r = await viewerFirstScreen(client, "memory.all__view_hour_area", series({ split_by: ["simu"] }));
  await r.view.delete();
  return `${r.rows} lignes, ${r.ncols} colonnes`;
});
await step("group_by simu, metric_id (somme) sur all__view_hour_area", async () => {
  const r = await viewerFirstScreen(client, "memory.all__view_hour_area", {
    group_by: ["simu", "metric_id"], columns: ["metric_value"], aggregates: { metric_value: "sum" },
  });
  await r.view.delete();
  return `${r.rows} lignes`;
});
await step("4 graphes en même temps (4 clients)", async () => {
  const clients = await Promise.all([0, 1, 2, 3].map(() => newClient()));
  const one = async (i, table, config) => {
    const s = t();
    const r = await viewerFirstScreen(clients[i].client, table, config);
    await r.view.delete();
    return `#${i + 1} ${sec(t() - s)} s`;
  };
  const parts = await Promise.all([
    one(0, "memory.simu_1__view_hour_area_h2", {}),
    one(1, "memory.all__view_hour_area", series({ split_by: ["simu"] })),
    one(2, "memory.all__view_hour_area_h2", { group_by: ["simu", "metric_location"], filter: [["metric_id", "==", "LOAD"]], columns: ["metric_value"], aggregates: { metric_value: "sum" } }),
    one(3, "memory.simu_2__view_hour_area", { group_by: ["metric_id"], columns: ["metric_value"], aggregates: { metric_value: "sum" } }),
  ]);
  for (const c of clients) c.ws.close();
  return parts.join(", ");
});
await step("série rapide pendant le gros group_by (2 clients)", async () => {
  const [a, b] = await Promise.all([newClient(), newClient()]);
  const s0 = t();
  const big = viewerFirstScreen(a.client, "memory.all__view_hour_area", { group_by: ["simu", "metric_id"], columns: ["metric_value"], aggregates: { metric_value: "sum" } }).then(() => sec(t() - s0));
  await new Promise((r) => setTimeout(r, 1000));
  const s1 = t();
  await viewerFirstScreen(b.client, "memory.simu_1__view_hour_area", series());
  const fast = sec(t() - s1);
  const bigT = await big;
  a.ws.close(); b.ws.close();
  return `série lancée 1 s après : ${fast} s (0,5 s seule) ; group_by : ${bigT} s`;
});
phase = "fin";
await new Promise((r) => setTimeout(r, 1500));
console.log(`[${label}] pic sur tout le test: ${peak()}`);
console.log("RESULTS " + JSON.stringify({ label, memoryLimit, threads, results, overall: peak() }));

api.close();
try { execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"]); } catch { /* already gone */ }
sampler.kill();
process.exit(0);
