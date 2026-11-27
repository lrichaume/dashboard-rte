// Backend: DuckDB + Perspective virtual server, exposed on 127.0.0.1 only.
// - HTTP: serves the built UI (dist/) when `staticDir` is given (Electron, or standalone without Vite);
// - WebSocket on WS_PATH: Perspective protocol, handled by the virtual server.
// Same module for `npm run dev` (standalone, see cli.ts) and for Electron's main process.
import { readdirSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { VirtualServer } from "@perspective-dev/client";
import { WebSocketServer } from "ws";
import { WS_PATH } from "../shared/protocol.ts";
import { openDatabase, sqlIdent, sqlString, type Database } from "./duckdb.ts";
import { HybridHandler } from "./hybridHandler.ts";

const HOST = "127.0.0.1";

export type BackendOptions = {
  /** 0 = random free port. */
  port: number;
  /** Directory of the built UI; no static files are served when omitted (Vite serves them in dev). */
  staticDir?: string;
  /** Folder of data files opened at startup (J1: one DuckDB view per Parquet/CSV file). */
  dataDir: string;
  /** Extra origins allowed to open the WebSocket (e.g. the Vite dev server). The backend's own origin is always allowed. */
  extraOrigins?: string[];
  threads?: number;
  memoryLimit?: string;
};

export type Backend = { url: string; tables: string[]; close: () => Promise<void> };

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

/** One DuckDB view per data file, named after the file (column order and types may differ between files). */
async function createViews(db: Database, dataDir: string): Promise<string[]> {
  const names: string[] = [];
  for (const file of readdirSync(dataDir).sort()) {
    const ext = path.extname(file).toLowerCase();
    const reader = ext === ".parquet" ? "read_parquet" : ext === ".csv" ? "read_csv" : undefined;
    if (reader === undefined) continue;
    const name = path.basename(file, ext);
    await db.connection.run(`CREATE VIEW ${sqlIdent(name)} AS SELECT * FROM ${reader}(${sqlString(path.join(dataDir, file))})`);
    names.push(name);
  }
  return names;
}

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
  const dataDir = path.resolve(options.dataDir);
  const staticDir = options.staticDir === undefined ? undefined : path.resolve(options.staticDir);
  const db = await openDatabase({ allowedDirectories: [dataDir], threads: options.threads, memoryLimit: options.memoryLimit });
  const tables = await createViews(db, dataDir);
  const virtualServer = new VirtualServer(new HybridHandler(db.connection));

  const httpServer = http.createServer((req, res) => {
    // DNS rebinding protection: only accept our own host names
    if (!allowedHosts().has(req.headers.host ?? "")) {
      res.writeHead(421).end();
      return;
    }
    if (staticDir !== undefined && req.method === "GET") void serveStatic(staticDir, req, res);
    else res.writeHead(404).end();
  });

  const wss = new WebSocketServer({
    server: httpServer,
    path: WS_PATH,
    // any web page could otherwise connect to ws://127.0.0.1 and read the data
    verifyClient: ({ origin, req }: { origin: string; req: http.IncomingMessage }) => allowedOrigins().has(origin) && allowedHosts().has(req.headers.host ?? ""),
  });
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
    tables,
    close: async () => {
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      db.connection.close();
      db.instance.closeSync();
    },
  };
}
