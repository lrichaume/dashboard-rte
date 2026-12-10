// Minimal, safe Markdown rendering for text written by the user or by the LLM (untrusted): the text is only
// ever put in React text nodes, never parsed as HTML. Supported: "#", "##", "###" headings, "- " / "* " and
// "1. " lists, tables ("| a | b |" rows, with a "|---|" line under the header), paragraphs (blank line), line
// breaks, **bold**, *italic* and `code`. Anything else (HTML,
// links, images) stays as plain text.
import { Fragment, type ReactNode } from "react";

/** Inline formatting: **bold**, *italic* and `code`. */
export function Inline({ text }: { text: string }) {
  return <>{inline(text)}</>;
}

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s](?:[^*]*[^*\s])?\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : part.startsWith("`") && part.endsWith("`") && part.length > 2 ? (
      <code key={i}>{part.slice(1, -1)}</code>
    ) : part.startsWith("*") && part.endsWith("*") && part.length > 2 ? (
      <em key={i}>{part.slice(1, -1)}</em>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

type Node =
  | { kind: "heading"; level: number; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "paragraph"; lines: string[] }
  | { kind: "table"; header: string[]; rows: string[][] };

/** The cells of a "| a | b |" line (outer pipes optional). */
function cells(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}
const isRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
const isRule = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

function parse(text: string): Node[] {
  const nodes: Node[] = [];
  let last: Node | undefined;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // a table: a header row, a rule line, then rows
    if (isRow(line) && i + 1 < lines.length && isRule(lines[i + 1])) {
      const table: Node = { kind: "table", header: cells(line), rows: [] };
      i += 1;
      while (i + 1 < lines.length && isRow(lines[i + 1])) table.rows.push(cells(lines[++i]));
      nodes.push(table);
      last = undefined;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (line.trim() === "") last = undefined;
    else if (heading) {
      nodes.push({ kind: "heading", level: heading[1].length, text: heading[2] });
      last = undefined;
    } else if (bullet || numbered) {
      const ordered = numbered !== null;
      const item = numbered !== null ? numbered[1] : (bullet as RegExpExecArray)[1];
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(item);
      else nodes.push((last = { kind: "list", ordered, items: [item] }));
    } else if (last?.kind === "paragraph") last.lines.push(line);
    else nodes.push((last = { kind: "paragraph", lines: [line] }));
  }
  return nodes;
}

/** Renders a text block's content. */
export function Markdown({ text }: { text: string }) {
  return (
    <>
      {parse(text).map((node, i) => {
        switch (node.kind) {
          case "heading":
            return node.level === 1 ? <h2 key={i}>{inline(node.text)}</h2> : node.level === 2 ? <h3 key={i}>{inline(node.text)}</h3> : <h4 key={i}>{inline(node.text)}</h4>;
          case "list": {
            const items = node.items.map((item, j) => <li key={j}>{inline(item)}</li>);
            return node.ordered ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
          }
          case "table":
            return (
              <div key={i} className="md-table">
                <table>
                  <thead>
                    <tr>{node.header.map((h, j) => <th key={j}>{inline(h)}</th>)}</tr>
                  </thead>
                  <tbody>
                    {node.rows.map((row, r) => (
                      <tr key={r}>{node.header.map((_, j) => <td key={j}>{inline(row[j] ?? "")}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "paragraph":
            return (
              <p key={i}>
                {node.lines.map((line, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    {inline(line)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </>
  );
}
