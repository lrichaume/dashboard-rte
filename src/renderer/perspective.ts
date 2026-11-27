import SERVER_WASM from "@perspective-dev/server/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM from "@perspective-dev/viewer/dist/wasm/perspective-viewer.wasm?url";
import perspective_viewer from "@perspective-dev/viewer";
import perspective, { type Client } from "@perspective-dev/client";

import { WS_PATH } from "../shared/protocol.ts";

/** The backend (DuckDB virtual server) is always on the page's origin: Vite proxies it in dev. */
function backendUrl(): string {
  const url = new URL(WS_PATH, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

// The in-memory Perspective engine is not used for data: tables live in DuckDB, in the backend.
const clientPromise = perspective_viewer
  .init({ server: fetch(SERVER_WASM), viewer: fetch(CLIENT_WASM) })
  .then(() => perspective.websocket(backendUrl()));

export function getClient(): Promise<Client> {
  return clientPromise;
}
