import type { Sources } from "../shared/api.ts";
import { api, useSessionInfo } from "./api.ts";
import { SessionBar } from "./SessionBar.tsx";

type Props = {
  sources: Sources;
  /** Adds a chart of this table to the active tab (a new tab if there is none). */
  onAddChart: (table: string) => void;
  onError: (e: unknown) => void;
};

/** Left panel: folders of the data root (open / close) and the tables of the opened ones. */
export function SourcesPanel({ sources, onAddChart, onError }: Props) {
  const session = useSessionInfo();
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
      {sources.folders.length > 0 && <p className="hint">Click a table to add a chart to the current tab.</p>}
    </aside>
  );
}
