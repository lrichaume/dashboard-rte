// Content of a tab: rows stacked vertically, each with one block (chart or text) or two blocks side by side.
// - resize with the mouse: bottom edge of a row (height), right edge of a block alone on its row (width, in %),
//   separator between two blocks (split); or with precise values in the block's menu (⋯), which can also fit
//   a row to the window, or a row of texts to its content (height "auto", the default for a text);
// - reorder by drag and drop (handle ⠿ of the block header): drop between rows (own row) or on the left /
//   right half of a block (side by side, at most two blocks per row).
// Sizes are applied locally while dragging, then sent once as `resize_row`.
import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { Action } from "../shared/actions.ts";
import { isTextRow, LAYOUT, type Row, type Tab } from "../shared/state.ts";
import type { PreviewMarks } from "./App.tsx";
import { ChartBlock } from "./ChartBlock.tsx";
import { TextBlock } from "./TextBlock.tsx";
import { dispatch, useBackendSession } from "./api.ts";

type Props = { tab: Tab; labels: Map<string, string>; contents: Map<string, string>; marks: PreviewMarks; run: (p: Promise<unknown>) => void };
/** height null: the row fits its content (rows of texts only). */
type Size = { height: number | null; width: number | null; split: number };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
/**
 * Bottom (top) edge zone of the tab, in px, where a height drag keeps growing (shrinking) the row while the
 * tab scrolls, by STEP px every 30 ms.
 */
const EDGE = 24;
const STEP = 12;

/** Follows the pointer until it is released (pointer capture on the handle). */
function dragPointer(e: ReactPointerEvent, onMove: (ev: PointerEvent) => void, onEnd: () => void) {
  e.preventDefault();
  const handle = e.currentTarget as HTMLElement;
  handle.setPointerCapture(e.pointerId);
  const end = () => {
    handle.removeEventListener("pointermove", onMove);
    handle.removeEventListener("pointerup", end);
    handle.removeEventListener("pointercancel", end);
    onEnd();
  };
  handle.addEventListener("pointermove", onMove);
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}

export function TabView({ tab, labels, contents, marks, run }: Props) {
  const [dragging, setDragging] = useState<string | undefined>(undefined);
  const act = (action: Action) => run(dispatch(action));

  const drop = (action: Action) => (e: DragEvent) => {
    e.preventDefault();
    setDragging(undefined);
    act(action);
  };

  return (
    <div className={dragging ? "rows dragging" : "rows"}>
      {tab.rows.map((row, i) => (
        <div key={row.id}>
          <DropZone visible={dragging !== undefined} onDrop={dragging ? drop({ type: "move_block", blockId: dragging, before: row.id }) : undefined} />
          <RowView
            row={row}
            previous={tab.rows[i - 1]}
            labels={labels}
            contents={contents}
            marks={marks}
            act={act}
            dragging={dragging}
            setDragging={setDragging}
            drop={drop}
          />
        </div>
      ))}
      <DropZone visible={dragging !== undefined} onDrop={dragging ? drop({ type: "move_block", blockId: dragging, before: null }) : undefined} />
    </div>
  );
}

function DropZone({ visible, onDrop }: { visible: boolean; onDrop: ((e: DragEvent) => void) | undefined }) {
  const [over, setOver] = useState(false);
  if (!visible) return <div className="dropzone-spacer" />;
  return (
    <div
      className={over ? "dropzone over" : "dropzone"}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={() => setOver(true)}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        onDrop?.(e);
      }}
    />
  );
}

type RowProps = {
  row: Row;
  previous: Row | undefined;
  labels: Map<string, string>;
  contents: Map<string, string>;
  /** Blocks added or changed by the assistant's preview. */
  marks: PreviewMarks;
  act: (action: Action) => void;
  dragging: string | undefined;
  setDragging: (id: string | undefined) => void;
  drop: (action: Action) => (e: DragEvent) => void;
};

function RowView({ row, previous, labels, contents, marks, act, dragging, setDragging, drop }: RowProps) {
  const [draft, setDraft] = useState<Size | undefined>(undefined);
  const session = useBackendSession();
  const innerRef = useRef<HTMLDivElement | null>(null);
  const size: Size = draft ?? { height: row.height, width: row.width, split: row.split };
  const pair = row.blocks.length === 2;
  const textRow = isTextRow(row);
  const minHeight = textRow ? LAYOUT.minTextHeight : LAYOUT.minHeight;
  const scroller = () => innerRef.current?.closest<HTMLElement>(".rows") ?? null;

  /** Live resize while dragging, then a single resize_row. */
  const resize = (e: ReactPointerEvent, compute: (ev: PointerEvent, rect: DOMRect) => Partial<Size>, onEnd?: () => Partial<Size>) => {
    const rect = innerRef.current?.getBoundingClientRect();
    if (rect === undefined) return;
    let current = size;
    dragPointer(
      e,
      (ev) => {
        current = { ...current, ...compute(ev, rect) };
        setDraft(current);
      },
      () => {
        current = { ...current, ...onEnd?.() };
        act({ type: "resize_row", rowId: row.id, height: current.height, width: current.width, split: current.split });
        setDraft(undefined);
      },
    );
  };
  /**
   * Height: while the pointer stays at the bottom edge of the tab (it cannot go further), the row keeps
   * growing and the tab scrolls down with it, so the last row can be made taller than the window; at the top
   * edge, the row keeps shrinking and the tab scrolls up, so a row taller than the window can be made small
   * again in one drag. An "auto" row starts from its current height.
   */
  const startHeight = (e: ReactPointerEvent) => {
    const y0 = e.clientY;
    const h0 = size.height ?? Math.round(innerRef.current?.getBoundingClientRect().height ?? LAYOUT.defaultHeight);
    const tab = scroller();
    let lastY = y0;
    let extra = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    let direction = 0;
    const height = () => Math.round(clamp(h0 + lastY - y0 + extra, minHeight, LAYOUT.maxHeight));
    const stop = () => {
      clearInterval(timer);
      timer = undefined;
      direction = 0;
    };
    resize(e, (ev) => {
      lastY = ev.clientY;
      const rect = tab?.getBoundingClientRect();
      const wanted = rect === undefined ? 0 : lastY >= rect.bottom - EDGE ? 1 : lastY <= rect.top + EDGE ? -1 : 0;
      if (wanted !== direction) stop();
      if (wanted !== 0 && timer === undefined && tab !== null) {
        direction = wanted;
        timer = setInterval(() => {
          if (direction > 0 ? height() >= LAYOUT.maxHeight : height() <= minHeight || tab.scrollTop <= 0) return stop();
          extra += direction * STEP;
          setDraft((d) => (d === undefined ? d : { ...d, height: height() }));
          requestAnimationFrame(() => (tab.scrollTop += direction * STEP));
        }, 30);
      }
      return { height: height() };
    }, () => {
      stop();
      return { height: height() };
    });
  };
  const startWidth = (e: ReactPointerEvent) =>
    resize(e, (ev, rect) => {
      const w = clamp(((ev.clientX - rect.left) / rect.width) * 100, LAYOUT.minWidth, 100);
      return { width: w >= 99.5 ? null : round1(w) };
    });
  const startSplit = (e: ReactPointerEvent) =>
    resize(e, (ev, rect) => ({ split: round1(clamp(((ev.clientX - rect.left) / rect.width) * 100, LAYOUT.minSplit, LAYOUT.maxSplit)) }));

  /** Height of the visible area of the tab, then the row is scrolled to its top. */
  const fitWindow = () => {
    const tab = scroller();
    const el = innerRef.current?.closest<HTMLElement>(".row");
    if (!tab || !el) return;
    const style = getComputedStyle(tab);
    // spacer above the row (8 px) and resize handle below it (8 px)
    const available = tab.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 16;
    act({ type: "resize_row", rowId: row.id, height: Math.round(clamp(available, minHeight, LAYOUT.maxHeight)) });
    setTimeout(() => (tab.scrollTop += el.getBoundingClientRect().top - tab.getBoundingClientRect().top - 8), 100);
  };

  const cells = row.blocks.map((block, index) => {
    // drop beside this block: it is alone on its row, or shares the row of the dragged block
    const canDropBeside =
      dragging !== undefined && dragging !== block.id && (row.blocks.length === 1 || row.blocks.some((b) => b.id === dragging));
    const besidePrevious = !pair && previous?.blocks.length === 1 ? previous.blocks[0] : undefined;
    // header and drop targets: the same for every kind of block
    const common = {
      onRemove: () => act({ type: "remove_block", blockId: block.id }),
      onDragStart: (e: DragEvent) => {
        e.dataTransfer.setData("text/plain", block.id);
        e.dataTransfer.effectAllowed = "move";
        const el = (e.currentTarget as HTMLElement).closest(".block");
        if (el) e.dataTransfer.setDragImage(el, 20, 15);
        // after the drag image is captured: overlays would otherwise be part of it
        setTimeout(() => setDragging(block.id), 0);
      },
      onDragEnd: () => setDragging(undefined),
      controls: (
        <BlockMenu
          size={size}
          pair={pair}
          index={index}
          onResize={(s) => act({ type: "resize_row", rowId: row.id, ...s })}
          onFitWindow={fitWindow}
          onFitContent={textRow && size.height !== null ? () => act({ type: "resize_row", rowId: row.id, height: null }) : undefined}
          minHeight={minHeight}
          onBesidePrevious={besidePrevious ? () => act({ type: "move_block", blockId: block.id, beside: besidePrevious.id }) : undefined}
          onOwnRow={pair ? () => act({ type: "move_block", blockId: block.id }) : undefined}
          seriesColors={
            block.kind === "chart" && block.seriesColors !== undefined
              ? {
                  enabled: block.seriesColors.enabled,
                  colors: block.seriesColors.colors,
                  labels: block.seriesColors.labels ?? {},
                  onChange: (enabled) => act({ type: "set_series_colors", blockId: block.id, enabled }),
                }
              : undefined
          }
        />
      ),
      overlay: canDropBeside ? (
        <div className="drop-overlay">
          <DropHalf label="Place on the left" onDrop={drop({ type: "move_block", blockId: dragging, beside: block.id, side: "left" })} />
          <DropHalf label="Place on the right" onDrop={drop({ type: "move_block", blockId: dragging, beside: block.id, side: "right" })} />
        </div>
      ) : dragging !== undefined ? (
        <div className="drop-overlay blocked" />
      ) : undefined,
    };
    return (
      <div
        key={block.id}
        className={marks.has(block.id) ? `cell preview-${marks.get(block.id)}` : "cell"}
        style={pair ? { flex: index === 0 ? `0 0 calc(${size.split}% - 4px)` : "1 1 0" } : { width: `${size.width ?? 100}%` }}
      >
        {block.kind === "chart" ? (
          <ChartBlock
            key={`${session}:${block.revision}:${contents.get(block.table) ?? "closed"}`}
            block={block}
            session={session}
            label={labels.get(block.table) ?? `${block.table} (not open)`}
            {...common}
          />
        ) : (
          <TextBlock block={block} onSave={(text) => act({ type: "update_text", blockId: block.id, text })} {...common} />
        )}
        {!pair && <div className="resize-x" title="Drag to change the width" onPointerDown={startWidth} />}
      </div>
    );
  });

  return (
    <div className={size.height === null ? "row auto" : "row"} style={size.height === null ? undefined : { height: size.height }}>
      <div className="row-inner" ref={innerRef}>
        {pair ? [cells[0], <div key="split" className="splitter" title="Drag to change the ratio" onPointerDown={startSplit} />, cells[1]] : cells}
      </div>
      <div className="resize-y" title="Drag to change the height" onPointerDown={startHeight} />
    </div>
  );
}

function DropHalf({ label, onDrop }: { label: string; onDrop: (e: DragEvent) => void }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={over ? "drop-half over" : "drop-half"}
      onDragOver={(e) => e.preventDefault()}
      onDragEnter={() => setOver(true)}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        onDrop(e);
      }}
    >
      {over && label}
    </div>
  );
}

type MenuProps = {
  size: Size;
  pair: boolean;
  /** Position of the block in its row (0 or 1). */
  index: number;
  onResize: (s: { height?: number | null; width?: number | null; split?: number }) => void;
  onFitWindow: () => void;
  /** Rows of texts with a fixed height: back to "auto". */
  onFitContent: (() => void) | undefined;
  minHeight: number;
  onBesidePrevious: (() => void) | undefined;
  onOwnRow: (() => void) | undefined;
  /** A chart with series colours: whether they are applied (see shared/seriesColors.ts). */
  seriesColors?: { enabled: boolean; colors: Record<string, string>; labels: Record<string, string>; onChange: (enabled: boolean) => void };
};

/** Layout menu of a block: precise sizes, and placement. */
function BlockMenu({ size, pair, index, onResize, onFitWindow, onFitContent, minHeight, onBesidePrevious, onOwnRow, seriesColors }: MenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    // a fixed popup would no longer follow its button
    const closeOnScroll = (e: Event) => {
      if (!popupRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const closeNow = () => setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeNow);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeNow);
    };
  }, [open]);

  // the popup is fixed to the window (a block clips its content: short text, narrow block), placed below the
  // button, or above it when there is not enough room below; always inside the window
  useLayoutEffect(() => {
    const el = popupRef.current;
    const button = ref.current?.getBoundingClientRect();
    if (!open || el === null || button === undefined) return;
    const popup = el.getBoundingClientRect();
    const margin = 4;
    const below = button.bottom + 2;
    const top =
      below + popup.height <= window.innerHeight - margin ? below : Math.max(margin, button.top - 2 - popup.height);
    const right = clamp(window.innerWidth - button.right, margin, Math.max(margin, window.innerWidth - popup.width - margin));
    el.style.top = `${top}px`;
    el.style.right = `${right}px`;
    el.style.visibility = "visible";
  }, [open]);

  // in a two-block row, the width of this block is the split (first block) or the rest (second block)
  const share = index === 0 ? size.split : 100 - size.split;

  return (
    <div className="menu" ref={ref}>
      <button className="close" title="Layout" onClick={() => setOpen(!open)}>
        ⋯
      </button>
      {open && (
        <div
          className="menu-popup fixed"
          ref={popupRef}
        >
          <label>
            Height (px)
            <NumberField value={size.height} min={minHeight} max={LAYOUT.maxHeight} onCommit={(height) => onResize({ height })} />
          </label>
          <button
            onClick={() => {
              setOpen(false);
              onFitWindow();
            }}
          >
            Fit to window height
          </button>
          {onFitContent && (
            <button
              onClick={() => {
                setOpen(false);
                onFitContent();
              }}
            >
              Fit to content
            </button>
          )}
          {pair ? (
            <label>
              Width of this block (%)
              <NumberField
                value={share}
                min={LAYOUT.minSplit}
                max={LAYOUT.maxSplit}
                onCommit={(v) => onResize({ split: index === 0 ? v : 100 - v })}
              />
            </label>
          ) : (
            <>
              <label className="checkbox">
                <input type="checkbox" checked={size.width === null} onChange={(e) => onResize({ width: e.target.checked ? null : 50 })} />
                Full width
              </label>
              {size.width !== null && (
                <label>
                  Width (%)
                  <NumberField value={size.width} min={LAYOUT.minWidth} max={100} onCommit={(width) => onResize({ width })} />
                </label>
              )}
            </>
          )}
          {seriesColors && (
            <label className="checkbox" title="Colours of the series given by the colour codes (assistant); unticked: the chart keeps its own colours">
              <input type="checkbox" checked={seriesColors.enabled} onChange={(e) => seriesColors.onChange(e.target.checked)} />
              Use colour codes ({Object.keys(seriesColors.colors).length})
            </label>
          )}
          {seriesColors && (
            // which label of the colour codes each value got: to check the assistant's matching
            <table className="series-colors">
              <tbody>
                {Object.entries(seriesColors.colors).map(([value, color]) => (
                  <tr key={value}>
                    <td className="value" title={value}>
                      {value}
                    </td>
                    <td>→</td>
                    <td className="label" title={seriesColors.labels[value] ?? "colour asked for"}>
                      {seriesColors.labels[value] ?? color}
                    </td>
                    <td>
                      <span className="swatch" style={{ background: color }} title={color} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {onBesidePrevious && (
            <button
              onClick={() => {
                setOpen(false);
                onBesidePrevious();
              }}
            >
              Place beside the previous block
            </button>
          )}
          {onOwnRow && (
            <button
              onClick={() => {
                setOpen(false);
                onOwnRow();
              }}
            >
              Move to its own row
            </button>
          )}
          <p className="hint">You can also drag the edges, and move a block with ⠿.</p>
        </div>
      )}
    </div>
  );
}

/** Number input committed on Enter or blur (clamped). */
function NumberField({ value, min, max, onCommit }: { value: number | null; min: number; max: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState<string | undefined>(undefined);
  const commit = () => {
    if (text === undefined) return;
    const v = Number(text);
    if (text.trim() !== "" && Number.isFinite(v) && round1(clamp(v, min, max)) !== value) onCommit(round1(clamp(v, min, max)));
    setText(undefined);
  };
  return (
    <input
      type="number"
      min={min}
      max={max}
      value={text ?? (value === null ? "" : String(value))}
      placeholder={value === null ? "auto" : undefined}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
  );
}
