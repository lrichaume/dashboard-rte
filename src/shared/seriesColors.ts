// Colours of the series of a chart (one per value of its split_by), kept with the chart: the user's colour codes
// as the assistant mapped them to the data's values, copied into the chart (a session shows the same colours on
// another computer, whatever its profile). Perspective only colours series by their rank (a column's `palette`:
// the i-th colour for the i-th series), so the UI reads the series of the chart after each draw and rebuilds the
// palette from these colours: they follow the values, not the ranks, when filters change.
// `enabled: false`: the user chose other colours for this chart (by hand in the viewer, or by asking).
// `labels`: the label of the colour codes each value was matched to (shown to the user, to check the matching).
import { MAX_COLOR_LABEL, parseColor } from "./instructions.ts";

export type SeriesColors = { colors: Record<string, string>; labels?: Record<string, string>; enabled: boolean };

export const MAX_SERIES_COLORS = 200;
const MAX_VALUE = 200;

export class SeriesColorsError extends Error {}

/** {value: colour} from untrusted input: colours as "#rrggbb". */
export function parseColorMap(raw: unknown, where = "series colours"): Record<string, string> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new SeriesColorsError(`${where} must be an object {"<value>": "#rrggbb"}`);
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_SERIES_COLORS) throw new SeriesColorsError(`${where}: at most ${MAX_SERIES_COLORS} values`);
  const out: Record<string, string> = {};
  for (const [value, c] of entries) {
    if (value.length > MAX_VALUE) throw new SeriesColorsError(`${where}: a value is longer than ${MAX_VALUE} characters`);
    const color = typeof c === "string" ? parseColor(c) : null;
    if (color === null) throw new SeriesColorsError(`${where}: the colour of "${value}" must be "#rrggbb", "#rgb" or "rgb(r, g, b)"`);
    out[value] = color;
  }
  return out;
}

/** {value: label} from untrusted input, for values of `colors` only. */
export function parseLabelMap(raw: unknown, colors: Record<string, string>, where = "series labels"): Record<string, string> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new SeriesColorsError(`${where} must be an object {"<value>": "<label>"}`);
  const out: Record<string, string> = {};
  for (const [value, label] of Object.entries(raw as Record<string, unknown>)) {
    if (!(value in colors)) throw new SeriesColorsError(`${where}: "${value}" has no colour`);
    if (typeof label !== "string" || label.length > MAX_COLOR_LABEL) throw new SeriesColorsError(`${where}: the label of "${value}" must be a text of at most ${MAX_COLOR_LABEL} characters`);
    out[value] = label.replace(/\s+/g, " ").trim();
  }
  return out;
}

export function parseSeriesColors(raw: unknown, where = "seriesColors"): SeriesColors {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new SeriesColorsError(`${where} must be an object`);
  const r = raw as Record<string, unknown>;
  if (typeof r.enabled !== "boolean") throw new SeriesColorsError(`${where}.enabled must be a boolean`);
  const colors = parseColorMap(r.colors, `${where}.colors`);
  const labels = r.labels === undefined ? undefined : parseLabelMap(r.labels, colors, `${where}.labels`);
  return { colors, ...(labels === undefined ? {} : { labels }), enabled: r.enabled };
}

/** Perspective's form of a series palette: colours without stop positions. */
export function paletteText(colors: string[]): string {
  // a single colour would not be read as a palette (at least two stops)
  const list = colors.length === 1 ? [colors[0], colors[0]] : colors;
  return `linear-gradient(to right, ${list.join(", ")})`;
}

/**
 * The palette of each shown column, from the column paths of the chart's view (`view.column_paths()`: one array
 * per level, split_by values first, the column name last; one element per view column). The series of a column
 * are its split keys in their order of appearance (the order in which the chart colours them); a key is the
 * split values joined by "|". With several split_by levels, a key without a colour takes the colour of one of its
 * values, from the last level to the first (a code "gas" colours "fr|gas" and "de|gas"). A series without a
 * colour keeps the default colour of its rank.
 * Returns {} when the chart has no split_by.
 */
export function seriesPalettes(paths: (string | number | boolean | null)[][], splitLevels: number, colors: Record<string, string>, defaults: string[]): Record<string, string> {
  if (splitLevels === 0 || paths.length < splitLevels + 1) return {};
  const names = paths[paths.length - 1] ?? [];
  const levels = paths.slice(paths.length - 1 - splitLevels, paths.length - 1);
  const lower = new Map(Object.entries(colors).map(([k, v]) => [k.trim().toLowerCase(), v]));
  const find = (k: string) => colors[k] ?? lower.get(k.trim().toLowerCase());
  const keys = new Map<string, string[][]>();
  for (let i = 0; i < names.length; i++) {
    const name = String(names[i] ?? "");
    if (name.startsWith("__")) continue; // row paths, hidden columns
    const key = levels.map((l) => String(l[i] ?? ""));
    const list = keys.get(name) ?? [];
    if (!list.some((k) => k.join("|") === key.join("|"))) list.push(key);
    keys.set(name, list);
  }
  const out: Record<string, string> = {};
  for (const [name, list] of keys) {
    const palette = list.map(
      (k, i) => find(k.join("|")) ?? k.toReversed().map(find).find((c) => c !== undefined) ?? defaults[i % Math.max(defaults.length, 1)] ?? "#808080",
    );
    out[name] = paletteText(palette);
  }
  return out;
}
