// Generates the volume-test data root: "Simu 1" and "Simu 2", each with
// - the 10 small fake views of data/fake/<simu> (run `npm run gen:data` first);
// - one big hourly view (view_hour_big.parquet, --big-gb, default 20 GB);
// - medium hourly views (view_hour_mid_<k>.parquet, --medium sizes in GB, default 0.5,1,1.5).
// Sizes are targets in bytes: the number of rows is computed from a calibration run (bytes per row).
// Rows are sorted by series, then scenario, then date, like a simulation output. Simu 2 values are scaled
// by 1.05 to 1.25 depending on the location (same rule as gen-fake-data.ts).
// Resumable: a file already present is skipped (files are written as .tmp, then renamed).
//
// Usage: npm run gen:volume -- --out=C:\rte-volume [--big-gb=20] [--medium=0.5,1,1.5] [--simus=1,2]
// The output folder must be outside the repository (never commit generated data).
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";

const root = path.resolve(import.meta.dirname, "..");
const fakeDir = path.join(root, "data", "fake");

function arg(name: string): string | undefined {
  return process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
}
const outArg = arg("out");
if (outArg === undefined) throw new Error("--out=<folder> is required (outside the repository)");
const outDir = path.resolve(outArg);
if (outDir === root || outDir.startsWith(root + path.sep)) throw new Error("--out must be outside the repository");
const bigGb = Number(arg("big-gb") ?? 20);
const mediumGb = (arg("medium") ?? "0.5,1,1.5").split(",").filter(Boolean).map(Number);
const simuIndexes = (arg("simus") ?? "1,2").split(",").map(Number);
if ([bigGb, ...mediumGb, ...simuIndexes].some((n) => !Number.isFinite(n) || n < 0)) throw new Error("invalid number argument");

const GB = 1024 ** 3;
const HOURS = 8760;

const lit = (s: string) => `'${s.replaceAll("\\", "/").replaceAll("'", "''")}'`;

// Series = (metric_id, metric_location, breakdown_properties), sorted like a simulation output.
const COUNTRIES = ["al", "at", "be", "ch", "cz", "de", "dk", "es", "fi", "fr", "gr", "hu", "ie", "it", "nl", "no", "pl", "pt", "se", "uk"];
const FE_TYPES = ["nuclear", "lignite", "hard_coal", "gas", "oil", "biomass", "run_of_river", "lake", "pumped_storage",
  "wind_onshore", "wind_offshore", "solar", "battery", "long_term_storage", "dsr"];
const METRICS: [string, boolean][] = [
  ["DEMAND_BY_TECHNOLOGY", true], ["GENERATION_BY_TECHNOLOGY", true], ["H_LEV", false], ["LOAD", false],
  ["LOLD", false], ["MRG_PRICE", false], ["NPCAP_HOURS", false], ["RES_LOAD", false], ["SPIL_ENRG", false],
  ["UNSP_ENRG", false],
];
const series: [string, string, string][] = [];
for (const [metric, hasBreakdown] of METRICS)
  for (const c of COUNTRIES)
    for (const bd of hasBreakdown ? FE_TYPES.map((t) => `{(fe_type,${t})}`) : ["{}"]) series.push([metric, `${c}_node`, bd]);
const sqlList = (values: string[]) => `[${values.map(lit).join(", ")}]`;
const metricList = sqlList(series.map((s) => s[0]));
const locationList = sqlList(series.map((s) => s[1]));
const breakdownList = sqlList(series.map((s) => s[2]));

/**
 * SELECT producing `rows` rows. Scenarios per series are derived from the target row count, so that
 * every series is present: rows = series * scenarios * 8760 (truncated at `rows`).
 */
function selectRows(rows: number, simu: number, where = ""): string {
  const scenarios = Math.max(1, Math.ceil(rows / series.length / HOURS));
  const perSeries = scenarios * HOURS;
  const location = `${locationList}[1 + (i // ${perSeries})::INT]`;
  const factor = simu === 1 ? "1.0" : `(1.05 + 0.02 * (hash(${location}) % 11))`;
  return `SELECT ${metricList}[1 + (i // ${perSeries})::INT] AS metric_id,
      ${location} AS metric_location,
      ${breakdownList}[1 + (i // ${perSeries})::INT] AS breakdown_properties,
      TIMESTAMP '2026-01-01' + to_hours((i % ${HOURS})::BIGINT) AS view_date,
      (i // ${HOURS} % ${scenarios})::BIGINT AS scenario_id,
      -- float32-rounded values, like the client's files; about 15 % of the series are all zeros
      CASE WHEN hash(i // ${perSeries}) % 100 < 15 THEN 0.0
        ELSE CAST(CAST((hash(i // ${perSeries}) % 500000) * (1 + 0.3 * sin(2 * pi() * (i % 24) / 24))
          * (0.8 + 0.4 * (hash(i) % 10000) / 10000.0) * ${factor} AS FLOAT) AS DOUBLE) END AS metric_value,
      false AS scenario_aggregation,
      NULL::VARCHAR AS scenario_stat
    FROM range(${rows}) t(i) ${where}`;
}

const instance = await DuckDBInstance.create(":memory:");
const conn = await instance.connect();

async function writeParquet(select: string, file: string) {
  await conn.run(`COPY (${select}) TO ${lit(file)} (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 1000000)`);
}

/** Bytes per row of the generator, measured on the first rows of a file of about `targetBytes`. */
async function bytesPerRow(targetBytes: number): Promise<number> {
  const guessRows = Math.round(targetBytes / 4.5);
  // about 100 blocks of 500k rows spread over the whole file: with fewer blocks, the all-zero series
  // (which compress very well) can be over-represented (10 blocks gave 2.2 bytes/row instead of ~3.5)
  const block = 500_000;
  const stride = Math.max(1, Math.floor(guessRows / block / 100));
  const file = path.join(outDir, "calibration.tmp.parquet");
  await writeParquet(selectRows(guessRows, 2, `WHERE (i // ${block}) % ${stride} = 0`), file);
  const sampled = (await conn.runAndReadAll(`SELECT count(*)::BIGINT AS n FROM read_parquet(${lit(file)})`)).getRowObjectsJS()[0].n;
  const bpr = statSync(file).size / Number(sampled);
  rmSync(file);
  return bpr;
}

const fmt = (bytes: number) => `${(bytes / GB).toFixed(2)} GB`;

mkdirSync(outDir, { recursive: true });
const targets = [
  { name: "view_hour_big", gb: bigGb },
  ...mediumGb.map((gb, k) => ({ name: `view_hour_mid_${k + 1}`, gb })),
].filter((t) => t.gb > 0);

const rowsFor = new Map<string, number>();
for (const t of targets) {
  const bpr = await bytesPerRow(t.gb * GB);
  rowsFor.set(t.name, Math.round((t.gb * GB) / bpr));
  console.log(`${t.name}: ${bpr.toFixed(2)} bytes/row -> ${rowsFor.get(t.name)?.toLocaleString("en")} rows for ${t.gb} GB`);
}

for (const s of simuIndexes) {
  const simu = `Simu ${s}`;
  const dir = path.join(outDir, simu);
  mkdirSync(dir, { recursive: true });
  const small = path.join(fakeDir, simu);
  if (!existsSync(small)) throw new Error(`${small} not found: run \`npm run gen:data\` first`);
  for (const f of readdirSync(small)) copyFileSync(path.join(small, f), path.join(dir, f));
  console.log(`${simu}: small views copied from ${small}`);

  for (const t of targets) {
    const file = path.join(dir, `${t.name}.parquet`);
    if (existsSync(file)) {
      console.log(`${simu}/${t.name}: already present (${fmt(statSync(file).size)}), skipped`);
      continue;
    }
    const rows = rowsFor.get(t.name) ?? 0;
    const tmp = `${file}.tmp`;
    rmSync(tmp, { force: true });
    const t0 = performance.now();
    console.log(`${simu}/${t.name}: writing ${rows.toLocaleString("en")} rows...`);
    await writeParquet(selectRows(rows, s), tmp);
    renameSync(tmp, file);
    const seconds = (performance.now() - t0) / 1000;
    console.log(`${simu}/${t.name}: ${fmt(statSync(file).size)} in ${(seconds / 60).toFixed(1)} min (${(rows / seconds / 1e6).toFixed(1)} M rows/s)`);
  }
}

conn.closeSync();
instance.closeSync();
