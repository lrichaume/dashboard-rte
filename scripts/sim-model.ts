// Made-up simulation model shared by the data generators (gen-volume-data.ts, gen-fake-data.ts): per-country
// parameters, the series of each view, and the SQL formulas of metric_value over a year of hours. Values are
// only plausible (seasons, daily profiles, weekends, scarcity on a few winter evenings, spillage on spring
// middays, prices in EUR/MWh), so that the charts of a study report look like real ones.
// Scenarios are climate years, the same in both simulations; Simu 2 is a "more renewable" variant (SIMU_2).
// The random draws depend on (scenario, day, country) only: the French scarcity hours of the link view are
// those of the area views.
export const HOURS = 8760;

export const lit = (s: string) => `'${s.replaceAll("\\", "/").replaceAll("'", "''")}'`;
export const sqlList = (values: string[]) => `[${values.map(lit).join(", ")}]`;
export const numList = (values: number[]) => `[${values.join(", ")}]`;

// Per-country parameters (made up, only plausible): mean load in MW, then capacities or shares as fractions
// of the mean load, scarcity and spillage day probabilities, base price in EUR/MWh, exports.
export const COUNTRY_PARAMS = {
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
export const PARAM_NAMES = ["load", "nuc", "sol", "wnd", "off", "ror", "lig", "coal", "gas", "bio", "mar", "scar", "spill", "price", "exp"];
export const COUNTRIES = Object.keys(COUNTRY_PARAMS);
/** 1-based country index (the `ci` column, and the country of the random draws). */
export const countryIndex = (code: string) => COUNTRIES.indexOf(code) + 1;

/** One series of a view: (metric_id, metric_location, breakdown_properties), plus the columns of its formulas. */
export type Series = {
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
export const GENERATION_TYPES = ["nuclear", "gas", "hard coal", "lignite", "oil", "biomass", "run_of_river", "solar pv",
  "wind onshore", "wind offshore", "energies_marines", "battery", "psp_closed", "v2g", "dsr", "long_term_storage", "echanges"];
export const DEMAND_TYPES = ["load", "echanges", "battery", "psp_closed", "long_term_storage", "v2g", "p2g", "p2h"];
export const AREA_METRICS: [string, string[]][] = [
  ["DEMAND_BY_TECHNOLOGY", DEMAND_TYPES], ["GENERATION_BY_TECHNOLOGY", GENERATION_TYPES], ["H_LEV", []], ["LOAD", []],
  ["LOLD", []], ["MRG_PRICE", []], ["NPCAP_HOURS", []], ["RES_LOAD", []], ["SPIL_ENRG", []], ["UNSP_ENRG", []],
];
/** Series of an area view for `countries` (country code -> metric_location), by metric, then country, then technology. */
export function areaSeries(countries: Record<string, string>): Series[] {
  const series: Series[] = [];
  for (const [metric, techs] of AREA_METRICS)
    for (const [code, location] of Object.entries(countries))
      for (const tech of techs.length > 0 ? techs : [""]) series.push({ metric, location, tech, ci: countryIndex(code), k: 0 });
  return series;
}
export const AREA_SERIES: Series[] = areaSeries(Object.fromEntries(COUNTRIES.map((c) => [c, `${c}_node`])));

// Link view: the links of the small fake views. FLOW_LIN is positive from the first country of the name to the
// second one (confirmed by the client). Capacity in MW, and the usual French export share on the link.
export const LINKS = [
  { name: "ch_fr_link", partner: "ch", cap: 3200, bias: 0.2 },
  { name: "de_fr_link", partner: "de", cap: 3000, bias: 0 },
  { name: "es_fr_link", partner: "es", cap: 2800, bias: 0.1 },
  { name: "fr_uk_link", partner: "uk", cap: 4000, bias: 0.3 },
];
export const LINK_SERIES: Series[] = LINKS.map((l, i) => ({ metric: "FLOW_LIN", location: l.name, tech: "", ci: countryIndex("fr"), k: i + 1 }));

// H2 view: the long-term zones of the small fake views (the client's reports treat short-term zones the same way).
// Technologies (client, 07/12): p2g = electrolysis, gas = imports by ship (other imports would be other fe_types),
// long_term_storage = long-term storage, echanges = imports (generation) or exports (demand), consoelec = H2 used
// by power plants, load = own use. UNSP_ENRG = unserved energy, SPIL_ENRG = energy that cannot be evacuated.
export const H2_ZONES = [
  { name: "v_me_h2_long_euest_node", country: "de", size: 6000 },
  { name: "v_me_h2_long_fr_node", country: "fr", size: 3000 },
  { name: "v_me_h2_long_iber_node", country: "es", size: 2500 },
];
export const H2_GENERATION = ["consoelec", "p2g", "long_term_storage", "gas", "echanges"];
export const H2_DEMAND = ["load", "consoelec", "long_term_storage", "echanges", "p2g"];
export const H2_METRICS: [string, string[]][] = [
  ["DEMAND_BY_TECHNOLOGY", H2_DEMAND], ["GENERATION_BY_TECHNOLOGY", H2_GENERATION], ["H_LEV", []], ["LOAD", []],
  ["LOLD", []], ["MRG_PRICE", []], ["NPCAP_HOURS", []], ["RES_LOAD", []], ["SPIL_ENRG", []], ["UNSP_ENRG", []],
];
export const H2_SERIES: Series[] = [];
for (const [metric, techs] of H2_METRICS)
  for (const [i, z] of H2_ZONES.entries())
    for (const tech of techs.length > 0 ? techs : [""]) H2_SERIES.push({ metric, location: z.name, tech, ci: countryIndex(z.country), k: i + 1 });

/** Factors of the second simulation (a "more renewable" variant); the first one has none. */
export const SIMU_2 = { load: 1.04, sol: 1.4, wnd: 1.3, nuc: 0.85, coal: 0.6, gas: 1.1, scar: 1.6, spill: 1.8, price: 1.08 };

/**
 * SQL building blocks shared by the views. They use the columns of the inner query of selectSeries:
 * sc (scenario = climate year, the same in both simulations), ci (country index, 1-based), k (link or zone
 * index), doy (day of year), hod (hour of day), w (winter index: 1 mid-January, -1 mid-July), L (mean load of
 * the country), peak (daily load shape), n (per-row noise in [0, 1)).
 * Functions taking `c` give the same value for another country than the row's own (an SQL expression).
 */
export function blocks(simu: number) {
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

export const byTech = (exprs: Record<string, string>) => `CASE tech ${Object.entries(exprs).map(([t, e]) => `WHEN ${lit(t)} THEN ${e}`).join(" ")} END`;
export const byMetric = (exprs: Record<string, string>) => `CASE metric_id ${Object.entries(exprs).map(([m, e]) => `WHEN ${lit(m)} THEN ${e}`).join(" ")} END`;

/** metric_value of the area views, in MW (EUR/MWh for prices, 0/1 for LOLD and NPCAP_HOURS, % for H_LEV). */
export function areaValue(simu: number): string {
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
 * FLOW_LIN in MW, positive from the first country of the link name to the second one. France (ci) imports
 * much of the capacity during its scarcity hours (most in the evening peak, a little later on each link, more or
 * less from day to day) and exports as much during its neighbor's; otherwise it exports more in
 * summer, at night and at solar middays, less on winter evenings.
 */
export function linkValue(simu: number): string {
  const { u, sun, scarce } = blocks(simu);
  const partner = numList(LINKS.map((l) => countryIndex(l.partner)));
  const cap = `${numList(LINKS.map((l) => l.cap))}[k]`;
  const frFirst = `${numList(LINKS.map((l) => (l.name.startsWith("fr_") ? 1 : -1)))}[k]`;
  const relief = `greatest(0.3, least(1, 0.88 - 0.015 * power(hod - (18.5 + 0.6 * k), 2)
      + 0.24 * (${u("doy", 21, "ci * 100 + k")} - 0.5) + 0.1 * (n - 0.5)))`;
  const frExport = `CASE WHEN ${scarce()} THEN -${relief} WHEN ${scarce(`${partner}[k]`)} THEN ${relief}
    ELSE greatest(-1, least(1, ${numList(LINKS.map((l) => l.bias))}[k] + 0.3 - 0.55 * w - 1.5 * (peak - 0.88) + 0.3 * ${sun}
      + 0.6 * (${u("doy", 20, "ci * 100 + k")} - 0.5) + 0.2 * (n - 0.5))) END`;
  return `${cap} * ${frFirst} * ${frExport}`;
}

/**
 * H2 zones, in MW of H2 (EUR/MWh for prices, % for H_LEV). Electrolysis follows the sun and is lower in winter;
 * the long-term storage fills from spring to autumn and empties in winter; the power plants burn H2 during the
 * scarcity hours of the zone's country.
 */
export function h2Value(simu: number): string {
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
export function selectSeries(series: Series[], value: string, rows: number, scenarios: number, where = ""): string {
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

// Thermal view: French gas units of the small fake views (CCG, TAC; natural gas or H2), in merit order. Capacity in
// MW and the tension level (0 to 1) from which each unit starts.
export const THERMAL_UNITS = [
  { name: "fr_thermal_gaz_1", cap: 4000, from: 0 },
  { name: "fr_thermal_ccg_h2_equilibrage_1", cap: 1500, from: 0.1 },
  { name: "fr_thermal_gaz_2", cap: 3000, from: 0.3 },
  { name: "fr_thermal_gaz_3", cap: 2000, from: 0.45 },
  { name: "fr_thermal_ccg_ch4_equilibrage_1", cap: 800, from: 0.55 },
  { name: "fr_thermal_ccg_ch4_equilibrage_2", cap: 800, from: 0.6 },
  { name: "fr_thermal_ccg_ch4_equilibrage_3", cap: 800, from: 0.65 },
  { name: "fr_thermal_ccg_h2_equilibrage_2", cap: 2000, from: 0.7 },
  { name: "fr_thermal_tac_ch4_equilibrage_1", cap: 300, from: 0.8 },
  { name: "fr_thermal_tac_ch4_equilibrage_2", cap: 300, from: 0.85 },
  { name: "fr_thermal_tac_ch4_equilibrage_3", cap: 300, from: 0.9 },
  { name: "fr_thermal_tac_h2_equilibrage_1", cap: 300, from: 0.95 },
];
export const THERMAL_SERIES: Series[] = THERMAL_UNITS.map((u, i) => ({ metric: "GENERATION", location: u.name, tech: "", ci: countryIndex("fr"), k: i + 1 }));

/**
 * GENERATION of the thermal units, in MW. A French tension level (winter, evening peak, cold weeks; 1 during the
 * scarcity hours and the hours around them) starts the units in merit order: the base unit runs most of the
 * year, the peaking units only on the coldest evenings.
 */
export function thermalValue(simu: number): string {
  const { f, wk, tight } = blocks(simu);
  const cap = `${numList(THERMAL_UNITS.map((u) => u.cap))}[k]`;
  const from = `${numList(THERMAL_UNITS.map((u) => u.from))}[k]`;
  const tension = `CASE WHEN ${tight()} THEN 1
    ELSE greatest(0, least(0.95, 0.3 + 0.4 * w + 1.4 * (peak - 0.88) + 0.35 * (${wk} - 0.5) - 0.1 * (${f("gas")} - 1))) END`;
  return `${cap} * greatest(0, least(1, (${tension} - ${from}) / 0.12)) * (0.93 + 0.07 * n)`;
}

/** Metrics averaged over the hours of a year; every other metric is summed (MW over hours gives MWh). */
export const MEAN_METRICS = ["MRG_PRICE", "H_LEV"];

/**
 * Yearly view of an hourly source (an SQL relation): for each series and scenario, the hours of the year are
 * summed (averaged for MEAN_METRICS); then one row per statistic over the scenarios (exp, std, min, max), with
 * scenario_aggregation = true and scenario_id = NULL. `columns`: the output columns, in order.
 */
export function yearSelect(source: string, columns: string[]): string {
  const mean = MEAN_METRICS.map(lit).join(", ");
  return `
    WITH per_scenario AS (
      SELECT metric_id, metric_location, breakdown_properties, date_trunc('year', view_date) AS view_date, scenario_id,
             CASE WHEN metric_id IN (${mean}) THEN avg(metric_value) ELSE sum(metric_value) END AS v
      FROM ${source}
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
}
