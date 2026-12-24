// Control channel (API_PATH): JSON requests from the UI, responses, and events pushed to every UI.
// Parameters come from the network: each method checks them before use.
import type { WebSocket } from "ws";
import type { ApiEvent, ApiMethod, ApiMethods, ApiResponse, ProviderInput, Sources } from "../shared/api.ts";
import type { PluginCatalog } from "../shared/plugins.ts";
import { parseAction, type Action, type ActionOutput } from "../shared/actions.ts";
import { parseDerivedSpec } from "../shared/derived.ts";
import { AppStateStore, type ChangeSource } from "./appState.ts";
import { parseCatalog } from "./assistant/catalog.ts";
import type { ChartContext } from "./assistant/chartSpec.ts";
import { ToolError } from "./assistant/errors.ts";
import { Assistant } from "./assistant/loop.ts";
import { ALL_TOOLS, type ToolHost } from "./assistant/tools.ts";
import type { HybridHandler } from "./hybridHandler.ts";
import { ProviderStore, type ProviderProfiles } from "./llm/settings.ts";
import type { FetchFn } from "./llm/types.ts";
import { SessionManager, type SessionDialogs } from "./session.ts";
import { isDateType, isMeasureType, type SourceRegistry } from "./sources.ts";
import { InstructionsStore } from "./instructions.ts";
import { UiPrefsStore } from "./uiPrefs.ts";

/** What the control channel needs from the backend. The source registry changes with the data root. */
export type ApiBackend = {
  sources: () => SourceRegistry;
  epoch: () => number;
  /** Undefined when the data root cannot be changed (dev in a browser); resolves to false if cancelled. */
  chooseDataRoot: (() => Promise<boolean>) | undefined;
  /** `fetch` for the LLM requests (Electron: net.fetch, which uses the system proxy). */
  llmFetch: FetchFn;
  /** LLM provider at startup (development: environment variables); none otherwise. */
  initialProvider?: ProviderInput;
  /** Preconfigured providers (local profiles file, demo aid); none otherwise. */
  providerProfiles?: ProviderProfiles;
  /** Virtual server handler of the current data root (chart checks: schema, features, dry run). */
  handler: () => HybridHandler;
  /** New data root, without dialog (opening a session: the folder of its file). */
  switchRoot: (root: string) => Promise<void>;
  /** Undefined: sessions cannot be saved or opened here (dev in a browser). */
  sessionDialogs: SessionDialogs | undefined;
  appVersion: string;
  /** File of the interface preferences (Electron); in memory when undefined. */
  uiPrefsFile: string | undefined;
  /** File of the instruction profiles (Electron); in memory when undefined. */
  instructionsFile: string | undefined;
};

/** Computed columns of the assistant's charts are run on the first rows of the table before being accepted. */
const EXPRESSION_RUN_ROWS = 100;
const EXPRESSION_RUN_TIMEOUT_MS = 10_000;

/** What the chart checks need about a table, from the virtual server handler (the same one the charts use). */
async function chartContext(sources: SourceRegistry, handler: HybridHandler, table: string, plugins: PluginCatalog | undefined): Promise<ChartContext> {
  if (!sources.tables().has(table)) throw new ToolError(`table "${table}" does not exist (is its folder open? see list_sources)`);
  const features = handler.getFeatures();
  const added = sources.computedColumns(table);
  return {
    table,
    measures: (await sources.schema(table)).filter((c) => isMeasureType(c.type) && !added.has(c.name)).map((c) => c.name),
    schema: (await handler.tableSchema(table)),
    aggregates: features.aggregates as ChartContext["aggregates"],
    filterOps: features.filter_ops as ChartContext["filterOps"],
    windowAggregates: (features.window_aggregates ?? {}),
    plugins,
    parseSql: (sql) => sources.parseSql(sql),
    describe: async (viewConfig) => {
      const result = await handler.tableDescribe(table, viewConfig as unknown as Parameters<HybridHandler["tableDescribe"]>[1]);
      if ("config_error" in result) return { error: result.config_error, expressionSchema: {} };
      if ("expression_errors" in result)
        return { error: Object.values(result.expression_errors).map((e) => e.error_message).join("; "), expressionSchema: {} };
      return { expressionSchema: (result.expression_schema ?? {}) };
    },
    runExpressions: (expressions) => sources.runExpressions(table, expressions, EXPRESSION_RUN_ROWS, EXPRESSION_RUN_TIMEOUT_MS),
  };
}

type Handlers = { [M in ApiMethod]: (params: Record<string, unknown>) => Promise<ApiMethods[M]["result"]> };

function stringParam(params: Record<string, unknown>, key: string): string {
  const v = params[key];
  if (typeof v !== "string" || v.length === 0 || v.length > 255) throw new Error(`parameter "${key}" must be a non-empty string`);
  return v;
}

const tableParam = stringParam;
/** Values listed in the forms of the derived tables. */
const FORM_VALUES = 200;
const FORM_VALUES_TIMEOUT_MS = 15_000;

export class ApiServer {
  private readonly clients = new Set<WebSocket>();
  private readonly handlers: Handlers;
  readonly state: AppStateStore;
  readonly llm: ProviderStore;
  /** Backend access for the assistant tools: same sources and state as the UI. */
  readonly toolHost: ToolHost;
  readonly assistant: Assistant;
  readonly session: SessionManager;
  /** Plugin catalog sent by the UI (the latest one). */
  private plugins: PluginCatalog | undefined;
  private readonly uiPrefs: UiPrefsStore;
  private readonly instructions: InstructionsStore;
  /** Makes the current source registry follow the derived tables of the state. */
  private readonly syncDerived: () => void;

  constructor(backend: ApiBackend) {
    this.llm = new ProviderStore(backend.llmFetch, backend.initialProvider, backend.providerProfiles);
    this.uiPrefs = new UiPrefsStore(backend.uiPrefsFile);
    this.instructions = new InstructionsStore(backend.instructionsFile);
    const sources = (): Sources => ({ ...backend.sources().get(), epoch: backend.epoch(), canChooseRoot: backend.chooseDataRoot !== undefined });
    this.state = new AppStateStore(
      () => backend.sources().tables(),
      (data) => {
        this.syncDerived();
        this.broadcast({ event: "state", data });
        this.broadcast({ event: "history", data: this.state.history() });
        this.session.stateChanged();
      },
    );
    this.syncDerived = () => {
      const registry = backend.sources();
      registry.onDerivedChange = () => {
        if (backend.sources() === registry) this.broadcast({ event: "sources", data: sources() });
      };
      registry.setDerived(this.state.get().derived);
    };
    /** The parameters are checked against the tables first: the state only takes derived tables that can be made. */
    const dispatchDerived = async (action: Action, source: ChangeSource): Promise<ActionOutput> => {
      if (action.type === "add_derived" || action.type === "update_derived") await backend.sources().checkDerived(action.spec);
      return this.state.dispatch(action, source);
    };
    const openFolder = async (name: string) => {
      const result = await backend.sources().openFolder(name);
      this.broadcast({ event: "sources", data: sources() });
      return result;
    };
    this.toolHost = {
      sources: backend.sources,
      openFolder,
      state: () => this.state.get(),
      dispatch: (action) => this.state.dispatch(action, this.assistant.changeSource()),
      dispatchDerived: (action) => dispatchDerived(action, this.assistant.changeSource()),
      chartContext: (table) => chartContext(backend.sources(), backend.handler(), table, this.plugins),
      plugins: () => this.plugins,
      instructions: () => ({ profile: this.instructions.active(), session: this.session.currentInstructions() }),
      outsideChanges: () => this.state.outsideChanges(),
    };
    this.assistant = new Assistant(ALL_TOOLS, this.toolHost, () => this.llm.provider(), (data) => this.broadcast({ event: "assistant", data }));
    this.session = new SessionManager({
      state: this.state,
      sources: backend.sources,
      switchRoot: async (root) => {
        await backend.switchRoot(root);
        this.syncDerived();
        this.broadcast({ event: "sources", data: sources() });
      },
      openFolder,
      resetAssistant: () => this.assistant.reset(),
      onChange: (data) => this.broadcast({ event: "session", data }),
      dialogs: backend.sessionDialogs,
      appVersion: backend.appVersion,
    });
    this.handlers = {
      getSources: () => Promise.resolve(sources()),
      openFolder: (p) => openFolder(stringParam(p, "name")),
      closeFolder: async (p) => {
        const result = await backend.sources().closeFolder(stringParam(p, "name"));
        this.broadcast({ event: "sources", data: sources() });
        return result;
      },
      chooseDataRoot: async () => {
        if (backend.chooseDataRoot === undefined) throw new Error("the data root cannot be changed here");
        const changed = await backend.chooseDataRoot();
        this.syncDerived();
        // charts keep their table name: they show "Unknown table" until a folder providing it is opened
        if (changed) this.broadcast({ event: "sources", data: sources() });
        return changed;
      },
      getState: () => Promise.resolve(this.state.get()),
      getTableColumns: async (p) =>
        (await backend.sources().schema(tableParam(p, "table"))).map((c) => ({ ...c, role: isMeasureType(c.type) ? "measure" : isDateType(c.type) ? "date" : "dimension" })),
      getColumnValues: async (p) => {
        const where = parseDerivedSpec({ kind: "duration_curve", table: "-", measure: "-", filter: p.where }).filter;
        const equal = where.flatMap((f) => (f.op === "==" && f.value !== undefined && !Array.isArray(f.value) ? [{ column: f.column, value: f.value }] : []));
        const { values } = await backend.sources().distinctValues(tableParam(p, "table"), stringParam(p, "column"), equal, FORM_VALUES, FORM_VALUES_TIMEOUT_MS);
        return values.filter((v) => v !== null).map((v) => (typeof v === "string" ? v : JSON.stringify(v)));
      },
      suggestJoinKeys: (p) => {
        const { filter } = parseDerivedSpec({ kind: "duration_curve", table: "-", measure: "-", filter: p.filter });
        return backend.sources().suggestJoinKeys(tableParam(p, "table"), tableParam(p, "other"), filter);
      },
      derivedWarnings: (p) => backend.sources().derivedWarnings(parseDerivedSpec(p.spec)),
      dispatch: (p) => {
        const type = (p.action as { type?: unknown } | null)?.type;
        if (type === "add_derived" || type === "update_derived") return dispatchDerived(parseAction(p.action), { kind: "ui" });
        return Promise.resolve(this.dispatch(p.action, typeof p.group === "string" && p.group.length <= 40 ? p.group : undefined));
      },
      getHistory: () => Promise.resolve(this.state.history()),
      undo: () =>
        this.history(() => {
          if (this.state.undo()) this.assistant.notice("Changes brought back: they are in a preview again.");
        }),
      redo: () =>
        this.history(() => {
          if (this.state.undo(true)) this.assistant.notice("Changes rejected again: the dashboard is back to before them.");
        }),
      validatePreview: () =>
        this.history(() => {
          this.state.validatePreview();
          this.assistant.notice("Changes validated.");
        }),
      rejectPreview: () =>
        this.history(() => {
          this.state.rejectPreview();
          this.assistant.notice("Changes rejected: the dashboard is back to before them (Ctrl+Z brings them back).");
        }),
      getProvider: () => Promise.resolve(this.llm.info()),
      setProvider: (p) => Promise.resolve(this.llm.set(p)),
      getProviderProfiles: () => Promise.resolve(this.llm.profileNames()),
      useProviderProfile: (p) => Promise.resolve(this.llm.useProfile(p.name)),
      testProvider: () => this.llm.provider().check(),
      getAssistant: () => Promise.resolve(this.assistant.info()),
      assistantSend: (p) => Promise.resolve(this.assistant.send(p.text, p.paragraphs === true)).then(() => null),
      assistantAttach: (p) => Promise.resolve(this.assistant.attach(p.name, p.content)),
      assistantDetach: () => Promise.resolve(this.assistant.detach()).then(() => null),
      assistantAttachmentText: (p) => Promise.resolve(this.assistant.attachmentText(p.paragraphs === true)),
      assistantStop: () => Promise.resolve(this.assistant.stop()).then(() => null),
      assistantContinue: () => Promise.resolve(this.assistant.resume()).then(() => null),
      assistantReset: () => Promise.resolve(this.assistant.reset()).then(() => null),
      getSession: () => Promise.resolve(this.session.info()),
      saveSession: (p) => this.session.save({ saveAs: p.saveAs === true }),
      setSessionDescription: (p) => Promise.resolve(this.session.setDescription(p.description)).then(() => null),
      setSessionInstructions: (p) => Promise.resolve(this.session.setInstructions(p.instructions)).then(() => null),
      getInstructions: () => Promise.resolve(this.instructions.info()),
      setInstructions: (p) => {
        const info = this.instructions.set(p);
        this.broadcast({ event: "instructions", data: info });
        return Promise.resolve(info);
      },
      openSession: () => this.session.open(),
      newSession: () => this.session.startNew(),
      setPluginCatalog: (p) => {
        this.plugins = parseCatalog(p.catalog);
        return Promise.resolve(null);
      },
      getUiPrefs: () => Promise.resolve(this.uiPrefs.get()),
      setUiPrefs: (p) => {
        this.uiPrefs.set(p);
        return Promise.resolve(null);
      },
    };
  }

  /** Undo, redo, validate or reject: refused while the assistant changes the dashboard. */
  private history(fn: () => void): Promise<null> {
    if (this.assistant.info().busy) throw new Error("the assistant is working: wait for it or stop it first");
    fn();
    return Promise.resolve(null);
  }

  /** An action from the UI. A viewer's normalization of its config ("baseline") is not an unsaved change. */
  private dispatch(raw: unknown, group: string | undefined) {
    const action = parseAction(raw);
    if (action.type !== "update_chart" || action.baseline !== true) return this.state.dispatch(action, { kind: "ui", ...(group === undefined ? {} : { group }) });
    const block = this.state.get().tabs.flatMap((t) => t.rows.flatMap((r) => r.blocks)).find((b) => b.id === action.blockId);
    const undo = block?.kind === "chart" ? this.session.rebase(block.id, block.config, action.config) : () => undefined;
    try {
      return this.state.dispatch(action);
    } catch (e) {
      undo();
      throw e;
    }
  }

  connect(ws: WebSocket) {
    this.clients.add(ws);
    ws.on("close", () => this.clients.delete(ws));
    ws.on("message", (data: Buffer) => {
      void this.handle(data.toString("utf8")).then((resp) => {
        if (resp) ws.send(JSON.stringify(resp));
      });
    });
  }

  broadcast(event: ApiEvent) {
    const text = JSON.stringify(event);
    for (const ws of this.clients) ws.send(text);
  }

  close() {
    for (const ws of this.clients) ws.terminate();
    this.clients.clear();
  }

  private async handle(text: string): Promise<ApiResponse | undefined> {
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      return undefined;
    }
    if (typeof msg !== "object" || msg === null) return undefined;
    const { id, method, params } = msg as { id?: unknown; method?: unknown; params?: unknown };
    if (typeof id !== "number") return undefined;
    if (typeof method !== "string" || !Object.hasOwn(this.handlers, method)) return { id, error: `unknown method "${String(method)}"` };
    const p = typeof params === "object" && params !== null ? (params as Record<string, unknown>) : {};
    try {
      return { id, result: await this.handlers[method as ApiMethod](p) };
    } catch (e) {
      return { id, error: e instanceof Error ? e.message : String(e) };
    }
  }
}
