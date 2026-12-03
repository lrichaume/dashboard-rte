// Generates fake simulation folders "Simu 1" and "Simu 2" (Parquet) from the fake CSVs of public/data/.
// - one Parquet file per "view", 10 views per simulation;
// - column order shuffled differently per file and per simulation (the real files vary too);
// - metric_value differs between the two simulations (factor depending on the location) and between the
//   scenarios (scenario 1 about 7 % above scenario 0), with a small per-row noise (about +/-3 %): the source
//   CSVs have the same values for every scenario, so the curves would otherwise overlap exactly.
// Optional: --big-rows=N also writes data/fake/Big/view_hour_big.parquet with N synthetic rows.
//
// Usage: npm run gen:data [-- --big-rows=50000000]
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";

const root = path.resolve(import.meta.dirname, "..");
const srcDir = path.join(root, "public", "data");
const outDir = path.join(root, "data", "fake");

const bigArg = process.argv.find((a) => a.startsWith("--big-rows="));
const bigRows = bigArg ? Number(bigArg.split("=")[1].replaceAll("_", "")) : 0;

/** SQL string literal (paths may contain spaces or quotes). */
const lit = (s: string) => `'${s.replaceAll("\\", "/").replaceAll("'", "''")}'`;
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

/** Scenario factor (none for the yearly views, whose scenario_id is empty) and deterministic per-row noise. */
const variation = (simu: string) =>
  `(1 + 0.07 * COALESCE(TRY_CAST(scenario_id AS DOUBLE), 0))` +
  ` * (1 + 0.06 * ((hash(${lit(simu)}, metric_id, metric_location, breakdown_properties, view_date, scenario_id) % 1001) / 1000.0 - 0.5))`;

const simus = [
  // Simu 1 keeps the source level; Simu 2 scales it by 1.05 to 1.25 depending on the location.
  { name: "Simu 1", value: `metric_value * ${variation("Simu 1")}` },
  { name: "Simu 2", value: `metric_value * (1.05 + 0.02 * (hash(metric_location) % 11)) * ${variation("Simu 2")}` },
];

const instance = await DuckDBInstance.create(":memory:");
const conn = await instance.connect();

// 9 views from the CSVs, plus a 10th derived one (daily average of view_hour_area).
const views: { name: string; from: string }[] = readdirSync(srcDir)
  .filter((f) => f.endsWith(".csv"))
  .sort()
  .map((f) => ({ name: path.basename(f, ".csv"), from: `read_csv(${lit(path.join(srcDir, f))})` }));
const hourArea = views.find((v) => v.name === "view_hour_area");
if (hourArea === undefined) throw new Error("public/data/view_hour_area.csv not found");
views.push({
  name: "view_day_area",
  from: `(SELECT metric_id, metric_location, breakdown_properties, date_trunc('day', view_date) AS view_date,
            scenario_id, avg(metric_value) AS metric_value, scenario_aggregation, scenario_stat
          FROM ${hourArea.from} GROUP BY ALL)`,
});

rmSync(outDir, { recursive: true, force: true });
for (const [s, simu] of simus.entries()) {
  const dir = path.join(outDir, simu.name);
  mkdirSync(dir, { recursive: true });
  for (const [v, view] of views.entries()) {
    const columns = (await conn.runAndReadAll(`SELECT * FROM ${view.from} LIMIT 0`)).columnNames();
    const select = shuffle(columns, 31 * v + 7 * s + 1)
      .map((c) => (c === "metric_value" ? `CAST(${simu.value} AS DOUBLE) AS metric_value` : ident(c)))
      .join(", ");
    const file = path.join(dir, `${view.name}.parquet`);
    await conn.run(`COPY (SELECT ${select} FROM ${view.from}) TO ${lit(file)} (FORMAT parquet, COMPRESSION zstd)`);
  }
  console.log(`${simu.name}: ${views.length} files in ${dir}`);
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
