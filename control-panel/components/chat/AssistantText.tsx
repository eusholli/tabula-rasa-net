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

export function AssistantText({ text }: { text: string }) {
  return (
    <div className="space-y-3">
      {/* The same reader gate the team runs on Slack: rules first, then the strip. */}
      {parse(stripLeaks(text)).map((block, i) => {
        if (block.kind === "ul") {
          return (
            <ul key={i} className="list-disc space-y-1 pl-5 text-body text-ink">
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
            <ol key={i} className="list-decimal space-y-1 pl-5 text-body text-ink">
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineMd text={item} />
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={i} className="text-body text-ink">
            <InlineMd text={block.lines.join(" ")} />
          </p>
        );
      })}
    </div>
  );
}
