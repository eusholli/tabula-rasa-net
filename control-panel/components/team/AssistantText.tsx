import { Fragment } from "react";
import { InlineMd } from "@/components/InlineMd";
import { stripLeaks } from "../../team/reader";

/**
 * Assistant prose: paragraphs, bullets and numbered lists.
 *
 * Deliberately not a full markdown renderer. The heavy renderer arrives with
 * the documents surface, where whole gated documents with tables and evidence
 * tags need it; chat replies are short prose and adding a parser here first
 * would mean choosing the dependency before we know what the documents need.
 */

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] };

function parse(text: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of text.split(/\n\s*\n/)) {
    const lines = chunk.split("\n").filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;

    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      blocks.push({ kind: "ul", items: lines.map((l) => l.replace(/^\s*[-*]\s+/, "")) });
    } else if (lines.every((l) => /^\s*\d+[.)]\s+/.test(l))) {
      blocks.push({ kind: "ol", items: lines.map((l) => l.replace(/^\s*\d+[.)]\s+/, "")) });
    } else {
      blocks.push({ kind: "p", lines });
    }
  }
  return blocks;
}

/** The team writes for Slack, where a single newline breaks the line, so the page keeps each one. */
function Lines({ lines }: { lines: string[] }) {
  return lines.map((l, i) => (
    <Fragment key={i}>
      {i > 0 ? <br /> : null}
      <InlineMd text={l} />
    </Fragment>
  ));
}

export function AssistantText({ text, note = false }: { text: string; note?: boolean }) {
  const tone = note ? "text-small text-neutral-600" : "text-body text-ink";
  return (
    <div className={note ? "space-y-2" : "space-y-3"}>
      {/* The same reader gate the team runs on Slack: rules first, then the strip. */}
      {parse(stripLeaks(text)).map((block, i) => {
        if (block.kind === "ul") {
          return (
            <ul key={i} className={`list-disc space-y-1 pl-5 ${tone}`}>
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineMd text={item} />
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ol") {
          return (
            <ol key={i} className={`list-decimal space-y-1 pl-5 ${tone}`}>
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineMd text={item} />
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={i} className={tone}>
            <Lines lines={block.lines} />
          </p>
        );
      })}
    </div>
  );
}
