// Derived tables and quantile aggregates on real files: results compared with direct DuckDB queries, and times, through
// the source registry and the virtual server handler (the path of the charts). Reads only.
//   node scripts/check-derived.mjs [dataRoot] [areaView] [threads] [memoryLimit]
//   node scripts/check-derived.mjs C:/rte-volume view_hour_area 8 4GB
// TIMES_ONLY=1: no comparison (the direct queries are the slowest part on large files).
import path from "node:path";
import { NodeApiConnection, openDatabase } from "../src/backend/duckdb.ts";
import { HybridHandler } from "../src/backend/hybridHandler.ts";
import { SourceRegistry } from "../src/backend/sources.ts";
import { parseDerivedSpec } from "../src/shared/derived.ts";

const root = path.resolve(process.argv[2] ?? "data/fake");
const area = process.argv[3] ?? "view_hour_area";
const [threads, memoryLimit] = process.argv.slice(4);
const timesOnly = process.env.TIMES_ONLY === "1";
const LIMIT_MS = 30_000;
const db = await openDatabase({ allowedDirectories: [root], ...(threads ? { threads: Number(threads) } : {}), ...(memoryLimit ? { memoryLimit } : {}) });
const connect = async () => new NodeApiConnection(await db.instance.connect());
const sources = new SourceRegistry(await connect(), root, connect);
const handler = new HybridHandler(connect);
let peak = 0;
setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 100).unref();

let failed = 0;
const check = (name, ok, extra = "") => {
  if (timesOnly) return console.log(`     ${name}: ${extra}`);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name} ${extra}`);
};
async function timed(name, fn) {
  const t0 = performance.now();
  try {
    const r = await fn();
    console.log(`     ${name}: ${((performance.now() - t0) / 1000).toFixed(2)} s`);
    return r;
  } catch (e) {
    console.log(`     ${name}: ${((performance.now() - t0) / 1000).toFixed(2)} s, ERROR ${String(e.message).split("\n")[0].slice(0, 160)}`);
    return undefined;
  }
}
/** A chart as Perspective asks it: the rows of its view. */
let k = 0;
async function chart(name, table, config) {
  const id = `v${k++}`;
  const timer = setTimeout(() => handler.interrupt(), LIMIT_MS);
  try {
    return await timed(name, async () => {
      await handler.tableMakeView(table, id, { split_by: [], sort: [], filter: [], expressions: {}, group_rollup_mode: "flat", ...config });
      return handler.viewSize(id);
    });
  } finally {
    clearTimeout(timer);
    await handler.viewDelete(id);
  }
}
const direct = async (sql) => (await connect()).rows(sql);
/** Same rows, floating-point rounding aside. */
const same = (a, b) => a.length === b.length && a.every((r, i) => Object.values(r).every((v, j) => {
  const w = Object.values(b[i])[j];
  return v === w || (Number.isFinite(Number(v)) && Math.abs(Number(v) - Number(w)) <= 1e-9 * Math.max(1, Math.abs(Number(v))));
}));

await sources.openFolder("Simu 1");
await sources.openFolder("Simu 2");
const eq = (column, value) => ({ column, op: "==", value });
const LOLD = [eq("metric_id", "LOLD"), eq("metric_location", "fr_node")];
const LOAD = [eq("metric_id", "LOAD"), eq("metric_location", "fr_node")];
const tables = [];
const add = async (id, spec) => {
  const parsed = parseDerivedSpec(spec);
  await timed(`check ${id}`, () => sources.checkDerived(parsed));
  tables.push({ id, name: id, spec: parsed });
  sources.setDerived([...tables]);
  await timed(`make ${id}`, () => sources.derivedReady(id));
  const w = await timed(`warnings ${id}`, () => sources.derivedWarnings(parsed));
  if (w?.length) console.log(`     warning: ${w.join(" | ").slice(0, 300)}`);
};

for (const simu of ["simu_1", "all"]) {
  const t = (v) => `memory.${simu}__${v}`;
  const by = simu === "all" ? "simu, " : "";
  const on = simu === "all" ? "AND l.simu = a.simu" : "";
  const filter = [...LOLD, { column: "metric_value", op: ">", value: 0 }];
  const keys = await timed(`suggested keys ${simu}`, () => sources.suggestJoinKeys(t("view_hour_link"), t(area), filter));
  console.log(`     keys: ${keys?.join(", ")}`);
  await add(`join_${simu}`, { kind: "join", table: t("view_hour_link"), other: t(area), on: ["view_date", "scenario_id"], filter, column: "metric_value", aggregate: "max", as: "lold" });
  const cols = `${by}hour(view_date) AS h, metric_location, count(*) AS n, avg(metric_value) AS v`;
  const got = await timed("profile, derived table", () => direct(`SELECT ${cols} FROM derived__join_${simu} GROUP BY ALL ORDER BY ALL`));
  const want = timesOnly ? [] : await timed("profile, direct", () =>
    direct(`SELECT ${simu === "all" ? "l.simu, " : ""}hour(l.view_date) AS h, l.metric_location, count(*) AS n, avg(l.metric_value) AS v FROM ${simu}__view_hour_link l
      WHERE EXISTS (SELECT 1 FROM ${simu}__${area} a WHERE a.metric_id = 'LOLD' AND a.metric_location = 'fr_node' AND a.metric_value > 0 AND a.view_date = l.view_date AND CAST(a.scenario_id AS VARCHAR) = CAST(l.scenario_id AS VARCHAR) ${on}) GROUP BY ALL ORDER BY ALL`));
  check(`join ${simu}`, got?.length > 0 && same(got, want), `${got?.length} points, ${got?.filter((r) => r.metric_location === "ch_fr_link").reduce((s, r) => s + Number(r.n), 0)} scenario-hours`);
  await chart(`chart: profile by hour and link, ${simu}`, `memory.derived__join_${simu}`, { columns: ["metric_value"], aggregates: { metric_value: "avg" }, group_by: ["hour"], split_by: ["metric_location"], expressions: { hour: 'hour("view_date")' } });
  await chart(`grid: rows of the join, ${simu}`, `memory.derived__join_${simu}`, { columns: ["metric_value", "lold"], aggregates: {}, group_by: [] });

  await add(`curve_${simu}`, { kind: "duration_curve", table: t(area), measure: "metric_value", filter: LOAD, points: 1000 });
  const c = await direct(`SELECT ${by}metric_value AS v FROM derived__curve_${simu} ORDER BY ${by}percent`);
  const d = timesOnly ? [] : await timed("curve, direct", () =>
    direct(`SELECT ${by}v FROM (SELECT ${by}metric_value AS v, row_number() OVER (${by ? "PARTITION BY simu " : ""}ORDER BY metric_value DESC) AS r, count(*) OVER (${by ? "PARTITION BY simu" : ""}) AS n FROM ${simu}__${area} WHERE metric_id = 'LOAD' AND metric_location = 'fr_node')
      JOIN range(0, 1000) p(b) ON r = 1 + (b * (n - 1)) // 999 ORDER BY ${by}b`));
  check(`duration curve ${simu}`, same(c, d ?? []), `${c.length} points`);
  await chart(`chart: duration curve, ${simu}`, `memory.derived__curve_${simu}`, { columns: ["metric_value"], aggregates: { metric_value: "avg" }, group_by: ["percent"], split_by: simu === "all" ? ["simu"] : [] });

  await add(`episodes_${simu}`, { kind: "episodes", table: t(area), measure: "metric_value", op: ">", value: 0, date: "view_date", runs: ["scenario_id"], filter: LOLD });
  const e = await direct(`SELECT ${by}duration, episodes, episodes_avg FROM derived__episodes_${simu} ORDER BY ALL`);
  // another method: an episode starts at an hour in failure whose previous hour is not; its end is the next change
  const f = timesOnly ? [] : await timed("episodes, direct", () =>
    direct(`WITH h AS (SELECT ${by}scenario_id, view_date, metric_value > 0 AS f FROM ${simu}__${area} WHERE metric_id = 'LOLD' AND metric_location = 'fr_node'),
      s AS (SELECT *, f AND NOT coalesce(lag(f) OVER w, FALSE) AS start FROM h WINDOW w AS (PARTITION BY ${by}scenario_id ORDER BY view_date)),
      g AS (SELECT *, sum(start::INT) OVER (PARTITION BY ${by}scenario_id ORDER BY view_date) AS id FROM s),
      x AS (SELECT ${by}scenario_id, id, count(*) AS duration FROM g WHERE f GROUP BY ALL)
      SELECT ${by}duration, count(*) AS episodes, count(*) / (SELECT count(DISTINCT scenario_id) FROM simu_1__${area} WHERE metric_id = 'LOLD') AS episodes_avg FROM x GROUP BY ALL ORDER BY ALL`));
  check(`episodes ${simu}`, e.length > 0 && same(e, f ?? []), JSON.stringify(e.map((r) => [r.duration, r.episodes])).slice(0, 120));
}
for (const agg of ["avg", "median", "p95"]) await chart(`chart: ${agg} of LOAD per hour over the scenarios`, `memory.simu_1__${area}`, { columns: ["metric_value"], aggregates: { metric_value: agg }, group_by: ["view_date"], filter: LOAD.map((f) => [f.column, f.op, f.value]) });
console.log(`peak memory ${(peak / 2 ** 30).toFixed(2)} GiB`);
if (failed > 0) console.log(`${failed} FAILED`);
process.exit(failed > 0 ? 1 : 0);
