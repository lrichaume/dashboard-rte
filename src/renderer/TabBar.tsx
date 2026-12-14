import { useEffect, useRef, useState } from "react";
import type { HistoryInfo } from "../shared/api.ts";
import { nextTabTitle, type AppState } from "../shared/state.ts";
import type { PreviewMarks } from "./App.tsx";
import { api, dispatch } from "./api.ts";

type Props = {
  state: AppState;
  history: HistoryInfo | undefined;
  /** The assistant is working: undo and redo wait. */
  busy: boolean;
  marks: PreviewMarks;
  run: (p: Promise<unknown>) => void;
  onError: (e: unknown) => void;
  onAddText: () => void;
};

const MARK_TITLES = { added: "Added by the assistant (preview)", changed: "Changed by the assistant (preview)" };

/**
 * Tabs: click to select, double-click to rename, × or middle-click to remove, mouse wheel to scroll, + to create; "+ Text" adds a text block to the active
 * tab; ↶ ↷ undo and redo. A tab added or changed by the assistant's preview is marked.
 */
export function TabBar({ state, history, busy, marks, run: runAction, onError, onAddText }: Props) {
  const [editing, setEditing] = useState<{ id: string; title: string } | undefined>(undefined);
  const run = (p: Promise<unknown>) => void p.catch(onError);
  const listRef = useRef<HTMLDivElement | null>(null);

  // the active tab is scrolled into view (a tab created or selected out of view, e.g. by the assistant)
  useEffect(() => {
    listRef.current?.querySelector(".tab.active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [state.activeTabId, state.tabs.length]);

  const commitRename = () => {
    if (editing === undefined) return;
    const tab = state.tabs.find((t) => t.id === editing.id);
    if (tab !== undefined && editing.title.trim() !== "" && editing.title.trim() !== tab.title)
      run(dispatch({ type: "rename_tab", tabId: editing.id, title: editing.title }));
    setEditing(undefined);
  };

  return (
    <nav className="tabbar">
      {/* only the tabs scroll: +, + Text, undo and redo stay visible */}
      {/* the mouse wheel scrolls the tabs sideways: up to the left, down to the right */}
      <div
        className="tab-list"
        ref={listRef}
        onWheel={(e) => {
          if (e.deltaY === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
          e.currentTarget.scrollLeft += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
        }}
      >
        {state.tabs.map((tab) => (
          <div
            key={tab.id}
            className={`tab${tab.id === state.activeTabId ? " active" : ""}`}
            onClick={() => tab.id !== state.activeTabId && run(dispatch({ type: "select_tab", tabId: tab.id }))}
            onDoubleClick={() => setEditing({ id: tab.id, title: tab.title })}
            // middle button: no autoscroll on press, close on release (like a browser tab)
            onMouseDown={(e) => {
              if (e.button === 1) e.preventDefault();
            }}
            onAuxClick={(e) => {
              if (e.button !== 1 || editing?.id === tab.id) return;
              e.preventDefault();
              run(dispatch({ type: "remove_tab", tabId: tab.id }));
            }}
            title="Double-click to rename, middle-click to remove"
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
            {marks.has(tab.id) && editing?.id !== tab.id && (
              <span className="preview-dot" title={MARK_TITLES[marks.get(tab.id) ?? "changed"]}>
                ●
              </span>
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
      </div>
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
      <span className="undo-buttons">
        <button
          disabled={history?.undo === undefined || busy}
          title={history?.undo === undefined ? "Nothing to undo" : `Undo: ${history.undo} (Ctrl+Z)`}
          onClick={() => runAction(api.request("undo", {}))}
        >
          ↶
        </button>
        <button
          disabled={history?.redo === undefined || busy}
          title={history?.redo === undefined ? "Nothing to redo" : `Redo: ${history.redo} (Ctrl+Y)`}
          onClick={() => runAction(api.request("redo", {}))}
        >
          ↷
        </button>
      </span>
    </nav>
  );
}
