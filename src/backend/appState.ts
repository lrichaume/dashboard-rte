// Holder of the application state (in memory; saved to a file by session.ts). Every change goes through
// dispatch(), for the UI (/api) and, in J3, for the assistant's tools.
import { randomUUID } from "node:crypto";
import { applyAction, parseAction, type ActionOutput } from "../shared/actions.ts";
import { initialState, type AppState } from "../shared/state.ts";

const newId = () => randomUUID().slice(0, 8);

export class AppStateStore {
  private state: AppState;
  private readonly tables: () => ReadonlySet<string>;
  private readonly onChange: (state: AppState) => void;

  /** `tables`: Perspective tables that currently exist; `onChange`: called after every change. */
  constructor(tables: () => ReadonlySet<string>, onChange: (state: AppState) => void) {
    this.tables = tables;
    this.onChange = onChange;
    // no tab at startup: a click on a table creates one (and the assistant creates its own)
    this.state = initialState();
  }

  get(): AppState {
    return this.state;
  }

  /** Replaces the whole state (session opened, new session): already checked by the caller. */
  replace(state: AppState) {
    this.state = state;
    this.onChange(this.state);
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
