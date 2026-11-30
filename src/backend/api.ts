// Control channel (API_PATH): JSON requests from the UI, responses, and events pushed to every UI.
// Parameters come from the network: each method checks them before use.
import type { WebSocket } from "ws";
import type { ApiEvent, ApiMethod, ApiMethods, ApiResponse } from "../shared/api.ts";
import { AppStateStore } from "./appState.ts";
import type { SourceRegistry } from "./sources.ts";

type Handlers = { [M in ApiMethod]: (params: Record<string, unknown>) => Promise<ApiMethods[M]["result"]> };

function stringParam(params: Record<string, unknown>, key: string): string {
  const v = params[key];
  if (typeof v !== "string" || v.length === 0 || v.length > 255) throw new Error(`parameter "${key}" must be a non-empty string`);
  return v;
}

export class ApiServer {
  private readonly clients = new Set<WebSocket>();
  private readonly handlers: Handlers;
  readonly state: AppStateStore;

  constructor(sources: SourceRegistry) {
    this.state = new AppStateStore(
      () => sources.tables(),
      (data) => this.broadcast({ event: "state", data }),
    );
    this.handlers = {
      getSources: () => Promise.resolve(sources.get()),
      openFolder: async (p) => {
        const result = await sources.openFolder(stringParam(p, "name"));
        this.broadcast({ event: "sources", data: sources.get() });
        return result;
      },
      closeFolder: async (p) => {
        const result = await sources.closeFolder(stringParam(p, "name"));
        this.broadcast({ event: "sources", data: sources.get() });
        return result;
      },
      getState: () => Promise.resolve(this.state.get()),
      dispatch: (p) => Promise.resolve(this.state.dispatch(p.action)),
    };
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
