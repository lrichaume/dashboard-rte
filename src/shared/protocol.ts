// Constants shared by the backend (Node/Electron) and the renderer.

/** Path of the Perspective virtual server WebSocket, on the same origin as the UI. */
export const WS_PATH = "/ws";

/** Port of the standalone backend in development (Vite proxies WS_PATH to it). */
export const DEV_BACKEND_PORT = 3001;
