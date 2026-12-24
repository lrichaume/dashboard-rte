// Readable labels of the assistant's tool calls, shown in the chat panel ("Created tab FR", "Added a Y Line chart...").
import type { ToolHost, ToolOutcome } from "./tools.ts";

/** Any argument as text: the model may omit one (JSON.stringify(undefined) is undefined, not a string). */
const s = (v: unknown): string => (typeof v === "string" ? v : (JSON.stringify(v) ?? "?"));
/** "memory.all__view_hour_area" -> "all__view_hour_area". */
const table = (v: unknown) => s(v).replace(/^memory\./, "");

function tabTitle(host: ToolHost, id: unknown): string {
  return host.state().tabs.find((t) => t.id === id)?.title ?? s(id);
}

function filters(v: unknown): string {
  if (!Array.isArray(v) || v.length === 0) return "";
  const parts = v.map((f: unknown) => {
    const { column, op, value } = (f ?? {}) as Record<string, unknown>;
    return `${s(column)} ${s(op)}${value === undefined ? "" : ` ${s(value)}`}`;
  });
  return `, where ${parts.join(" and ")}`;
}

function chart(input: Record<string, unknown>): string {
  const by = (key: string, word: string) => (Array.isArray(input[key]) && input[key].length > 0 ? `, ${word} ${input[key].join(", ")}` : "");
  return `${s(input.plugin ?? "chart")} of ${Array.isArray(input.columns) ? input.columns.join(", ") : "?"}${by("group_by", "by")}${by("split_by", "split by")}${filters(input.filter)}`;
}

/** Label of a tool call; never throws (a label must not stop the run). */
export function actionLabel(name: string, rawInput: unknown, outcome: ToolOutcome, host: ToolHost): string {
  try {
    return label(name, rawInput, outcome, host);
  } catch {
    return `Called ${name}`;
  }
}

function label(name: string, rawInput: unknown, outcome: ToolOutcome, host: ToolHost): string {
  const input = (typeof rawInput === "object" && rawInput !== null ? rawInput : {}) as Record<string, unknown>;
  const result = (outcome.ok ? outcome.result : {}) as Record<string, unknown>;
  const made = result.unchanged === undefined ? "Made" : "Already had";
  switch (name) {
    case "list_sources":
      return "Listed the data sources";
    case "open_folder":
      return `Opened folder ${s(input.folder)}`;
    case "get_schema":
      return `Read the columns of ${table(input.table)}`;
    case "distinct_values":
      return `Listed the values of ${s(input.column)} in ${table(input.table)}${Array.isArray(input.where) ? filters(input.where.map((w: unknown) => ({ ...(w as object), op: "==" }))) : ""}`;
    case "get_dashboard":
      return "Read the dashboard";
    case "create_tab":
      return result.reused_empty_tab === true ? `Reused the empty tab as "${s(input.title)}"` : `Created tab "${s(input.title)}"`;
    case "rename_tab":
      return `Renamed a tab to "${s(input.title)}"`;
    case "select_tab":
      return `Showed tab "${tabTitle(host, input.tab_id)}"`;
    case "remove_tab":
      return `Removed tab ${s(input.tab_id)}`;
    case "add_chart":
      return `Added to "${tabTitle(host, result.tab_id ?? input.tab_id)}": ${chart(input)} (${table(input.table)})${typeof input.series_colors === "object" && input.series_colors !== null ? `, ${Object.keys(input.series_colors).length} series colours` : ""}`;
    case "update_chart":
      return `Changed a chart${input.table === undefined ? "" : ` (table ${table(input.table)})`}: ${Object.keys(input).filter((k) => k !== "block_id").join(", ")}`;
    case "add_text":
      return `Added a text to "${tabTitle(host, result.tab_id ?? input.tab_id)}"`;
    case "update_text":
      return "Changed a text";
    case "remove_block":
      return "Removed a block";
    case "move_block":
      return input.beside_block_id !== undefined
        ? `Moved a block beside another one, in "${tabTitle(host, result.tab_id)}"`
        : `Moved a block to its own row${input.after_row_id !== undefined ? " (below a row)" : input.before_row_id !== undefined && input.before_row_id !== "end" ? " (above a row)" : ""}, in "${tabTitle(host, result.tab_id ?? input.tab_id)}"`;
    case "resize_block":
      return `Resized a block: ${["height", "width", "split"].filter((k) => input[k] !== undefined).map((k) => `${k} ${s(input[k])}`).join(", ")}`;
    case "create_join":
      return `${made} the derived table "${s(input.name)}": ${table(input.table)} joined with ${table(input.other)}${filters(input.filter)}`;
    case "create_duration_curve":
      return `${made} the derived table "${s(input.name)}": duration curve of ${s(input.measure)} in ${table(input.table)}${filters(input.filter)}`;
    case "create_episodes":
      return `${made} the derived table "${s(input.name)}": episodes of ${s(input.measure)} ${s(input.op)} ${s(input.value)} in ${table(input.table)}${filters(input.filter)}`;
    case "remove_derived_table":
      return `Removed the derived table ${table(input.table)}`;
    default:
      return `Called ${name}`;
  }
}
