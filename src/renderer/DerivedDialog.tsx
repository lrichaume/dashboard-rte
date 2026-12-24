// Form of a derived table (shared/derived.ts): join, duration curve or episodes. A draft edited here, checked and
// applied by the backend (add_derived / update_derived). The lists of columns and values come from the open tables.
import { useEffect, useId, useState } from "react";
import type { Sources, TableColumn } from "../shared/api.ts";
import {
  DEFAULT_POINTS,
  DERIVED_FILTER_OPS,
  DERIVED_KIND_LABELS,
  isCombinedTable,
  JOIN_AGGREGATES,
  MAX_DERIVED_NAME,
  POINTS_RANGE,
  type DerivedFilter,
  type DerivedFilterOp,
  type DerivedKind,
  type DerivedSpec,
  type DerivedTable,
  type JoinAggregate,
} from "../shared/derived.ts";
import { api, dispatch } from "./api.ts";
import { useBackdropClose } from "./backdrop.ts";

/** A condition being edited: `text` is what the user typed (values separated by ";" for in / not in). */
type FilterRow = { column: string; op: DerivedFilterOp; text: string };
type Draft = {
  name: string;
  table: string;
  other: string;
  /** Null: chosen by the application (common columns with several values). */
  on: string[] | null;
  filter: FilterRow[];
  column: string;
  aggregate: JoinAggregate;
  as: string;
  keep: "matched" | "all";
  measure: string;
  series: string[];
  averagePer: string;
  points: string;
  op: Extract<DerivedSpec, { kind: "episodes" }>["op"];
  value: string;
  date: string;
  runs: string[];
};

const HELP: Record<DerivedKind, string> = {
  join: "The rows of a table, kept at the dates and scenarios where another table meets a condition, with a column taken from it. E.g. the flows during the hours when a country is in failure.",
  duration_curve: "The values of a measure in decreasing order, against the share of time they are reached or exceeded. The hours of all the scenarios are sorted together.",
  episodes: "How many times a measure stays in a situation during 1, 2, 3... consecutive time steps. E.g. the number of failure episodes by duration.",
};

const rowOf = (f: DerivedFilter): FilterRow => ({ column: f.column, op: f.op, text: f.value === undefined ? "" : Array.isArray(f.value) ? f.value.join("; ") : String(f.value) });

/** Rows as the backend takes them; it converts the values to the type of their column. */
function filterOf(rows: FilterRow[]): DerivedFilter[] {
  return rows
    .filter((r) => r.column !== "")
    .map((r) => {
      if (r.op === "is null" || r.op === "is not null") return { column: r.column, op: r.op };
      if (r.op === "in" || r.op === "not in") return { column: r.column, op: r.op, value: r.text.split(";").map((v) => v.trim()).filter((v) => v !== "") };
      return { column: r.column, op: r.op, value: r.text.trim() };
    });
}

function draftOf(table: DerivedTable | undefined, first: string): Draft {
  const spec = table?.spec;
  return {
    name: table?.name ?? "",
    table: spec?.table ?? first,
    other: spec?.kind === "join" ? spec.other : "",
    on: spec?.kind === "join" ? spec.on : null,
    filter: spec === undefined ? [{ column: "", op: "==", text: "" }] : spec.filter.map(rowOf),
    column: spec?.kind === "join" ? spec.column : "",
    aggregate: spec?.kind === "join" ? spec.aggregate : "avg",
    as: spec?.kind === "join" ? spec.as : "",
    keep: spec?.kind === "join" ? spec.keep : "matched",
    measure: spec !== undefined && spec.kind !== "join" ? spec.measure : "",
    series: spec !== undefined && spec.kind !== "join" ? spec.series : [],
    averagePer: spec?.kind === "duration_curve" ? (spec.averagePer ?? "") : "",
    points: String(spec?.kind === "duration_curve" ? spec.points : DEFAULT_POINTS),
    op: spec?.kind === "episodes" ? spec.op : ">",
    value: String(spec?.kind === "episodes" ? spec.value : 0),
    date: spec?.kind === "episodes" ? spec.date : "",
    runs: spec?.kind === "episodes" ? spec.runs : [],
  };
}

/** The data tables, by data set. */
function tableGroups(sources: Sources): { label: string; tables: { table: string; label: string }[] }[] {
  return [
    ...sources.folders.map((f) => ({ label: f.name, tables: f.tables.map((t) => ({ table: t.table, label: t.label })) })),
    ...(sources.combined.length > 0 ? [{ label: "All simus", tables: sources.combined.map((c) => ({ table: c.table, label: c.label })) }] : []),
  ];
}

/** Columns of a table (undefined while loading or when it is not open). */
function useColumns(table: string): TableColumn[] | undefined {
  const [loaded, setLoaded] = useState<{ table: string; columns: TableColumn[] }>();
  useEffect(() => {
    if (table === "") return;
    let cancelled = false;
    api
      .request("getTableColumns", { table })
      .then((columns) => !cancelled && setLoaded({ table, columns }))
      .catch(() => !cancelled && setLoaded({ table, columns: [] }));
    return () => {
      cancelled = true;
    };
  }, [table]);
  return loaded?.table === table ? loaded.columns : undefined;
}

type FilterProps = { table: string; columns: TableColumn[]; rows: FilterRow[]; onChange: (rows: FilterRow[]) => void };

function FilterEditor({ table, columns, rows, onChange }: FilterProps) {
  const id = useId();
  /** Values proposed for each condition, by column and conditions above it. */
  const [values, setValues] = useState<Record<string, string[]>>({});
  const above = (i: number) => rows.slice(0, i).filter((r) => r.op === "==" && r.column !== "" && r.text.trim() !== "" && columns.find((c) => c.name === r.column)?.role === "dimension");
  const keyOf = (i: number) => JSON.stringify([table, rows[i].column, above(i)]);
  const load = (i: number) => {
    const key = keyOf(i);
    if (values[key] !== undefined || columns.find((c) => c.name === rows[i].column)?.role !== "dimension") return;
    setValues((v) => ({ ...v, [key]: [] }));
    api
      .request("getColumnValues", { table, column: rows[i].column, where: filterOf(above(i)) })
      .then((list) => setValues((v) => ({ ...v, [key]: list })))
      .catch(() => undefined); // only a help: the value can be typed
  };
  const edit = (i: number, change: Partial<FilterRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...change } : r)));
  return (
    <div className="derived-filters">
      {rows.map((r, i) => (
        <div className="derived-filter" key={i}>
          <select aria-label="Filter column" value={r.column} onChange={(e) => edit(i, { column: e.target.value, text: "" })}>
            <option value="">(column)</option>
            {columns.map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
          <select aria-label="Filter operator" value={r.op} onChange={(e) => edit(i, { op: e.target.value as DerivedFilterOp })}>
            {DERIVED_FILTER_OPS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          {r.op !== "is null" && r.op !== "is not null" && (
            <input
              aria-label="Filter value"
              value={r.text}
              list={`${id}-${i}`}
              placeholder={r.op === "in" || r.op === "not in" ? "a; b; c" : "value"}
              onFocus={() => load(i)}
              onChange={(e) => edit(i, { text: e.target.value })}
            />
          )}
          <datalist id={`${id}-${i}`}>{(values[keyOf(i)] ?? []).map((v) => <option key={v} value={v} />)}</datalist>
          <button className="icon" title="Remove this condition" onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            ×
          </button>
        </div>
      ))}
      <button className="link" onClick={() => onChange([...rows, { column: "", op: "==", text: "" }])}>
        + Add a condition
      </button>
    </div>
  );
}

function Checks({ columns, value, onChange }: { columns: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <span className="derived-checks">
      {columns.map((c) => (
        <label key={c}>
          <input type="checkbox" checked={value.includes(c)} onChange={(e) => onChange(e.target.checked ? [...value, c] : value.filter((x) => x !== c))} /> {c}
        </label>
      ))}
    </span>
  );
}

function ColumnSelect({ label, columns, value, empty, onChange }: { label: string; columns: string[]; value: string; empty?: string; onChange: (v: string) => void }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {empty !== undefined && <option value="">{empty}</option>}
      {value !== "" && !columns.includes(value) && <option>{value}</option>}
      {columns.map((c) => (
        <option key={c}>{c}</option>
      ))}
    </select>
  );
}

type Props = { sources: Sources; kind: DerivedKind; /** The table to change; undefined: a new one. */ table?: DerivedTable; /** A new table was made (not called for a change). */ onCreated: (table: string, name: string, spec: DerivedSpec) => void; onClose: () => void };

export function DerivedDialog({ sources, kind, table: edited, onCreated, onClose }: Props) {
  const groups = tableGroups(sources);
  const [draft, setDraft] = useState<Draft>(() => draftOf(edited, groups[0]?.tables[0]?.table ?? ""));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  /** Set once applied: the table and what the user should know about it. */
  const [done, setDone] = useState<string[]>();
  const [created, setCreated] = useState(edited?.id);
  const [suggested, setSuggested] = useState<{ key: string; on: string[] | null }>();

  const columnsA = useColumns(draft.table) ?? [];
  const columnsB = useColumns(kind === "join" ? draft.other : "") ?? [];
  const names = (columns: TableColumn[], ...roles: TableColumn["role"][]) => columns.filter((c) => roles.includes(c.role) && !(c.name === "simu" && isCombinedTable(draft.table))).map((c) => c.name);
  const group = groups.find((g) => g.tables.some((t) => t.table === draft.table));
  const common = names(columnsB, "date", "dimension").filter((c) => names(columnsA, "date", "dimension").includes(c));

  const edit = (change: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...change }));
    setDone(undefined);
    setError(undefined);
  };

  // the join columns the data needs under the current filter (unless the user has chosen them)
  const filter = filterOf(draft.filter).filter((f) => f.value === undefined || (Array.isArray(f.value) ? f.value.length > 0 : f.value !== ""));
  const wanted = kind === "join" && draft.on === null && draft.other !== "" ? JSON.stringify([draft.table, draft.other, filter]) : undefined;
  useEffect(() => {
    if (wanted === undefined) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const [table, other, conditions] = JSON.parse(wanted) as [string, string, DerivedFilter[]];
      api
        .request("suggestJoinKeys", { table, other, filter: conditions })
        .then((on) => !cancelled && setSuggested({ key: wanted, on }))
        .catch(() => !cancelled && setSuggested({ key: wanted, on: null }));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [wanted]);
  const suggestion = suggested !== undefined && suggested.key === wanted ? suggested : undefined;
  const dates = names(columnsB, "date").filter((c) => common.includes(c));
  const on = draft.on ?? suggestion?.on ?? dates;

  const measures = names(columnsA, "measure");
  const measure = draft.measure || (measures[0] ?? "");
  const date = draft.date || (names(columnsA, "date")[0] ?? "");
  const column = draft.column || (names(columnsB, "measure")[0] ?? "");

  /** The parameters as sent, or what is missing. The backend checks them. */
  const build = (): unknown => {
    if (draft.name.trim() === "") throw new Error("Give the table a name.");
    const incomplete = draft.filter.find((r) => r.column !== "" && r.op !== "is null" && r.op !== "is not null" && r.text.trim() === "");
    if (incomplete !== undefined) throw new Error(`Give a value for the condition on "${incomplete.column}", or remove it.`);
    const base = { kind, table: draft.table, filter: filterOf(draft.filter) };
    if (kind === "join") {
      if (draft.other === "") throw new Error("Choose the other table.");
      if (draft.as.trim() === "") throw new Error("Give the new column a name.");
      if (draft.on === null && suggestion === undefined) throw new Error("The join columns are being looked for: try again in a moment, or choose them.");
      if (on.length === 0 && !isCombinedTable(draft.table)) throw new Error("Choose at least one join column.");
      return { ...base, other: draft.other, on: on.length === 0 ? ["simu"] : on, column, aggregate: draft.aggregate, as: draft.as.trim(), keep: draft.keep };
    }
    if (kind === "duration_curve") return { ...base, measure, series: draft.series, averagePer: draft.averagePer === "" ? null : draft.averagePer, points: Number(draft.points) };
    if (draft.value.trim() === "") throw new Error("Give the threshold of the condition.");
    return { ...base, measure, op: draft.op, value: Number(draft.value), date, series: draft.series, runs: draft.runs };
  };

  const save = async () => {
    setError(undefined);
    setBusy(true);
    try {
      const spec = build() as DerivedSpec;
      const name = draft.name.trim();
      const out = await dispatch(created === undefined ? { type: "add_derived", name, spec } : { type: "update_derived", id: created, name, spec });
      if (created === undefined && out.table !== undefined) onCreated(out.table, name, spec);
      setCreated(out.derivedId);
      const warnings = await api.request("derivedWarnings", { spec });
      if (warnings.length === 0) onClose();
      else setDone(warnings);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tableSelect = (label: string, value: string, options: typeof groups, onChange: (t: string) => void) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {!options.some((g) => g.tables.some((t) => t.table === value)) && <option value={value}>{value === "" ? "(table)" : `${value} (not open)`}</option>}
      {options.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.tables.map((t) => (
            <option key={t.table} value={t.table}>
              {g.label} / {t.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
  // the other table stays the same view when the simulation changes; columns that do not exist are refused on Create
  const changeTable = (table: string) => {
    const next = groups.find((g) => g.tables.some((t) => t.table === table));
    const label = groups.flatMap((g) => g.tables).find((t) => t.table === draft.other)?.label;
    edit({ table, other: next?.tables.find((t) => t.label === label)?.table ?? "" });
  };
  const seriesField = (
    <div className="derived-field">
      <span>Series</span>
      <Checks columns={names(columnsA, "dimension").filter((c) => kind !== "episodes" || !draft.runs.includes(c))} value={draft.series} onChange={(series) => edit({ series })} />
      {isCombinedTable(draft.table) && <span className="hint">one result per value of the columns checked, and per simu</span>}
    </div>
  );

  const backdrop = useBackdropClose(onClose);
  return (
    <div className="attachment-view-backdrop" {...backdrop}>
      <div className="derived-dialog" role="dialog" aria-label={DERIVED_KIND_LABELS[kind]} onClick={(e) => e.stopPropagation()}>
        <div className="attachment-view-header">
          <strong>
            {DERIVED_KIND_LABELS[kind]}
            {edited !== undefined && `: ${edited.name}`}
          </strong>
          <button onClick={onClose}>Close</button>
        </div>
        <div className="derived-body">
          <p className="hint">{HELP[kind]}</p>
          <label className="derived-field">
            <span>Name</span>
            <input autoFocus value={draft.name} maxLength={MAX_DERIVED_NAME} placeholder="shown in the Sources panel" onChange={(e) => edit({ name: e.target.value })} />
          </label>
          <div className="derived-field">
            <span>{kind === "join" ? "Rows of" : "Table"}</span>
            {tableSelect("Table", draft.table, groups, changeTable)}
          </div>
          {kind === "join" && (
            <div className="derived-field">
              <span>Joined with</span>
              {tableSelect("Other table", draft.other, group === undefined ? [] : [group], (other) => edit({ other }))}
            </div>
          )}
          <div className="derived-field">
            <span>{kind === "join" ? "where (other table)" : "Filter"}</span>
            {kind === "join" ? (
              <FilterEditor table={draft.other} columns={columnsB} rows={draft.filter} onChange={(filter) => edit({ filter })} />
            ) : (
              <FilterEditor table={draft.table} columns={columnsA} rows={draft.filter} onChange={(filter) => edit({ filter })} />
            )}
          </div>

          {kind === "join" && (
            <>
              <div className="derived-field">
                <span>Join columns</span>
                <Checks columns={common} value={on} onChange={(v) => edit({ on: v })} />
                <span className="hint">
                  {draft.on !== null ? (
                    <button className="link" onClick={() => edit({ on: null })}>
                      Choose for me
                    </button>
                  ) : draft.other === "" ? (
                    ""
                  ) : suggestion === undefined ? (
                    "looking for the columns needed..."
                  ) : suggestion.on === null ? (
                    "could not be found in time: check them (the date, the scenario...)"
                  ) : (
                    "chosen from the data: the common columns that vary under the filter"
                  )}
                </span>
              </div>
              <div className="derived-field">
                <span>Add</span>
                <select aria-label="Aggregate" value={draft.aggregate} onChange={(e) => edit({ aggregate: e.target.value as JoinAggregate })}>
                  {JOIN_AGGREGATES.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
                <span>of</span>
                <ColumnSelect label="Column added" columns={columnsB.map((c) => c.name)} value={column} onChange={(v) => edit({ column: v })} />
                <span>as</span>
                <input aria-label="New column name" value={draft.as} maxLength={40} placeholder="new column" onChange={(e) => edit({ as: e.target.value })} />
              </div>
              <div className="derived-field">
                <span>Keep</span>
                <select aria-label="Rows kept" value={draft.keep} onChange={(e) => edit({ keep: e.target.value as Draft["keep"] })}>
                  <option value="matched">only the rows found in the other table</option>
                  <option value="all">all the rows (new column empty when not found)</option>
                </select>
              </div>
            </>
          )}

          {kind !== "join" && (
            <div className="derived-field">
              <span>Measure</span>
              <ColumnSelect label="Measure" columns={measures} value={measure} onChange={(v) => edit({ measure: v })} />
              {kind === "episodes" && (
                <>
                  <select aria-label="Condition" value={draft.op} onChange={(e) => edit({ op: e.target.value as Draft["op"] })}>
                    {[">", ">=", "<", "<=", "==", "!="].map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                  <input aria-label="Threshold" className="short" type="number" step="any" value={draft.value} onChange={(e) => edit({ value: e.target.value })} />
                </>
              )}
            </div>
          )}
          {kind === "episodes" && (
            <>
              <div className="derived-field">
                <span>Date</span>
                <ColumnSelect label="Date" columns={names(columnsA, "date")} value={date} onChange={(v) => edit({ date: v })} />
              </div>
              <div className="derived-field">
                <span>Runs</span>
                <Checks columns={names(columnsA, "dimension").filter((c) => !draft.series.includes(c))} value={draft.runs} onChange={(runs) => edit({ runs })} />
                <span className="hint">check the scenario column: an episode never spans two scenarios, and episodes_avg is the mean per scenario</span>
              </div>
            </>
          )}
          {kind !== "join" && seriesField}
          {kind === "duration_curve" && (
            <>
              <div className="derived-field">
                <span>Sorted values</span>
                <select aria-label="Sorted values" value={draft.averagePer} onChange={(e) => edit({ averagePer: e.target.value })}>
                  <option value="">all the rows together (every scenario)</option>
                  {names(columnsA, "date").map((c) => (
                    <option key={c} value={c}>
                      average per {c} first (flattens the peaks)
                    </option>
                  ))}
                </select>
              </div>
              <label className="derived-field">
                <span>Points per curve</span>
                <input className="short" type="number" min={POINTS_RANGE.min} max={POINTS_RANGE.max} value={draft.points} onChange={(e) => edit({ points: e.target.value })} />
              </label>
            </>
          )}
        </div>
        {error !== undefined && <div className="error">{error}</div>}
        {done !== undefined && (
          <div className="derived-warnings">
            <strong>{edited === undefined ? "Table created." : "Table changed."} Please check:</strong>
            <ul>
              {done.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="instructions-footer">
          <button className="primary" disabled={busy || done !== undefined} onClick={() => void save()}>
            {busy ? "Checking..." : created === undefined ? "Create" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
