import { useState } from "react";
import type { Sources } from "../shared/api.ts";
import { ChartBlock } from "./ChartBlock.tsx";
import { SourcesPanel } from "./SourcesPanel.tsx";
import { TabBar } from "./TabBar.tsx";
import { dispatch, useAppState, useSources } from "./api.ts";

/** Readable label of a Perspective table ("Simu 1 / view_hour_area", "All simus / view_hour_area"). */
function tableLabels(sources: Sources): Map<string, string> {
  return new Map([
    ...sources.combined.map((c) => [c.table, `All simus / ${c.label}`] as const),
    ...sources.folders.flatMap((f) => f.tables.map((t) => [t.table, `${f.name} / ${t.label}`] as const)),
  ]);
}

function App() {
  const sources = useSources();
  const state = useAppState();
  const [error, setError] = useState<string | undefined>(undefined);

  if (sources === undefined || state === undefined) return <p className="text-block">Connecting to the backend...</p>;

  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const run = (p: Promise<unknown>) => {
    setError(undefined);
    p.catch(onError);
  };
  const labels = tableLabels(sources);
  const tab = state.tabs.find((t) => t.id === state.activeTabId);
  const addChart = tab === undefined ? undefined : (table: string) => run(dispatch({ type: "add_chart", tabId: tab.id, table }));

  return (
    <div className="app">
      <SourcesPanel sources={sources} onAddChart={addChart} onError={onError} />
      <main>
        <TabBar state={state} onError={onError} />
        {error !== undefined && (
          <div className="error" onClick={() => setError(undefined)} title="Click to dismiss">
            {error}
          </div>
        )}
        {tab === undefined ? (
          <p className="text-block">Create a tab with +, then click a table in the Sources panel to add a chart.</p>
        ) : tab.blocks.length === 0 ? (
          <p className="text-block">Empty tab: click a table in the Sources panel to add a chart.</p>
        ) : (
          <div className="grid">
            {tab.blocks.map((b) => (
              <ChartBlock
                // remount on a new revision, and when its table appears or disappears (folder opened / closed)
                key={`${b.id}:${b.revision}:${labels.has(b.table)}`}
                block={b}
                label={labels.get(b.table) ?? `${b.table} (not open)`}
                onRemove={() => run(dispatch({ type: "remove_block", blockId: b.id }))}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
