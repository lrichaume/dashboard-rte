// Hybrid Perspective virtual server handler on DuckDB (ported from reference/spike/handlers.mjs).
// - flat view (no group_by / split_by): a SQL view, nothing is copied (the stock DuckDBHandler would copy
//   the whole file into a temporary table);
// - grouped view: the stock DuckDBHandler (temporary table: the aggregate is small and not recomputed on scroll).
// Relies on DuckDBHandler internals (`sqlBuilder`): re-check on every Perspective update.
import { wasmModule, type VirtualServerHandler } from "@perspective-dev/client";
import { DuckDBHandler } from "@perspective-dev/client/virtual_servers/duckdb";
import type { NodeApiConnection } from "./duckdb.ts";

type Internals = { sqlBuilder: InstanceType<typeof wasmModule.GenericSQLVirtualServerModel> };
type H = DuckDBHandler;

function makeStockHandler(conn: NodeApiConnection): H {
  // DuckDBHandler is typed for duckdb-wasm (not installed, so `any`); NodeApiConnection mimics what it uses.
  return new DuckDBHandler(conn, wasmModule as unknown as ConstructorParameters<typeof DuckDBHandler>[1]);
}

function makeViewHandler(conn: NodeApiConnection): H {
  const h = makeStockHandler(conn);
  const internals = h as unknown as Internals;
  // TEMPORARY VIEW (not VIEW): DuckDBHandler.getHostedTables() hides temporary relations, so per-viewer
  // views do not show up as tables.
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
  // the SQL builder emits DROP TABLE, invalid for a view
  h.viewDelete = async (viewId: string) => {
    await conn.query(`DROP VIEW IF EXISTS ${internals.sqlBuilder.quoteEntity(viewId)}`);
  };
  return h;
}

export class HybridHandler implements VirtualServerHandler {
  private readonly grouped: H;
  private readonly flat: H;
  private readonly kind = new Map<string, "flat" | "grouped">();

  constructor(conn: NodeApiConnection) {
    this.grouped = makeStockHandler(conn);
    this.flat = makeViewHandler(conn);
  }

  private pick(viewId: string): H {
    return this.kind.get(viewId) === "flat" ? this.flat : this.grouped;
  }

  getFeatures() { return this.grouped.getFeatures(); }
  getHostedTables() { return this.grouped.getHostedTables(); }
  tableSchema(...a: Parameters<H["tableSchema"]>) { return this.grouped.tableSchema(...a); }
  tableSize(...a: Parameters<H["tableSize"]>) { return this.grouped.tableSize(...a); }
  tableDescribe(...a: Parameters<H["tableDescribe"]>) { return this.grouped.tableDescribe(...a); }

  tableMakeView(...a: Parameters<H["tableMakeView"]>) {
    const [, viewId, config] = a;
    const flat = !config.group_by?.length && !config.split_by?.length;
    this.kind.set(viewId, flat ? "flat" : "grouped");
    return this.pick(viewId).tableMakeView(...a);
  }

  viewColumnSize(...a: Parameters<H["viewColumnSize"]>) { return this.pick(a[0]).viewColumnSize(...a); }
  viewSize(...a: Parameters<H["viewSize"]>) { return this.pick(a[0]).viewSize(...a); }
  viewExpand(...a: Parameters<H["viewExpand"]>) { return this.pick(a[0]).viewExpand(...a); }
  viewCollapse(...a: Parameters<H["viewCollapse"]>) { return this.pick(a[0]).viewCollapse(...a); }
  viewSetDepth(...a: Parameters<H["viewSetDepth"]>) { return this.pick(a[0]).viewSetDepth(...a); }
  viewMakeTable(...a: Parameters<H["viewMakeTable"]>) { return this.pick(a[0]).viewMakeTable(...a); }
  viewGetMinMax(...a: Parameters<H["viewGetMinMax"]>) { return this.pick(a[0]).viewGetMinMax(...a); }
  viewGetData(...a: Parameters<H["viewGetData"]>) { return this.pick(a[0]).viewGetData(...a); }

  async viewDelete(viewId: string) {
    await this.pick(viewId).viewDelete(viewId);
    this.kind.delete(viewId);
  }
}
