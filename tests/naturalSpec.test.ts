// What models naturally write in a chart (an expression where a name is expected, an aggregate in a computed column).
import { describe, expect, it } from "vitest";
import { completeFilters, naturalSpec } from "../src/backend/assistant/naturalSpec.ts";

const known = { columns: ["view_date", "metric_id", "metric_value"], measures: ["metric_value"], computed: [] as string[] };

describe("chart settings as models write them", () => {
  it("names an expression used as an axis, the same everywhere", () => {
    const { spec, added } = naturalSpec({ columns: ["metric_value"], group_by: ['hour("view_date")'], sort: [{ column: 'hour("view_date")', direction: "asc" }], aggregates: { metric_value: "avg" } }, known);
    expect(added).toEqual({ hour: 'hour("view_date")' });
    expect(spec).toMatchObject({ group_by: ["hour"], sort: [{ column: "hour", direction: "asc" }], aggregates: { metric_value: "avg" } });
  });
  it("uses a computed column the chart already defines, and leaves its names alone", () => {
    const given = { columns: ["metric_value"], group_by: ["hour"], expressions: { hour: 'hour("view_date")' } };
    expect(naturalSpec(given, known)).toEqual({ spec: given, added: {} });
    expect(naturalSpec({ group_by: ["hour"] }, { ...known, computed: ["hour"] }).added).toEqual({});
  });
  it("makes one column of the same expression written in two ways", () => {
    const { spec, added } = naturalSpec({ split_by: ['month("view_date")'], filter: [{ column: "month(view_date)", op: "in", value: [1, 7] }] }, known);
    expect(added).toEqual({ month: 'month("view_date")' });
    expect(spec).toMatchObject({ split_by: ["month"], filter: [{ column: "month", op: "in", value: [1, 7] }] });
    expect(naturalSpec({ group_by: ["hour(view_date)"], expressions: { h: 'hour("view_date")' } }, known).spec.group_by).toEqual(["h"]);
  });
  it("takes the aggregate out of a computed column", () => {
    const { spec } = naturalSpec({ columns: ["P5", "Med"], expressions: { P5: 'p5("metric_value")', Med: "quantile_cont(metric_value, 0.5)", GWh: '"metric_value" / 1000' } }, known);
    expect(spec).toMatchObject({ expressions: { P5: '"metric_value"', Med: '"metric_value"', GWh: '"metric_value" / 1000' }, aggregates: { P5: "p5", Med: "median" } });
  });
  it("makes one column per quantile shown by its name, only when the measure is certain", () => {
    const { spec, added } = naturalSpec({ columns: ["p5", "median", "avg(metric_value)"], aggregates: { p5: "p5" } }, known);
    expect(added).toEqual({ p5: '"metric_value"', median: '"metric_value"', avg: '"metric_value"' });
    expect(spec).toMatchObject({ columns: ["p5", "median", "avg"], aggregates: { p5: "p5", median: "median", avg: "avg" } });
    expect(naturalSpec({ columns: ["p5"] }, { ...known, measures: ["a", "b"] })).toEqual({ spec: { columns: ["p5"] }, added: {} });
  });
  it("takes usual names of the median and mean, and a new column that only has a quantile", () => {
    const { spec, added } = naturalSpec({ columns: ["LOAD_p5", "Mid"], aggregates: { LOAD_p5: "p5", Mid: "p50" } }, known);
    expect(added).toEqual({ LOAD_p5: '"metric_value"', Mid: '"metric_value"' });
    expect(spec.aggregates).toEqual({ LOAD_p5: "p5", Mid: "median" });
  });
  it("leaves an unknown name to the checks", () => {
    expect(naturalSpec({ columns: ["LOAD"], group_by: ["day"] }, known).added).toEqual({});
  });
});

describe("filters completed by the application", () => {
  const schema = { view_date: "datetime", scenario_id: "float", metric_value: "float", code: "string" };
  it("leaves out the rows that match no case of a computed axis", () => {
    const chart = (e: string, filter: unknown[] = []) => ({ group_by: ["hour"], split_by: ["m"], expressions: { m: e }, filter });
    const cases = "CASE WHEN month(view_date) = 1 THEN 'Jan' ELSE NULL END";
    expect(completeFilters(chart(cases), schema)?.filter).toEqual([["m", "is not null"]]);
    expect(completeFilters(chart(cases, [["m", "==", "Jan"]]), schema)).toBeUndefined();
    expect(completeFilters(chart("CASE WHEN month(view_date) = 1 THEN 'Jan' ELSE 'Other' END"), schema)).toBeUndefined();
  });
  it("turns a list of numbers into a computed condition", () => {
    const { filter, added } = completeFilters({ expressions: { month: "month(view_date)" }, filter: [["month", "in", [1, 7]], ["scenario_id", "not in", [3]], ["code", "in", ["a"]]] }, schema) ?? {};
    expect(added).toEqual({ "month in 1 7": "(month(view_date)) IN (1, 7)", "scenario_id not in 3": '("scenario_id") NOT IN (3)' });
    expect(filter).toEqual([["month in 1 7", "==", true], ["scenario_id not in 3", "==", true], ["code", "in", ["a"]]]);
  });
});
