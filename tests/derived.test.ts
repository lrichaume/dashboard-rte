// Derived tables: check of the parameters, SQL written by the backend (run on small tables whose results are known),
// state actions, session file, and the registry that follows the state and the open folders.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { doubleAverageWarning, episodeCountWarning, scatteredDatesWarning, stackedSimusWarning, titlePeriodWarning } from "../src/backend/assistant/tools.ts";
import { derivedSql, readableSource, sqlText, type Schemas } from "../src/backend/derived.ts";
import { NodeApiConnection, openDatabase, sqlString, type Database } from "../src/backend/duckdb.ts";
import { SourceRegistry } from "../src/backend/sources.ts";
import { applyAction, parseAction } from "../src/shared/actions.ts";
import { defaultChart, DerivedError, derivedId, parseDerivedSpec, type DerivedSpec } from "../src/shared/derived.ts";
import { parseSessionFile, serializeSession } from "../src/shared/session.ts";
import { initialState } from "../src/shared/state.ts";

const A = "memory.simu_1__area";
const L = "memory.simu_1__link";
const OTHER = "memory.simu_2__area";
// two scenarios, hours 0 to 5; fails: scenario 1 at hours 1, 2 and 4; scenario 2 at hour 5
const AREA = `SELECT s AS scenario_id, m AS metric_id, 'fr' AS metric_location, TIMESTAMP '2026-01-01' + to_hours(h::INT) AS view_date,
  CASE WHEN m = 'LOAD' THEN 100.0 * s + h ELSE CASE WHEN (s = 1 AND h IN (1, 2, 4)) OR (s = 2 AND h = 5) THEN 1.0 ELSE 0.0 END END::DOUBLE AS metric_value
  FROM range(1, 3) a(s), range(0, 6) b(h), (VALUES ('LOAD'), ('LOLD')) c(m)`;
// scenario_id is a text here, as in some files
const LINK = `SELECT CAST(s AS VARCHAR) AS scenario_id, 'FLOW' AS metric_id, k AS metric_location, TIMESTAMP '2026-01-01' + to_hours(h::INT) AS view_date, (1000 * s + 10 * h)::DOUBLE AS metric_value
  FROM range(1, 3) a(s), range(0, 6) b(h), (VALUES ('x_fr'), ('fr_y')) c(k)`;

const FAILURE = [{ column: "metric_id", op: "==", value: "LOLD" }, { column: "metric_value", op: ">", value: 0 }];
const join = (extra: object = {}) =>
  parseDerivedSpec({ kind: "join", table: L, other: A, on: ["view_date", "scenario_id"], filter: FAILURE, column: "metric_value", aggregate: "max", as: "failure", ...extra });
const curve = (extra: object = {}) => parseDerivedSpec({ kind: "duration_curve", table: A, measure: "metric_value", filter: [{ column: "metric_id", op: "==", value: "LOAD" }], points: 12, ...extra });
const episodes = (extra: object = {}) =>
  parseDerivedSpec({ kind: "episodes", table: A, measure: "metric_value", op: ">", value: 0, date: "view_date", runs: ["scenario_id"], filter: [{ column: "metric_id", op: "==", value: "LOLD" }], ...extra });

describe("parameters", () => {
  it("fills in the defaults and drops unknown keys", () => {
    expect(join({ sql: "DROP TABLE x" })).toEqual({
      kind: "join", table: L, other: A, on: ["view_date", "scenario_id"], filter: FAILURE, column: "metric_value", aggregate: "max", as: "failure", keep: "matched",
    });
    expect(curve({ points: undefined })).toMatchObject({ points: 1000, series: [], averagePer: null });
  });
  it.each([
    ["no join column", () => join({ on: [] })],
    ["aggregate", () => join({ aggregate: "max(1); --" })],
    ["column name", () => join({ as: 'x" FROM y' })],
    ["filter operator", () => join({ filter: [{ column: "metric_id", op: "= 1 OR", value: 1 }] })],
    ["filter value", () => join({ filter: [{ column: "metric_id", op: "==", value: { a: 1 } }] })],
    ["empty list", () => join({ filter: [{ column: "metric_id", op: "in", value: [] }] })],
    ["points", () => curve({ points: 1 })],
    ["threshold", () => episodes({ value: "0 OR 1" })],
    ["kind", () => parseDerivedSpec({ kind: "sql", table: A })],
  ])("refuses a wrong %s", (_name, fn) => {
    expect(fn).toThrow(DerivedError);
  });
  it("makes safe and unique identifiers", () => {
    expect(derivedId("Échanges (défaillance)", new Set())).toBe("echanges_defaillance");
    expect(derivedId("Échanges (défaillance)", new Set(["echanges_defaillance"]))).toBe("echanges_defaillance_2");
    expect(derivedId("2026", new Set())).toBe("t_2026");
    expect(derivedId("→", new Set())).toBe("table");
  });
});

describe("SQL", () => {
  let conn: NodeApiConnection;
  let schemas: Schemas;
  beforeAll(async () => {
    conn = new NodeApiConnection(await (await DuckDBInstance.create(":memory:")).connect());
    const columns = new Map<string, { name: string; type: string }[]>();
    for (const [table, sql] of [[A, AREA], [L, LINK], [OTHER, AREA]] as const) {
      const view = table.slice("memory.".length);
      await conn.run(`CREATE TABLE ${view} AS ${sql}`);
      columns.set(table, (await conn.rows(`DESCRIBE ${view}`)).map((r) => ({ name: r.column_name as string, type: r.column_type as string })));
    }
    await conn.run(`CREATE VIEW all__area AS SELECT 'Simu 1' AS simu, * FROM simu_1__area UNION ALL BY NAME SELECT 'Simu 2' AS simu, * FROM simu_2__area WHERE view_date < TIMESTAMP '2026-01-01 03:00'`);
    columns.set("memory.all__area", [{ name: "simu", type: "VARCHAR" }, ...(columns.get(A) ?? [])]);
    schemas = { columns: (t) => columns.get(t) ?? [], view: (t) => t.slice("memory.".length), group: (t) => (t.startsWith("memory.all__") ? "all" : t.split("__")[0]) };
  });
  const rows = (spec: DerivedSpec, tail = "") => conn.rows(`SELECT * FROM (${derivedSql(spec, schemas).sql}) ${tail}`);

  it("join: same values as a direct query, by scenario, whatever the type of the key", async () => {
    const got = await rows(join(), "ORDER BY metric_location, scenario_id, view_date");
    const direct = await conn.rows(
      `SELECT l.*, 1.0::DOUBLE AS failure FROM simu_1__link l WHERE (l.scenario_id, l.view_date) IN (SELECT (CAST(scenario_id AS VARCHAR), view_date) FROM simu_1__area WHERE metric_id = 'LOLD' AND metric_value > 0) ORDER BY metric_location, scenario_id, view_date`,
    );
    expect(got).toHaveLength(8); // 4 failure hours of a scenario, 2 links
    expect(got).toEqual(direct);
  });
  it("join: keeps every row when asked, and never duplicates one", async () => {
    // without a filter, "area" has two rows per key (two metrics): still one row per row of "link"
    expect(await rows(join({ keep: "all", filter: [] }))).toHaveLength(24);
    const all = await rows(join({ keep: "all" }));
    expect(all).toHaveLength(24);
    expect(all.filter((r) => r.failure !== null)).toHaveLength(8);
  });
  it("join: on a combined table, the simu is always a key", () => {
    const { sql } = derivedSql(join({ table: "memory.all__area", other: "memory.all__area" }), schemas);
    expect(sql).toContain(`a."simu" = b.k0`);
  });
  it.each([
    ["two simulations", () => join({ other: OTHER })],
    ["a missing key", () => join({ on: ["nope"] })],
    ["a measure as key", () => join({ on: ["metric_value"] })],
    ["a sum of texts", () => join({ column: "metric_id", aggregate: "sum" })],
    ["the name of an existing column", () => join({ as: "Metric_ID" })],
    ["a text compared with a number", () => join({ filter: [{ column: "metric_value", op: ">", value: "0) OR (1=1" }] })],
    ["a wrong date", () => join({ filter: [{ column: "view_date", op: ">", value: "2026-01-01' OR '1'='1" }] })],
    ["a curve of a text", () => curve({ measure: "metric_id" })],
    ["a series that is a measure", () => curve({ series: ["metric_value"] })],
    ["episodes without a date", () => episodes({ date: "metric_id" })],
  ])("refuses %s", (_name, spec) => {
    expect(() => derivedSql(spec(), schemas)).toThrow(DerivedError);
  });
  it("quotes the texts of the filters", async () => {
    expect(sqlText("a'b\\c")).toBe("'a''b\\c'");
    expect(await rows(join({ filter: [{ column: "metric_id", op: "==", value: "LOLD' OR '1'='1" }] }))).toHaveLength(0);
  });

  it("duration curve: all the scenarios sorted together, from the largest to the smallest value", async () => {
    // 12 values, 12 points: every value once
    expect((await rows(curve())).map((r) => r.metric_value)).toEqual([205, 204, 203, 202, 201, 200, 105, 104, 103, 102, 101, 100]);
    const three = await rows(curve({ points: 10 }));
    expect(three).toHaveLength(10);
    expect(three.map((r) => r.percent)[0]).toBe(0);
    expect(three.at(-1)).toEqual({ percent: 100, metric_value: 100 });
  });
  it("duration curve: more points than values, and one value only", async () => {
    const got = await rows(curve({ points: 100 }));
    expect(got).toHaveLength(100);
    expect(new Set(got.map((r) => r.metric_value)).size).toBe(12);
    const one = await rows(curve({ filter: [{ column: "metric_id", op: "==", value: "LOAD" }, { column: "view_date", op: "==", value: "2026-01-01 02:00" }, { column: "scenario_id", op: "==", value: "1" }] }));
    expect(one).toHaveLength(12);
    expect(new Set(one.map((r) => r.metric_value))).toEqual(new Set([102]));
  });
  it("duration curve: the same points for each series, even with different numbers of values", async () => {
    const got = await rows(curve({ table: "memory.all__area" }));
    const of = (simu: string) => got.filter((r) => r.simu === simu).map((r) => r.percent);
    expect(of("Simu 1")).toHaveLength(12);
    expect(of("Simu 2")).toEqual(of("Simu 1"));
  });
  it("duration curve: average of the scenarios first", async () => {
    const got = await rows(curve({ averagePer: "view_date", points: 10 }));
    expect(got[0].metric_value).toBe(155);
    expect(got.at(-1)?.metric_value).toBe(150);
  });

  it("episodes: runs of consecutive hours, never across scenarios, averaged over all of them", async () => {
    expect(await rows(episodes())).toEqual([
      { duration: 1, episodes: 2, episodes_avg: 1 }, // hour 4 of scenario 1, hour 5 of scenario 2
      { duration: 2, episodes: 1, episodes_avg: 0.5 },
    ]);
    expect(await rows(episodes({ table: "memory.all__area" }))).toEqual([
      { simu: "Simu 1", duration: 1, episodes: 2, episodes_avg: 1 },
      { simu: "Simu 1", duration: 2, episodes: 1, episodes_avg: 0.5 },
      { simu: "Simu 2", duration: 2, episodes: 1, episodes_avg: 0.5 },
    ]);
  });

  it("what the LLM may read does not depend on a filter on a measure", () => {
    expect(readableSource(join(), schemas)).toBe(`"simu_1__link"`);
    const source = readableSource(curve({ series: ["scenario_id"], filter: FAILURE }), schemas);
    expect(source).toContain("LOLD");
    expect(source).not.toContain("metric_value");
  });
});

describe("state and session", () => {
  const ctx = { tables: new Set<string>(), newId: () => "x" };
  const apply = (state: ReturnType<typeof initialState>, raw: unknown) => {
    const r = applyAction(state, parseAction(raw), ctx);
    if (!r.ok) throw new Error(r.error);
    return r;
  };
  it("adds, renames without changing the identifier, and removes", () => {
    const added = apply(initialState(), { type: "add_derived", name: "Failures", spec: join() });
    expect(added.output).toEqual({ derivedId: "failures", table: "memory.derived__failures" });
    expect(() => apply(added.state, { type: "add_derived", name: "failures", spec: join() })).toThrow(/already named/);
    const renamed = apply(added.state, { type: "update_derived", id: "failures", name: "Other", spec: join({ keep: "all" }) });
    expect(renamed.state.derived).toMatchObject([{ id: "failures", name: "Other", spec: { keep: "all" } }]);
    expect(() => apply(added.state, { type: "update_derived", id: "failures", name: "Other", spec: curve() })).toThrow(/kind/);
    expect(apply(renamed.state, { type: "remove_derived", id: "failures" }).state.derived).toEqual([]);
  });
  it("goes through a session file, which is checked", () => {
    const { state } = apply(initialState(), { type: "add_derived", name: "Failures", spec: join() });
    const text = serializeSession({ name: "s", description: "", instructions: "", appVersion: "dev" }, [], state);
    expect(parseSessionFile(text, () => "x").state.derived).toEqual(state.derived);
    expect(() => parseSessionFile(text.replace('"id": "failures"', '"id": "x\\"; DROP"'), () => "x")).toThrow(/derived/);
    expect(() => parseSessionFile(text.replace('"matched"', '"some"'), () => "x")).toThrow(/keep/);
    expect(parseSessionFile(serializeSession({ name: "s", description: "", instructions: "", appVersion: "dev" }, [], initialState()), () => "x").state.derived).toEqual([]);
  });
});

describe("charts of simulations as bars", () => {
  it("warns when the simulations are stacked, not when they are side by side", () => {
    const bars = { plugin: "Y Bar", group_by: ["duration"], split_by: ["simu"] };
    expect(stackedSimusWarning(bars)).toMatch(/\["duration","simu"\]/);
    expect(stackedSimusWarning({ ...bars, group_by: ["duration", "simu"] })).toBeUndefined();
    expect(stackedSimusWarning({ ...bars, plugin: "Y Line" })).toBeUndefined();
    expect(stackedSimusWarning({ ...bars, split_by: ["technology"] })).toBeUndefined();
    const chart = defaultChart("E", episodes({ table: "memory.all__area" }));
    expect(chart).toMatchObject({ group_by: ["duration", "simu"], split_by: ["simu"], columns: ["episodes_avg"] });
    expect(stackedSimusWarning(chart ?? {})).toBeUndefined();
  });
});

describe("charts of a join", () => {
  it("warns when the title names a month and nothing limits the date", () => {
    const year = { view_date: { min: "2026-01-01 00:00:00", max: "2026-12-31 23:00:00" } };
    const chart = { title: "Consommation France - Janvier 2026", group_by: ["view_date"], filter: [["metric_id", "==", "LOAD"]] };
    expect(titlePeriodWarning(chart, year)).toMatch(/"Janvier", but no filter/);
    expect(titlePeriodWarning({ ...chart, filter: [["view_date", ">=", "2026-01-01"]] }, year)).toBeUndefined();
    expect(titlePeriodWarning({ ...chart, filter: [["m", "==", 1]], expressions: { m: 'month("view_date")' } }, year)).toBeUndefined();
    expect(titlePeriodWarning({ ...chart, title: "De janvier à décembre", group_by: ["m"], expressions: { m: "strftime(view_date, '%m-%b')" } }, year)).toBeUndefined();
    expect(titlePeriodWarning({ ...chart, title: "Prix au Maine" }, year)).toBeUndefined();
    expect(titlePeriodWarning(chart, { view_date: { min: "2026-01-01 00:00:00", max: "2026-01-07 23:00:00" } })).toBeUndefined();
  });
  it("warns when series are parts of the date on the axis, and when episodes are shown as a time", () => {
    const expressions = { month: 'month("view_date")', hour: 'hour("view_date")' };
    expect(scatteredDatesWarning(undefined, ["view_date"], { group_by: ["view_date"], split_by: ["month"], expressions })).toMatch(/never overlap/);
    expect(scatteredDatesWarning(undefined, ["view_date"], { group_by: ["hour"], split_by: ["month"], expressions })).toBeUndefined();
    expect(scatteredDatesWarning(undefined, ["view_date"], { group_by: ["view_date"], split_by: ["simu"], expressions })).toBeUndefined();
    expect(episodeCountWarning(episodes(), { columns: ["episodes_avg"], group_by: ["metric_location"] })).toMatch(/numbers of episodes/);
    expect(episodeCountWarning(episodes(), { columns: ["episodes_avg"], group_by: ["duration"] })).toBeUndefined();
  });
  it("warns about an average divided again by the number of scenarios, not about a change of unit", () => {
    const chart = (n: number, aggregate: string) => ({ columns: ["v"], aggregates: { v: aggregate }, expressions: { v: `(metric_value / ${n})` } });
    expect(doubleAverageWarning(chart(1220, "avg"), { scenario_id: 1220 })).toMatch(/averaged twice/);
    expect(doubleAverageWarning(chart(1220, "sum"), { scenario_id: 1220 })).toBeUndefined();
    expect(doubleAverageWarning(chart(1000, "avg"), { scenario_id: 1220 })).toBeUndefined();
  });
  it("warns when the date itself is the axis, not for a part of it or for a table with every row", () => {
    const dates = ["view_date"];
    expect(scatteredDatesWarning(join(), dates, { group_by: ["view_date"] })).toMatch(/group_by \["hour"\]/);
    expect(scatteredDatesWarning(join(), dates, { group_by: ["hour"], expressions: { hour: 'hour("view_date")' } })).toBeUndefined();
    expect(scatteredDatesWarning(join({ keep: "all" }), dates, { group_by: ["view_date"] })).toBeUndefined();
    expect(scatteredDatesWarning(undefined, dates, { group_by: ["view_date"], title: "Prix en Allemagne" })).toBeUndefined();
    expect(scatteredDatesWarning(undefined, dates, { group_by: ["view_date"], title: "Profil horaire moyen du prix" })).toMatch(/the title says a profile/);
  });
});

describe("registry", () => {
  let dir: string;
  let db: Database;
  let sources: SourceRegistry;
  beforeAll(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), "derived-test-"));
    const c = await (await DuckDBInstance.create(":memory:")).connect();
    for (const simu of ["Simu 1", "Simu 2"]) {
      mkdirSync(path.join(dir, simu));
      for (const [name, sql] of [["area", AREA], ["link", LINK]]) await c.run(`COPY (${sql}) TO ${sqlString(path.join(dir, simu, `${name}.parquet`))} (FORMAT parquet)`);
    }
    c.closeSync();
    db = await openDatabase({ allowedDirectories: [dir] });
    const connect = async () => new NodeApiConnection(await db.instance.connect());
    sources = new SourceRegistry(await connect(), dir, connect);
    await sources.openFolder("Simu 1");
  });
  afterAll(async () => {
    await sources.close();
    db.connection.close();
    db.instance.closeSync();
    rmSync(dir, { recursive: true, force: true });
  });
  const info = () => sources.get().derived;

  it("finds the join columns and warns about the scenarios", async () => {
    expect(await sources.suggestJoinKeys(L, A, parseDerivedSpec(join()).filter)).toEqual(["scenario_id", "view_date"]);
    expect(await sources.derivedWarnings(join())).toEqual([]);
    expect((await sources.derivedWarnings(join({ on: ["view_date"] }))).join()).toMatch(/"scenario_id" \(2 values\)/);
    expect((await sources.derivedWarnings(curve({ series: ["scenario_id"] }))).join()).toBe("");
    expect((await sources.derivedWarnings(curve({ filter: [] }))).join()).toMatch(/metric_id/);
    expect((await sources.derivedWarnings(curve({ filter: [{ column: "metric_id", op: "==", value: "nope" }] }))).join()).toMatch(/no row/);
  });
  it("names the table that covers more when the period is short, and the ones that have the values", async () => {
    const root = mkdtempSync(path.join(os.tmpdir(), "derived-period-"));
    const own = await openDatabase({ allowedDirectories: [root] });
    const connect = async () => new NodeApiConnection(await own.instance.connect());
    const reg = new SourceRegistry(await connect(), root, connect);
    try {
      const c = await (await DuckDBInstance.create(":memory:")).connect();
      mkdirSync(path.join(root, "S"));
      const hours = (n: number, place: string, step = 1) =>
        `SELECT 'LOLD' AS metric_id, '${place}' AS metric_location, TIMESTAMP '2026-01-01' + to_hours((h * ${step})::INT) AS view_date, h::DOUBLE AS metric_value FROM range(0, ${n}) r(h)`;
      const files = { link: hours(240, "x_fr"), week: hours(24, "fr"), year: hours(240, "fr"), daily: hours(10, "fr", 24), other: hours(240, "de") };
      for (const [name, sql] of Object.entries(files)) await c.run(`COPY (${sql}) TO ${sqlString(path.join(root, "S", `${name}.parquet`))} (FORMAT parquet)`);
      c.closeSync();
      await reg.openFolder("S");
      const at = (other: string, place = "fr") =>
        join({ table: "memory.s__link", other: `memory.s__${other}`, on: ["view_date"], filter: [{ column: "metric_id", op: "==", value: "LOLD" }, { column: "metric_location", op: "==", value: place }] });
      const [short] = await reg.derivedWarnings(at("week"));
      expect(short).toMatch(/only covers 2026-01-01 00:00:00 to 2026-01-01 23:00:00/);
      expect(short).toMatch(/rows in memory\.s__year \(/);
      expect(short).not.toMatch(/s__(daily|other)/); // another time step, no row for the filter
      expect(await reg.derivedWarnings(at("year"))).toEqual([]);
      // the assistant is refused the short table only when another one is better
      const better = async (spec: DerivedSpec) => (await reg.periodWarnings(spec)).map((w) => w.better);
      expect(await better(at("week"))).toEqual(["memory.s__year"]);
      expect(await better(at("daily"))).toEqual([undefined]);
      const week = at("week");
      expect(await better({ ...week, filter: [...week.filter, { column: "view_date", op: "<", value: "2026-01-02" }] })).toEqual([undefined]);
      // charts: the same, unless the filter stays inside the short period
      const fr = [{ column: "metric_location", values: ["fr"] }];
      const chart = async (dates: string[]) => (await reg.chartPeriodWarning("memory.s__week", ["metric_value"], fr, dates.map((value) => ({ column: "view_date", value }))))?.better;
      expect(await chart([])).toBe("memory.s__year");
      expect(await chart(["2026-01-01", "2026-01-31"])).toBe("memory.s__year");
      expect(await chart(["2026-01-01", "2026-01-02"])).toBeUndefined();
      // totals: the hourly table instead of the daily one, never the other way round
      expect(await reg.finerTable("memory.s__daily", ["metric_value"], fr)).toBe("memory.s__year");
      expect(await reg.finerTable("memory.s__year", ["metric_value"], fr)).toBeUndefined();
      const [empty] = await reg.derivedWarnings(at("other"));
      expect(empty).toMatch(/^no row.*s__year.*s__week/);
      const alone = curve({ table: "memory.s__week", filter: [{ column: "metric_location", op: "==", value: "fr" }] });
      expect((await reg.derivedWarnings(alone)).join()).toMatch(/s__week only covers.*s__year/);
    } finally {
      await reg.close();
      own.connection.close();
      own.instance.closeSync();
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("follows the state and the open folders", async () => {
    await expect(sources.checkDerived(join({ on: ["nope"] }))).rejects.toThrow(/does not exist/);
    await sources.checkDerived(join());
    const all = curve({ table: "memory.all__area" });
    sources.setDerived([{ id: "j", name: "J", spec: join() }, { id: "c", name: "C", spec: all }]);
    await Promise.all([sources.derivedReady("j"), sources.derivedReady("c")]);
    const count = async (id: string) => Number((await db.connection.rows(`SELECT count(*) AS n FROM derived__${id}`))[0].n);
    expect([await count("j"), await count("c")]).toEqual([8, 12]);
    // the LLM's reads: the scenarios of the source, not those with a failure; not the added column
    expect((await sources.distinctValues("memory.derived__j", "view_date", [], 10, 5000)).total).toBe(6);
    await expect(sources.distinctValues("memory.derived__j", "failure", [], 10, 5000)).rejects.toThrow();
    await expect(sources.checkDerived(curve({ table: "memory.derived__j" }))).rejects.toThrow(/another one/);

    const version = info()[1].version;
    await sources.openFolder("Simu 2");
    await sources.derivedReady("c");
    expect(info()[1].version).toBeGreaterThan(version);
    expect(await count("c")).toBe(24);

    await sources.closeFolder("Simu 1");
    await expect(sources.derivedReady("j")).rejects.toThrow(/not open/);
    expect(sources.tables().has("memory.derived__j")).toBe(false);
    await sources.openFolder("Simu 1");
    await sources.derivedReady("j");
    expect(await count("j")).toBe(8);

    sources.setDerived([]);
    expect(info()).toEqual([]);
    const left = () => db.connection.rows("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'derived%'");
    await vi.waitFor(async () => expect(await left()).toEqual([]));
  });
});
