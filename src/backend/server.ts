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
import { API_PATH, WS_PATH } from "../shared/protocol.ts";
import { ApiServer } from "./api.ts";
import { NodeApiConnection, openDatabase } from "./duckdb.ts";
import { HybridHandler } from "./hybridHandler.ts";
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
};

export type Backend = { url: string; dataRoot: string; close: () => Promise<void> };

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

export async function startBackend(options: BackendOptions): Promise<Backend> {
  // real path (no 8.3 short names, no link): DuckDB compares file paths with allowed_directories as strings
  const dataRoot = realpathSync.native(path.resolve(options.dataRoot));
  const staticDir = options.staticDir === undefined ? undefined : path.resolve(options.staticDir);
  const db = await openDatabase({ allowedDirectories: [dataRoot], threads: options.threads, memoryLimit: options.memoryLimit });
  const virtualServer = new VirtualServer(new HybridHandler(db.connection));
  // DDL on its own connection: views are shared by all connections of the instance
  const ddl = new NodeApiConnection(await db.instance.connect());
  const sources = new SourceRegistry(ddl, dataRoot);
  const api = new ApiServer(sources);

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
    dataRoot,
    close: async () => {
      for (const client of wss.clients) client.terminate();
      api.close();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => apiWss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      ddl.close();
      db.connection.close();
      db.instance.closeSync();
    },
  };
}
