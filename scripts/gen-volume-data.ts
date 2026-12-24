// Generates the volume-test data root: "Simu 1" and "Simu 2", each with
// - the big hourly area view (view_hour_area.parquet, --big-gb, default 20 GB);
// - the hourly link, H2 and thermal views, with as many scenarios as the area view;
// - the other small fake views of data/fake/<simu> (run `npm run gen:data` first), when they are missing;
// - optional medium hourly views (view_hour_mid_<k>.parquet, --medium sizes in GB, e.g. 0.5,1,1.5; default none).
// Same view names and same year in every file, like a real simulation.
// Sizes are targets in bytes: the number of rows is computed from a calibration run (bytes per row).
// Rows are sorted by series, then scenario, then date, like a simulation output. Values come from the shared
// model (sim-model.ts): the big view has the 20 countries of the model.
// Resumable: a file already present is skipped (files are written as .tmp, then renamed).
//
// Usage: npm run gen:volume -- --out=C:\rte-volume [--big-gb=20] [--medium=0.5,1] [--simus=1,2] [--year-scenarios=N]
// --year-scenarios: scenarios of the link, H2 and thermal views (default: those of view_hour_area, read from its file if it
// exists). The output folder must be outside the repository (never commit generated data).
// Then run `npm run gen:year -- --out=<same folder>`: it computes the daily and yearly views from the hourly ones.
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { AREA_SERIES, H2_SERIES, HOURS, LINK_SERIES, THERMAL_SERIES, areaValue, h2Value, linkValue, lit, selectSeries, thermalValue } from "./sim-model.ts";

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
const mediumGb = (arg("medium") ?? "").split(",").filter(Boolean).map(Number);
const simuIndexes = (arg("simus") ?? "1,2").split(",").map(Number);
const yearScenariosArg = arg("year-scenarios") === undefined ? undefined : Number(arg("year-scenarios"));
if ([bigGb, ...mediumGb, ...simuIndexes, yearScenariosArg ?? 1].some((n) => !Number.isFinite(n) || n < 0)) throw new Error("invalid number argument");

const GB = 1024 ** 3;

/** Scenarios of an area view of `rows` rows: every series is present. */
const areaScenarios = (rows: number) => Math.max(1, Math.ceil(rows / AREA_SERIES.length / HOURS));

const instance = await DuckDBInstance.create(":memory:");
const conn = await instance.connect();

async function writeParquet(select: string, file: string) {
  await conn.run(`COPY (${select}) TO ${lit(file)} (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 1000000)`);
}

/** Bytes per row of the area generator, measured on rows spread over a file of about `targetBytes`. */
async function bytesPerRow(targetBytes: number): Promise<number> {
  const guessRows = Math.round(targetBytes / 4.5);
  // about 100 blocks of 500k rows spread over the whole file, so that every kind of series is represented
  const block = 500_000;
  const stride = Math.max(1, Math.floor(guessRows / block / 100));
  const file = path.join(outDir, "calibration.tmp.parquet");
  await writeParquet(selectSeries(AREA_SERIES, areaValue(2), guessRows, areaScenarios(guessRows), `WHERE (i // ${block}) % ${stride} = 0`), file);
  const sampled = (await conn.runAndReadAll(`SELECT count(*)::BIGINT AS n FROM read_parquet(${lit(file)})`)).getRowObjectsJS()[0].n;
  const bpr = statSync(file).size / Number(sampled);
  rmSync(file);
  return bpr;
}

const fmt = (bytes: number) => `${(bytes / GB).toFixed(2)} GB`;

mkdirSync(outDir, { recursive: true });
const areaTargets = [
  { name: "view_hour_area", gb: bigGb },
  ...mediumGb.map((gb, k) => ({ name: `view_hour_mid_${k + 1}`, gb })),
].filter((t) => t.gb > 0);
const YEAR_VIEWS = [
  { name: "view_hour_link", series: LINK_SERIES, value: linkValue },
  { name: "view_hour_area_h2", series: H2_SERIES, value: h2Value },
  { name: "view_hour_thermal", series: THERMAL_SERIES, value: thermalValue },
];

/** Rows of an area view, from a calibration run (only when a file of that view is missing). */
const rowsCache = new Map<string, number>();
async function areaRows(t: { name: string; gb: number }): Promise<number> {
  if (!rowsCache.has(t.name)) {
    const bpr = await bytesPerRow(t.gb * GB);
    rowsCache.set(t.name, Math.round((t.gb * GB) / bpr));
    console.log(`${t.name}: ${bpr.toFixed(2)} bytes/row -> ${rowsCache.get(t.name)?.toLocaleString("en")} rows for ${t.gb} GB`);
  }
  return rowsCache.get(t.name) ?? 0;
}

/** Scenarios of the year views of a simulation: --year-scenarios, else those of its big view. */
async function yearScenarios(dir: string): Promise<number> {
  if (yearScenariosArg !== undefined) return yearScenariosArg;
  const big = path.join(dir, "view_hour_area.parquet");
  if (existsSync(big)) {
    const [row] = (await conn.runAndReadAll(
      `SELECT max(TRY_CAST(stats_max_value AS BIGINT))::BIGINT AS m FROM parquet_metadata(${lit(big)}) WHERE path_in_schema = 'scenario_id'`,
    )).getRowObjectsJS();
    if (row?.m !== null && row?.m !== undefined) return Number(row.m) + 1;
  }
  const bigTarget = areaTargets.find((t) => t.name === "view_hour_area");
  return bigTarget === undefined ? 10 : areaScenarios(await areaRows(bigTarget));
}

async function write(file: string, label: string, rows: number, select: () => string) {
  const tmp = `${file}.tmp`;
  rmSync(tmp, { force: true });
  const t0 = performance.now();
  console.log(`${label}: writing ${rows.toLocaleString("en")} rows...`);
  await writeParquet(select(), tmp);
  renameSync(tmp, file);
  const seconds = (performance.now() - t0) / 1000;
  console.log(`${label}: ${fmt(statSync(file).size)} in ${(seconds / 60).toFixed(1)} min (${(rows / seconds / 1e6).toFixed(1)} M rows/s)`);
}

for (const s of simuIndexes) {
  const simu = `Simu ${s}`;
  const dir = path.join(outDir, simu);
  mkdirSync(dir, { recursive: true });
  const small = path.join(fakeDir, simu);
  if (!existsSync(small)) throw new Error(`${small} not found: run \`npm run gen:data\` first`);
  // the views generated here, and those of gen:year already computed, are never replaced by the small ones
  const generated = new Set([...areaTargets, ...YEAR_VIEWS].map((v) => `${v.name}.parquet`));
  for (const f of readdirSync(small)) if (!generated.has(f) && !existsSync(path.join(dir, f))) copyFileSync(path.join(small, f), path.join(dir, f));
  console.log(`${simu}: missing small views copied from ${small}`);

  for (const t of areaTargets) {
    const file = path.join(dir, `${t.name}.parquet`);
    if (existsSync(file)) {
      console.log(`${simu}/${t.name}: already present (${fmt(statSync(file).size)}), skipped`);
      continue;
    }
    const rows = await areaRows(t);
    await write(file, `${simu}/${t.name}`, rows, () => selectSeries(AREA_SERIES, areaValue(s), rows, areaScenarios(rows)));
  }

  for (const v of YEAR_VIEWS) {
    const file = path.join(dir, `${v.name}.parquet`);
    if (existsSync(file)) {
      console.log(`${simu}/${v.name}: already present (${fmt(statSync(file).size)}), skipped`);
      continue;
    }
    const scenarios = await yearScenarios(dir);
    const rows = v.series.length * scenarios * HOURS;
    await write(file, `${simu}/${v.name} (${scenarios} scenarios)`, rows, () => selectSeries(v.series, v.value(s), rows, scenarios));
  }
}

conn.closeSync();
instance.closeSync();
