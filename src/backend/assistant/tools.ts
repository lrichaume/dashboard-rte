// Tools offered to the LLM. Each tool checks its (untrusted) input, then calls the backend: the same source
// registry and the same state actions as the UI. Nothing here builds SQL from LLM text except through the
// source registry, which only takes table and column names it knows and binds values as parameters.
// What goes back to the LLM: folder and table names, schemas, distinct values of dimension columns and the
// dashboard layout. Never measure values (metric_value), never the local path of the data root.
import type { FolderInfo } from "../../shared/api.ts";
import type { AppState } from "../../shared/state.ts";
import type { ToolDefinition } from "../llm/types.ts";
import { isMeasureType, type SourceRegistry } from "../sources.ts";

/** What the tools need from the backend. */
export type ToolHost = {
  sources: () => SourceRegistry;
  /** Opens a folder of the data root and tells the UI (same path as the UI's Open button). */
  openFolder: (name: string) => Promise<FolderInfo>;
  state: () => AppState;
};

export type Tool = {
  definition: ToolDefinition;
  run: (input: Record<string, unknown>, host: ToolHost) => Promise<unknown>;
};

/** Error caused by the tool's input or by the request itself: sent back to the LLM as is, so that it can fix its call. */
export class ToolError extends Error {}

const DISTINCT_DEFAULT = 100;
const DISTINCT_MAX = 200;
const DISTINCT_TIMEOUT_MS = 20_000;
const MAX_WHERE = 5;
/** Long values (e.g. breakdown_properties) are cut: they are only meant to be recognized. */
const MAX_VALUE_CHARS = 200;

function str(input: Record<string, unknown>, key: string, max = 200): string {
  const v = input[key];
  if (typeof v !== "string" || v.trim() === "" || v.length > max) throw new ToolError(`"${key}" must be a non-empty string`);
  return v.trim();
}

const object = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

const tableParam = { type: "string", description: 'Table name as given by list_sources, e.g. "memory.all__view_hour_area".' };

const listSources: Tool = {
  definition: {
    name: "list_sources",
    description:
      "Lists the simulation folders that can be opened, the opened ones with their tables (one per data file), and the " +
      'combined tables ("all__<view>"): the same view type across all opened folders, with an extra "simu" column holding the folder name. ' +
      "Use a combined table to compare simulations in one chart.",
    parameters: object({}),
  },
  run: (_input, host) => {
    const s = host.sources().get();
    return Promise.resolve({
      available_folders: s.available,
      open_folders: s.folders.map((f) => ({ folder: f.name, tables: f.tables.map((t) => ({ table: t.table, file: t.file })) })),
      combined_tables: s.combined.map((c) => ({ table: c.table, view_type: c.label, simus: c.simus })),
    });
  },
};

const openFolder: Tool = {
  definition: {
    name: "open_folder",
    description: "Opens a simulation folder (one of available_folders from list_sources): its files become tables, and the combined tables are updated.",
    parameters: object({ folder: { type: "string", description: "Folder name, exactly as listed." } }, ["folder"]),
  },
  run: async (input, host) => {
    const folder = str(input, "folder");
    const available = host.sources().available();
    if (!available.includes(folder)) throw new ToolError(`folder "${folder}" is not available (available: ${available.join(", ") || "none"})`);
    const info = await host.openFolder(folder);
    return { folder: info.name, tables: info.tables.map((t) => t.table), combined_tables: host.sources().get().combined.map((c) => c.table) };
  },
};

const getSchema: Tool = {
  definition: {
    name: "get_schema",
    description:
      'Columns of a table with their types. "measure" columns (floating-point) hold the values to plot (aggregate them); ' +
      '"dimension" columns can be used in group_by, split_by and filters, and their values listed with distinct_values.',
    parameters: object({ table: tableParam }, ["table"]),
  },
  run: async (input, host) => {
    const table = str(input, "table");
    const columns = await host.sources().schema(table);
    return { table, columns: columns.map((c) => ({ name: c.name, type: c.type, role: isMeasureType(c.type) ? "measure" : "dimension" })) };
  },
};

const distinctValues: Tool = {
  definition: {
    name: "distinct_values",
    description:
      "Distinct values of a dimension column (sorted, at most `limit`), optionally only among the rows where other columns equal given values " +
      '(e.g. metric_location values where metric_id = "LOAD"). Not available for measure columns. Slow on very large tables: prefer narrowing conditions.',
    parameters: object(
      {
        table: tableParam,
        column: { type: "string" },
        where: {
          type: "array",
          description: "Equality conditions, all required (AND).",
          items: object({ column: { type: "string" }, value: { type: ["string", "number", "boolean"] } }, ["column", "value"]),
        },
        limit: { type: "integer", minimum: 1, maximum: DISTINCT_MAX, description: `Default ${DISTINCT_DEFAULT}.` },
      },
      ["table", "column"],
    ),
  },
  run: async (input, host) => {
    const table = str(input, "table");
    const column = str(input, "column");
    const rawWhere = input.where ?? [];
    if (!Array.isArray(rawWhere) || rawWhere.length > MAX_WHERE) throw new ToolError(`"where" must be a list of at most ${MAX_WHERE} conditions`);
    const where = rawWhere.map((w: unknown) => {
      if (typeof w !== "object" || w === null) throw new ToolError(`each condition of "where" must be {column, value}`);
      const c = w as Record<string, unknown>;
      const value = c.value;
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean")
        throw new ToolError(`the value of a condition must be a string, a number or a boolean`);
      return { column: str(c, "column"), value };
    });
    const limit = input.limit === undefined ? DISTINCT_DEFAULT : input.limit;
    if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1 || limit > DISTINCT_MAX)
      throw new ToolError(`"limit" must be an integer between 1 and ${DISTINCT_MAX}`);
    const { values, truncated } = await host.sources().distinctValues(table, column, where, limit, DISTINCT_TIMEOUT_MS);
    return {
      table,
      column,
      values: values.map((v) => (typeof v === "string" && v.length > MAX_VALUE_CHARS ? `${v.slice(0, MAX_VALUE_CHARS)}...` : v)),
      ...(truncated ? { truncated: true, note: `only the first ${limit} values are listed` } : {}),
    };
  },
};

/** Keys of a viewer config worth showing to the LLM (the rest is styling). */
const CHART_KEYS = ["plugin", "columns", "group_by", "split_by", "filter", "aggregates", "sort"];

const getDashboard: Tool = {
  definition: {
    name: "get_dashboard",
    description:
      "Current dashboard: tabs (the active one is marked), their rows (one or two charts side by side) and, for each chart, its table and settings. " +
      "Use it to find tab and block identifiers before changing them.",
    parameters: object({}),
  },
  run: (_input, host) => {
    const state = host.state();
    return Promise.resolve({
      tabs: state.tabs.map((t) => ({
        tab_id: t.id,
        title: t.title,
        ...(t.id === state.activeTabId ? { active: true } : {}),
        rows: t.rows.map((r) => ({
          row_id: r.id,
          blocks: r.blocks.map((b) => ({
            block_id: b.id,
            table: b.table,
            chart: Object.fromEntries(CHART_KEYS.filter((k) => b.config[k] !== undefined).map((k) => [k, b.config[k]])),
          })),
        })),
      })),
    });
  },
};

export const READ_TOOLS: Tool[] = [listSources, openFolder, getSchema, distinctValues, getDashboard];

/** Result of a tool call, as sent back to the LLM (JSON text). */
export type ToolOutcome = { ok: true; result: unknown } | { ok: false; error: string };

/**
 * Runs a tool call from the LLM. Every failure becomes an error result for the LLM (wrong input, unknown
 * table...), never an exception: the conversation goes on and the model can fix its call.
 */
export async function runTool(tools: Tool[], name: string, input: unknown, host: ToolHost): Promise<ToolOutcome> {
  const tool = tools.find((t) => t.definition.name === name);
  if (tool === undefined) return { ok: false, error: `unknown tool "${name}" (tools: ${tools.map((t) => t.definition.name).join(", ")})` };
  if (input === undefined || typeof input !== "object" || input === null || Array.isArray(input))
    return { ok: false, error: "the tool arguments must be a JSON object" };
  try {
    return { ok: true, result: await tool.run(input as Record<string, unknown>, host) };
  } catch (e) {
    return { ok: false, error: withoutRoot(e instanceof Error ? e.message : String(e), host.sources().root) };
  }
}

/** DuckDB errors may quote file paths: the local path of the data root is not sent to the LLM. */
function withoutRoot(message: string, root: string): string {
  let out = message;
  for (const variant of [root, root.replaceAll("\\", "/")]) out = out.split(variant).join("<data root>");
  return out;
}
