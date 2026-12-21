// Electron main process: runs the backend (DuckDB + Perspective virtual server) in-process on a random
// 127.0.0.1 port, then loads the UI it serves. No preload: the window only talks to the backend over WebSocket.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow, dialog, Menu, net, session, shell, type MenuItemConstructorOptions } from "electron";
import { startBackend, type Backend } from "../backend/server.ts";
import type { SessionDialogs } from "../backend/session.ts";
import { SESSION_EXTENSION } from "../shared/session.ts";
import { keepWindowState, loadWindowState } from "./windowState.ts";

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
    sessionDialogs,
    appVersion: app.getVersion(),
    // the page's origin changes at each launch (free port): its localStorage would not keep the panel size
    uiPrefsFile: path.join(app.getPath("userData"), "ui-prefs.json"),
    instructionsFile: path.join(app.getPath("userData"), "instruction-profiles.json"),
    // test aids (volume test): DuckDB memory limit (e.g. "4GB") and threads; DuckDB defaults otherwise
    memoryLimit: process.env.DASHBOARD_DUCKDB_MEMORY || undefined,
    threads: Number(process.env.DASHBOARD_DUCKDB_THREADS) || undefined,
    // Chromium's network stack: system proxy and Windows certificate store (Node's fetch uses neither).
    // No LLM provider at startup: the user enters it in the app (nothing internal is shipped).
    llmFetch: (url, init) => net.fetch(url, init),
    // demo aid: preconfigured providers from a local file outside the app (DASHBOARD_LLM_PROFILES=<file.json>)
    llmProfilesFile: process.env.DASHBOARD_LLM_PROFILES || undefined,
  });
  console.log(`[electron] backend ${backend.url}, data root: ${backend.dataRoot()}`);
  const origin = backend.url;

  // size and state of the last launch
  const windowFile = path.join(app.getPath("userData"), "window-state.json");
  const saved = loadWindowState(windowFile);
  const win = new BrowserWindow({
    ...saved.bounds,
    title: "Dashboard RTE",
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  if (saved.maximized) win.maximize();
  if (saved.fullScreen) win.setFullScreen(true);
  win.show();
  keepWindowState(win, windowFile);
  mainWindow = win;
  win.on("closed", () => (mainWindow = undefined));
  // unsaved dashboard: ask before quitting
  let quitConfirmed = false;
  win.on("close", (event) => {
    if (quitConfirmed || !backend?.sessionDirty()) return;
    event.preventDefault();
    void dialog
      .showMessageBox(win, {
        type: "warning",
        buttons: ["Quit without saving", "Cancel"],
        defaultId: 1,
        cancelId: 1,
        title: "Dashboard RTE",
        message: "The dashboard has unsaved changes.",
        detail: "Use Session > Save to keep them.",
      })
      .then(({ response }) => {
        if (response !== 0) return;
        quitConfirmed = true;
        win.close();
      });
  });
  // stay on the backend's origin; open nothing else inside the app
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("context-menu", (_event, params) => showEditMenu(win, params));
  await displayInUtc(win);
  await win.loadURL(origin);
  await screenshotForTests(win);
}

/**
 * Right-click menu (Electron has none by default): cut, copy, paste and select all in a text field, copy on
 * selected text. Nothing elsewhere (the charts' own right-click is left alone).
 */
function showEditMenu(win: BrowserWindow, params: Electron.ContextMenuParams) {
  const flags = params.editFlags;
  let items: MenuItemConstructorOptions[];
  if (params.isEditable)
    items = [
      { role: "cut", enabled: flags.canCut },
      { role: "copy", enabled: flags.canCopy },
      { role: "paste", enabled: flags.canPaste },
      { type: "separator" },
      { role: "selectAll", enabled: flags.canSelectAll },
    ];
  else if (params.selectionText.trim() !== "") items = [{ role: "copy", enabled: flags.canCopy }];
  else return;
  Menu.buildFromTemplate(items).popup({ window: win });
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

const SESSION_FILTERS = [{ name: "Dashboard session", extensions: [SESSION_EXTENSION] }];

/** Native dialogs of the saved sessions (the UI never sends a path). */
const sessionDialogs: SessionDialogs = {
  saveFile: async (defaultPath) => {
    const options: Electron.SaveDialogOptions = { title: "Save the session", defaultPath, filters: SESSION_FILTERS };
    const result = mainWindow ? await dialog.showSaveDialog(mainWindow, options) : await dialog.showSaveDialog(options);
    return result.canceled || !result.filePath ? undefined : result.filePath;
  },
  openFile: async (defaultDir) => {
    const options: Electron.OpenDialogOptions = { title: "Open a session", defaultPath: defaultDir, filters: SESSION_FILTERS, properties: ["openFile"] };
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options);
    return result.canceled ? undefined : result.filePaths[0];
  },
  confirmDiscard: async (next) => {
    const options: Electron.MessageBoxOptions = {
      type: "warning",
      buttons: [next === "open" ? "Discard changes and open" : "Discard changes", "Cancel"],
      defaultId: 1,
      cancelId: 1,
      title: "Dashboard RTE",
      message: "The dashboard has unsaved changes.",
      detail: "Use Session > Save to keep them.",
    };
    const { response } = mainWindow ? await dialog.showMessageBox(mainWindow, options) : await dialog.showMessageBox(options);
    return response === 0;
  },
};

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
    // launched by a double-click: no console, say why (e.g. a bad DASHBOARD_LLM_PROFILES file)
    dialog.showErrorBox("Dashboard RTE could not start", e instanceof Error ? e.message : String(e));
    app.exit(1);
  }
});

app.on("window-all-closed", () => {
  const b = backend;
  backend = undefined;
  void (b ? b.close() : Promise.resolve()).finally(() => app.quit());
});
