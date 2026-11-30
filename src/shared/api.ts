// Control channel between the UI and the backend (JSON over the API_PATH WebSocket).
// The Perspective protocol stays on WS_PATH; this channel carries everything else: data sources, and
// the application state and its actions.
import type { ActionOutput } from "./actions.ts";
import type { AppState } from "./state.ts";

/** One table exposed to Perspective. `table` is the name to give to `viewer.restore({table})`. */
export type TableInfo = { table: string; label: string; file: string };

/** An opened simulation folder (a direct subfolder of the data root): one table per data file. */
export type FolderInfo = { name: string; tables: TableInfo[] };

/** Same view type across the opened folders, with a `simu` column (folder name). */
export type CombinedInfo = { table: string; label: string; simus: string[] };

export type Sources = {
  /** Data root: only its subfolders can be opened (DuckDB cannot read anything else). */
  root: string;
  /** Subfolders of the root that contain at least one data file, opened or not. */
  available: string[];
  folders: FolderInfo[];
  combined: CombinedInfo[];
  /** Changes with the data root (new DuckDB instance): Perspective clients must reconnect. */
  epoch: number;
  /** The data root can be changed from the UI (Electron: folder dialog). */
  canChooseRoot: boolean;
};

/** LLM provider protocols (the Claude API will come later). */
export type ProviderKind = "openai";

/** LLM provider settings as shown to the UI: the API key itself is never sent back. */
export type ProviderInfo = { kind: ProviderKind; baseUrl: string; model: string; hasKey: boolean };

/**
 * New LLM provider settings, kept in the backend's memory only. `apiKey` omitted: the current key is
 * kept if the URL does not change (a key is never sent to another URL than the one it was entered for).
 */
export type ProviderInput = { kind: ProviderKind; baseUrl: string; model: string; apiKey?: string };

export type ProviderCheck = {
  /** Models listed by the server (empty if it cannot list them). */
  models: string[];
  /** The configured model is in that list (undefined if the server cannot list its models). */
  modelFound: boolean | undefined;
};

/** Methods: name -> params and result. */
export type ApiMethods = {
  getSources: { params: Record<string, never>; result: Sources };
  openFolder: { params: { name: string }; result: FolderInfo };
  closeFolder: { params: { name: string }; result: null };
  /** Asks the user for a new data root (native dialog, the path never comes from the UI); false = cancelled. */
  chooseDataRoot: { params: Record<string, never>; result: boolean };
  getState: { params: Record<string, never>; result: AppState };
  /** `action`: an Action (actions.ts), checked by the backend. */
  dispatch: { params: { action: unknown }; result: ActionOutput };
  /** Null until the user has set a provider. */
  getProvider: { params: Record<string, never>; result: ProviderInfo | null };
  setProvider: { params: ProviderInput; result: ProviderInfo };
  /** Checks the URL and the key (lists the server's models); rejects with a readable error. */
  testProvider: { params: Record<string, never>; result: ProviderCheck };
};
export type ApiMethod = keyof ApiMethods;

export type ApiRequest = { [M in ApiMethod]: { id: number; method: M; params: ApiMethods[M]["params"] } }[ApiMethod];
export type ApiResponse = { id: number; result: unknown } | { id: number; error: string };
/** Pushed by the backend to every connected UI. */
export type ApiEvent = { event: "sources"; data: Sources } | { event: "state"; data: AppState };
export type ApiMessage = ApiResponse | ApiEvent;
