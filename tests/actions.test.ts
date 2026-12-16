// Typed actions: checks of untrusted input (parseAction) and the pure state changes (applyAction).
import { describe, expect, it } from "vitest";
import { applyAction, parseAction, type Action, type ActionContext } from "../src/shared/actions.ts";
import { initialState, type AppState } from "../src/shared/state.ts";

function context(tables: string[] = ["memory.simu_1__view_hour_area"]): ActionContext {
  let n = 0;
  return { tables: new Set(tables), newId: () => `id${++n}` };
}

/** Applies actions in order; fails the test on the first refused one. */
function run(ctx: ActionContext, ...actions: Action[]): AppState {
  let state = initialState();
  for (const action of actions) {
    const result = applyAction(state, action, ctx);
    if (!result.ok) throw new Error(result.error);
    state = result.state;
  }
  return state;
}

describe("parseAction", () => {
  it("accepts a valid action and trims the title", () => {
    expect(parseAction({ type: "create_tab", title: "  France  " })).toEqual({ type: "create_tab", title: "France" });
  });

  it("refuses what is not an action", () => {
    expect(() => parseAction(null)).toThrow("an action must be an object");
    expect(() => parseAction({ type: "drop_table" })).toThrow('unknown action type "drop_table"');
  });

  it("refuses empty or too long fields", () => {
    expect(() => parseAction({ type: "create_tab", title: "   " })).toThrow('"title"');
    expect(() => parseAction({ type: "create_tab", title: "x".repeat(101) })).toThrow('"title"');
  });

  it("refuses two placements at once", () => {
    expect(() => parseAction({ type: "add_text", tabId: "t", text: "", before: "r1", after: "r2" })).toThrow("at most one");
  });

  it("drops the table and settings keys of a viewer config", () => {
    const action = parseAction({ type: "add_chart", tabId: "t", table: "x", config: { plugin: "Datagrid", table: "y", settings: true } });
    expect(action).toMatchObject({ config: { plugin: "Datagrid" } });
    expect((action as { config: Record<string, unknown> }).config).not.toHaveProperty("settings");
    expect((action as { config: Record<string, unknown> }).config).not.toHaveProperty("table");
  });

  it("checks layout bounds", () => {
    expect(() => parseAction({ type: "resize_row", rowId: "r", height: 10 })).toThrow('"height"');
    expect(() => parseAction({ type: "resize_row", rowId: "r" })).toThrow("at least one");
  });
});

describe("applyAction", () => {
  it("creates a tab with a chart on its own row", () => {
    const ctx = context();
    const state = run(ctx, { type: "create_tab", title: "France" });
    const tabId = state.tabs[0].id;
    const result = applyAction(state, { type: "add_chart", tabId, table: "memory.simu_1__view_hour_area" }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.tabs[0].rows).toHaveLength(1);
    expect(result.state.tabs[0].rows[0].blocks[0]).toMatchObject({ kind: "chart", table: "memory.simu_1__view_hour_area" });
    expect(result.output.blockId).toBeDefined();
  });

  it("refuses a table that is not open, without changing the state", () => {
    const ctx = context([]);
    const state = run(ctx, { type: "create_tab", title: "France" });
    const result = applyAction(state, { type: "add_chart", tabId: state.tabs[0].id, table: "memory.nope" }, ctx);
    expect(result).toEqual({ ok: false, error: 'table "memory.nope" does not exist (is its folder open?)' });
  });

  it("does not modify the state it is given", () => {
    const ctx = context();
    const state = run(ctx, { type: "create_tab", title: "France" });
    const before = JSON.stringify(state);
    applyAction(state, { type: "rename_tab", tabId: state.tabs[0].id, title: "Belgique" }, ctx);
    expect(JSON.stringify(state)).toBe(before);
  });

  it("puts a block beside another one, then refuses a third", () => {
    const ctx = context();
    const tabId = "id1"; // first identifier given by ctx.newId
    let state = run(ctx, { type: "create_tab", title: "T" }, { type: "add_text", tabId, text: "a" });
    const first = state.tabs[0].rows[0].blocks[0].id;
    let result = applyAction(state, { type: "add_text", tabId, text: "b", beside: first }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    state = result.state;
    expect(state.tabs[0].rows).toHaveLength(1);
    expect(state.tabs[0].rows[0].blocks).toHaveLength(2);
    result = applyAction(state, { type: "add_text", tabId, text: "c", beside: first }, ctx);
    expect(result.ok).toBe(false);
  });

  it("reuses an empty tab with a default title for the assistant", () => {
    const ctx = context();
    const state = run(ctx, { type: "create_tab", title: "Tab 1" }, { type: "create_tab", title: "France", reuseEmpty: true });
    expect(state.tabs.map((t) => t.title)).toEqual(["France"]);
  });
});
