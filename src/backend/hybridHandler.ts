// Hybrid Perspective virtual server handler on DuckDB (ported from reference/spike/handlers.mjs).
// - flat view (no group_by / split_by): a SQL view, nothing is copied (the stock DuckDBHandler would copy
//   the whole file into a temporary table);
// - grouped view: the stock DuckDBHandler (temporary table: the aggregate is small and not recomputed on scroll).
// One DuckDB connection per view: a connection runs one query at a time, so with a single connection a heavy
// chart blocked every other one (volume test, J2). A view's temporary table or view only exists on the
// connection that created it, so the view keeps it until it is deleted; deleting a view interrupts its
// running query. Table-level calls (list, schema, size) each use a short-lived connection.
// Relies on DuckDBHandler internals (`sqlBuilder`, and the fact that it holds no other per-view state):
// re-check on every Perspective update.
import { wasmModule, type VirtualServerHandler } from "@perspective-dev/client";
import { DuckDBHandler } from "@perspective-dev/client/virtual_servers/duckdb";
import { QUANTILE_AGGREGATES, sqlIdent, type NodeApiConnection } from "./duckdb.ts";

type SqlBuilder = InstanceType<typeof wasmModule.GenericSQLVirtualServerModel>;
type Internals = { sqlBuilder: SqlBuilder };
type H = DuckDBHandler;
/** The two methods DuckDBHandler calls on its connection. */
type SqlConnection = Pick<NodeApiConnection, "query" | "useUnsafe">;

/** Epoch milliseconds -> DuckDB literal: "2026-01-02" (date) or "2026-01-02 23:00:00.000" (datetime), in UTC. */
function dateLiteral(value: unknown, type: string): unknown {
  if (Array.isArray(value)) return value.map((v) => dateLiteral(v, type));
  if (typeof value !== "number") return value;
  const iso = new Date(value).toISOString();
  return type === "date" ? iso.slice(0, 10) : iso.slice(0, 23).replace("T", " ");
}

/**
 * The viewer sends date filter values as epoch milliseconds, which the SQL builder writes as integers: DuckDB
 * then refuses the comparison ("Cannot compare values of type TIMESTAMP and type INTEGER", or "Unimplemented
 * type for cast (BIGINT -> TIMESTAMP)" with ==). They become date strings, read in UTC like the timestamps
 * sent to the viewer (duckdb.ts), so a filter matches what the grid shows.
 */
async function withDateFilters<C extends { filter?: unknown }>(
  config: C,
  schema: () => Promise<Record<string, string>>,
): Promise<C> {
  const filters = Array.isArray(config.filter) ? (config.filter as unknown[][]) : [];
  const numeric = (v: unknown) => typeof v === "number" || (Array.isArray(v) && v.some((x) => typeof x === "number"));
  if (!filters.some((f) => numeric(f[2]))) return config;
  const types = await schema();
  const filter = filters.map(([column, op, value, ...rest]) => {
    const type = types[String(column)];
    return type === "date" || type === "datetime" ? [column, op, dateLiteral(value, type), ...rest] : [column, op, value, ...rest];
  });
  return { ...config, filter };
}

type SortableConfig = { group_by?: string[]; split_by?: string[]; columns?: (string | null)[]; sort?: unknown[][]; aggregates?: Record<string, unknown> };

/**
 * Sort on a group_by column that is not displayed (e.g. a sort by `view_date` kept from the flat grid, then
 * `group_by view_date`). The SQL builder sorts the groups by the column's aggregate: `count` by default for a
 * date, equal for every group, so the groups came back in any order (zigzag curve). Without an aggregate it
 * sorts by the group value itself (`any_value`). With a `split_by` it would compute `sum(any_value(date))`,
 * which DuckDB refuses: the sort is then dropped, and the groups stay in ascending order.
 */
function withGroupSort<C extends SortableConfig>(config: C): C {
  const shown = new Set(config.columns ?? []);
  const groupSorted = (s: unknown[]) => config.group_by?.includes(String(s[0])) && !shown.has(String(s[0]));
  const sort = config.sort ?? [];
  if (!config.group_by?.length || !sort.some(groupSorted)) return config;
  if (config.split_by?.length) return { ...config, sort: sort.filter((s) => !groupSorted(s)) };
  const aggregates = { ...config.aggregates };
  for (const s of sort) if (groupSorted(s)) delete aggregates[String(s[0])];
  return { ...config, aggregates };
}

function makeStockHandler(conn: SqlConnection): H {
  // DuckDBHandler is typed for duckdb-wasm (not installed, so `any`); NodeApiConnection mimics what it uses.
  return new DuckDBHandler(conn, wasmModule as unknown as ConstructorParameters<typeof DuckDBHandler>[1]);
}

/**
 * Table handler with the "unordered" SQL builder. The stock builder orders rows by `rowid`, which our tables
 * (DuckDB views over files) do not have (Binder Error): in a window's subquery, and in a view with `split_by`
 * and no `group_by` (e.g. one bar per simu, without grouping). The unordered builder leaves it out; a grouped
 * result is ordered by its row path anyway, and our files have no meaningful row order.
 */
function makeUnorderedHandler(conn: SqlConnection): H {
  const h = makeStockHandler(conn);
  const internals = h as unknown as Internals;
  internals.sqlBuilder.free();
  internals.sqlBuilder = new wasmModule.GenericSQLVirtualServerModel({
    create_entity: "TEMPORARY TABLE",
    column_separator: "|",
    like_escape_clause: "\\",
    regex_fn: "regexp_matches",
    expand_collapse: true,
    unordered: true,
  });
  return h;
}

/** Largest row count reported for a flat view (a 154-million-row file displays fine, 6.75 billion does not). */
const FLAT_ROW_CAP = 100_000_000;

function makeViewHandler(conn: SqlConnection): H {
  const h = makeStockHandler(conn);
  const internals = h as unknown as Internals;
  internals.sqlBuilder.free();
  // TEMPORARY VIEW (not VIEW): DuckDBHandler.getHostedTables() hides temporary relations.
  internals.sqlBuilder = new wasmModule.GenericSQLVirtualServerModel({
    create_entity: "TEMPORARY VIEW",
    column_separator: "|",
    like_escape_clause: "\\",
    regex_fn: "regexp_matches",
    unordered: true,
  });
  const base = h.getFeatures();
  h.getFeatures = () => ({ ...base, expand_collapse: false, unordered: true });
  // DuckDBHandler.viewColumnSize() subtracts 1 for the "__HIDDEN__" column that only the expand/collapse
  // builder adds: with this builder, the last column would disappear. Flat views have no row path either.
  h.viewColumnSize = async (viewId: string) => {
    const t = await conn.query(`SELECT * FROM ${internals.sqlBuilder.quoteEntity(viewId)} LIMIT 0`);
    return t.schema.fields.filter((f) => !f.name.startsWith("__")).length;
  };
  // The Datagrid stays empty for a flat view of several billion rows (it counts them but never asks for data):
  // the reported size is capped, so the grid shows the first rows. Filters and groupings still see every row.
  h.viewSize = async (viewId: string) => {
    const t = await conn.query(`SELECT COUNT(*) AS n FROM (SELECT 1 FROM ${internals.sqlBuilder.quoteEntity(viewId)} LIMIT ${FLAT_ROW_CAP + 1})`);
    return Math.min(Number(t.getChildAt(0)?.get(0) ?? 0), FLAT_ROW_CAP);
  };
  // the SQL builder emits DROP TABLE, invalid for a view
  h.viewDelete = async (viewId: string) => {
    await conn.query(`DROP VIEW IF EXISTS ${internals.sqlBuilder.quoteEntity(viewId)}`);
  };
  return h;
}

/** Each query on a new connection, closed afterwards: never waits behind a view's query. */
function shortLived(connect: () => Promise<NodeApiConnection>): SqlConnection {
  const once = async <T>(fn: (c: NodeApiConnection) => Promise<T>): Promise<T> => {
    const c = await connect();
    try {
      return await fn(c);
    } finally {
      c.close();
    }
  };
  return {
    query: (sql) => once((c) => c.query(sql)),
    useUnsafe: (fn) => once((c) => c.useUnsafe(fn)),
  };
}

/** A view, its connection, and its calls in flight (a connection is only closed once idle). */
type ViewEntry = { conn: NodeApiConnection; handler: H; pending: Set<Promise<unknown>>; deleting: boolean };

export class HybridHandler implements VirtualServerHandler {
  private readonly connect: () => Promise<NodeApiConnection>;
  /** Table-level calls (no view state): short-lived connections. */
  private readonly tables: H;
  private readonly views = new Map<string, ViewEntry>();

  /** `connect`: a new connection to the DuckDB instance (cheap). */
  constructor(connect: () => Promise<NodeApiConnection>) {
    this.connect = connect;
    // table-level calls include the dry run of a view's config (tableDescribe): same builder as the views
    this.tables = makeUnorderedHandler(shortLived(connect));
  }

  /** Runs a call of a view on its handler, tracked until it settles. */
  private run<T>(viewId: string, fn: (h: H) => Promise<T>): Promise<T> {
    const entry = this.views.get(viewId);
    if (entry === undefined || entry.deleting) return Promise.reject(new Error(`unknown view "${viewId}"`));
    const p = fn(entry.handler);
    entry.pending.add(p);
    const done = () => entry.pending.delete(p);
    p.then(done, done);
    return p;
  }

  /** DuckDBHandler's features, plus the quantile aggregates on numbers (macros: see duckdb.ts). */
  getFeatures() {
    const features = this.tables.getFeatures();
    const quantiles = ["median", ...Object.keys(QUANTILE_AGGREGATES)];
    const { integer = [], float = [] } = features.aggregates ?? {};
    return { ...features, aggregates: { ...features.aggregates, integer: [...integer, ...quantiles], float: [...float, ...quantiles] } };
  }
  getHostedTables() { return this.tables.getHostedTables(); }
  // the virtual server also calls these with a view id (schema of a view): its temporary relation only
  // exists on the view's connection
  tableSchema(...a: Parameters<H["tableSchema"]>) {
    return this.views.has(a[0]) ? this.run(a[0], (h) => h.tableSchema(...a)) : this.tables.tableSchema(...a);
  }
  tableSize(...a: Parameters<H["tableSize"]>) {
    return this.views.has(a[0]) ? this.run(a[0], (h) => h.tableSize(...a)) : this.tables.tableSize(...a);
  }
  async tableDescribe(...a: Parameters<H["tableDescribe"]>) {
    const [id, raw] = a;
    if (this.views.has(id)) return this.run(id, (h) => h.tableDescribe(...a));
    const config = await withDateFilters(raw, () => this.tables.tableSchema(id));
    return this.tables.tableDescribe(id, config);
  }

  async tableMakeView(...a: Parameters<H["tableMakeView"]>) {
    const [tableId, viewId] = a;
    const config = await withDateFilters(a[2], () => this.tables.tableSchema(tableId));
    const flat = !config.group_by?.length && !config.split_by?.length;
    const conn = await this.connect();
    const windows = Object.keys(config.windows ?? {}).length > 0;
    const splitOnly = !config.group_by?.length;
    const handler = flat ? makeViewHandler(conn) : windows || splitOnly ? makeUnorderedHandler(conn) : makeStockHandler(conn);
    this.views.set(viewId, { conn, handler, pending: new Set(), deleting: false });
    try {
      await this.run(viewId, (h) => h.tableMakeView(tableId, viewId, withGroupSort(config)));
    } catch (e) {
      await this.release(viewId);
      throw e;
    }
  }

  viewColumnSize(...a: Parameters<H["viewColumnSize"]>) { return this.run(a[0], (h) => h.viewColumnSize(...a)); }
  viewSize(...a: Parameters<H["viewSize"]>) { return this.run(a[0], (h) => h.viewSize(...a)); }
  viewExpand(...a: Parameters<H["viewExpand"]>) { return this.run(a[0], (h) => h.viewExpand(...a)); }
  viewCollapse(...a: Parameters<H["viewCollapse"]>) { return this.run(a[0], (h) => h.viewCollapse(...a)); }
  viewSetDepth(...a: Parameters<H["viewSetDepth"]>) { return this.run(a[0], (h) => h.viewSetDepth(...a)); }
  viewMakeTable(...a: Parameters<H["viewMakeTable"]>) { return this.run(a[0], (h) => h.viewMakeTable(...a)); }
  /**
   * With a `split_by`, the Datagrid asks the min / max of a column by its base name (`metric_value`, to scale
   * its bars), but the view only has the split columns (`Simu 1|metric_value`...): the stock query fails and
   * every bar is drawn full. The base name is then taken over all its split columns.
   */
  viewGetMinMax(...a: Parameters<H["viewGetMinMax"]>) {
    const [viewId, column, config] = a;
    return this.run(viewId, async (h) => {
      if (!config.split_by?.length || column.includes("|")) return h.viewGetMinMax(...a);
      const split = Object.keys(await h.tableSchema(viewId)).filter((c) => c.endsWith(`|${column}`));
      const entry = this.views.get(viewId);
      if (split.length === 0 || entry === undefined) return h.viewGetMinMax(...a);
      const min = split.map((c) => `MIN(${sqlIdent(c)})`).join(", ");
      const max = split.map((c) => `MAX(${sqlIdent(c)})`).join(", ");
      const [row] = await entry.conn.rows(`SELECT LEAST(${min}) AS lo, GREATEST(${max}) AS hi FROM ${sqlIdent(viewId)}`);
      const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
      return { min: num(row?.lo), max: num(row?.hi) };
    });
  }
  viewGetData(...a: Parameters<H["viewGetData"]>) { return this.run(a[0], (h) => h.viewGetData(...a)); }

  /**
   * Closed or replaced chart: stops the view's running query, waits for its calls to settle, then closes its
   * connection (its temporary table or view goes with it).
   */
  async viewDelete(viewId: string) {
    await this.release(viewId);
  }

  /** Stops the running queries of all views (data root change, shutdown). */
  interrupt() {
    for (const { conn } of this.views.values()) conn.interrupt();
  }

  /** Closes all view connections, once idle (data root change, shutdown). */
  async close() {
    await Promise.all([...this.views.keys()].map((viewId) => this.release(viewId)));
    (this.tables as unknown as Internals).sqlBuilder.free();
  }

  private async release(viewId: string) {
    const entry = this.views.get(viewId);
    if (entry === undefined || entry.deleting) return;
    entry.deleting = true;
    entry.conn.interrupt();
    await Promise.allSettled([...entry.pending]);
    this.views.delete(viewId);
    (entry.handler as unknown as Internals).sqlBuilder.free();
    entry.conn.close();
  }
}
