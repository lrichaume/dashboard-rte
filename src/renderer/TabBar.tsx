import { useState } from "react";
import { nextTabTitle, type AppState } from "../shared/state.ts";
import { dispatch } from "./api.ts";

type Props = { state: AppState; onError: (e: unknown) => void; onAddText: () => void };

/** Tabs: click to select, double-click to rename, × to remove, + to create; "+ Text" adds a text block to the active tab. */
export function TabBar({ state, onError, onAddText }: Props) {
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
              onFocus={(e) => e.currentTarget.select()}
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
        onClick={() => run(dispatch({ type: "create_tab", title: nextTabTitle(state) }))}
      >
        +
      </button>
      <button className="add-text" title="Add a text block to the current tab" onClick={onAddText}>
        + Text
      </button>
    </nav>
  );
}
