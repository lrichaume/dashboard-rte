// Size, position and state (maximized, full screen) of the main window, kept from one launch to the next in a
// JSON file of the app's user data folder. A position no longer on any screen (screen removed) is dropped.
import { readFileSync, writeFileSync } from "node:fs";
import { screen, type BrowserWindow, type Rectangle } from "electron";

export type WindowState = { bounds?: Partial<Rectangle> & { width: number; height: number }; maximized: boolean; fullScreen: boolean };

const DEFAULT: WindowState = { bounds: { width: 1400, height: 900 }, maximized: false, fullScreen: false };
const MIN_SIZE = 400;

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);

/** Saved state, checked; the default (1400 × 900, centered) when absent or unreadable. */
export function loadWindowState(file: string): WindowState {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return DEFAULT;
  }
  if (typeof raw !== "object" || raw === null) return DEFAULT;
  const r = raw as Record<string, unknown>;
  const b = (typeof r.bounds === "object" && r.bounds !== null ? r.bounds : {}) as Record<string, unknown>;
  const state: WindowState = { maximized: r.maximized === true, fullScreen: r.fullScreen === true };
  if (isInt(b.width) && isInt(b.height) && b.width >= MIN_SIZE && b.height >= MIN_SIZE) {
    state.bounds = { width: b.width, height: b.height };
    // the position only if the window would still be on a screen
    if (isInt(b.x) && isInt(b.y)) {
      const rect = { x: b.x, y: b.y, width: b.width, height: b.height };
      const visible = screen.getAllDisplays().some(({ workArea: a }) => rect.x < a.x + a.width - 50 && rect.x + rect.width > a.x + 50 && rect.y >= a.y - 10 && rect.y < a.y + a.height - 50);
      if (visible) Object.assign(state.bounds, { x: b.x, y: b.y });
    }
  } else state.bounds = DEFAULT.bounds;
  return state;
}

/** Saves the window's state when it closes (its normal size when it is maximized or in full screen). */
export function keepWindowState(win: BrowserWindow, file: string): void {
  win.on("close", () => {
    const state: WindowState = { bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullScreen: win.isFullScreen() };
    try {
      writeFileSync(file, JSON.stringify(state));
    } catch (e) {
      console.error("[electron] saving the window state:", e);
    }
  });
}
