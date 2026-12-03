// Builds the plugin catalog (shared/plugins.ts) from the plugin elements themselves: their static config and
// Style-tab schemas. A plugin element answers these calls without being attached to a viewer.
// The schemas may depend on the current values (e.g. a color is only offered once a color mode is chosen):
// each one is read with no value, then once per value of each of its Enum settings, and the fields merged.
import "@perspective-dev/viewer";
import "@perspective-dev/viewer-datagrid";
import "@perspective-dev/viewer-charts";
import { COLUMN_TYPES, type PluginCatalog, type PluginInfo, type StyleField } from "../shared/plugins.ts";

/** Plugins offered to the assistant (maps: later). */
const PLUGIN_TAGS = [
  "perspective-viewer-datagrid",
  "perspective-viewer-charts-y-line",
  "perspective-viewer-charts-y-bar",
  "perspective-viewer-charts-x-bar",
  "perspective-viewer-charts-y-area",
  "perspective-viewer-charts-y-scatter",
  "perspective-viewer-charts-line",
  "perspective-viewer-charts-scatter",
  "perspective-viewer-charts-density",
  "perspective-viewer-charts-heatmap",
  "perspective-viewer-charts-treemap",
  "perspective-viewer-charts-sunburst",
  "perspective-viewer-charts-candlestick",
  "perspective-viewer-charts-ohlc",
];

const ALIGN = ["top-left", "top", "top-right", "left", "center", "right", "bottom-left", "bottom", "bottom-right"];
const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];

type RawField = Record<string, unknown> & { kind: string };
type Schema = { fields: RawField[] } | undefined;
type StaticConfig = {
  name: string;
  config_column_names?: string[];
  min_config_columns?: number | null;
  group_by_role?: string | null;
  split_by_role?: string | null;
  group_rollup_modes?: string[];
  split_rollup_modes?: string[];
};
type PluginElement = HTMLElement & {
  get_static_config(): StaticConfig;
  plugin_config_schema?(viewConfig?: Record<string, unknown>, current?: Record<string, unknown> | null): Schema;
  column_config_schema?(
    viewType: string,
    group: string | undefined,
    column: string,
    current: Record<string, unknown> | null,
    viewerConfig?: Record<string, unknown>,
    pluginConfig?: Record<string, unknown> | null,
  ): Schema;
};

/** Leaf settings of a schema (groups flattened, a Font field split into its four settings). */
function leaves(fields: RawField[] | undefined): StyleField[] {
  const out: StyleField[] = [];
  for (const f of fields ?? []) {
    const key = typeof f.key === "string" ? f.key : undefined;
    const base = f.default === undefined ? {} : { default: f.default };
    if (f.kind === "Group") out.push(...leaves(f.fields as RawField[]));
    else if (f.kind === "Font") {
      if (key) out.push({ key, kind: "Text", ...base });
      const size = f.size as { key: string; default?: number; min?: number; max?: number } | undefined;
      if (size) out.push({ key: size.key, kind: "Number", default: size.default, min: size.min, max: size.max });
      for (const flag of ["bold", "italic"]) {
        const b = f[flag] as { key: string; default?: boolean } | undefined;
        if (b) out.push({ key: b.key, kind: "Bool", default: b.default });
      }
    } else if (f.kind === "Enum" && key) {
      out.push({ key, kind: "Enum", ...base, values: ((f.variants as { value: string }[]) ?? []).map((v) => v.value) });
    } else if (f.kind === "Alignment" && key) out.push({ key, kind: "Alignment", ...base, values: f.corners === true ? CORNERS : ALIGN });
    else if (f.kind === "Number" && key) out.push({ key, kind: "Number", ...base, min: f.min as number | undefined, max: f.max as number | undefined });
    else if ((f.kind === "GradientStops" || f.kind === "Palette") && key) out.push({ key, kind: "Color", ...base });
    else if (f.kind === "NumberFormat") out.push({ key: key ?? "number_format", kind: "NumberFormat" });
    else if (f.kind === "DatetimeFormat") out.push({ key: key ?? "date_format", kind: "DatetimeFormat" });
    else if (key) out.push({ key, kind: f.kind, ...base });
  }
  return out;
}

/** Fields of `read(current)` for no value and for each value of each Enum setting, merged by key. */
function merged(read: (current: Record<string, unknown>) => Schema): StyleField[] {
  const byKey = new Map<string, StyleField>();
  const add = (fields: StyleField[]) => {
    for (const f of fields) if (!byKey.has(f.key)) byKey.set(f.key, f);
  };
  const first = leaves(read({})?.fields);
  add(first);
  for (const f of first) if (f.kind === "Enum") for (const value of f.values ?? []) add(leaves(read({ [f.key]: value })?.fields));
  return [...byKey.values()];
}

function pluginInfo(el: PluginElement): PluginInfo {
  const s = el.get_static_config();
  const slots = s.config_column_names ?? ["Columns"];
  const viewConfigs = [{ plugin: s.name }, { plugin: s.name, group_by: ["g"], split_by: ["s"] }];
  const pluginFields = new Map<string, StyleField>();
  for (const vc of viewConfigs)
    for (const f of merged((current) => el.plugin_config_schema?.(vc, current))) if (!pluginFields.has(f.key)) pluginFields.set(f.key, f);
  const columnFields: PluginInfo["columnFields"] = {};
  for (const slot of slots) {
    columnFields[slot] = {};
    for (const type of COLUMN_TYPES) {
      const fields = merged((current) => el.column_config_schema?.(type, slot, "column", current, { plugin: s.name }, {}));
      if (fields.length > 0) columnFields[slot][type] = fields;
    }
  }
  return {
    name: s.name,
    slots,
    minColumns: s.min_config_columns ?? null,
    groupByRole: s.group_by_role ?? null,
    splitByRole: s.split_by_role ?? null,
    groupRollupModes: s.group_rollup_modes ?? ["rollup", "flat"],
    splitRollupModes: s.split_rollup_modes ?? ["flat"],
    pluginFields: [...pluginFields.values()],
    columnFields,
  };
}

/** The catalog of the plugins offered to the assistant; a plugin that fails to answer is left out. */
export async function buildPluginCatalog(): Promise<PluginCatalog> {
  const catalog: PluginCatalog = [];
  for (const tag of PLUGIN_TAGS) {
    await customElements.whenDefined(tag);
    try {
      catalog.push(pluginInfo(document.createElement(tag) as PluginElement));
    } catch (e) {
      console.warn(`plugin catalog: ${tag} left out`, e);
    }
  }
  return catalog;
}
