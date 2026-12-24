import { useState } from "react";
import { createPortal } from "react-dom";
import type { Sources } from "../shared/api.ts";
import { DERIVED_KIND_LABELS, type DerivedKind, type DerivedSpec, type DerivedTable } from "../shared/derived.ts";
import { api, dispatch, useSessionInfo } from "./api.ts";
import { DerivedDialog } from "./DerivedDialog.tsx";
import { SessionBar } from "./SessionBar.tsx";

type Props = {
  sources: Sources;
  derived: DerivedTable[];
  /** Adds a chart of this table to the active tab (a new tab if there is none). */
  onAddChart: (table: string) => void;
  /** A derived table was made with its form. */
  onDerivedCreated: (table: string, name: string, spec: DerivedSpec) => void;
  onError: (e: unknown) => void;
};

/** Left panel: folders of the data root (open / close) and the tables of the opened ones. */
export function SourcesPanel({ sources, derived, onAddChart, onDerivedCreated, onError }: Props) {
  const session = useSessionInfo();
  const [form, setForm] = useState<{ kind: DerivedKind; table?: DerivedTable }>();
  const opened = new Map(sources.folders.map((f) => [f.name, f]));
  const run = (p: Promise<unknown>) => void p.catch(onError);
  const tableButton = (table: string, label: string, title: string) => (
    <li key={table}>
      <button className="link" title={title} onClick={() => onAddChart(table)}>
        {label}
      </button>
    </li>
  );

  return (
    <aside className="sources">
      {session !== undefined && <SessionBar session={session} onError={onError} />}
      <h2>Sources</h2>
      <div className="root">
        <p className="hint" title={sources.root}>
          Data root: {sources.root}
        </p>
        {sources.canChooseRoot && (
          <button title="Choose another data root (a folder with one subfolder per simulation)" onClick={() => run(api.request("chooseDataRoot", {}))}>
            Change...
          </button>
        )}
      </div>
      {sources.available.length === 0 && <p className="hint">No folder with .parquet or .csv files.</p>}
      {sources.available.map((name) => {
        const folder = opened.get(name);
        return (
          <section key={name}>
            <div className="folder">
              <span className="folder-name">{name}</span>
              {folder === undefined ? (
                <button onClick={() => run(api.request("openFolder", { name }))}>Open</button>
              ) : (
                <button onClick={() => run(api.request("closeFolder", { name }))}>Close</button>
              )}
            </div>
            {folder !== undefined && (
              <ul>{folder.tables.map((t) => tableButton(t.table, t.label, `Add a chart of ${t.file} (${name})`))}</ul>
            )}
          </section>
        );
      })}
      {sources.combined.length > 0 && (
        <section>
          <div className="folder">
            <span className="folder-name">All simus</span>
          </div>
          <ul>
            {sources.combined.map((c) => tableButton(c.table, c.label, `Add a chart of ${c.label} (${c.simus.join(", ")}), with a "simu" column`))}
          </ul>
        </section>
      )}
      {(sources.folders.length > 0 || derived.length > 0) && (
        <section className="derived">
          <div className="folder">
            <span className="folder-name" title="Tables computed from the data files, for charts that need two tables, sorted values or episodes">
              Derived tables
            </span>
          </div>
          <ul>
            {sources.derived.map((d) => {
              const table = derived.find((t) => t.id === d.id);
              return (
                <li key={d.id}>
                  <button className="link" disabled={d.status === "error"} title={d.error ?? `Add a chart of ${d.name} (${DERIVED_KIND_LABELS[d.kind].toLowerCase()})`} onClick={() => onAddChart(d.table)}>
                    {d.name}
                  </button>
                  {d.status === "computing" && <span className="hint">computing...</span>}
                  {d.status === "error" && (
                    <span className="hint warning" title={d.error}>
                      not available
                    </span>
                  )}
                  <span className="derived-buttons">
                    <button className="icon" title={`Change ${d.name}`} aria-label={`Change ${d.name}`} disabled={table === undefined} onClick={() => setForm({ kind: d.kind, table })}>
                      ✎
                    </button>
                    <button className="icon" title={`Remove ${d.name} (its charts stay, without data)`} aria-label={`Remove ${d.name}`} onClick={() => run(dispatch({ type: "remove_derived", id: d.id }))}>
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="derived-add">
            {(Object.keys(DERIVED_KIND_LABELS) as DerivedKind[]).map((kind) => (
              <button key={kind} disabled={sources.folders.length === 0} onClick={() => setForm({ kind })}>
                + {DERIVED_KIND_LABELS[kind]}
              </button>
            ))}
          </div>
        </section>
      )}
      {/* outside the panel: its styles (one-line hints) and its scroll are not for the dialog */}
      {form !== undefined && createPortal(<DerivedDialog sources={sources} kind={form.kind} table={form.table} onCreated={onDerivedCreated} onClose={() => setForm(undefined)} />, document.body)}
      {sources.folders.length > 0 && <p className="hint">Click a table to add a chart to the current tab.</p>}
    </aside>
  );
}
