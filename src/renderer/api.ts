// Client of the backend control channel (API_PATH): requests, and events pushed by the backend.
import { useSyncExternalStore } from "react";
import type { Action, ActionOutput } from "../shared/actions.ts";
import type { ApiEvent, ApiMessage, ApiMethod, ApiMethods, AssistantInfo, HistoryInfo, Sources } from "../shared/api.ts";
import type { InstructionsInfo } from "../shared/instructions.ts";
import type { SessionInfo } from "../shared/session.ts";
import type { AppState } from "../shared/state.ts";
import { API_PATH } from "../shared/protocol.ts";
import { buildPluginCatalog } from "./pluginCatalog.ts";

type Pending = { resolve: (result: unknown) => void; reject: (error: Error) => void };

function apiUrl(): string {
  const url = new URL(API_PATH, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

class ApiClient {
  private ready: Promise<WebSocket> | undefined;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private sources: Sources | undefined;
  private state: AppState | undefined;
  private assistant: AssistantInfo | undefined;
  private history: HistoryInfo | undefined;
  private sessionInfo: SessionInfo | undefined;
  private instructions: InstructionsInfo | undefined;
  /** Number of the current backend connection (a reconnection means the backend may have restarted). */
  private session = 0;
  private readonly listeners = new Set<() => void>();

  constructor() {
    this.connect().catch(() => undefined); // retried on close
  }

  request<M extends ApiMethod>(method: M, params: ApiMethods[M]["params"]): Promise<ApiMethods[M]["result"]> {
    return this.connect().then(
      (ws) =>
        new Promise((resolve, reject) => {
          const id = this.nextId++;
          this.pending.set(id, { resolve: resolve as (r: unknown) => void, reject });
          ws.send(JSON.stringify({ id, method, params }));
        }),
    );
  }

  getSources = () => this.sources;
  getState = () => this.state;
  getAssistant = () => this.assistant;
  getHistory = () => this.history;
  getSessionInfo = () => this.sessionInfo;
  getInstructions = () => this.instructions;
  /** Backend connection and data root: a new Perspective client is needed when either changes. */
  getSession = () => `${this.session}:${this.sources?.epoch ?? 0}`;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private connect(): Promise<WebSocket> {
    this.ready ??= new Promise((resolve, reject) => {
      const ws = new WebSocket(apiUrl());
      ws.onopen = () => {
        resolve(ws);
        this.session++;
        this.notify();
        // initial values, then kept up to date by "sources" and "state" events
        void this.request("getSources", {}).then((s) => this.setSources(s));
        void this.request("getState", {}).then((s) => this.setState(s));
        void this.request("getHistory", {}).then((h) => {
          this.history = h;
          this.notify();
        });
        void this.request("getSession", {}).then((s) => {
          this.sessionInfo = s;
          this.notify();
        });
        void this.request("getInstructions", {}).then((i) => {
          this.instructions = i;
          this.notify();
        });
        void this.request("getAssistant", {}).then((a) => {
          this.assistant = a;
          this.notify();
        });
        // what the plugins accept, for the assistant (a restarted backend has lost it)
        void buildPluginCatalog()
          .then((catalog) => this.request("setPluginCatalog", { catalog }))
          .catch((e: unknown) => console.warn("plugin catalog not sent", e));
      };
      ws.onmessage = (e: MessageEvent<string>) => this.onMessage(JSON.parse(e.data) as ApiMessage);
      ws.onclose = () => {
        reject(new Error("control channel closed"));
        this.ready = undefined;
        for (const p of this.pending.values()) p.reject(new Error("control channel closed"));
        this.pending.clear();
        // simple reconnection (backend restarted by `node --watch` in dev)
        setTimeout(() => void this.connect().catch(() => undefined), 1000);
      };
    });
    return this.ready;
  }

  private onMessage(msg: ApiMessage) {
    if ("event" in msg) return this.onEvent(msg);
    const p = this.pending.get(msg.id);
    if (p === undefined) return;
    this.pending.delete(msg.id);
    if ("error" in msg) p.reject(new Error(msg.error));
    else p.resolve(msg.result);
  }

  private onEvent(event: ApiEvent) {
    if (event.event === "sources") this.setSources(event.data);
    else if (event.event === "state") this.setState(event.data);
    else if (event.event === "history") {
      this.history = event.data;
      this.notify();
    } else if (event.event === "session") {
      this.sessionInfo = event.data;
      this.notify();
    } else if (event.event === "instructions") {
      this.instructions = event.data;
      this.notify();
    } else {
      this.assistant = event.data;
      this.notify();
    }
  }

  private setSources(s: Sources) {
    this.sources = s;
    this.notify();
  }

  private setState(s: AppState) {
    this.state = s;
    this.notify();
  }

  private notify() {
    for (const l of this.listeners) l();
  }
}

export const api = new ApiClient();

/** Current data sources (undefined until the backend has answered). */
export function useSources(): Sources | undefined {
  return useSyncExternalStore(api.subscribe, api.getSources);
}

/** Application state held by the backend (undefined until it has answered). */
export function useAppState(): AppState | undefined {
  return useSyncExternalStore(api.subscribe, api.getState);
}

/**
 * Backend session: changes when the control channel reconnects (backend restarted) or the data root changes
 * (new DuckDB instance). Viewers are recreated with a new Perspective client (`getClient(session)`).
 */
export function useBackendSession(): string {
  return useSyncExternalStore(api.subscribe, api.getSession);
}

/** Conversation with the assistant (undefined until the backend has answered). */
export function useAssistant(): AssistantInfo | undefined {
  return useSyncExternalStore(api.subscribe, api.getAssistant);
}

/** Undo / redo and the assistant's preview (undefined until the backend has answered). */
export function useHistory(): HistoryInfo | undefined {
  return useSyncExternalStore(api.subscribe, api.getHistory);
}

/** Saved session: name, unsaved changes (undefined until the backend has answered). */
export function useSessionInfo(): SessionInfo | undefined {
  return useSyncExternalStore(api.subscribe, api.getSessionInfo);
}

/** Instruction profiles of this computer (undefined until the backend has answered). */
export function useInstructions(): InstructionsInfo | undefined {
  return useSyncExternalStore(api.subscribe, api.getInstructions);
}

/**
 * Sends an action to the backend; rejects with its readable error if it is refused. `group`: changes of a viewer
 * with the same group make one undo step.
 */
export function dispatch(action: Action, group?: string): Promise<ActionOutput> {
  return api.request("dispatch", group === undefined ? { action } : { action, group });
}
