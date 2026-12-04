// One text block: Markdown subset written by the user or the assistant, rendered without HTML (markdown.tsx).
// Double-click (or ✎) to edit; Ctrl+Enter or leaving the field saves it (`update_text`), Escape cancels.
// A new empty text opens in edit mode.
import { useState, type DragEvent, type ReactNode } from "react";
import { MAX_TEXT, type TextBlock as Block } from "../shared/state.ts";
import { Markdown } from "./markdown.tsx";

type Props = {
  block: Block;
  /** Saves the new text (only called when it changed). */
  onSave: (text: string) => void;
  onRemove: () => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
  controls?: ReactNode;
  overlay?: ReactNode;
};

/** Short title of a text block: its first non-empty line, without heading or list marks. */
function textTitle(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "");
  return line === undefined ? "" : line.replace(/^\s*(#{1,3}|[-*]|\d+[.)])\s+/, "").replace(/[*`]/g, "").trim();
}

export function TextBlock({ block, onSave, onRemove, onDragStart, onDragEnd, controls, overlay }: Props) {
  const [draft, setDraft] = useState<string | undefined>(block.text === "" ? "" : undefined);
  const editing = draft !== undefined;

  const save = () => {
    if (draft !== undefined && draft !== block.text) onSave(draft);
    setDraft(undefined);
  };

  return (
    <div className="block">
      <div className="block-header">
        <span className="drag-handle" draggable title="Drag to move this block" onDragStart={onDragStart} onDragEnd={onDragEnd}>
          ⠿
        </span>
        <span className="block-title text-title">{textTitle(block.text) || "Text"}</span>
        {!editing && (
          <button className="close" title="Edit the text (or double-click it)" onClick={() => setDraft(block.text)}>
            ✎
          </button>
        )}
        {controls}
        <button className="close" title="Remove text" onClick={onRemove}>
          ×
        </button>
      </div>
      <div className="block-body">
        {editing ? (
          <textarea
            className="text-editor"
            autoFocus
            value={draft}
            maxLength={MAX_TEXT}
            placeholder={"# Title\nText with **bold**, *italic*, `code`\n- list item"}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={save}
            onKeyDown={(e) => {
              if (e.key === "Escape") setDraft(undefined);
              else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save();
            }}
          />
        ) : (
          <div className="text-view" onDoubleClick={() => setDraft(block.text)} title="Double-click to edit">
            {block.text.trim() === "" ? <p className="hint">Empty text: double-click to edit.</p> : <Markdown text={block.text} />}
          </div>
        )}
        {overlay}
      </div>
    </div>
  );
}
