// Electron main process: runs the backend (DuckDB + Perspective virtual server) in-process on a random
// 127.0.0.1 port, then loads the UI it serves. No preload: the window only talks to the backend over WebSocket.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow, session, shell } from "electron";
import { startBackend, type Backend } from "../backend/server.ts";

let backend: Backend | undefined;

/** Packaged: resources/sample-data (outside the asar: DuckDB reads files natively). Dev: data/fake/Simu 1. */
function dataDir(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, "sample-data")
    : path.join(app.getAppPath(), "data", "fake", "Simu 1");
}

async function createWindow() {
  backend = await startBackend({ port: 0, dataDir: dataDir(), staticDir: path.join(app.getAppPath(), "dist") });
  console.log(`[electron] backend ${backend.url}, tables: ${backend.tables.join(", ")}`);
  const origin = backend.url;

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    title: "Dashboard RTE",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // stay on the backend's origin; open nothing else inside the app
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  await win.loadURL(origin);
  await screenshotForTests(win);
}

/** Test aid: DASHBOARD_SCREENSHOT=<file.png> captures the window a few seconds after loading, then quits. */
async function screenshotForTests(win: BrowserWindow) {
  const file = process.env.DASHBOARD_SCREENSHOT;
  if (!file) return;
  await new Promise((resolve) => setTimeout(resolve, 6000));
  const image = await win.webContents.capturePage();
  await writeFile(file, image.toPNG());
  console.log(`[electron] screenshot written to ${file}`);
  win.close();
}

void app.whenReady().then(async () => {
  console.log(`[electron] electron ${process.versions.electron}, node ${process.versions.node}, chrome ${process.versions.chrome}`);
  // no camera, microphone, notifications, etc.
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  try {
    await createWindow();
  } catch (e) {
    console.error("[electron] startup failed:", e);
    app.exit(1);
  }
});

app.on("window-all-closed", () => {
  const b = backend;
  backend = undefined;
  void (b ? b.close() : Promise.resolve()).finally(() => app.quit());
});
