// Series colours of a chart: palettes rebuilt from the view's column paths, the set_series_colors action, sessions.
import { describe, expect, it } from "vitest";
import { applyAction, parseAction, type Action, type ActionContext } from "../src/shared/actions.ts";
import { runTool, WRITE_TOOLS, type ToolHost } from "../src/backend/assistant/tools.ts";
import { paletteText, parseColorMap, seriesPalettes } from "../src/shared/seriesColors.ts";
import { parseSessionFile, serializeSession } from "../src/shared/session.ts";
import { initialState, type AppState, type ChartBlock } from "../src/shared/state.ts";

const DEFAULTS = ["#111111", "#222222", "#333333"];

describe("seriesPalettes", () => {
  it("gives each series its colour by value, in the order of the view's columns", () => {
    const paths = [
      ["battery", "gas", "nuclear"],
      ["metric_value", "metric_value", "metric_value"],
    ];
    expect(seriesPalettes(paths, 1, { nuclear: "#f8ca4d", gas: "#f56635" }, DEFAULTS)).toEqual({
      metric_value: "linear-gradient(to right, #111111, #f56635, #f8ca4d)",
    });
  });
  it("matches values ignoring case and spaces, keeps the default colour of the rank otherwise", () => {
    const paths = [["Simu 1", "Simu 2", "x", "y"], ["v", "v", "v", "v"]];
    expect(seriesPalettes(paths, 1, { " simu 2 ": "#00ff00" }, DEFAULTS).v).toBe("linear-gradient(to right, #111111, #00ff00, #333333, #111111)");
  });
  it("builds one palette per shown column, from split keys of several levels", () => {
    const paths = [
      ["fr", "fr", "de", "de"],
      ["gas", "gas", "gas", "gas"],
      ["a", "b", "a", "b"],
    ];
    expect(seriesPalettes(paths, 2, { "fr|gas": "#ff0000" }, DEFAULTS)).toEqual({
      a: "linear-gradient(to right, #ff0000, #222222)",
      b: "linear-gradient(to right, #ff0000, #222222)",
    });
  });
  it("with several levels, falls back on a value's own colour, from the last level to the first", () => {
    const paths = [
      ["de", "de", "fr", "fr", "fr"],
      ["gas", "solar", "gas", "nuclear", "wind"],
      ["v", "v", "v", "v", "v"],
    ];
    expect(seriesPalettes(paths, 2, { gas: "#f56635", "fr|nuclear": "#f8ca4d", fr: "#0000ff" }, DEFAULTS).v).toBe(
      "linear-gradient(to right, #f56635, #222222, #f56635, #f8ca4d, #0000ff)",
    );
  });
  it("does nothing without split_by, and skips hidden columns", () => {
    expect(seriesPalettes([["metric_value"]], 0, { x: "#000000" }, DEFAULTS)).toEqual({});
    expect(seriesPalettes([["", "nuclear"], ["__ROW_PATH__", "v"]], 1, { nuclear: "#f8ca4d" }, DEFAULTS)).toEqual({ v: paletteText(["#f8ca4d"]) });
  });
  it("writes a single colour twice (a palette needs two stops)", () => {
    expect(paletteText(["#abcdef"])).toBe("linear-gradient(to right, #abcdef, #abcdef)");
  });
});

describe("parseColorMap", () => {
  it("normalizes colours and refuses anything else", () => {
    expect(parseColorMap({ gas: "rgb(245, 102, 53)" })).toEqual({ gas: "#f56635" });
    expect(() => parseColorMap({ gas: "orange" })).toThrow(/gas/);
    expect(() => parseColorMap(["#000"])).toThrow();
  });
});

describe("set_series_colors", () => {
  let n = 0;
  const ctx: ActionContext = { tables: new Set(["memory.t"]), newId: () => `id${++n}` };
  const withChart = (): { state: AppState; blockId: string } => {
    let state = initialState();
    let r = applyAction(state, { type: "create_tab", title: "T" }, ctx);
    if (!r.ok) throw new Error(r.error);
    state = r.state;
    r = applyAction(state, { type: "add_chart", tabId: state.tabs[0].id, table: "memory.t", config: {} }, ctx);
    if (!r.ok) throw new Error(r.error);
    return { state: r.state, blockId: r.output.blockId! };
  };
  const chart = (s: AppState) => s.tabs[0].rows[0].blocks[0] as ChartBlock;

  it("sets the colours (enabled), turns them off and on, removes them, without a new revision", () => {
    const { state, blockId } = withChart();
    const set = applyAction(state, parseAction({ type: "set_series_colors", blockId, colors: { gas: "#F56635" } }), ctx);
    if (!set.ok) throw new Error(set.error);
    expect(chart(set.state).seriesColors).toEqual({ colors: { gas: "#f56635" }, enabled: true });
    expect(chart(set.state).revision).toBe(chart(state).revision);
    const off = applyAction(set.state, parseAction({ type: "set_series_colors", blockId, enabled: false }), ctx);
    if (!off.ok) throw new Error(off.error);
    expect(chart(off.state).seriesColors).toEqual({ colors: { gas: "#f56635" }, enabled: false });
    const removed = applyAction(off.state, parseAction({ type: "set_series_colors", blockId, colors: null }), ctx);
    if (!removed.ok) throw new Error(removed.error);
    expect(chart(removed.state).seriesColors).toBeUndefined();
  });
  it("refuses an empty change or a bad colour", () => {
    expect(() => parseAction({ type: "set_series_colors", blockId: "b" })).toThrow(/needs/);
    expect(() => parseAction({ type: "set_series_colors", blockId: "b", colors: { x: "url(a)" } })).toThrow(/colour/);
  });
  it("is kept in session files, and checked when read", () => {
    const { state, blockId } = withChart();
    const set = applyAction(state, { type: "set_series_colors", blockId, colors: { gas: "#f56635" }, enabled: false }, ctx);
    if (!set.ok) throw new Error(set.error);
    const text = serializeSession({ name: "S", description: "", instructions: "", appVersion: "t" }, [], set.state);
    expect(chart(parseSessionFile(text, ctx.newId).state).seriesColors).toEqual({ colors: { gas: "#f56635" }, enabled: false });
    const bad = text.replace('"#f56635"', '"javascript:x"');
    expect(() => parseSessionFile(bad, ctx.newId)).toThrow(/colour/);
  });
});

describe("series_colors of update_chart", () => {
  let n = 0;
  const ctx: ActionContext = { tables: new Set(["memory.t"]), newId: () => `c${++n}` };
  const setup = () => {
    let state = initialState();
    const host = {
      sources: () => ({ root: "C:/root" }),
      state: () => state,
      dispatch: (action: Action) => {
        const r = applyAction(state, action, ctx);
        if (!r.ok) throw new Error(r.error);
        state = r.state;
        return r.output;
      },
      instructions: () => ({ profile: { name: "P", text: "", colors: [{ label: "Nucleaire", color: "#f8ca4d" }, { label: "Belgique (be)", color: "#b8d5e3" }] }, session: "" }),
    } as unknown as ToolHost;
    host.dispatch({ type: "create_tab", title: "T" });
    const { blockId } = host.dispatch({ type: "add_chart", tabId: state.tabs[0].id, table: "memory.t", config: { split_by: ["tech"] } });
    return { host, blockId: blockId!, chart: () => state.tabs[0].rows[0].blocks[0] as ChartBlock };
  };

  it("takes the colour of the label named for each value, and keeps the label", async () => {
    const { host, blockId, chart } = setup();
    const out = await runTool(WRITE_TOOLS, "update_chart", { block_id: blockId, series_colors: { nuclear: " nucleaire ", be_node: "Belgique (be)", x: "#123456" } }, host);
    expect(out.ok).toBe(true);
    expect(chart().seriesColors).toEqual({
      colors: { nuclear: "#f8ca4d", be_node: "#b8d5e3", x: "#123456" },
      labels: { nuclear: "Nucleaire", be_node: "Belgique (be)" },
      enabled: true,
    });
    // turned off and on: the labels stay
    await runTool(WRITE_TOOLS, "update_chart", { block_id: blockId, use_series_colors: false }, host);
    expect(chart().seriesColors?.labels).toEqual({ nuclear: "Nucleaire", be_node: "Belgique (be)" });
  });
  it("refuses a label that is not in the colour codes, and changes nothing", async () => {
    const { host, blockId, chart } = setup();
    const out = await runTool(WRITE_TOOLS, "update_chart", { block_id: blockId, series_colors: { al_node: "Albanie" } }, host);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toMatch(/"Albanie" \(for "al_node"\) is not a label/);
    expect(chart().seriesColors).toBeUndefined();
  });
});
