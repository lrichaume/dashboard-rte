// Assistant check against the packaged exe (J3, step 8). npm run package, then:
//   node --env-file=.env.local scripts/check-exe-assistant.mjs . "release/win-unpacked/Dashboard RTE.exe" [--demo] [--keep]
// Launches the exe without any LLM setting in its environment and checks the first-launch state (no provider).
// --demo: sets the provider from this script's environment (.env.local, never printed) through /api, like the
// settings screen, then runs the demo scenario (requests go through Electron's net.fetch).
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
const [repo, exe, ...flags] = process.argv.slice(2);
const require = createRequire(path.join(repo, "package.json"));
const { WebSocket } = require("ws");

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "ok  " : "FAIL"} ${name}${extra ? ` (${String(extra).slice(0, 300)})` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const env = { ...process.env };
for (const k of ["LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY", "NODE_USE_SYSTEM_CA", "NODE_EXTRA_CA_CERTS"]) delete env[k];
const child = spawn(exe, [], { env, stdio: ["ignore", "pipe", "pipe"] });
let out = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (out += d));
const url = await new Promise((resolve, reject) => {
  const iv = setInterval(() => { const m = /backend (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) { clearInterval(iv); resolve(m[1]); } }, 100);
  setTimeout(() => reject(new Error("no backend line: " + out)), 60000);
});
console.log(`exe backend ${url}`);

const ws = await new Promise((resolve, reject) => { const w = new WebSocket(url.replace("http", "ws") + "/api", { origin: url }); w.on("open", () => resolve(w)); w.on("error", reject); });
let nextId = 1;
const pending = new Map();
let assistant;
let state;
ws.on("message", (d) => {
  const m = JSON.parse(d);
  if ("event" in m) { if (m.event === "assistant") assistant = m.data; if (m.event === "state") state = m.data; return; }
  pending.get(m.id)?.(m);
});
const call = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, (m) => (m.error ? reject(new Error(m.error.message ?? JSON.stringify(m.error))) : resolve(m.result))); ws.send(JSON.stringify({ id, method, params })); });

// first launch: no provider, sending is refused
check("first launch: no provider", (await call("getProvider")) === null);
try { await call("assistantSend", { text: "hello" }); check("send refused without provider", false); } catch (e) { check("send refused without provider", /provider/i.test(e.message), e.message); }

if (flags.includes("--demo")) {
  const saved = await call("setProvider", { kind: "openai", baseUrl: process.env.LLM_BASE_URL, model: process.env.LLM_MODEL, apiKey: process.env.LLM_API_KEY });
  check("provider saved, key not returned", saved.hasKey === true && !JSON.stringify(saved).includes(process.env.LLM_API_KEY));
  const t0 = performance.now();
  const test = await call("testProvider");
  check("testProvider through net.fetch (no NODE_USE_SYSTEM_CA)", test.modelFound === true, `${Math.round(performance.now() - t0)} ms`);
  const t1 = performance.now();
  await call("assistantSend", { text: "Charge-moi le dossier Simu 1 et le dossier Simu 2, et crée-moi un onglet par pays avec, dans chaque onglet, la consommation (metric_id = load) pour les deux simus." });
  while (!assistant || assistant.busy) await sleep(500);
  const secs = ((performance.now() - t1) / 1000).toFixed(0);
  const entries = assistant.entries;
  const actions = entries.filter((e) => e.kind === "action");
  console.log(`demo: ${secs} s, ${actions.length} actions (${actions.filter((a) => !a.ok).length} refused)`);
  const s = state ?? (await call("getState"));
  for (const tab of s.tabs) {
    const charts = tab.rows.flatMap((r) => r.blocks);
    console.log(`  tab "${tab.title}": ${charts.map((c) => `${c.table} ${c.config.plugin} filter=${JSON.stringify(c.config.filter)} split=${JSON.stringify(c.config.split_by)}`).join(" | ")}`);
  }
  check("demo: tabs created with charts", s.tabs.filter((t) => t.rows.length > 0).length >= 5, s.tabs.length);
  check("demo: no error entry", !entries.some((e) => e.kind === "error"), JSON.stringify(entries.filter((e) => e.kind === "error")));
  console.log(`answer: ${entries.filter((e) => e.kind === "assistant").at(-1)?.text}`);
}
console.log(`\n${pass} ok, ${fail} failed`);
if (flags.includes("--keep")) { console.log("exe left running, pid " + child.pid); ws.close(); child.unref(); process.exit(fail ? 1 : 0); }
child.kill();
process.exit(fail ? 1 : 0);
