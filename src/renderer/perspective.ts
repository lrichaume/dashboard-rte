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
const wasmReady = perspective_viewer.init({ server: fetch(SERVER_WASM), viewer: fetch(CLIENT_WASM) });

// One client per backend connection: the Perspective websocket client does not reconnect by itself, so
// a backend restart (dev) or a new data root (the backend closes the sockets) would leave it on a dead
// connection ("Unknown table").
let current: { session: string; client: Promise<Client> } | undefined;

/** Perspective client for the given backend session (see `useBackendSession`); recreated when it changes. */
export function getClient(session: string): Promise<Client> {
  if (current?.session !== session) {
    const previous = current?.client;
    current = { session, client: wasmReady.then(() => perspective.websocket(backendUrl())) };
    previous
      ?.then((c) => {
        c.terminate();
      })
      .catch(() => undefined);
  }
  return current.client;
}
