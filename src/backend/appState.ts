// Holder of the application state (in memory; no persistence on disk yet). Every change goes through
// dispatch(), for the UI (/api) and, in J3, for the assistant's tools.
import { randomUUID } from "node:crypto";
import { applyAction, parseAction, type ActionOutput } from "../shared/actions.ts";
import { initialState, nextTabTitle, type AppState } from "../shared/state.ts";

const newId = () => randomUUID().slice(0, 8);

export class AppStateStore {
  private state: AppState;
  private readonly tables: () => ReadonlySet<string>;
  private readonly onChange: (state: AppState) => void;

  /** `tables`: Perspective tables that currently exist; `onChange`: called after every change. */
  constructor(tables: () => ReadonlySet<string>, onChange: (state: AppState) => void) {
    this.tables = tables;
    this.onChange = onChange;
    // the app starts with an empty tab: tables can be clicked right away
    const start = initialState();
    const first = applyAction(start, { type: "create_tab", title: nextTabTitle(start) }, { tables: new Set(), newId: newId });
    this.state = first.ok ? first.state : start;
  }

  get(): AppState {
    return this.state;
  }

  /** Checks and applies an untrusted action. Throws an Error with a readable message if it is refused. */
  dispatch(raw: unknown): ActionOutput {
    const action = parseAction(raw);
    const result = applyAction(this.state, action, { tables: this.tables(), newId });
    if (!result.ok) throw new Error(result.error);
    this.state = result.state;
    this.onChange(this.state);
    return result.output;
  }
}
