// Control channel between the UI and the backend (JSON over the API_PATH WebSocket).
// The Perspective protocol stays on WS_PATH; this channel carries everything else: data sources, and
// the application state and its actions.
import type { ActionOutput } from "./actions.ts";
import type { DerivedKind, DerivedSpec } from "./derived.ts";
import type { InstructionProfiles, InstructionsInfo } from "./instructions.ts";
import type { OpenSessionReport, SessionInfo } from "./session.ts";
import type { AppState } from "./state.ts";

/** One table exposed to Perspective. `table` is the name to give to `viewer.restore({table})`. */
export type TableInfo = { table: string; label: string; file: string };

/** An opened simulation folder (a direct subfolder of the data root): one table per data file. */
export type FolderInfo = { name: string; tables: TableInfo[] };

/** Same view type across the opened folders, with a `simu` column (folder name). */
export type CombinedInfo = { table: string; label: string; simus: string[] };

/**
 * A derived table (state.derived) as it is in DuckDB. "error": a source is not open, or its parameters do not fit the
 * open files. `version` changes when its content does (charts are then rebuilt).
 */
export type DerivedInfo = { id: string; table: string; name: string; kind: DerivedKind; status: "computing" | "ready" | "error"; error?: string; version: number };

/** A column of a table; "measure" columns hold values (never listed), "date" columns the time axis. */
export type TableColumn = { name: string; type: string; role: "measure" | "date" | "dimension" };

export type Sources = {
  /** Data root: only its subfolders can be opened (DuckDB cannot read anything else). */
  root: string;
  /** Subfolders of the root that contain at least one data file, opened or not. */
  available: string[];
  folders: FolderInfo[];
  combined: CombinedInfo[];
  derived: DerivedInfo[];
  /** Changes with the data root (new DuckDB instance): Perspective clients must reconnect. */
  epoch: number;
  /** The data root can be changed from the UI (Electron: folder dialog). */
  canChooseRoot: boolean;
};

/** LLM provider protocols: OpenAI-compatible server (chat completions) or Claude API. */
export type ProviderKind = "openai" | "claude";

/** LLM provider settings as shown to the UI: the API key itself is never sent back. */
export type ProviderInfo = {
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  /** Name of the preconfigured provider in use (local profiles file); absent for settings typed in the app. */
  profile?: string;
};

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

/** One line of the assistant panel. */
export type ChatEntry =
  /** `attachment`: name of the file attached to the message. */
  | { kind: "user"; text: string; attachment?: string }
  | { kind: "assistant"; text: string }
  /** A tool call made by the assistant: readable label, and the error sent back to the model if it failed. */
  | { kind: "action"; tool: string; label: string; ok: boolean; error?: string; warning?: string }
  /** The run stopped (provider error, cancelled). */
  | { kind: "error"; text: string }
  /** What the user did with the assistant's changes (validated, rejected): shown only, not sent to the model. */
  | { kind: "notice"; text: string }
  /** Tokens used by one run, added when it ends. */
  | { kind: "usage"; usage: TokenUsage };

/**
 * Tokens used with the LLM (one run, or the whole conversation), as reported by the server.
 * `cached`: part of `input` read from the server's prompt cache; `missing`: calls whose answer gave no counts.
 */
export type TokenUsage = { calls: number; input: number; output: number; cached: number; missing: number };

/** Conversation with the assistant (one, kept in the backend's memory); `usage`: total since the conversation started. */
export type AssistantInfo = {
  entries: ChatEntry[];
  busy: boolean;
  usage: TokenUsage;
  /** File attached to the next message (null: none). */
  attachment: AttachmentInfo | null;
  /** The run is waiting for the user: continue or stop (null: not waiting). See AssistantPause. */
  paused: AssistantPause | null;
};

/**
 * A long run pauses every so many rounds with the model (or tool calls) and asks the user whether to go on,
 * instead of stopping. Counts since the run started: rounds, tool calls, tokens.
 */
export type AssistantPause = { rounds: number; actions: number; tokens: number };

/**
 * A file attached for the next message. "html": an outline of the report is sent (structure only, no values);
 * "text": the text as is. `tokens`: rough estimate of what the model receives, without / with the paragraphs.
 */
export type AttachmentInfo = { name: string; kind: "html" | "text"; charts: number; tables: number; tokens: number; tokensWithParagraphs: number };

/** What changed since the assistant's preview started (tab and block identifiers; removed ones are counted). */
export type PreviewInfo = {
  addedTabs: string[];
  changedTabs: string[];
  removedTabs: number;
  addedBlocks: string[];
  changedBlocks: string[];
  removedBlocks: number;
  /** Derived tables added, changed or removed. */
  derivedTables: number;
};

/** Undo / redo: what the next undo (redo) would undo (redo), absent if nothing; the assistant's preview, if any. */
/** Preferences of the interface, kept by the backend (see backend/uiPrefs.ts). */
export type UiPrefs = { chatWidth?: number; chatCollapsed?: boolean };

export type HistoryInfo = { undo?: string; redo?: string; preview: PreviewInfo | null };

/** Methods: name -> params and result. */
export type ApiMethods = {
  getSources: { params: Record<string, never>; result: Sources };
  openFolder: { params: { name: string }; result: FolderInfo };
  closeFolder: { params: { name: string }; result: null };
  /** Asks the user for a new data root (native dialog, the path never comes from the UI); false = cancelled. */
  chooseDataRoot: { params: Record<string, never>; result: boolean };
  /** Columns of a table (forms of the derived tables). */
  getTableColumns: { params: { table: string }; result: TableColumn[] };
  /** Values of a dimension column under the given conditions (first ones only), for the forms. */
  getColumnValues: { params: { table: string; column: string; where: unknown }; result: string[] };
  /**
   * Columns a join needs as keys: common columns that take several values in `other` under `filter`. Null: not known
   * (too long to compute).
   */
  suggestJoinKeys: { params: { table: string; other: string; filter: unknown }; result: string[] | null };
  /** What the user should know about the parameters of a derived table (e.g. scenarios mixed); nothing is changed. */
  derivedWarnings: { params: { spec: DerivedSpec }; result: string[] };
  getState: { params: Record<string, never>; result: AppState };
  getHistory: { params: Record<string, never>; result: HistoryInfo };
  /** Undoes the last change (refused while the assistant works). */
  undo: { params: Record<string, never>; result: null };
  redo: { params: Record<string, never>; result: null };
  /** Keeps the assistant's changes: the preview ends. */
  validatePreview: { params: Record<string, never>; result: null };
  /** Back to the dashboard before the assistant's changes, in one undo step (undo brings them back and reopens the preview). */
  rejectPreview: { params: Record<string, never>; result: null };
  /**
   * `action`: an Action (actions.ts), checked by the backend. `group` (viewer changes): changes with the same group
   * make one undo step (one visit of a viewer's configuration panel).
   */
  dispatch: { params: { action: unknown; group?: string }; result: ActionOutput };
  /** Null until the user has set a provider. */
  getProvider: { params: Record<string, never>; result: ProviderInfo | null };
  setProvider: { params: ProviderInput; result: ProviderInfo };
  /** Names of the preconfigured providers (empty without a local profiles file). */
  getProviderProfiles: { params: Record<string, never>; result: string[] };
  /** Switches to a preconfigured provider; its key stays in the backend. */
  useProviderProfile: { params: { name: string }; result: ProviderInfo };
  /** Checks the URL and the key (lists the server's models); rejects with a readable error. */
  testProvider: { params: Record<string, never>; result: ProviderCheck };
  getAssistant: { params: Record<string, never>; result: AssistantInfo };
  /** Starts a run on a user message (refused while another runs); progress comes as "assistant" events. */
  assistantSend: { params: { text: string; paragraphs?: boolean }; result: null };
  /**
   * Attaches a file to the next message (replaces the current one). `content`: the file's text, read by the backend
   * here and never sent as is (see backend/assistant/attachment.ts). `paragraphs` (send): include the HTML report's
   * paragraphs, numbers masked.
   */
  assistantAttach: { params: { name: string; content: string }; result: AttachmentInfo };
  assistantDetach: { params: Record<string, never>; result: null };
  /** Exactly what the model will receive for the attached file. */
  assistantAttachmentText: { params: { paragraphs: boolean }; result: string };
  /** Cancels the current run (the LLM request is aborted; the actions already applied stay). */
  assistantStop: { params: Record<string, never>; result: null };
  /** Lets a paused run go on (see AssistantPause); refused if the run is not paused. */
  assistantContinue: { params: Record<string, never>; result: null };
  /** Starts a new conversation (cancels the current run). */
  assistantReset: { params: Record<string, never>; result: null };
  getSession: { params: Record<string, never>; result: SessionInfo };
  /**
   * Saves the dashboard, its description and its opened folders (native dialog unless the session already has a
   * file and `saveAs` is false). The session name is the file name. saved: false = cancelled.
   */
  saveSession: { params: { saveAs: boolean }; result: { saved: boolean; outsideRoot: boolean } };
  /** Description of the current session (an unsaved change until the session is saved). */
  setSessionDescription: { params: { description: string }; result: null };
  /** Instructions for the assistant in the current session (an unsaved change until the session is saved). */
  setSessionInstructions: { params: { instructions: string }; result: null };
  /** Instruction profiles of this computer, and the built-in default profile. */
  getInstructions: { params: Record<string, never>; result: InstructionsInfo };
  /** Replaces all the profiles and the active one (checked entirely; nothing changes if refused). */
  setInstructions: { params: InstructionProfiles; result: InstructionsInfo };
  /** Opens a session file (native dialog; asks first if there are unsaved changes); null = cancelled. */
  openSession: { params: Record<string, never>; result: OpenSessionReport | null };
  /** Empty dashboard (asks first if there are unsaved changes); false = cancelled. */
  newSession: { params: Record<string, never>; result: boolean };
  /** Catalog of the viewer plugins (shared/plugins.ts), read by the UI from the plugins; sent once per connection. */
  setPluginCatalog: { params: { catalog: unknown }; result: null };
  getUiPrefs: { params: Record<string, never>; result: UiPrefs };
  /** Changes the given preferences only. */
  setUiPrefs: { params: UiPrefs; result: null };
};
export type ApiMethod = keyof ApiMethods;

export type ApiRequest = { [M in ApiMethod]: { id: number; method: M; params: ApiMethods[M]["params"] } }[ApiMethod];
export type ApiResponse = { id: number; result: unknown } | { id: number; error: string };
/** Pushed by the backend to every connected UI. */
export type ApiEvent =
  | { event: "sources"; data: Sources }
  | { event: "state"; data: AppState }
  | { event: "history"; data: HistoryInfo }
  | { event: "assistant"; data: AssistantInfo }
  | { event: "session"; data: SessionInfo }
  | { event: "instructions"; data: InstructionsInfo };
export type ApiMessage = ApiResponse | ApiEvent;
