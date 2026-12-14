// Generates the sample simulations "Simu 1" and "Simu 2" of data/fake (Parquet), shipped with the exe:
// - a year of hours (2026), 2 scenarios (climate years), from the shared model (sim-model.ts): the 7 locations of
//   the area views (including "it", without "_node": real outputs have irregular names too), 3 H2 zones,
//   4 links, 12 thermal units. Simu 2 is the "more renewable" variant of the model;
// - view_day_area: daily mean of view_hour_area;
// - yearly views computed from the hourly ones (sum over the year, mean for prices and levels, then exp / std /
//   min / max over the scenarios), so that they agree;
// - view_year_multiple_breakdown: from public/data (already yearly), with a per-simulation factor;
// - column order shuffled differently per file and per simulation (the real files vary too).
// Optional: --big-rows=N also writes data/fake/Big/view_hour_big.parquet with N synthetic rows.
//
// Usage: npm run gen:data [-- --big-rows=50000000]
import { mkdirSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import {
  H2_SERIES, HOURS, LINK_SERIES, THERMAL_SERIES, areaSeries, areaValue, h2Value, linkValue, lit, selectSeries, thermalValue, yearSelect,
  type Series,
} from "./sim-model.ts";

const root = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(root, "public", "data");
const outDir = path.join(root, "data", "fake");

const bigArg = process.argv.find((a) => a.startsWith("--big-rows="));
const bigRows = bigArg ? Number(bigArg.split("=")[1].replaceAll("_", "")) : 0;

const ident = (s: string) => `"${s.replaceAll('"', '""')}"`;

/** Deterministic shuffle (small LCG), so that generated files are reproducible. */
function shuffle<T>(items: T[], seed: number): T[] {
  const out = [...items];
  let s = (seed * 2654435761) % 2147483648;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = Math.floor((s / 2147483648) * (i + 1)); // high bits: the low bits of this generator cycle quickly
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Scenarios of every hourly view. */
const SCENARIOS = 2;
/** Area locations: country code of the model -> metric_location. */
const AREA_LOCATIONS = { es: "es_node", uk: "uk_node", fr: "fr_node", al: "al_node", de: "de_node", it: "it", ch: "ch_node" };
const COLUMNS = ["metric_id", "metric_location", "breakdown_properties", "view_date", "scenario_id", "metric_value", "scenario_aggregation", "scenario_stat"];

const HOURLY: { name: string; series: Series[]; value: (simu: number) => string }[] = [
  { name: "view_hour_area", series: areaSeries(AREA_LOCATIONS), value: areaValue },
  { name: "view_hour_area_h2", series: H2_SERIES, value: h2Value },
  { name: "view_hour_link", series: LINK_SERIES, value: linkValue },
  { name: "view_hour_thermal", series: THERMAL_SERIES, value: thermalValue },
];
const YEARLY = [
  { name: "view_year_area", hour: "view_hour_area" },
  { name: "view_year_area_h2", hour: "view_hour_area_h2" },
  { name: "view_year_link", hour: "view_hour_link" },
  { name: "view_year_thermal", hour: "view_hour_thermal" },
];

const instance = await DuckDBInstance.create(":memory:");
const conn = await instance.connect();

let fileIndex = 0;
for (const s of [1, 2]) {
  const dir = path.join(outDir, `Simu ${s}`);
  // only the simulation folders: data/fake may hold sessions (.rtedash) next to them
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const file = (view: string) => path.join(dir, `${view}.parquet`);
  /** Writes `select` (with the COLUMNS) in a shuffled column order. */
  const write = async (view: string, select: string) => {
    const columns = shuffle(COLUMNS, 31 * fileIndex++ + 7 * s + 1).map(ident).join(", ");
    await conn.run(`COPY (SELECT ${columns} FROM (${select})) TO ${lit(file(view))} (FORMAT parquet, COMPRESSION zstd)`);
    console.log(`Simu ${s}/${view}: ${(statSync(file(view)).size / 1024 ** 2).toFixed(1)} MB`);
  };

  for (const v of HOURLY) {
    const rows = v.series.length * SCENARIOS * HOURS;
    await write(v.name, selectSeries(v.series, v.value(s), rows, SCENARIOS));
  }
  await write("view_day_area", `
    SELECT metric_id, metric_location, breakdown_properties, date_trunc('day', view_date) AS view_date, scenario_id,
           avg(metric_value) AS metric_value, any_value(scenario_aggregation) AS scenario_aggregation, any_value(scenario_stat) AS scenario_stat
    FROM read_parquet(${lit(file("view_hour_area"))})
    GROUP BY metric_id, metric_location, breakdown_properties, date_trunc('day', view_date), scenario_id
    ORDER BY metric_id, metric_location, breakdown_properties, scenario_id, view_date`);
  for (const v of YEARLY) await write(v.name, yearSelect(`read_parquet(${lit(file(v.hour))})`, COLUMNS));
  // already yearly: Simu 2 scaled by 1.05 to 1.25 depending on the location
  const factor = s === 1 ? "1" : "(1.05 + 0.02 * (hash(metric_location) % 11))";
  await write("view_year_multiple_breakdown", `
    SELECT * REPLACE (CAST(metric_value * ${factor} AS DOUBLE) AS metric_value)
    FROM read_csv(${lit(path.join(srcDir, "view_year_multiple_breakdown.csv"))})`);
}

if (bigRows > 0) {
  // Synthetic hourly view: 12 metrics x 60 locations, values sorted by series then date (like a simulation output).
  const dir = path.join(outDir, "Big");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "view_hour_big.parquet");
  const t0 = performance.now();
  await conn.run(`COPY (
      SELECT ['LOAD','MRG_PRICE','GENERATION','RES_LOAD','UNSP_ENRG','SPIL_ENRG','LOLD','H_LEV','NPCAP_HOURS','FLOW_LIN','IMPORT','EXPORT'][1 + (i // 8760 // 60 // 10 % 12)::INT] AS metric_id,
             'area' || (i // 8760 // 10 % 60) || '_node' AS metric_location,
             '{}' AS breakdown_properties,
             TIMESTAMP '2026-01-01' + to_hours((i % 8760)::BIGINT) AS view_date,
             (i // 8760 % 10) AS scenario_id,
             CAST((hash(i // 8760) % 500000) * (1 + 0.3 * sin(2 * pi() * (i % 24) / 24)) AS FLOAT) AS metric_value,
             false AS scenario_aggregation,
             NULL::VARCHAR AS scenario_stat
      FROM range(${bigRows}) t(i)
    ) TO ${lit(file)} (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 1000000)`);
  console.log(`Big: ${bigRows} rows in ${file} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
}

conn.closeSync();
instance.closeSync();
