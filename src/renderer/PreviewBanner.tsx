// Banner of the assistant's preview: its changes are applied, marked in the tabs and blocks, and kept or undone
// here. The next messages to the assistant refine them (the preview goes on until Validate or Reject).
import type { PreviewInfo } from "../shared/api.ts";
import { api } from "./api.ts";

type Props = { preview: PreviewInfo; busy: boolean; run: (p: Promise<unknown>) => void };

const count = (n: number, what: string, verb: string) => (n === 0 ? [] : [`${n} ${what}${n > 1 ? "s" : ""} ${verb}`]);

/** "2 tabs added, 3 blocks changed, 1 block removed" */
function previewSummary(p: PreviewInfo): string {
  const parts = [
    ...count(p.addedTabs.length, "tab", "added"),
    ...count(p.removedTabs, "tab", "removed"),
    ...count(p.addedBlocks.length, "block", "added"),
    ...count(p.changedBlocks.length, "block", "changed"),
    ...count(p.removedBlocks, "block", "removed"),
    ...count(p.derivedTables, "derived table", "changed"),
  ];
  // only the layout or a tab title changed
  if (parts.length === 0 && p.changedTabs.length > 0) parts.push(...count(p.changedTabs.length, "tab", "changed"));
  return parts.length === 0 ? "no change left" : parts.join(", ");
}

export function PreviewBanner({ preview, busy, run }: Props) {
  return (
    <div className="preview-banner">
      <span className="preview-title">Assistant changes (preview)</span>
      <span className="preview-summary">{previewSummary(preview)}</span>
      <span className="hint">Your next messages refine them. Reject also undoes your own changes made since.</span>
      <span className="preview-buttons">
        <button className="primary" disabled={busy} title="Keep these changes" onClick={() => run(api.request("validatePreview", {}))}>
          Validate
        </button>
        <button
          disabled={busy}
          title="Back to the dashboard before the assistant's changes (Ctrl+Z brings them back)"
          onClick={() => run(api.request("rejectPreview", {}))}
        >
          Reject
        </button>
      </span>
    </div>
  );
}
