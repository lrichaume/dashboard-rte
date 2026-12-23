# Dashboard RTE (POC)

Desktop application (Electron, Windows) that builds dashboards on simulation output files (Parquet or CSV, up to tens of gigabytes), by hand or in natural language through an LLM assistant. Data stays on the machine: DuckDB in the backend, Perspective as the visualization layer (virtual server).

Documents:
- delivered to the client (`Documentation` folder of the zip): `docs/MODE_EMPLOI.md` (user guide), `docs/VISITE_GUIDEE.md` (guided tour), `docs/ARCHITECTURE.md`, `docs/COMPARATIF_LLM.md`, `docs/RAPPORT_EXEMPLE.html` (sample report for the tour);
- project tracking (French): `docs/POC_PLAN.md` (status and decisions), `docs/JOURNAL.md` (detailed history), `docs/archives/` (documents of past milestones);
- Perspective API notes: `docs/perspective/`.

## Install

```
npm ci
npm run gen:data
```

`gen:data` generates the fake simulations `data/fake/Simu 1` and `data/fake/Simu 2` (Parquet, about 14 MB each, shipped with the exe): a year of hours (2026), 2 scenarios, 7 locations, with the daily and yearly views computed from the hourly ones. Sessions (`.rtedash`) stored in `data/fake` are kept. The values come from the model shared with the volume dataset, `scripts/sim-model.ts`.

Volume dataset, outside the repository (about 1 hour per simulation):

```
npm run gen:volume -- --out=C:\rte-volume
npm run gen:year -- --out=C:\rte-volume
```

`gen:volume` writes the hourly views (one large Parquet per simulation, resumable, options `--big-gb`, `--simus`); `gen:year` computes the yearly views from them.

## Run

- `npm run dev`: backend (DuckDB, http://127.0.0.1:3001, WebSocket only) and Vite UI (http://127.0.0.1:5173); open the UI in a browser. The backend does not reload on change: restart it after editing `src/backend`.
- `npm run dev:electron`: builds, then runs the Electron app (backend in the main process).
- Second backend serving the built UI (`npm run build` first) on other data: `DASHBOARD_PORT=<port> node src/backend/cli.ts <data root> --static`.
- Launch configurations (`.claude/launch.json`): `dev` (fake data), `dev-volume-test` (`C:\rte-volume-test`), `dev-volume` (`C:\rte-volume`), and static backends on ports 3101 and 3102.

LLM provider in development: `.env.local` (`LLM_KIND`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`), or `.env.claude` for Claude. Both are ignored by git; never commit a key.

## Package

`npm run package` produces `release/Dashboard RTE-<version>-win.zip`: unzip it and run `Dashboard RTE.exe`. The zip embeds the fake `Simu 1` and `Simu 2` (`resources/sample-data`) and the client documents (`Documentation`).

Environment variables of the exe:
- `DASHBOARD_DATA_ROOT`: data root at startup;
- `DASHBOARD_DUCKDB_MEMORY`, `DASHBOARD_DUCKDB_THREADS`: DuckDB limits;
- `DASHBOARD_LLM_PROFILES`: local JSON file of preconfigured LLM providers, keys included (demo aid; never shipped, never committed; also read by `cli.ts`);
- `DASHBOARD_SCREENSHOT` (`<file.png>`), `DASHBOARD_SCREENSHOT_DELAY`: take a screenshot, then quit.

## CI and releases (GitHub Actions)

- `.github/workflows/ci.yml`: on every push to `poc` or `main` and on pull requests, typecheck, lint and tests on Windows.
- `.github/workflows/release.yml`: on a pushed tag `v<version>` (it must match `package.json`), the same checks, then `gen:data`, build and `electron-builder --publish never`; the zip is attached to a **draft** release, published by hand on GitHub. Built from the repository only: no LLM profile, key or internal URL in the zip.

To release: set the version in `package.json` (`npm version <x.y.z> --no-git-tag-version`), commit, then `git tag v<x.y.z>` and push the branch and the tag.

## Scripts

- `scripts/probe-llm.mjs`: probes an LLM server (protocol, tool calling).
- `scripts/check-exe-assistant.mjs`: drives the running exe through `/api` (`--demo`, `--prompts`; `--fresh` starts a new conversation before each request).
- `scripts/measure-volume.mjs`: volume test.
- `scripts/check-derived.mjs`: derived tables and quantiles compared with direct DuckDB queries, with times (`node scripts/check-derived.mjs [dataRoot] [areaView] [threads] [memoryLimit]`).
- `scripts/render-diagram.mjs`: architecture diagram to PNG.

## Checks

`npm run typecheck`, `npm run lint` and `npm test` (Vitest, `tests/`: actions, computed column allowlist against a real DuckDB, attached files, derived tables; no LLM). Assistant and end-to-end checks are one-off Node scripts, described in `docs/JOURNAL.md`, and `scripts/check-exe-assistant.mjs`. A Perspective client under Node sends no `Origin` header: such scripts add `""` to the backend's `extraOrigins`.
