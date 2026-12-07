// Generates the volume-test data root: "Simu 1" and "Simu 2", each with
// - the 10 small fake views of data/fake/<simu> (run `npm run gen:data` first);
// - one big hourly view (view_hour_big.parquet, --big-gb, default 20 GB);
// - medium hourly views (view_hour_mid_<k>.parquet, --medium sizes in GB, default 0.5,1,1.5).
// Sizes are targets in bytes: the number of rows is computed from a calibration run (bytes per row).
// Rows are sorted by series, then scenario, then date, like a simulation output. Values are made up but
// shaped like a simulation over a year (seasons, daily profiles, weekends, scarcity on a few winter evenings,
// spillage on spring middays, prices in EUR/MWh), so that the charts of a study report look plausible.
// Scenarios are climate years, the same in both simulations; Simu 2 is a "more renewable" variant (SIMU_2).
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
// Per-country parameters (made up, only plausible): mean load in MW, then capacities or shares as fractions
// of the mean load, scarcity and spillage day probabilities, base price in EUR/MWh, exports.
const COUNTRY_PARAMS = {
  //    load   nuc   sol   wnd   off   ror   lig   coal  gas   bio   mar    scar   spill price exp
  al: [800,   0,    0.3,  0.05, 0,    0.6,  0,    0,    0.05, 0.02, 0,     0.02,  0.05, 80,  0.1],
  at: [7500,  0,    0.4,  0.3,  0,    0.45, 0,    0,    0.15, 0.05, 0,     0.01,  0.08, 80,  0.15],
  be: [9500,  0.35, 0.5,  0.25, 0.25, 0.02, 0,    0,    0.25, 0.04, 0,     0.06,  0.06, 85,  0.12],
  ch: [7000,  0.3,  0.35, 0.02, 0,    0.45, 0,    0,    0.02, 0.03, 0,     0.02,  0.05, 75,  0.2],
  cz: [7000,  0.35, 0.3,  0.05, 0,    0.04, 0.3,  0,    0.1,  0.05, 0,     0.02,  0.04, 85,  0.2],
  de: [58000, 0,    0.8,  0.7,  0.15, 0.04, 0.1,  0.05, 0.2,  0.08, 0,     0.015, 0.15, 90,  0.1],
  dk: [4000,  0,    0.4,  1.0,  0.8,  0,    0,    0.02, 0.05, 0.15, 0,     0.01,  0.2,  75,  0.2],
  es: [29000, 0.2,  0.9,  0.6,  0,    0.06, 0,    0,    0.25, 0.03, 0,     0.015, 0.15, 70,  0.08],
  fi: [9000,  0.35, 0.15, 0.3,  0.05, 0.15, 0,    0,    0.03, 0.12, 0,     0.02,  0.05, 60,  0.08],
  fr: [55000, 0.65, 0.5,  0.35, 0.08, 0.08, 0,    0,    0.05, 0.03, 0.01,  0.04,  0.08, 65,  0.14],
  gr: [5500,  0,    0.8,  0.4,  0,    0.05, 0.1,  0,    0.3,  0.02, 0,     0.02,  0.1,  95,  0.05],
  hu: [5000,  0.45, 0.5,  0.05, 0,    0.01, 0.02, 0,    0.2,  0.05, 0,     0.03,  0.05, 95,  0.05],
  ie: [3500,  0,    0.2,  0.8,  0.3,  0.01, 0,    0,    0.4,  0.03, 0,     0.06,  0.1,  100, 0.05],
  it: [35000, 0,    0.8,  0.2,  0.05, 0.1,  0,    0.02, 0.4,  0.05, 0,     0.03,  0.08, 110, 0.05],
  nl: [13000, 0.03, 0.6,  0.4,  0.5,  0,    0,    0.05, 0.4,  0.05, 0,     0.02,  0.1,  90,  0.1],
  no: [15000, 0,    0.1,  0.25, 0.03, 0.5,  0,    0,    0.01, 0.01, 0,     0.005, 0.03, 40,  0.2],
  pl: [20000, 0,    0.4,  0.3,  0.05, 0.02, 0.3,  0.3,  0.1,  0.05, 0,     0.05,  0.05, 100, 0.05],
  pt: [5800,  0,    0.7,  0.6,  0.05, 0.15, 0,    0,    0.25, 0.05, 0,     0.02,  0.1,  70,  0.08],
  se: [15000, 0.3,  0.2,  0.5,  0.05, 0.2,  0,    0,    0.01, 0.1,  0,     0.005, 0.05, 45,  0.15],
  uk: [33000, 0.15, 0.3,  0.6,  0.7,  0.02, 0,    0.01, 0.35, 0.07, 0.015, 0.05,  0.1,  95,  0.05],
} satisfies Record<string, number[]>;
const PARAM_NAMES = ["load", "nuc", "sol", "wnd", "off", "ror", "lig", "coal", "gas", "bio", "mar", "scar", "spill", "price", "exp"];
const COUNTRIES = Object.keys(COUNTRY_PARAMS);
// Technology names as in the small fake views (data/fake): 17 generation and 8 demand technologies.
const GENERATION_TYPES = ["nuclear", "gas", "hard coal", "lignite", "oil", "biomass", "run_of_river", "solar pv",
  "wind onshore", "wind offshore", "energies_marines", "battery", "psp_closed", "v2g", "dsr", "long_term_storage", "echanges"];
const DEMAND_TYPES = ["load", "echanges", "battery", "psp_closed", "long_term_storage", "v2g", "p2g", "p2h"];
const METRICS: [string, string[]][] = [
  ["DEMAND_BY_TECHNOLOGY", DEMAND_TYPES], ["GENERATION_BY_TECHNOLOGY", GENERATION_TYPES], ["H_LEV", []], ["LOAD", []],
  ["LOLD", []], ["MRG_PRICE", []], ["NPCAP_HOURS", []], ["RES_LOAD", []], ["SPIL_ENRG", []], ["UNSP_ENRG", []],
];
const series: { metric: string; country: number; tech: string }[] = [];
for (const [metric, techs] of METRICS)
  for (let country = 0; country < COUNTRIES.length; country++)
    for (const tech of techs.length > 0 ? techs : [""]) series.push({ metric, country, tech });
const sqlList = (values: string[]) => `[${values.map(lit).join(", ")}]`;
const numList = (values: number[]) => `[${values.join(", ")}]`;

/** Factors of the second simulation (a "more renewable" variant); the first one has none. */
const SIMU_2 = { load: 1.04, sol: 1.4, wnd: 1.3, nuc: 0.85, coal: 0.6, gas: 1.1, scar: 1.6, spill: 1.8, price: 1.08 };

/**
 * metric_value of one row, in MW (EUR/MWh for prices, 0/1 for LOLD and NPCAP_HOURS, % for H_LEV).
 * Uses the columns of the inner query of selectRows: sc (scenario = climate year, the same in both simulations),
 * ci (country index, 1-based), doy (day of year), hod (hour of day), w (winter index: 1 mid-January,
 * -1 mid-July), L (mean load), peak (daily load shape), n (per-row noise in [0, 1)).
 */
function valueExpr(simu: number): string {
  const f = (k: keyof typeof SIMU_2) => (simu === 1 ? "1" : String(SIMU_2[k]));
  const p = (name: string) => `${numList(Object.values(COUNTRY_PARAMS).map((v) => v[PARAM_NAMES.indexOf(name)]))}[ci]`;
  // uniform random number in [0, 1), the same for a (scenario, period, country, salt)
  const u = (period: string, salt: number, country = "ci") => `(hash(sc, ${period}, ${country}, ${salt}) % 1000000 / 1000000.0)`;
  const wk = u("doy // 7", 1, "0"); // Europe-wide weekly weather (cold spells, little wind)
  const load = `(L * ${f("load")} * (1 + 0.22 * w) * peak * CASE WHEN (doy + 3) % 7 >= 5 THEN 0.9 ELSE 1 END
    * (1 + 0.24 * (${wk} - 0.5) * greatest(w, 0)) * (0.98 + 0.04 * n))`;
  const halfDay = "(6 - 2.5 * w)"; // half the day length, in hours
  const sun = `(CASE WHEN abs(hod - 13) < ${halfDay} THEN cos(pi() * (hod - 13) / (2 * ${halfDay})) ELSE 0 END * (1 - 0.45 * w))`;
  const solar = `(L * ${p("sol")} * ${f("sol")} * 0.75 * ${sun} * (0.35 + 0.65 * ${u("doy", 2)}))`;
  const windShape = `(0.12 + 0.1 * w + 0.7 * power(${u("doy // 2", 3, "ci % 4")}, 1.5))`;
  const windOn = `(L * ${p("wnd")} * ${f("wnd")} * ${windShape} * (0.9 + 0.2 * n))`;
  const windOff = `(L * ${p("off")} * ${f("wnd")} * least(1, 1.25 * ${windShape}) * (0.9 + 0.2 * n))`;
  const ror = `(L * ${p("ror")} * (0.55 + 0.3 * cos(2 * pi() * (doy - 130) / 365)) * (0.95 + 0.1 * n))`;
  // scarcity: a few winter evenings a year, more in cold weeks; episodes of 1 to 9 hours starting at 17-19 h
  const event = `(w > 0.55 AND ${u("doy", 7)} < ${p("scar")} * ${f("scar")} * (0.3 + 1.6 * ${wk}))`;
  const start = `(17 + floor(${u("doy", 8)} * 3))`;
  const length = `(1 + floor(power(${u("doy", 9)}, 2) * 9))`;
  const scarce = `(${event} AND hod >= ${start} AND hod < ${start} + ${length})`;
  const tight = `(${event} AND hod >= ${start} - 2 AND hod < ${start} + ${length} + 1)`;
  // spillage: spring and summer middays
  const spillStart = `(10 + floor(${u("doy", 11)} * 3))`;
  const spilled = `(doy BETWEEN 75 AND 250 AND ${u("doy", 10)} < ${p("spill")} * ${f("spill")}
    AND hod >= ${spillStart} AND hod < ${spillStart} + 2 + floor(${u("doy", 12)} * 4))`;
  const price = `CASE WHEN ${scarce} THEN 3000 + 1000 * n WHEN ${spilled} THEN 0.9 * n
    ELSE ${p("price")} * ${f("price")} * (1 + 0.3 * w) * (0.6 + 0.5 * peak) * (1 - 0.25 * ${sun}) * (0.85 + 0.3 * ${wk})
      * CASE WHEN ${tight} THEN 4 ELSE 1 END * (0.95 + 0.1 * n) END`;
  const gaussian = (center: number, width: number) => `exp(-power(hod - ${center}, 2) / ${width})`;
  const generation: Record<string, string> = {
    nuclear: `L * ${p("nuc")} * ${f("nuc")} * 1.1 * (0.78 + 0.2 * w) * (0.97 + 0.06 * ${u("doy // 7", 4)})`,
    gas: `L * ${p("gas")} * ${f("gas")} * (0.55 + 0.35 * w) * peak * (0.6 + 0.8 * ${wk})`,
    "hard coal": `L * ${p("coal")} * ${f("coal")} * (0.5 + 0.4 * greatest(w, 0)) * peak`,
    lignite: `L * ${p("lig")} * ${f("coal")} * (0.85 + 0.15 * w) * (0.95 + 0.1 * n)`,
    oil: `CASE WHEN ${tight} THEN L * 0.02 * (0.5 + n) ELSE 0 END`,
    biomass: `L * ${p("bio")} * (0.9 + 0.1 * n)`,
    run_of_river: ror,
    "solar pv": solar,
    "wind onshore": windOn,
    "wind offshore": windOff,
    energies_marines: `L * ${p("mar")} * (0.6 + 0.4 * abs(sin(2 * pi() * (doy * 24 + hod) / 12.42)))`,
    battery: `L * 0.03 * ${gaussian(19, 3)} * (0.6 + 0.8 * n)`,
    psp_closed: `L * 0.04 * ${gaussian(19, 4)} * (0.5 + 0.5 * greatest(w, 0) + 0.3 * n)`,
    v2g: `L * 0.01 * ${gaussian(20, 4)} * (0.7 + 0.6 * n)`,
    dsr: `CASE WHEN ${tight} THEN L * 0.03 * (0.5 + n) ELSE 0 END`,
    long_term_storage: `L * 0.02 * greatest(w, 0) * peak * (0.8 + 0.4 * n)`,
    echanges: `L * 0.07 * (0.4 + 1.2 * ${u("doy", 5)}) * (1 + 0.3 * w)`,
  };
  const demand: Record<string, string> = {
    load,
    echanges: `L * ${p("exp")} * (0.4 + 1.2 * ${u("doy", 6)}) * (1 - 0.2 * w)`,
    battery: `L * 0.03 * ${gaussian(13, 4)} * (0.6 + 0.8 * n)`,
    psp_closed: `L * 0.04 * ${gaussian(3, 6)} * (0.6 + 0.8 * n)`,
    long_term_storage: `L * 0.02 * greatest(-w, 0) * (0.8 + 0.4 * n)`,
    v2g: `L * 0.012 * ${gaussian(2, 8)} * (0.7 + 0.6 * n)`,
    p2g: `L * 0.008 * ${sun} * (0.5 + n)`,
    p2h: `L * 0.005 * greatest(w, 0) * (0.5 + n)`,
  };
  const byTech = (exprs: Record<string, string>) =>
    `CASE tech ${Object.entries(exprs).map(([t, e]) => `WHEN ${lit(t)} THEN ${e}`).join(" ")} END`;
  const metrics: Record<string, string> = {
    DEMAND_BY_TECHNOLOGY: byTech(demand),
    GENERATION_BY_TECHNOLOGY: byTech(generation),
    H_LEV: `least(100, 100 * (0.5 + 0.38 * cos(2 * pi() * (doy - 300) / 365)) * (0.96 + 0.08 * ${u("doy // 7", 13)}))`,
    LOAD: load,
    LOLD: `CASE WHEN ${scarce} THEN 1 ELSE 0 END`,
    MRG_PRICE: price,
    NPCAP_HOURS: `CASE WHEN ${tight} THEN 1 ELSE 0 END`,
    RES_LOAD: `${load} - ${solar} - ${windOn} - ${windOff} - ${ror}`,
    SPIL_ENRG: `CASE WHEN ${spilled} THEN L * (0.02 + 0.08 * n) ELSE 0 END`,
    UNSP_ENRG: `CASE WHEN ${scarce} THEN L * (0.01 + 0.06 * n) ELSE 0 END`,
  };
  return `CASE metric_id ${Object.entries(metrics).map(([m, e]) => `WHEN ${lit(m)} THEN ${e}`).join(" ")} END`;
}

/**
 * SELECT producing `rows` rows. Scenarios per series are derived from the target row count, so that
 * every series is present: rows = series * scenarios * 8760 (truncated at `rows`).
 */
function selectRows(rows: number, simu: number, where = ""): string {
  const scenarios = Math.max(1, Math.ceil(rows / series.length / HOURS));
  const perSeries = scenarios * HOURS;
  const sx = `(i // ${perSeries})::INT + 1`;
  return `SELECT metric_id, metric_location, breakdown_properties,
      TIMESTAMP '2026-01-01' + to_hours(h::BIGINT) AS view_date,
      sc::BIGINT AS scenario_id,
      -- float32-rounded values, like the client's files
      CAST(CAST(${valueExpr(simu)} AS FLOAT) AS DOUBLE) AS metric_value,
      false AS scenario_aggregation,
      NULL::VARCHAR AS scenario_stat
    FROM (
      SELECT *, cos(2 * pi() * (doy - 15) / 365) AS w,
        ${numList(Object.values(COUNTRY_PARAMS).map((v) => v[0]))}[ci] AS L,
        0.82 + 0.12 * exp(-power(hod - 9, 2) / 8) + 0.2 * exp(-power(hod - 19, 2) / 5) AS peak
      FROM (
        SELECT i, ${sqlList(series.map((s) => s.metric))}[${sx}] AS metric_id,
          ${sqlList(series.map((s) => `${COUNTRIES[s.country]}_node`))}[${sx}] AS metric_location,
          ${sqlList(series.map((s) => (s.tech === "" ? "{}" : `{(fe_type,${s.tech})}`)))}[${sx}] AS breakdown_properties,
          ${sqlList(series.map((s) => s.tech))}[${sx}] AS tech,
          ${numList(series.map((s) => s.country + 1))}[${sx}] AS ci,
          (i % ${HOURS})::INT AS h, (i % ${HOURS})::INT // 24 AS doy, (i % ${HOURS})::INT % 24 AS hod,
          (i // ${HOURS} % ${scenarios})::INT AS sc, hash(i) % 1000000 / 1000000.0 AS n
        FROM range(${rows}) t(i) ${where}
      )
    )`;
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
