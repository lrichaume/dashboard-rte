// Backend: DuckDB + Perspective virtual server, exposed on 127.0.0.1 only.
// - HTTP: serves the built UI (dist/) when `staticDir` is given (Electron, or standalone without Vite);
// - WebSocket on WS_PATH: Perspective protocol, handled by the virtual server;
// - WebSocket on API_PATH: control channel (data sources, see api.ts).
// Same module for `npm run dev` (standalone, see cli.ts) and for Electron's main process.
import { realpathSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";
import path from "node:path";
import { VirtualServer } from "@perspective-dev/client";
import { WebSocketServer } from "ws";
import type { ProviderInput } from "../shared/api.ts";
import { API_PATH, WS_PATH } from "../shared/protocol.ts";
import { ApiServer } from "./api.ts";
import { NodeApiConnection, openDatabase, type Database } from "./duckdb.ts";
import { HybridHandler } from "./hybridHandler.ts";
import type { SessionDialogs } from "./session.ts";
import type { FetchFn } from "./llm/types.ts";
import { loadProviderProfiles } from "./llm/settings.ts";
import { SourceRegistry } from "./sources.ts";

const HOST = "127.0.0.1";

export type BackendOptions = {
  /** 0 = random free port. */
  port: number;
  /** Directory of the built UI; no static files are served when omitted (Vite serves them in dev). */
  staticDir?: string;
  /** Data root: its subfolders (simulations) can be opened; DuckDB cannot read anything outside it. */
  dataRoot: string;
  /** Extra origins allowed to open the WebSocket (e.g. the Vite dev server). The backend's own origin is always allowed. */
  extraOrigins?: string[];
  threads?: number;
  memoryLimit?: string;
  /**
   * Asks the user for a new data root (Electron: native folder dialog); undefined result = cancelled.
   * When omitted (dev in a browser), the data root cannot be changed from the UI.
   */
  pickFolder?: () => Promise<string | undefined>;
  /** Native dialogs of the saved sessions (Electron); sessions cannot be saved or opened without them. */
  sessionDialogs?: SessionDialogs;
  /** Written in the saved sessions. */
  appVersion?: string;
  /** File of the interface preferences (Electron: in the user data folder); kept in memory when omitted. */
  uiPrefsFile?: string;
  /** File of the instruction profiles (Electron: in the user data folder); kept in memory when omitted. */
  instructionsFile?: string;
  /** `fetch` for the LLM requests (Electron: net.fetch, with the system proxy); Node's fetch by default. */
  llmFetch?: FetchFn;
  /** LLM provider at startup (development only); the user sets it in the app otherwise. */
  llmProvider?: ProviderInput;
  /**
   * Local file of preconfigured LLM providers (demo aid: no key typed in front of an audience), given by the
   * DASHBOARD_LLM_PROFILES environment variable. Read at startup; never bundled in the app.
   */
  llmProfilesFile?: string;
};

export type Backend = {
  url: string;
  dataRoot: () => string;
  /** The dashboard has unsaved changes (asked before quitting). */
  sessionDirty: () => boolean;
  close: () => Promise<void>;
};

/** Everything tied to a data root: allowed_directories cannot change, so a new root means a new DuckDB instance. */
type DataLayer = { db: Database; ddl: NodeApiConnection; handler: HybridHandler; virtualServer: VirtualServer; sources: SourceRegistry };

async function openDataLayer(root: string, options: BackendOptions): Promise<DataLayer> {
  // real path (no 8.3 short names, no link): DuckDB compares file paths with allowed_directories as strings
  const dataRoot = realpathSync.native(path.resolve(root));
  const db = await openDatabase({ allowedDirectories: [dataRoot], threads: options.threads, memoryLimit: options.memoryLimit });
  // one connection per Perspective view (see hybridHandler.ts)
  const connect = async () => new NodeApiConnection(await db.instance.connect());
  const handler = new HybridHandler(connect);
  const virtualServer = new VirtualServer(handler);
  // DDL on its own connection: views are shared by all connections of the instance
  const ddl = new NodeApiConnection(await db.instance.connect());
  return { db, ddl, handler, virtualServer, sources: new SourceRegistry(ddl, dataRoot, connect) };
}

/** Interrupts the running queries, then closes the connections once idle, then the instance. */
async function closeDataLayer(layer: DataLayer) {
  layer.handler.interrupt();
  layer.ddl.interrupt();
  await layer.sources.close();
  await layer.handler.close();
  layer.ddl.close();
  layer.db.connection.close();
  layer.db.instance.closeSync();
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};

async function serveStatic(staticDir: string, req: http.IncomingMessage, res: http.ServerResponse) {
  const urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  const file = path.resolve(staticDir, "." + (urlPath === "/" ? "/index.html" : urlPath));
  // no path traversal outside staticDir
  if (file !== staticDir && !file.startsWith(staticDir + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (!(await stat(file)).isFile()) throw new Error("not a file");
    const body = await readFile(file);
    res.writeHead(200, {
      "Content-Type": CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}

/** Calls `fn` one at a time; a call made while another runs is refused. */
function serializeCalls<T>(fn: () => Promise<T>): () => Promise<T> {
  let running = false;
  return async () => {
    if (running) throw new Error("already in progress");
    running = true;
    try {
      return await fn();
    } finally {
      running = false;
    }
  };
}

export async function startBackend(options: BackendOptions): Promise<Backend> {
  const staticDir = options.staticDir === undefined ? undefined : path.resolve(options.staticDir);
  let layer = await openDataLayer(options.dataRoot, options);
  /** Incremented at each data root change: the UI then recreates its Perspective client. */
  let epoch = 0;
  const pickFolder = options.pickFolder;

  /** New data root chosen in a dialog; false if cancelled. */
  async function changeDataRoot(): Promise<boolean> {
    const root = await pickFolder?.();
    if (root === undefined) return false;
    await switchRoot(root);
    return true;
  }

  /** New data root: the new instance is opened first (the current one stays if it fails), then swapped. */
  async function switchRoot(root: string): Promise<void> {
    const next = await openDataLayer(root, options);
    const previous = layer;
    layer = next;
    epoch++;
    // Perspective clients of the previous instance: their tables no longer exist
    for (const client of wss.clients) client.terminate();
    void closeDataLayer(previous).catch((e: unknown) => console.error("[backend] closing the previous data root:", e));
    console.log(`[backend] data root: ${next.sources.root}`);
  }

  const api = new ApiServer({
    sources: () => layer.sources,
    epoch: () => epoch,
    // one dialog at a time
    chooseDataRoot: pickFolder === undefined ? undefined : serializeCalls(changeDataRoot),
    llmFetch: options.llmFetch ?? ((url, init) => fetch(url, init)),
    initialProvider: options.llmProvider,
    providerProfiles: options.llmProfilesFile ? loadProviderProfiles(options.llmProfilesFile) : undefined,
    handler: () => layer.handler,
    switchRoot,
    sessionDialogs: options.sessionDialogs,
    appVersion: options.appVersion ?? "dev",
    uiPrefsFile: options.uiPrefsFile,
    instructionsFile: options.instructionsFile,
  });

  const httpServer = http.createServer((req, res) => {
    // DNS rebinding protection: only accept our own host names
    if (!allowedHosts().has(req.headers.host ?? "")) {
      res.writeHead(421).end();
      return;
    }
    if (staticDir !== undefined && req.method === "GET") void serveStatic(staticDir, req, res);
    else res.writeHead(404).end();
  });

  // two WebSocket endpoints on the same HTTP server: route the upgrade requests by path
  const wss = new WebSocketServer({ noServer: true });
  const apiWss = new WebSocketServer({ noServer: true });
  httpServer.on("upgrade", (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    const pathname = new URL(req.url ?? "/", "http://x").pathname;
    const target = pathname === WS_PATH ? wss : pathname === API_PATH ? apiWss : undefined;
    // any web page could otherwise connect to ws://127.0.0.1 and read the data or drive the app
    if (target === undefined || !allowedOrigins().has(req.headers.origin ?? "") || !allowedHosts().has(req.headers.host ?? "")) {
      socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      return;
    }
    target.handleUpgrade(req, socket, head, (ws) => target.emit("connection", ws, req));
  });
  apiWss.on("connection", (ws) => api.connect(ws));
  wss.on("connection", (ws) => {
    // bound to the data layer of its connection: these sockets are closed when the data root changes
    const { virtualServer } = layer;
    ws.on("message", (data: Buffer) => {
      virtualServer
        .handleRequest(new Uint8Array(data))
        .then((resp) => ws.send(resp))
        .catch((e: unknown) => console.error("[backend] request error:", e));
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(options.port, HOST, resolve);
  });
  const port = (httpServer.address() as AddressInfo).port;
  const url = `http://${HOST}:${port}`;
  function allowedHosts() {
    return new Set([`${HOST}:${port}`, `localhost:${port}`]);
  }
  function allowedOrigins() {
    return new Set([url, `http://localhost:${port}`, ...(options.extraOrigins ?? [])]);
  }

  return {
    url,
    dataRoot: () => layer.sources.root,
    sessionDirty: () => api.session.dirty(),
    close: async () => {
      for (const client of wss.clients) client.terminate();
      api.close();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => apiWss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      await closeDataLayer(layer);
    },
  };
}
