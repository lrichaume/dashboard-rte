// Renders an SVG to a PNG at 2x with Electron (used for docs/ARCHITECTURE.png).
// Usage: npx electron scripts/render-diagram.mjs <in.svg> <out.png>
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { app, BrowserWindow } from "electron";

const [input, output] = process.argv.slice(-2).map((p) => path.resolve(p));
const scale = 2;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const svg = await readFile(input, "utf8");
  const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/) ?? [];
  const width = Number(w) * scale;
  const height = Number(h) * scale;
  const win = new BrowserWindow({
    show: false,
    width,
    height,
    useContentSize: true,
    enableLargerThanScreen: true,
    webPreferences: { offscreen: true },
  });
  const html = `<!DOCTYPE html><html><body style="margin:0">${svg.replace(/<svg /, `<svg style="display:block;width:${width}px;height:${height}px" `)}</body></html>`;
  win.setContentSize(width, height);
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((r) => setTimeout(r, 500));
  const image = await win.webContents.capturePage({ x: 0, y: 0, width, height });
  await writeFile(output, image.toPNG());
  console.log(`${output}: ${image.getSize().width}x${image.getSize().height}`);
  app.quit();
});
