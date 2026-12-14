// Plugin catalog sent by the UI (shared/plugins.ts): checked on arrival, summarized for the LLM (one line of
// roles per plugin in the system prompt, the styling settings on demand with get_style_schema), and used to
// check the styling settings the LLM gives (plugin_config, columns_config).
import { COLUMN_TYPES, type CatalogColumnType, type PluginCatalog, type PluginInfo, type StyleField } from "../../shared/plugins.ts";
import { ToolError } from "./errors.ts";

const MAX_PLUGINS = 40;
const MAX_FIELDS = 80;
const NAME_RE = /^[A-Za-z0-9 /_.()-]{1,60}$/;

// ---------- checks of the catalog sent by the UI (network input)

function name(v: unknown, what: string): string {
  if (typeof v !== "string" || !NAME_RE.test(v)) throw new Error(`plugin catalog: invalid ${what}`);
  return v;
}
const names = (v: unknown, what: string): string[] => {
  if (!Array.isArray(v) || v.length > 20) throw new Error(`plugin catalog: invalid ${what}`);
  return v.map((x) => name(x, what));
};
const optName = (v: unknown, what: string) => (v === null || v === undefined ? null : name(v, what));
const optNumber = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

function fields(v: unknown): StyleField[] {
  if (!Array.isArray(v) || v.length > MAX_FIELDS) throw new Error("plugin catalog: invalid fields");
  return v.map((f: unknown) => {
    if (typeof f !== "object" || f === null) throw new Error("plugin catalog: invalid field");
    const r = f as Record<string, unknown>;
    const out: StyleField = { key: name(r.key, "field key"), kind: name(r.kind, "field kind") };
    const d = r.default;
    if (typeof d === "string" || typeof d === "number" || typeof d === "boolean") out.default = typeof d === "string" ? d.slice(0, 200) : d;
    if (r.values !== undefined) out.values = names(r.values, "field values");
    if (optNumber(r.min) !== undefined) out.min = optNumber(r.min);
    if (optNumber(r.max) !== undefined) out.max = optNumber(r.max);
    return out;
  });
}

/** Checks the catalog received from the UI; throws on anything unexpected. */
export function parseCatalog(value: unknown): PluginCatalog {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PLUGINS) throw new Error("plugin catalog: must be a list of plugins");
  return value.map((p: unknown) => {
    if (typeof p !== "object" || p === null) throw new Error("plugin catalog: invalid plugin");
    const r = p as Record<string, unknown>;
    const slots = names(r.slots, "slots");
    const columnFields: PluginInfo["columnFields"] = {};
    const cf = (r.columnFields ?? {}) as Record<string, unknown>;
    for (const slot of slots) {
      const perType = (cf[slot] ?? {}) as Record<string, unknown>;
      columnFields[slot] = {};
      for (const type of COLUMN_TYPES) if (perType[type] !== undefined) columnFields[slot][type] = fields(perType[type]);
    }
    return {
      name: name(r.name, "plugin name"),
      slots,
      minColumns: optNumber(r.minColumns) ?? null,
      groupByRole: optName(r.groupByRole, "role"),
      splitByRole: optName(r.splitByRole, "role"),
      groupRollupModes: names(r.groupRollupModes, "rollup modes"),
      splitRollupModes: names(r.splitRollupModes, "rollup modes"),
      pluginFields: fields(r.pluginFields),
      columnFields,
    };
  });
}

// ---------- what the LLM reads

/**
 * Group rollup modes offered to the LLM: "total" fails with group_by on the DuckDB virtual server
 * ("GROUPING statement cannot be used without groups"), and means nothing without it.
 */
export const usableGroupRollupModes = (p: PluginInfo) => p.groupRollupModes.filter((m) => m !== "total");

/** One line per plugin: what columns, group_by and split_by mean. */
export function rolesSummary(catalog: PluginCatalog): string {
  return catalog
    .map((p) => {
      const cols =
        p.slots.length === 1
          ? `columns = ${p.slots[0]} (one or more)`
          : `columns by position = [${p.slots.join(", ")}] (at least ${p.minColumns ?? 1}; null to leave a position empty)`;
      const group = p.groupByRole ? `group_by = ${p.groupByRole}` : p.name === "Datagrid" ? "group_by = row groups" : "group_by = optional, one item per group";
      const split = p.splitByRole ? `split_by = ${p.splitByRole}` : p.name === "Datagrid" ? "split_by = column groups" : "split_by = one set per value";
      const modes = usableGroupRollupModes(p);
      const totals = modes.length > 1 ? `; group_rollup_mode: ${modes.join(" | ")}` : "";
      return `- ${p.name}: ${cols}; ${group}; ${split}${totals}`;
    })
    .join("\n");
}

/**
 * Meaning of the settings whose name says little (the plugins' schemas have no descriptions). Perspective's own
 * settings, the same for every data set.
 */
const FIELD_NOTES: Record<string, string> = {
  band_inner_frac: "share of each category's width taken by its bars (lower: thinner bars, more space between categories)",
  bar_inner_pad: "space between the bars side by side in one category, relative to a bar",
  group_pad:
    "extra space between the categories of different outer group_by values (e.g. group_by [month, simu]: gap between months, simus of a month kept together)",
};

function describeField(f: StyleField): string {
  const text = describeKind(f);
  const note = FIELD_NOTES[f.key];
  return text === "" || note === undefined ? text : `${text} (${note})`;
}

function describeKind(f: StyleField): string {
  const d = f.default === undefined ? "" : `, default ${JSON.stringify(f.default)}`;
  switch (f.kind) {
    case "Enum":
    case "Alignment":
      return `${f.key}: one of ${(f.values ?? []).map((v) => JSON.stringify(v)).join(" | ")}${d}`;
    case "Number":
      return `${f.key}: number${f.min !== undefined ? ` >= ${f.min}` : ""}${f.max !== undefined ? ` <= ${f.max}` : ""}${d}`;
    case "Bool":
      return `${f.key}: true | false${d}`;
    case "Color":
      return `${f.key}: "#rrggbb" or "linear-gradient(to right, #rrggbb 0%, #rrggbb 100%)"${d}`;
    case "Text":
      return `${f.key}: text${d}`;
    case "NumberFormat":
      return `${f.key}: Intl.NumberFormat options, e.g. {"maximumFractionDigits": 1, "notation": "compact"} or {"style": "percent"}`;
    case "DatetimeFormat":
      return `${f.key}: Intl.DateTimeFormat options, e.g. {"dateStyle": "short"}, {"timeZone": "UTC"}, {"year": "numeric", "month": "short"}`;
    default:
      return "";
  }
}

/** Styling settings of a plugin, as returned by get_style_schema. */
export function styleSchema(p: PluginInfo): Record<string, unknown> {
  const list = (fs: StyleField[]) => fs.map(describeField).filter((s) => s !== "");
  const columns: Record<string, Record<string, string[]>> = {};
  for (const [slot, perType] of Object.entries(p.columnFields)) {
    // types with the same settings are listed together
    const groups = new Map<string, { types: string[]; fields: string[] }>();
    for (const [type, fs] of Object.entries(perType)) {
      const text = list(fs);
      if (text.length === 0) continue;
      const k = text.join("\n");
      const g = groups.get(k) ?? { types: [], fields: text };
      g.types.push(type);
      groups.set(k, g);
    }
    if (groups.size > 0) columns[slot] = Object.fromEntries([...groups.values()].map((g) => [`${g.types.join(", ")} columns`, g.fields]));
  }
  return {
    plugin: p.name,
    plugin_config: list(p.pluginFields),
    columns_config: columns,
    usage:
      'plugin_config: {setting: value}. columns_config: {"<column name>": {setting: value}}, with the settings of the column\'s position (slot) and type. ' +
      "Only give the settings to change; update_chart replaces the whole plugin_config / columns_config object given.",
  };
}

// ---------- checks of the LLM's styling settings

const HEX = "#[0-9a-fA-F]{6}";
const COLOR_RE = new RegExp(`^(${HEX}|linear-gradient\\(to right(, *${HEX}( +\\d{1,3}(\\.\\d+)?%)?){1,12}\\))$`);
const NUMBER_FORMAT_KEYS = new Set([
  "style", "currency", "currencyDisplay", "currencySign", "unit", "unitDisplay", "notation", "compactDisplay", "useGrouping", "signDisplay",
  "minimumIntegerDigits", "minimumFractionDigits", "maximumFractionDigits", "minimumSignificantDigits", "maximumSignificantDigits",
  "roundingPriority", "roundingIncrement", "roundingMode", "trailingZeroDisplay",
]);
const DATE_FORMAT_KEYS = new Set([
  "timeZone", "hour12", "dateStyle", "timeStyle", "weekday", "era", "year", "month", "day", "hour", "minute", "second", "fractionalSecondDigits", "timeZoneName",
]);

/**
 * Completes a number format the way the viewer reads it: "compact" notation needs its compactDisplay (without it
 * the viewer drops the notation), and a single fraction digit bound is merged with the viewer's default for the
 * other one (2), which can make an invalid pair (e.g. min 2 > max 0: the Datagrid then draws nothing).
 */
function completeNumberFormat(v: unknown): unknown {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return v;
  const o = { ...(v as Record<string, unknown>) };
  if (o.notation === "compact" && o.compactDisplay === undefined) o.compactDisplay = "short";
  const min = o.minimumFractionDigits;
  const max = o.maximumFractionDigits;
  if (typeof max === "number" && min === undefined) o.minimumFractionDigits = 0;
  if (typeof min === "number" && max === undefined) o.maximumFractionDigits = Math.max(min, 2);
  return o;
}

function checkIntlOptions(where: string, v: unknown, keys: Set<string>, make: (o: Record<string, unknown>) => unknown): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new ToolError(`${where} must be an object of options`);
  const o = v as Record<string, unknown>;
  for (const [k, x] of Object.entries(o)) {
    if (!keys.has(k)) throw new ToolError(`${where}: unknown option "${k}" (options: ${[...keys].join(", ")})`);
    if (!["string", "number", "boolean"].includes(typeof x)) throw new ToolError(`${where}: option "${k}" must be a string, number or boolean`);
    if (typeof x === "string" && x.length > 60) throw new ToolError(`${where}: option "${k}" is too long`);
  }
  try {
    make(o);
  } catch (e) {
    throw new ToolError(`${where}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return o;
}

function checkValue(where: string, f: StyleField, v: unknown): unknown {
  const fail = (expected: string): never => {
    throw new ToolError(`${where}: ${JSON.stringify(v)} is not valid, expected ${expected}`);
  };
  switch (f.kind) {
    case "Enum":
    case "Alignment":
      return typeof v === "string" && (f.values ?? []).includes(v) ? v : fail(`one of ${(f.values ?? []).join(", ")}`);
    case "Number":
      if (typeof v !== "number" || !Number.isFinite(v)) return fail("a number");
      if ((f.min !== undefined && v < f.min) || (f.max !== undefined && v > f.max)) return fail(`a number between ${f.min ?? "-inf"} and ${f.max ?? "inf"}`);
      return v;
    case "Bool":
      return typeof v === "boolean" ? v : fail("true or false");
    case "Color":
      return typeof v === "string" && COLOR_RE.test(v) ? v : fail('"#rrggbb" or "linear-gradient(to right, #rrggbb 0%, #rrggbb 100%)"');
    case "Text":
      return typeof v === "string" && /^[A-Za-z0-9 ,'"-]{1,80}$/.test(v) ? v : fail("a font name");
    case "NumberFormat":
      return checkIntlOptions(where, completeNumberFormat(v), NUMBER_FORMAT_KEYS, (o) => new Intl.NumberFormat("en", o));
    case "DatetimeFormat":
      return checkIntlOptions(where, v, DATE_FORMAT_KEYS, (o) => new Intl.DateTimeFormat("en", o));
    default:
      return fail(`nothing: this setting (${f.kind}) cannot be set by the assistant`);
  }
}

function checkSettings(where: string, value: unknown, allowed: StyleField[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new ToolError(`${where} must be an object {setting: value}`);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const f = allowed.find((x) => x.key === k);
    if (f === undefined)
      throw new ToolError(`${where}: unknown setting "${k}" (settings: ${allowed.map((x) => x.key).join(", ") || "none"}; see get_style_schema)`);
    out[k] = checkValue(`${where} "${k}"`, f, v);
  }
  return out;
}

/** Checks the LLM's plugin_config. */
export function checkPluginConfig(p: PluginInfo, value: unknown): Record<string, unknown> {
  return checkSettings(`"plugin_config" of ${p.name}`, value, p.pluginFields);
}

/**
 * Checks the LLM's columns_config: each column must be shown (in `columns`), and get the settings of its
 * position (slot) and type.
 */
export function checkColumnsConfig(
  p: PluginInfo,
  value: unknown,
  columns: (string | null)[],
  typeOf: (column: string) => CatalogColumnType,
): Record<string, Record<string, unknown>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new ToolError(`"columns_config" must be an object {column: {setting: value}}`);
  const out: Record<string, Record<string, unknown>> = {};
  for (const [column, settings] of Object.entries(value as Record<string, unknown>)) {
    const index = columns.indexOf(column);
    if (index < 0) throw new ToolError(`"columns_config": column "${column}" is not in "columns" (${columns.filter((c) => c !== null).join(", ")})`);
    const slot = p.slots[Math.min(index, p.slots.length - 1)];
    const type = typeOf(column);
    out[column] = checkSettings(`"columns_config" "${column}" (${slot}, ${type})`, settings, p.columnFields[slot]?.[type] ?? []);
  }
  return out;
}
