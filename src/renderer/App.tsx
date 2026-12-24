import { useEffect, useMemo, useRef, useState } from "react";
import type { HistoryInfo, Sources } from "../shared/api.ts";
import { ChatPanel } from "./ChatPanel.tsx";
import { PreviewBanner } from "./PreviewBanner.tsx";
import { SourcesPanel } from "./SourcesPanel.tsx";
import { TabBar } from "./TabBar.tsx";
import { TabView } from "./TabView.tsx";
import { defaultChart, derivedTableName, type DerivedSpec } from "../shared/derived.ts";
import { nextTabTitle } from "../shared/state.ts";
import { api, dispatch, useAppState, useAssistant, useHistory, useSources } from "./api.ts";

/** Readable label of a Perspective table ("Simu 1 / view_hour_area", "All simus / view_hour_area"). */
function tableLabels(sources: Sources): Map<string, string> {
  return new Map([
    ...sources.combined.map((c) => [c.table, `All simus / ${c.label}`] as const),
    ...sources.folders.flatMap((f) => f.tables.map((t) => [t.table, `${f.name} / ${t.label}`] as const)),
    ...sources.derived.map((d) => [d.table, `Derived / ${d.name}${d.status === "ready" ? "" : d.status === "computing" ? " (computing...)" : ` (not available: ${d.error ?? "error"})`}`] as const),
  ]);
}

/**
 * What each open table contains: a chart is rebuilt when it changes, since its viewer is not told that the
 * DuckDB view behind its table was replaced (e.g. a simu added to or removed from a combined table).
 */
function tableContents(sources: Sources): Map<string, string> {
  return new Map([
    ...sources.combined.map((c) => [c.table, `simus:${c.simus.join("|")}`] as const),
    ...sources.folders.flatMap((f) => f.tables.map((t) => [t.table, "open"] as const)),
    ...sources.derived.map((d) => [d.table, `${d.status}:${d.version}`] as const),
  ]);
}

/** Tabs and blocks added or changed by the assistant's preview (marked in the tab bar and the tab). */
export type PreviewMarks = Map<string, "added" | "changed">;

function previewMarks(history: HistoryInfo | undefined): PreviewMarks {
  const p = history?.preview;
  if (p == null) return new Map();
  return new Map([
    ...[...p.addedTabs, ...p.addedBlocks].map((id) => [id, "added"] as const),
    ...[...p.changedTabs, ...p.changedBlocks].map((id) => [id, "changed"] as const),
  ]);
}

/** A key typed in a field (text, chat, tab name, viewer's expression editor) keeps the field's own undo. */
function inField(e: KeyboardEvent): boolean {
  const target = e.composedPath()[0];
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

function App() {
  const sources = useSources();
  const state = useAppState();
  const history = useHistory();
  const busy = useAssistant()?.busy ?? false;
  const [error, setError] = useState<string | undefined>(undefined);
  const marks = useMemo(() => previewMarks(history), [history]);

  // Ctrl+Z: undo; Ctrl+Y or Ctrl+Shift+Z: redo (capture phase: before the viewers)
  const undoRef = useRef((redo: boolean) => void redo);
  useEffect(() => {
    undoRef.current = (redo) => {
      setError(undefined);
      api.request(redo ? "redo" : "undo", {}).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || inField(e)) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      e.preventDefault();
      e.stopPropagation();
      undoRef.current(key === "y" || e.shiftKey);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  if (sources === undefined || state === undefined) return <p className="text-block">Connecting to the backend...</p>;

  const onError = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const run = (p: Promise<unknown>) => {
    setError(undefined);
    p.catch(onError);
  };
  const labels = tableLabels(sources);
  const contents = tableContents(sources);
  const tab = state.tabs.find((t) => t.id === state.activeTabId);
  // no tab (all removed): a click on a table creates one
  const addChart = (table: string, config?: Record<string, unknown>) =>
    run(
      (tab === undefined ? dispatch({ type: "create_tab", title: nextTabTitle(state) }) : Promise.resolve({ tabId: tab.id })).then(({ tabId }) =>
        dispatch({ type: "add_chart", tabId: tabId ?? "", table, ...(config === undefined ? {} : { config }) }),
      ),
    );
  // a derived table that has an obvious chart (duration curve, episodes) starts with it
  const addTableChart = (table: string) => {
    const derived = state.derived.find((d) => derivedTableName(d.id) === table);
    addChart(table, derived === undefined ? undefined : defaultChart(derived.name, derived.spec));
  };
  // ... and gets it as soon as it is made; a join has no obvious chart: the user clicks on it
  const chartNewTable = (table: string, name: string, spec: DerivedSpec) => {
    const config = defaultChart(name, spec);
    if (config !== undefined) addChart(table, config);
  };

  // a new empty text, opened in edit mode (in a new tab if there is none)
  const addText = () =>
    run(
      (tab === undefined ? dispatch({ type: "create_tab", title: nextTabTitle(state) }) : Promise.resolve({ tabId: tab.id })).then(({ tabId }) =>
        dispatch({ type: "add_text", tabId: tabId ?? "", text: "" }),
      ),
    );

  return (
    <div className="app">
      <SourcesPanel sources={sources} derived={state.derived} onAddChart={addTableChart} onDerivedCreated={chartNewTable} onError={onError} />
      <main>
        <TabBar state={state} history={history} busy={busy} marks={marks} run={run} onError={onError} onAddText={addText} />
        {history?.preview != null && <PreviewBanner preview={history.preview} busy={busy} run={run} />}
        {error !== undefined && (
          <div className="error" onClick={() => setError(undefined)} title="Click to dismiss">
            {error}
          </div>
        )}
        {tab === undefined ? (
          <p className="text-block">No tab yet: click a table in the Sources panel to add a chart in a new tab, add a text with + Text, create a tab with +, or ask the assistant.</p>
        ) : tab.rows.length === 0 ? (
          <p className="text-block">Empty tab: click a table in the Sources panel to add a chart, or add a text with + Text.</p>
        ) : (
          <TabView tab={tab} labels={labels} contents={contents} marks={marks} run={run} />
        )}
      </main>
      <ChatPanel />
    </div>
  );
}

export default App;
