// Standalone backend for development: `npm run dev` (with Vite) or `node src/backend/cli.ts [dataDir]`.
// The UI is served by Vite (http://127.0.0.1:5173), which proxies the WebSocket to this process.
// With `--static`, the built UI (dist/) is served too: open the printed URL without Vite.
import path from "node:path";
import { DEV_BACKEND_PORT, DEV_WEB_PORT } from "../shared/protocol.ts";
import { startBackend } from "./server.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const args = process.argv.slice(2);
const dataDir = args.find((a) => !a.startsWith("--")) ?? path.join(root, "data", "fake", "Simu 1");
const serveStatic = args.includes("--static");

const backend = await startBackend({
  port: DEV_BACKEND_PORT,
  dataDir,
  staticDir: serveStatic ? path.join(root, "dist") : undefined,
  extraOrigins: [`http://127.0.0.1:${DEV_WEB_PORT}`, `http://localhost:${DEV_WEB_PORT}`],
  memoryLimit: process.env.DUCK_MEM,
});
console.log(`[backend] ${backend.url} (${serveStatic ? "serving dist/" : "WebSocket only, UI on Vite"})`);
console.log(`[backend] data: ${dataDir}`);
console.log(`[backend] tables: ${backend.tables.join(", ")}`);

const stop = () => {
  void backend.close().then(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
