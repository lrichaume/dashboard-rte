// Electron main process: runs the backend (DuckDB + Perspective virtual server) in-process on a random
// 127.0.0.1 port, then loads the UI it serves. No preload: the window only talks to the backend over WebSocket.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow, dialog, net, session, shell } from "electron";
import { startBackend, type Backend } from "../backend/server.ts";

let backend: Backend | undefined;
let mainWindow: BrowserWindow | undefined;

/**
 * Data root at startup. Packaged: resources/sample-data (outside the asar: DuckDB reads files natively). Dev: data/fake.
 * Test aid: DASHBOARD_DATA_ROOT=<folder> starts on another root (volume test, no folder dialog).
 */
function dataRoot(): string {
  if (process.env.DASHBOARD_DATA_ROOT) return process.env.DASHBOARD_DATA_ROOT;
  return app.isPackaged ? path.join(process.resourcesPath, "sample-data") : path.join(app.getAppPath(), "data", "fake");
}

async function createWindow() {
  backend = await startBackend({
    port: 0,
    dataRoot: dataRoot(),
    staticDir: path.join(app.getAppPath(), "dist"),
    pickFolder,
    // test aids (volume test): DuckDB memory limit (e.g. "4GB") and threads; DuckDB defaults otherwise
    memoryLimit: process.env.DASHBOARD_DUCKDB_MEMORY || undefined,
    threads: Number(process.env.DASHBOARD_DUCKDB_THREADS) || undefined,
    // Chromium's network stack: system proxy and Windows certificate store (Node's fetch uses neither).
    // No LLM provider at startup: the user enters it in the app (nothing internal is shipped).
    llmFetch: (url, init) => net.fetch(url, init),
  });
  console.log(`[electron] backend ${backend.url}, data root: ${backend.dataRoot()}`);
  const origin = backend.url;

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    title: "Dashboard RTE",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  mainWindow = win;
  win.on("closed", () => (mainWindow = undefined));
  // stay on the backend's origin; open nothing else inside the app
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  await displayInUtc(win);
  await win.loadURL(origin);
  await screenshotForTests(win);
}

/** New data root chosen by the user in a native dialog (the UI only asks for it, it never sends a path). */
async function pickFolder(): Promise<string | undefined> {
  const options: Electron.OpenDialogOptions = {
    title: "Choose the data root (a folder containing one subfolder per simulation)",
    defaultPath: backend?.dataRoot(),
    properties: ["openDirectory"],
  };
  const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
  return result.canceled ? undefined : result.filePaths[0];
}

/**
 * The simulation timestamps have no time zone and are sent to Perspective as UTC epoch milliseconds: the page
 * runs in UTC so that they are shown as stored (Perspective formats dates and parses its date filter inputs in
 * the browser's time zone; there is no setting for it). Chromium's time zone emulation covers Date, Intl and the
 * datetime-local inputs, and stays while the debugger session is attached (reloads included).
 */
async function displayInUtc(win: BrowserWindow) {
  try {
    // the command gets no answer before a first page is loaded
    await win.loadURL("about:blank");
    win.webContents.debugger.attach("1.3");
    await win.webContents.debugger.sendCommand("Emulation.setTimezoneOverride", { timezoneId: "UTC" });
  } catch (e) {
    console.error("[electron] cannot set the UTC time zone, dates are shown in local time:", e);
  }
}

/**
 * Test aid: DASHBOARD_SCREENSHOT=<file.png> captures the window a few seconds after loading (6 s, or
 * DASHBOARD_SCREENSHOT_DELAY ms), then quits.
 */
async function screenshotForTests(win: BrowserWindow) {
  const file = process.env.DASHBOARD_SCREENSHOT;
  if (!file) return;
  await new Promise((resolve) => setTimeout(resolve, Number(process.env.DASHBOARD_SCREENSHOT_DELAY) || 6000));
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
