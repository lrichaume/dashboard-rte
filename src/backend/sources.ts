// Data sources: the simulation folders opened by the user, all direct subfolders of the data root.
// - one DuckDB view per data file (read_parquet / read_csv: nothing is loaded in memory);
// - one combined view per view type (same file name) across the opened folders, with a `simu` column:
//   `UNION ALL BY NAME`, since column order differs between files (and types may differ: DuckDB promotes
//   them, e.g. BIGINT and VARCHAR give VARCHAR).
// View names are safe identifiers ([a-z0-9_]); Perspective exposes them as `memory.<name>`.
import { readdirSync, realpathSync, type Dirent } from "node:fs";
import path from "node:path";
import type { CombinedInfo, FolderInfo, Sources } from "../shared/api.ts";
import { sqlIdent, sqlString, type NodeApiConnection } from "./duckdb.ts";

const READERS: Record<string, string> = { ".parquet": "read_parquet", ".csv": "read_csv" };
const COMBINED_PREFIX = "all";

type OpenFile = { view: string; file: string; base: string };
type OpenFolder = { name: string; id: string; files: OpenFile[] };

/** Safe identifier part: lowercase, [a-z0-9_], starting with a letter. */
function identPart(s: string): string {
  const id = s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(id) ? id : `s_${id}`;
}

function unique(id: string, taken: Set<string>): string {
  let out = id;
  for (let k = 2; taken.has(out); k++) out = `${id}_${k}`;
  return out;
}

const perspectiveTable = (view: string) => `memory.${view}`;

function dataFiles(dir: string): Dirent[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && path.extname(e.name).toLowerCase() in READERS)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export class SourceRegistry {
  readonly root: string;
  private readonly conn: NodeApiConnection;
  private readonly folders: OpenFolder[] = [];
  private combined: CombinedInfo[] = [];
  /** DDL statements are serialized: two concurrent openFolder calls would race on the combined views. */
  private queue: Promise<unknown> = Promise.resolve();

  /** `conn` should be a dedicated connection (views it creates are visible to the handler's connection). */
  constructor(conn: NodeApiConnection, root: string) {
    this.conn = conn;
    this.root = realpathSync.native(root);
  }

  /** Direct subfolders of the root that contain at least one data file. */
  available(): string[] {
    return readdirSync(this.root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && dataFiles(path.join(this.root, e.name)).length > 0)
      .map((e) => e.name)
      .sort((a, b) => a.localeCompare(b));
  }

  get(): Omit<Sources, "epoch" | "canChooseRoot"> {
    return {
      root: this.root,
      available: this.available(),
      folders: this.folders.map((f) => this.folderInfo(f)),
      combined: this.combined,
    };
  }

  openFolder(requested: string): Promise<FolderInfo> {
    return this.serialize(async () => {
      const dir = this.resolveFolder(requested);
      const name = path.basename(dir); // actual case on disk (Windows names are case-insensitive)
      const existing = this.folders.find((f) => f.name === name);
      if (existing) return this.folderInfo(existing);

      const folder: OpenFolder = { name, id: unique(identPart(name), new Set(this.folders.map((f) => f.id))), files: [] };
      const views = new Set<string>();
      try {
        for (const entry of dataFiles(dir)) {
          const ext = path.extname(entry.name).toLowerCase();
          const base = path.basename(entry.name, path.extname(entry.name));
          const view = unique(`${folder.id}__${identPart(base)}`, views);
          views.add(view);
          await this.conn.run(`CREATE VIEW ${sqlIdent(view)} AS SELECT * FROM ${READERS[ext]}(${sqlString(path.join(dir, entry.name))})`);
          folder.files.push({ view, file: entry.name, base });
        }
      } catch (e) {
        for (const f of folder.files) await this.conn.run(`DROP VIEW IF EXISTS ${sqlIdent(f.view)}`);
        throw new Error(`cannot open folder "${name}": ${e instanceof Error ? e.message : String(e)}`, { cause: e });
      }
      this.folders.push(folder);
      await this.rebuildCombined();
      return this.folderInfo(folder);
    });
  }

  closeFolder(name: string): Promise<null> {
    return this.serialize(async () => {
      const index = this.folders.findIndex((f) => f.name === name);
      if (index < 0) throw new Error(`folder "${name}" is not open`);
      const [folder] = this.folders.splice(index, 1);
      // combined views first: they reference the per-file views
      await this.rebuildCombined();
      for (const f of folder.files) await this.conn.run(`DROP VIEW IF EXISTS ${sqlIdent(f.view)}`);
      return null;
    });
  }

  /** Names of all the tables exposed to Perspective (per file and combined). */
  tables(): Set<string> {
    return new Set([
      ...this.folders.flatMap((f) => f.files.map((x) => perspectiveTable(x.view))),
      ...this.combined.map((c) => c.table),
    ]);
  }

  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** `name` must be a direct subfolder of the root: no separator, no "..", no link out of the root. */
  private resolveFolder(name: string): string {
    if (typeof name !== "string" || name === "" || name === "." || name === ".." || /[\\/:]/.test(name))
      throw new Error(`invalid folder name "${String(name)}"`);
    let real: string;
    try {
      real = realpathSync.native(path.join(this.root, name));
    } catch {
      throw new Error(`folder "${name}" not found in the data root`);
    }
    if (path.dirname(real) !== this.root) throw new Error(`folder "${name}" is outside the data root`);
    if (dataFiles(real).length === 0) throw new Error(`folder "${name}" contains no .parquet or .csv file`);
    return real;
  }

  private folderInfo(f: OpenFolder): FolderInfo {
    return { name: f.name, tables: f.files.map((x) => ({ table: perspectiveTable(x.view), label: x.base, file: x.file })) };
  }

  /** (Re)creates one combined view per file name present in at least one opened folder; drops the others. */
  private async rebuildCombined() {
    const byBase = new Map<string, { simu: string; view: string }[]>();
    for (const folder of this.folders)
      for (const f of folder.files) byBase.set(f.base, [...(byBase.get(f.base) ?? []), { simu: folder.name, view: f.view }]);

    const next: CombinedInfo[] = [];
    const taken = new Set<string>();
    for (const [base, parts] of [...byBase].sort(([a], [b]) => a.localeCompare(b))) {
      const view = unique(`${COMBINED_PREFIX}__${identPart(base)}`, taken);
      taken.add(view);
      const select = parts.map((p) => `SELECT ${sqlString(p.simu)} AS simu, * FROM ${sqlIdent(p.view)}`).join(" UNION ALL BY NAME ");
      await this.conn.run(`CREATE OR REPLACE VIEW ${sqlIdent(view)} AS ${select}`);
      next.push({ table: perspectiveTable(view), label: base, simus: parts.map((p) => p.simu) });
    }
    const kept = new Set(next.map((c) => c.table));
    for (const old of this.combined)
      if (!kept.has(old.table)) await this.conn.run(`DROP VIEW IF EXISTS ${sqlIdent(old.table.slice("memory.".length))}`);
    this.combined = next;
  }
}
