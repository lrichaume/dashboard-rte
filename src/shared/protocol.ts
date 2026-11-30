// Constants shared by the backend (Node/Electron) and the renderer.

/** Path of the Perspective virtual server WebSocket, on the same origin as the UI. */
export const WS_PATH = "/ws";

/** Path of the control channel (sources, state, actions: see api.ts), same origin as the UI. */
export const API_PATH = "/api";

/** Port of the standalone backend in development (Vite proxies WS_PATH to it). */
export const DEV_BACKEND_PORT = 3001;

/** Port of the Vite dev server (UI in a browser). */
export const DEV_WEB_PORT = 5173;
