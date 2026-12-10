// Generates the volume-test data root: "Simu 1" and "Simu 2", each with
// - the small fake views of data/fake/<simu> (run `npm run gen:data` first), except the two below;
// - one big hourly view (view_hour_big.parquet, --big-gb, default 20 GB);
// - medium hourly views (view_hour_mid_<k>.parquet, --medium sizes in GB, default 0.5,1,1.5);
// - a year of the hourly link and H2 views (view_hour_link.parquet, view_hour_area_h2.parquet), with as many
//   scenarios as the big view, in place of the one-week small views.
// Sizes are targets in bytes: the number of rows is computed from a calibration run (bytes per row).
// Rows are sorted by series, then scenario, then date, like a simulation output. Values are made up but
// shaped like a simulation over a year (seasons, daily profiles, weekends, scarcity on a few winter evenings,
// spillage on spring middays, prices in EUR/MWh), so that the charts of a study report look plausible.
// Scenarios are climate years, the same in both simulations; Simu 2 is a "more renewable" variant (SIMU_2).
// The random draws depend on (scenario, day, country) only: the French scarcity hours of the link view are
// those of the area views.
// Resumable: a file already present is skipped (files are written as .tmp, then renamed).
//
// Usage: npm run gen:volume -- --out=C:\rte-volume [--big-gb=20] [--medium=0.5,1,1.5] [--simus=1,2] [--year-scenarios=N]
// --year-scenarios: scenarios of the link and H2 views (default: those of view_hour_big, read from its file if it
// exists). The output folder must be outside the repository (never commit generated data).
// Then run `npm run gen:year -- --out=<same folder>`: it computes the yearly views from the hourly ones.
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
const yearScenariosArg = arg("year-scenarios") === undefined ? undefined : Number(arg("year-scenarios"));
if ([bigGb, ...mediumGb, ...simuIndexes, yearScenariosArg ?? 1].some((n) => !Number.isFinite(n) || n < 0)) throw new Error("invalid number argument");

const GB = 1024 ** 3;
const HOURS = 8760;

const lit = (s: string) => `'${s.replaceAll("\\", "/").replaceAll("'", "''")}'`;
const sqlList = (values: string[]) => `[${values.map(lit).join(", ")}]`;
const numList = (values: number[]) => `[${values.join(", ")}]`;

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
/** 1-based country index (the `ci` column, and the country of the random draws). */
const countryIndex = (code: string) => COUNTRIES.indexOf(code) + 1;

/** One series of a view: (metric_id, metric_location, breakdown_properties), plus the columns of its formulas. */
type Series = {
  metric: string;
  location: string;
  /** fe_type of breakdown_properties, "" for none. */
  tech: string;
  /** country of the parameters and random draws (1-based) */
  ci: number;
  /** index of the link or H2 zone (1-based), 0 for the area views */
  k: number;
};

// Area views. Technology names as in the small fake views (data/fake): 17 generation and 8 demand technologies.
const GENERATION_TYPES = ["nuclear", "gas", "hard coal", "lignite", "oil", "biomass", "run_of_river", "solar pv",
  "wind onshore", "wind offshore", "energies_marines", "battery", "psp_closed", "v2g", "dsr", "long_term_storage", "echanges"];
const DEMAND_TYPES = ["load", "echanges", "battery", "psp_closed", "long_term_storage", "v2g", "p2g", "p2h"];
const AREA_METRICS: [string, string[]][] = [
  ["DEMAND_BY_TECHNOLOGY", DEMAND_TYPES], ["GENERATION_BY_TECHNOLOGY", GENERATION_TYPES], ["H_LEV", []], ["LOAD", []],
  ["LOLD", []], ["MRG_PRICE", []], ["NPCAP_HOURS", []], ["RES_LOAD", []], ["SPIL_ENRG", []], ["UNSP_ENRG", []],
];
const AREA_SERIES: Series[] = [];
for (const [metric, techs] of AREA_METRICS)
  for (const code of COUNTRIES)
    for (const tech of techs.length > 0 ? techs : [""]) AREA_SERIES.push({ metric, location: `${code}_node`, tech, ci: countryIndex(code), k: 0 });

// Link view: the links of the small fake views. FLOW_LIN is positive from the first country of the name to the
// second one (confirmed by the client). Capacity in MW, and the usual French export share on the link.
const LINKS = [
  { name: "ch_fr_link", partner: "ch", cap: 3200, bias: 0.2 },
  { name: "de_fr_link", partner: "de", cap: 3000, bias: 0 },
  { name: "es_fr_link", partner: "es", cap: 2800, bias: 0.1 },
  { name: "fr_uk_link", partner: "uk", cap: 4000, bias: 0.3 },
];
const LINK_SERIES: Series[] = LINKS.map((l, i) => ({ metric: "FLOW_LIN", location: l.name, tech: "", ci: countryIndex("fr"), k: i + 1 }));

// H2 view: the long-term zones of the small fake views (the client's reports treat short-term zones the same way).
// Technologies (client, 07/12): p2g = electrolysis, gas = imports by ship (other imports would be other fe_types),
// long_term_storage = long-term storage, echanges = imports (generation) or exports (demand), consoelec = H2 used
// by power plants, load = own use. UNSP_ENRG = unserved energy, SPIL_ENRG = energy that cannot be evacuated.
const H2_ZONES = [
  { name: "v_me_h2_long_euest_node", country: "de", size: 6000 },
  { name: "v_me_h2_long_fr_node", country: "fr", size: 3000 },
  { name: "v_me_h2_long_iber_node", country: "es", size: 2500 },
];
const H2_GENERATION = ["consoelec", "p2g", "long_term_storage", "gas", "echanges"];
const H2_DEMAND = ["load", "consoelec", "long_term_storage", "echanges", "p2g"];
const H2_METRICS: [string, string[]][] = [
  ["DEMAND_BY_TECHNOLOGY", H2_DEMAND], ["GENERATION_BY_TECHNOLOGY", H2_GENERATION], ["H_LEV", []], ["LOAD", []],
  ["LOLD", []], ["MRG_PRICE", []], ["NPCAP_HOURS", []], ["RES_LOAD", []], ["SPIL_ENRG", []], ["UNSP_ENRG", []],
];
const H2_SERIES: Series[] = [];
for (const [metric, techs] of H2_METRICS)
  for (const [i, z] of H2_ZONES.entries())
    for (const tech of techs.length > 0 ? techs : [""]) H2_SERIES.push({ metric, location: z.name, tech, ci: countryIndex(z.country), k: i + 1 });

/** Factors of the second simulation (a "more renewable" variant); the first one has none. */
const SIMU_2 = { load: 1.04, sol: 1.4, wnd: 1.3, nuc: 0.85, coal: 0.6, gas: 1.1, scar: 1.6, spill: 1.8, price: 1.08 };

/**
 * SQL building blocks shared by the views. They use the columns of the inner query of selectSeries:
 * sc (scenario = climate year, the same in both simulations), ci (country index, 1-based), k (link or zone
 * index), doy (day of year), hod (hour of day), w (winter index: 1 mid-January, -1 mid-July), L (mean load of
 * the country), peak (daily load shape), n (per-row noise in [0, 1)).
 * Functions taking `c` give the same value for another country than the row's own (an SQL expression).
 */
function blocks(simu: number) {
  const f = (k: keyof typeof SIMU_2) => (simu === 1 ? "1" : String(SIMU_2[k]));
  const p = (name: string, c = "ci") => `${numList(Object.values(COUNTRY_PARAMS).map((v) => v[PARAM_NAMES.indexOf(name)]))}[${c}]`;
  // uniform random number in [0, 1), the same for a (scenario, period, country, salt)
  const u = (period: string, salt: number, c = "ci") => `(hash(sc, ${period}, ${c}, ${salt}) % 1000000 / 1000000.0)`;
  const wk = u("doy // 7", 1, "0"); // Europe-wide weekly weather (cold spells, little wind)
  const halfDay = "(6 - 2.5 * w)"; // half the day length, in hours
  const sun = `(CASE WHEN abs(hod - 13) < ${halfDay} THEN cos(pi() * (hod - 13) / (2 * ${halfDay})) ELSE 0 END * (1 - 0.45 * w))`;
  // scarcity: a few winter evenings a year, more in cold weeks; episodes of 1 to 9 hours starting at 17-19 h
  const event = (c = "ci") => `(w > 0.55 AND ${u("doy", 7, c)} < ${p("scar", c)} * ${f("scar")} * (0.3 + 1.6 * ${wk}))`;
  const start = (c = "ci") => `(17 + floor(${u("doy", 8, c)} * 3))`;
  const length = (c = "ci") => `(1 + floor(power(${u("doy", 9, c)}, 2) * 9))`;
  const scarce = (c = "ci") => `(${event(c)} AND hod >= ${start(c)} AND hod < ${start(c)} + ${length(c)})`;
  const tight = (c = "ci") => `(${event(c)} AND hod >= ${start(c)} - 2 AND hod < ${start(c)} + ${length(c)} + 1)`;
  // spillage: spring and summer middays
  const spillStart = `(10 + floor(${u("doy", 11)} * 3))`;
  const spilled = `(doy BETWEEN 75 AND 250 AND ${u("doy", 10)} < ${p("spill")} * ${f("spill")}
    AND hod >= ${spillStart} AND hod < ${spillStart} + 2 + floor(${u("doy", 12)} * 4))`;
  const gaussian = (center: number, width: number) => `exp(-power(hod - ${center}, 2) / ${width})`;
  return { f, p, u, wk, sun, scarce, tight, spilled, gaussian };
}

const byTech = (exprs: Record<string, string>) => `CASE tech ${Object.entries(exprs).map(([t, e]) => `WHEN ${lit(t)} THEN ${e}`).join(" ")} END`;
const byMetric = (exprs: Record<string, string>) => `CASE metric_id ${Object.entries(exprs).map(([m, e]) => `WHEN ${lit(m)} THEN ${e}`).join(" ")} END`;

/** metric_value of the area views, in MW (EUR/MWh for prices, 0/1 for LOLD and NPCAP_HOURS, % for H_LEV). */
function areaValue(simu: number): string {
  const { f, p, u, wk, sun, scarce, tight, spilled, gaussian } = blocks(simu);
  const load = `(L * ${f("load")} * (1 + 0.22 * w) * peak * CASE WHEN (doy + 3) % 7 >= 5 THEN 0.9 ELSE 1 END
    * (1 + 0.24 * (${wk} - 0.5) * greatest(w, 0)) * (0.98 + 0.04 * n))`;
  const solar = `(L * ${p("sol")} * ${f("sol")} * 0.75 * ${sun} * (0.35 + 0.65 * ${u("doy", 2)}))`;
  const windShape = `(0.12 + 0.1 * w + 0.7 * power(${u("doy // 2", 3, "ci % 4")}, 1.5))`;
  const windOn = `(L * ${p("wnd")} * ${f("wnd")} * ${windShape} * (0.9 + 0.2 * n))`;
  const windOff = `(L * ${p("off")} * ${f("wnd")} * least(1, 1.25 * ${windShape}) * (0.9 + 0.2 * n))`;
  const ror = `(L * ${p("ror")} * (0.55 + 0.3 * cos(2 * pi() * (doy - 130) / 365)) * (0.95 + 0.1 * n))`;
  const price = `CASE WHEN ${scarce()} THEN 3000 + 1000 * n WHEN ${spilled} THEN 0.9 * n
    ELSE ${p("price")} * ${f("price")} * (1 + 0.3 * w) * (0.6 + 0.5 * peak) * (1 - 0.25 * ${sun}) * (0.85 + 0.3 * ${wk})
      * CASE WHEN ${tight()} THEN 4 ELSE 1 END * (0.95 + 0.1 * n) END`;
  const generation: Record<string, string> = {
    nuclear: `L * ${p("nuc")} * ${f("nuc")} * 1.1 * (0.78 + 0.2 * w) * (0.97 + 0.06 * ${u("doy // 7", 4)})`,
    gas: `L * ${p("gas")} * ${f("gas")} * (0.55 + 0.35 * w) * peak * (0.6 + 0.8 * ${wk})`,
    "hard coal": `L * ${p("coal")} * ${f("coal")} * (0.5 + 0.4 * greatest(w, 0)) * peak`,
    lignite: `L * ${p("lig")} * ${f("coal")} * (0.85 + 0.15 * w) * (0.95 + 0.1 * n)`,
    oil: `CASE WHEN ${tight()} THEN L * 0.02 * (0.5 + n) ELSE 0 END`,
    biomass: `L * ${p("bio")} * (0.9 + 0.1 * n)`,
    run_of_river: ror,
    "solar pv": solar,
    "wind onshore": windOn,
    "wind offshore": windOff,
    energies_marines: `L * ${p("mar")} * (0.6 + 0.4 * abs(sin(2 * pi() * (doy * 24 + hod) / 12.42)))`,
    battery: `L * 0.03 * ${gaussian(19, 3)} * (0.6 + 0.8 * n)`,
    psp_closed: `L * 0.04 * ${gaussian(19, 4)} * (0.5 + 0.5 * greatest(w, 0) + 0.3 * n)`,
    v2g: `L * 0.01 * ${gaussian(20, 4)} * (0.7 + 0.6 * n)`,
    dsr: `CASE WHEN ${tight()} THEN L * 0.03 * (0.5 + n) ELSE 0 END`,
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
  return byMetric({
    DEMAND_BY_TECHNOLOGY: byTech(demand),
    GENERATION_BY_TECHNOLOGY: byTech(generation),
    H_LEV: `least(100, 100 * (0.5 + 0.38 * cos(2 * pi() * (doy - 300) / 365)) * (0.96 + 0.08 * ${u("doy // 7", 13)}))`,
    LOAD: load,
    LOLD: `CASE WHEN ${scarce()} THEN 1 ELSE 0 END`,
    MRG_PRICE: price,
    NPCAP_HOURS: `CASE WHEN ${tight()} THEN 1 ELSE 0 END`,
    RES_LOAD: `${load} - ${solar} - ${windOn} - ${windOff} - ${ror}`,
    SPIL_ENRG: `CASE WHEN ${spilled} THEN L * (0.02 + 0.08 * n) ELSE 0 END`,
    UNSP_ENRG: `CASE WHEN ${scarce()} THEN L * (0.01 + 0.06 * n) ELSE 0 END`,
  });
}

/**
 * FLOW_LIN in MW, positive from the first country of the link name to the second one. France (ci) imports at
 * full capacity during its scarcity hours and exports during its neighbor's; otherwise it exports more in
 * summer, at night and at solar middays, less on winter evenings.
 */
function linkValue(simu: number): string {
  const { u, sun, scarce } = blocks(simu);
  const partner = numList(LINKS.map((l) => countryIndex(l.partner)));
  const cap = `${numList(LINKS.map((l) => l.cap))}[k]`;
  const frFirst = `${numList(LINKS.map((l) => (l.name.startsWith("fr_") ? 1 : -1)))}[k]`;
  const frExport = `CASE WHEN ${scarce()} THEN -0.95 WHEN ${scarce(`${partner}[k]`)} THEN 0.95
    ELSE greatest(-1, least(1, ${numList(LINKS.map((l) => l.bias))}[k] + 0.3 - 0.55 * w - 1.5 * (peak - 0.88) + 0.3 * ${sun}
      + 0.6 * (${u("doy", 20, "ci * 100 + k")} - 0.5) + 0.2 * (n - 0.5))) END`;
  return `${cap} * ${frFirst} * ${frExport}`;
}

/**
 * H2 zones, in MW of H2 (EUR/MWh for prices, % for H_LEV). Electrolysis follows the sun and is lower in winter;
 * the long-term storage fills from spring to autumn and empties in winter; the power plants burn H2 during the
 * scarcity hours of the zone's country.
 */
function h2Value(simu: number): string {
  const { f, u, wk, sun, scarce, tight, spilled } = blocks(simu);
  const size = `${numList(H2_ZONES.map((z) => z.size))}[k]`;
  const own = `(${size} * (0.95 + 0.1 * ${u("doy // 7", 30)}) * CASE WHEN (doy + 3) % 7 >= 5 THEN 0.85 ELSE 1 END * (0.97 + 0.06 * n))`;
  const generation: Record<string, string> = {
    consoelec: `${size} * 0.01 * n`,
    p2g: `${size} * 1.1 * ${f("sol")} * (0.25 + 0.9 * ${sun}) * (1 - 0.3 * greatest(w, 0)) * (0.8 + 0.4 * n)`,
    long_term_storage: `${size} * 0.5 * greatest(w, 0) * (0.6 + 0.8 * n)`,
    gas: `${size} * 0.35 * (0.8 + 0.4 * greatest(w, 0)) * (0.9 + 0.2 * ${u("doy // 7", 31)})`,
    echanges: `${size} * 0.15 * (0.3 + ${u("doy", 32)})`,
  };
  const demand: Record<string, string> = {
    load: own,
    consoelec: `CASE WHEN ${tight()} THEN ${size} * 0.8 * (0.5 + n) ELSE ${size} * 0.05 * greatest(w, 0) * n END`,
    long_term_storage: `${size} * 0.6 * greatest(-w, 0) * (0.5 + n) * (0.6 + 0.6 * ${sun})`,
    echanges: `${size} * 0.15 * (0.3 + ${u("doy", 33)})`,
    p2g: `${size} * 0.02 * n`,
  };
  return byMetric({
    DEMAND_BY_TECHNOLOGY: byTech(demand),
    GENERATION_BY_TECHNOLOGY: byTech(generation),
    H_LEV: `least(100, 100 * (0.5 + 0.42 * cos(2 * pi() * (doy - 280) / 365)) * (0.97 + 0.06 * ${u("doy // 7", 34)}))`,
    LOAD: own,
    LOLD: `CASE WHEN ${scarce()} AND ${u("doy", 35)} < 0.2 THEN 1 ELSE 0 END`,
    MRG_PRICE: `90 * ${f("price")} * (1 + 0.25 * w) * (1 - 0.2 * ${sun}) * (0.85 + 0.3 * ${wk}) * (0.95 + 0.1 * n)`,
    NPCAP_HOURS: `CASE WHEN ${tight()} AND ${u("doy", 35)} < 0.3 THEN 1 ELSE 0 END`,
    RES_LOAD: `${own} * 0.9`,
    SPIL_ENRG: `CASE WHEN ${spilled} THEN ${size} * 0.2 * n ELSE 0 END`,
    UNSP_ENRG: `CASE WHEN ${scarce()} AND ${u("doy", 35)} < 0.2 THEN ${size} * 0.1 * (0.5 + n) ELSE 0 END`,
  });
}

/**
 * SELECT producing `rows` rows of `series` (sorted by series, then scenario, then date): `scenarios` scenarios
 * of 8760 hours per series (the last series is truncated when rows < series * scenarios * 8760).
 */
function selectSeries(series: Series[], value: string, rows: number, scenarios: number, where = ""): string {
  const perSeries = scenarios * HOURS;
  const sx = `(i // ${perSeries})::INT + 1`;
  return `SELECT metric_id, metric_location, breakdown_properties,
      TIMESTAMP '2026-01-01' + to_hours(h::BIGINT) AS view_date,
      sc::BIGINT AS scenario_id,
      -- float32-rounded values, like the client's files
      CAST(CAST(${value} AS FLOAT) AS DOUBLE) AS metric_value,
      false AS scenario_aggregation,
      NULL::VARCHAR AS scenario_stat
    FROM (
      SELECT *, cos(2 * pi() * (doy - 15) / 365) AS w,
        ${numList(Object.values(COUNTRY_PARAMS).map((v) => v[0]))}[ci] AS L,
        0.82 + 0.12 * exp(-power(hod - 9, 2) / 8) + 0.2 * exp(-power(hod - 19, 2) / 5) AS peak
      FROM (
        SELECT i, ${sqlList(series.map((s) => s.metric))}[${sx}] AS metric_id,
          ${sqlList(series.map((s) => s.location))}[${sx}] AS metric_location,
          ${sqlList(series.map((s) => (s.tech === "" ? "{}" : `{(fe_type,${s.tech})}`)))}[${sx}] AS breakdown_properties,
          ${sqlList(series.map((s) => s.tech))}[${sx}] AS tech,
          ${numList(series.map((s) => s.ci))}[${sx}] AS ci,
          ${numList(series.map((s) => s.k))}[${sx}] AS k,
          (i % ${HOURS})::INT AS h, (i % ${HOURS})::INT // 24 AS doy, (i % ${HOURS})::INT % 24 AS hod,
          (i // ${HOURS} % ${scenarios})::INT AS sc, hash(i) % 1000000 / 1000000.0 AS n
        FROM range(${rows}) t(i) ${where}
      )
    )`;
}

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
  { name: "view_hour_big", gb: bigGb },
  ...mediumGb.map((gb, k) => ({ name: `view_hour_mid_${k + 1}`, gb })),
].filter((t) => t.gb > 0);
const YEAR_VIEWS = [
  { name: "view_hour_link", series: LINK_SERIES, value: linkValue },
  { name: "view_hour_area_h2", series: H2_SERIES, value: h2Value },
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
  const big = path.join(dir, "view_hour_big.parquet");
  if (existsSync(big)) {
    const [row] = (await conn.runAndReadAll(
      `SELECT max(TRY_CAST(stats_max_value AS BIGINT))::BIGINT AS m FROM parquet_metadata(${lit(big)}) WHERE path_in_schema = 'scenario_id'`,
    )).getRowObjectsJS();
    if (row?.m !== null && row?.m !== undefined) return Number(row.m) + 1;
  }
  const bigTarget = areaTargets.find((t) => t.name === "view_hour_big");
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
  const generated = new Set(YEAR_VIEWS.map((v) => `${v.name}.parquet`));
  for (const f of readdirSync(small)) if (!generated.has(f)) copyFileSync(path.join(small, f), path.join(dir, f));
  console.log(`${simu}: small views copied from ${small}`);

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
