// Variantes du DuckDBHandler de Perspective, communes a Node (DuckDB natif) et au navigateur (DuckDB-WASM).
// - makeViewHandler : vues SQL au lieu de tables temporaires (rien n'est materialise)
// - HybridHandler : vue SQL pour une vue a plat, table temporaire pour une vue groupee
import { DuckDBHandler } from "@perspective-dev/client/virtual_servers/duckdb";

export function makeViewHandler(dbc, GenericSQLVirtualServerModel, mod) {
  const h = new DuckDBHandler(dbc, mod);
  // classe prise sur le generateur existant : deja liee au module WebAssembly initialise
  h.sqlBuilder = new h.sqlBuilder.constructor({
    create_entity: "VIEW", column_separator: "|", like_escape_clause: "\\", regex_fn: "regexp_matches", unordered: true,
  });
  const base = h.getFeatures();
  h.getFeatures = () => ({ ...base, expand_collapse: false, unordered: true });
  // le generateur SQL emet DROP TABLE, invalide pour une vue
  h.viewDelete = async (viewId) => { await dbc.query(`DROP VIEW IF EXISTS ${h.sqlBuilder.quoteEntity(viewId)}`); };
  return h;
}

export class HybridHandler {
  constructor(grouped, flat) { this.grouped = grouped; this.flat = flat; this.kind = new Map(); }
  pick(viewId) { return this.kind.get(viewId) === "flat" ? this.flat : this.grouped; }
  getFeatures() { return this.grouped.getFeatures(); }
  getHostedTables() { return this.grouped.getHostedTables(); }
  tableSchema(t, c) { return this.grouped.tableSchema(t, c); }
  tableSize(t) { return this.grouped.tableSize(t); }
  tableDescribe(t, c) { return this.grouped.tableDescribe(t, c); }
  tableMakeView(t, v, c) {
    const flat = !(c.group_by?.length) && !(c.split_by?.length);
    this.kind.set(v, flat ? "flat" : "grouped");
    return this.pick(v).tableMakeView(t, v, c);
  }
  viewColumnSize(v, c) { return this.pick(v).viewColumnSize(v, c); }
  viewSize(v) { return this.pick(v).viewSize(v); }
  viewExpand(v, c, r) { return this.pick(v).viewExpand(v, c, r); }
  viewCollapse(v, c, r) { return this.pick(v).viewCollapse(v, c, r); }
  viewSetDepth(v, c, d) { return this.pick(v).viewSetDepth(v, c, d); }
  viewMakeTable(v, t, c, s) { return this.pick(v).viewMakeTable(v, t, c, s); }
  async viewDelete(v) { const r = await this.pick(v).viewDelete(v); this.kind.delete(v); return r; }
  viewGetMinMax(v, col, c) { return this.pick(v).viewGetMinMax(v, col, c); }
  viewGetData(v, c, s, w, d) { return this.pick(v).viewGetData(v, c, s, w, d); }
}

export function makeHandler(mode, dbc, GenericSQLVirtualServerModel, mod) {
  if (mode === "stock") return new DuckDBHandler(dbc, mod);
  if (mode === "view") return makeViewHandler(dbc, GenericSQLVirtualServerModel, mod);
  return new HybridHandler(new DuckDBHandler(dbc, mod), makeViewHandler(dbc, GenericSQLVirtualServerModel, mod));
}
