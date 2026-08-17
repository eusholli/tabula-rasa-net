import type { ReactNode } from "react";

// Renders the small inline-markdown subset that appears inside briefing prose:
// **bold**, `code`, [label](url). Block structure (tables, lists, paragraphs)
// is handled by the parser in server/state/briefing.ts; this keeps the panel
// dependency-free. Briefing markdown is local, verify-gated content.
const TOKEN = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

export function InlineMd({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(TOKEN)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(text.slice(last, idx));
    const tok = m[0];
    if (tok.startsWith("**")) {
      parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("`")) {
      parts.push(
        <code key={k++} className="rounded-md bg-neutral-100 px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      );
    } else {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (lm) {
        parts.push(
          <a
            key={k++}
            href={lm[2]}
            target="_blank"
            rel="noreferrer"
            className="text-primary hover:underline"
          >
            {lm[1]}
          </a>,
        );
      } else {
        parts.push(tok);
      }
    }
    last = idx + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}