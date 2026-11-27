// Viewer connecte a un serveur distant (WebSocket) : mode serveur Node ou serveur virtuel.
// URL : /ws.html?ws=ws://localhost:8081&table=memory.t&config=<json url-encode>
import perspective from "@perspective-dev/client";
import perspective_viewer from "@perspective-dev/viewer";
import "@perspective-dev/viewer-datagrid";
import "@perspective-dev/viewer-charts";
import SERVER_WASM from "@perspective-dev/server/dist/wasm/perspective-server.wasm?url";
import CLIENT_WASM from "@perspective-dev/viewer/dist/wasm/perspective-viewer.wasm?url";

const log = (...a) => console.log("[bench]", ...a);
const p = new URLSearchParams(location.search);
window.__done = false;
try {
  await perspective_viewer.init({ server: fetch(SERVER_WASM), viewer: fetch(CLIENT_WASM) });
  const t0 = performance.now();
  const client = await perspective.websocket(p.get("ws"));
  log("tables :", JSON.stringify(await client.get_hosted_table_names()));
  const viewer = document.querySelector("perspective-viewer");
  viewer.load(client);
  const configs = JSON.parse(p.get("configs") ?? "[{}]");
  for (const c of configs) {
    const t1 = performance.now();
    await viewer.restore({ table: p.get("table"), ...c });
    await viewer.flush();
    log(`config ${JSON.stringify(c).slice(0, 120)} : affichee en ${(performance.now() - t1).toFixed(0)} ms`);
  }
  const table = await client.open_table(p.get("table"));
  log(`lignes : ${await table.size()}, schema : ${JSON.stringify(await table.schema())}`);
  log(`total ${(performance.now() - t0).toFixed(0)} ms`);
} catch (e) {
  log("ERREUR :", e instanceof Error ? e.message : String(e));
}
window.__done = true;
