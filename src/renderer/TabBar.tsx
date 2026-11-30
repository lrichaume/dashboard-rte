import { useState } from "react";
import type { AppState } from "../shared/state.ts";
import { dispatch } from "./api.ts";

type Props = { state: AppState; onError: (e: unknown) => void };

/** Tabs: click to select, double-click to rename, × to remove, + to create. */
export function TabBar({ state, onError }: Props) {
  const [editing, setEditing] = useState<{ id: string; title: string } | undefined>(undefined);
  const run = (p: Promise<unknown>) => void p.catch(onError);

  const commitRename = () => {
    if (editing === undefined) return;
    const tab = state.tabs.find((t) => t.id === editing.id);
    if (tab !== undefined && editing.title.trim() !== "" && editing.title.trim() !== tab.title)
      run(dispatch({ type: "rename_tab", tabId: editing.id, title: editing.title }));
    setEditing(undefined);
  };

  return (
    <nav className="tabbar">
      {state.tabs.map((tab) => (
        <div
          key={tab.id}
          className={tab.id === state.activeTabId ? "tab active" : "tab"}
          onClick={() => tab.id !== state.activeTabId && run(dispatch({ type: "select_tab", tabId: tab.id }))}
          onDoubleClick={() => setEditing({ id: tab.id, title: tab.title })}
          title="Double-click to rename"
        >
          {editing?.id === tab.id ? (
            <input
              autoFocus
              value={editing.title}
              maxLength={100}
              onChange={(e) => setEditing({ id: tab.id, title: e.target.value })}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") setEditing(undefined);
              }}
            />
          ) : (
            <span>{tab.title}</span>
          )}
          <button
            className="close"
            title="Remove tab"
            onClick={(e) => {
              e.stopPropagation();
              run(dispatch({ type: "remove_tab", tabId: tab.id }));
            }}
          >
            ×
          </button>
        </div>
      ))}
      <button
        className="new-tab"
        title="New tab"
        onClick={() => {
          const titles = new Set(state.tabs.map((t) => t.title));
          let k = 1;
          while (titles.has(`Tab ${k}`)) k++;
          run(dispatch({ type: "create_tab", title: `Tab ${k}` }));
        }}
      >
        +
      </button>
    </nav>
  );
}
