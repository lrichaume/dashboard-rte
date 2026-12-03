// Catalog of the viewer plugins, read by the UI from the plugins themselves (static config and Style-tab
// schemas) and sent to the backend once per connection: the assistant learns from it what each plugin does
// with columns, group_by and split_by, and which styling settings it accepts.

/** Perspective column types. */
export const COLUMN_TYPES = ["integer", "float", "string", "boolean", "date", "datetime"] as const;
export type CatalogColumnType = (typeof COLUMN_TYPES)[number];

/**
 * One styling setting, flattened out of the plugin's schema (groups are only a layout of the Style tab).
 * - Enum, Alignment: `values` lists the accepted strings;
 * - Number: `min` / `max`;
 * - Bool;
 * - Color: a CSS color "#rrggbb" or "linear-gradient(to right, #rrggbb 0%, ...)" (GradientStops, Palette);
 * - Text: a free string (font family);
 * - NumberFormat (`number_format`), DatetimeFormat (`date_format`): Intl format options;
 * - anything else: kept as the plugin's kind, not settable by the assistant.
 */
export type StyleField = { key: string; kind: string; default?: unknown; values?: string[]; min?: number; max?: number };

export type PluginInfo = {
  name: string;
  /** Meaning of each position in `columns` (the last one repeats for extra columns). */
  slots: string[];
  /** Columns required (null = 1). */
  minColumns: number | null;
  /** What group_by and split_by mean for this plugin (null: not used). */
  groupByRole: string | null;
  splitByRole: string | null;
  groupRollupModes: string[];
  splitRollupModes: string[];
  /** plugin_config settings. */
  pluginFields: StyleField[];
  /** columns_config settings, per slot then per column type. */
  columnFields: Record<string, Partial<Record<CatalogColumnType, StyleField[]>>>;
};

export type PluginCatalog = PluginInfo[];
