// Standalone backend for development: `npm run dev` (with Vite) or `node src/backend/cli.ts [dataRoot]`.
// The UI is served by Vite (http://127.0.0.1:5173), which proxies the WebSocket to this process.
// With `--static`, the built UI (dist/) is served too: open the printed URL without Vite.
// DASHBOARD_PORT=<port> runs a second backend next to `npm run dev` (e.g. with --static on other data).
import path from "node:path";
import { DEV_BACKEND_PORT, DEV_WEB_PORT } from "../shared/protocol.ts";
import { startBackend } from "./server.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const args = process.argv.slice(2);
// data root: its subfolders (Simu 1, Simu 2...) are opened from the UI
const dataRoot = args.find((a) => !a.startsWith("--")) ?? path.join(root, "data", "fake");
const serveStatic = args.includes("--static");

const backend = await startBackend({
  port: Number(process.env.DASHBOARD_PORT) || DEV_BACKEND_PORT,
  dataRoot,
  staticDir: serveStatic ? path.join(root, "dist") : undefined,
  extraOrigins: [`http://127.0.0.1:${DEV_WEB_PORT}`, `http://localhost:${DEV_WEB_PORT}`],
  memoryLimit: process.env.DUCK_MEM,
  // development only: LLM provider from .env.local (ignored by git), so that a backend restart keeps it
  llmProvider:
    process.env.LLM_BASE_URL && process.env.LLM_MODEL
      ? { kind: process.env.LLM_KIND === "claude" ? "claude" : "openai", baseUrl: process.env.LLM_BASE_URL, model: process.env.LLM_MODEL, apiKey: process.env.LLM_API_KEY ?? "" }
      : undefined,
  llmProfilesFile: process.env.DASHBOARD_LLM_PROFILES || undefined,
});
console.log(`[backend] ${backend.url} (${serveStatic ? "serving dist/" : "WebSocket only, UI on Vite"})`);
console.log(`[backend] data root: ${backend.dataRoot()}`);

const stop = () => {
  void backend.close().then(() => process.exit(0));
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
