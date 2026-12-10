// Computes the yearly views of a volume-test data root from its hourly views, so that they agree:
//   view_hour_big     -> view_year_area
//   view_hour_link    -> view_year_link
//   view_hour_area_h2 -> view_year_area_h2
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

const lit = (s: string) => `'${s.replaceAll("\\", "/").replaceAll("'", "''")}'`;
/** Metrics averaged over the hours of a year; every other metric is summed. */
const MEAN_METRICS = ["MRG_PRICE", "H_LEV"];
const DEFAULT_COLUMNS = ["scenario_aggregation", "metric_location", "metric_id", "breakdown_properties", "metric_value", "view_date", "scenario_id", "scenario_stat"];
const VIEWS = [
  { hour: "view_hour_big", year: "view_year_area" },
  { hour: "view_hour_link", year: "view_year_link" },
  { hour: "view_hour_area_h2", year: "view_year_area_h2" },
];

const instance = await DuckDBInstance.create(":memory:");
const conn = await instance.connect();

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
    const mean = MEAN_METRICS.map(lit).join(", ");
    const select = `
      WITH per_scenario AS (
        SELECT metric_id, metric_location, breakdown_properties, date_trunc('year', view_date) AS view_date, scenario_id,
               CASE WHEN metric_id IN (${mean}) THEN avg(metric_value) ELSE sum(metric_value) END AS v
        FROM read_parquet(${lit(hourFile)})
        GROUP BY 1, 2, 3, 4, 5
      ), stats AS (
        SELECT metric_id, metric_location, breakdown_properties, view_date,
               avg(v) AS exp, coalesce(stddev_samp(v), 0) AS std, min(v) AS min, max(v) AS max
        FROM per_scenario
        GROUP BY ALL
      ), long AS (
        UNPIVOT stats ON exp, std, min, max INTO NAME scenario_stat VALUE metric_value
      )
      SELECT ${columns.map((c) => (c === "scenario_aggregation" ? "true AS scenario_aggregation" : c === "scenario_id" ? "NULL::VARCHAR AS scenario_id" : c)).join(", ")}
      FROM long
      ORDER BY metric_id, metric_location, breakdown_properties, view_date, scenario_stat`;
    const tmp = `${yearFile}.tmp`;
    rmSync(tmp, { force: true });
    const t0 = performance.now();
    await conn.run(`COPY (${select}) TO ${lit(tmp)} (FORMAT parquet, COMPRESSION zstd)`);
    renameSync(tmp, yearFile);
    const [row] = (await conn.runAndReadAll(`SELECT count(*)::INTEGER AS n FROM read_parquet(${lit(yearFile)})`)).getRowObjectsJson();
    console.log(`Simu ${s}/${v.year}: ${Number(row?.n)} rows from ${v.hour} in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  }
}

conn.closeSync();
instance.closeSync();
