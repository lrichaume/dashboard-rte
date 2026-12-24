// Computes the daily and yearly views of a volume data root from its hourly views, so that they agree:
//   view_hour_area    -> view_day_area (daily mean, like the small fake view)
//   view_hour_area    -> view_year_area
//   view_hour_link    -> view_year_link
//   view_hour_area_h2 -> view_year_area_h2
//   view_hour_thermal -> view_year_thermal
// For each series (metric, location, breakdown) and scenario, the hours of a year are aggregated: a sum for
// energies and hour counts (MW over hours gives MWh; LOLD and NPCAP_HOURS give hours), a mean for levels
// (MRG_PRICE, H_LEV). Then one row per scenario statistic over the scenarios: exp (mean), std, min, max,
// with scenario_aggregation = true and scenario_id = NULL, like the small fake yearly views.
// The column order of an existing yearly file is kept. Files are written as .tmp, then renamed.
//
// Usage: npm run gen:year -- --out=C:\rte-volume [--simus=1,2]
import { existsSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { lit, yearSelect } from "./sim-model.ts";

const root = path.resolve(import.meta.dirname, "..");
function arg(name: string): string | undefined {
  return process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
}
const outArg = arg("out");
if (outArg === undefined) throw new Error("--out=<folder> is required (outside the repository)");
const outDir = path.resolve(outArg);
if (outDir === root || outDir.startsWith(root + path.sep)) throw new Error("--out must be outside the repository");
const simuIndexes = (arg("simus") ?? "1,2").split(",").map(Number);
if (simuIndexes.some((n) => !Number.isInteger(n) || n < 1)) throw new Error("invalid --simus");

const DEFAULT_COLUMNS = ["scenario_aggregation", "metric_location", "metric_id", "breakdown_properties", "metric_value", "view_date", "scenario_id", "scenario_stat"];
const VIEWS = [
  { hour: "view_hour_area", year: "view_year_area" },
  { hour: "view_hour_link", year: "view_year_link" },
  { hour: "view_hour_area_h2", year: "view_year_area_h2" },
  { hour: "view_hour_thermal", year: "view_year_thermal" },
];

const instance = await DuckDBInstance.create(":memory:");
const conn = await instance.connect();

/**
 * Daily means of the big area view: hundreds of millions of rows, so one metric and place at a time (the file is
 * sorted by series: each step reads its own part), through a temporary database on disk.
 */
async function writeDays(dir: string, label: string) {
  const source = `read_parquet(${lit(path.join(dir, "view_hour_area.parquet"))})`;
  const file = path.join(dir, "view_day_area.parquet");
  const temp = path.join(dir, "view_day_area.tmp.duckdb");
  for (const f of [temp, `${temp}.wal`, `${file}.tmp`]) rmSync(f, { force: true });
  const t0 = performance.now();
  await conn.run(`ATTACH ${lit(temp)} AS days`);
  const parts = (await conn.runAndReadAll(`SELECT DISTINCT metric_id AS m, metric_location AS l FROM ${lit(path.join(dir, "view_year_area.parquet"))} ORDER BY m, l`)).getRowObjectsJson();
  for (const [i, p] of parts.entries()) {
    const select = `SELECT metric_id, metric_location, breakdown_properties, date_trunc('day', view_date) AS view_date, scenario_id,
        avg(metric_value) AS metric_value, any_value(scenario_aggregation) AS scenario_aggregation, any_value(scenario_stat) AS scenario_stat
      FROM ${source} WHERE metric_id = ${lit(p.m as string)} AND metric_location = ${lit(p.l as string)} GROUP BY ALL ORDER BY breakdown_properties, scenario_id, view_date`;
    await conn.run(i === 0 ? `CREATE TABLE days.d AS ${select}` : `INSERT INTO days.d ${select}`);
  }
  await conn.run(`COPY days.d TO ${lit(`${file}.tmp`)} (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 1000000)`);
  await conn.run("DETACH days");
  for (const f of [temp, `${temp}.wal`]) rmSync(f, { force: true });
  renameSync(`${file}.tmp`, file);
  console.log(`${label}/view_day_area: ${parts.length} metrics and places in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
}

for (const s of simuIndexes) {
  const dir = path.join(outDir, `Simu ${s}`);
  for (const v of VIEWS) {
    const hourFile = path.join(dir, `${v.hour}.parquet`);
    const yearFile = path.join(dir, `${v.year}.parquet`);
    if (!existsSync(hourFile)) {
      console.log(`Simu ${s}/${v.year}: ${v.hour}.parquet not found, skipped`);
      continue;
    }
    const columns = existsSync(yearFile)
      ? (await conn.runAndReadAll(`SELECT column_name FROM (DESCRIBE SELECT * FROM read_parquet(${lit(yearFile)}))`)).getRowObjectsJson().map((r) => String(r.column_name as string))
      : DEFAULT_COLUMNS;
    const select = yearSelect(`read_parquet(${lit(hourFile)})`, columns);
    const tmp = `${yearFile}.tmp`;
    rmSync(tmp, { force: true });
    const t0 = performance.now();
    await conn.run(`COPY (${select}) TO ${lit(tmp)} (FORMAT parquet, COMPRESSION zstd)`);
    renameSync(tmp, yearFile);
    const [row] = (await conn.runAndReadAll(`SELECT count(*)::INTEGER AS n FROM read_parquet(${lit(yearFile)})`)).getRowObjectsJson();
    console.log(`Simu ${s}/${v.year}: ${Number(row?.n)} rows from ${v.hour} in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
  // after the yearly view, which lists the metrics and places
  if (existsSync(path.join(dir, "view_hour_area.parquet"))) await writeDays(dir, `Simu ${s}`);
}

conn.closeSync();
instance.closeSync();
