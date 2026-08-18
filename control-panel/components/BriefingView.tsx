import Link from "next/link";
import type { Briefing, BriefingBlock } from "@/server/state/briefing";
import type { BriefingAction, BriefingStatusRow, BriefingSummary } from "@/lib/types";
import { InlineMd } from "./InlineMd";
import { StatusBadge } from "./StatusBadge";

// Presentational views over a parsed CMO briefing. Client-safe on purpose:
// only type imports cross the server boundary (the fs-reading parser stays
// server-side), so the client overview page can import the summary card.
//
// Table styling convention, used by every table here and on the drill-down
// pages: a 2px neutral-300 rule under the head (a structural divider, the
// brand's border weight), 1px between body rows (an inner rule, not a
// component boundary), and mono for anything numeric.

function countsOf(rows: BriefingStatusRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const r of rows) {
    const f = r.flag || "unknown";
    counts[f] = (counts[f] ?? 0) + 1;
  }
  return counts;
}

function FlagChips({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  if (entries.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {entries.map(([flag, n]) => (
        <span key={flag} className="flex items-center gap-1">
          <StatusBadge s={flag} />
          <span className="font-mono-data text-micro text-neutral-600">×{n}</span>
        </span>
      ))}
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="micro-label border-b-2 border-neutral-300 pb-2 pr-4 text-left">{children}</th>;
}

function Td({ children, mono = false }: { children: React.ReactNode; mono?: boolean }) {
  return (
    <td
      className={`border-b border-neutral-300 py-2 pr-4 text-ink ${mono ? "font-mono-data whitespace-nowrap" : ""}`}
    >
      {children}
    </td>
  );
}

export function StatusTable({ rows, compact = false }: { rows: BriefingStatusRow[]; compact?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table
        className={`w-full border-collapse text-left ${compact ? "text-micro" : "text-small"}`}
      >
        <thead>
          <tr>
            {["Metric", "Value", "Target", "Flag"].map((h) => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              <Td>{r.metric}</Td>
              <Td mono>{r.value}</Td>
              <Td mono>{r.target}</Td>
              <Td>
                <StatusBadge s={r.flag} />
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActionsTable({ actions }: { actions: BriefingAction[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-micro">
        <thead>
          <tr>
            {["#", "Action", "Owner", "Cost", "Kill criterion"].map((h) => (
              <Th key={h}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {actions.map((a) => (
            <tr key={a.n} className="align-top">
              <Td mono>{a.n}</Td>
              <Td>
                <InlineMd text={a.action} />
              </Td>
              <Td mono>{a.owner}</Td>
              <Td mono>{a.cost}</Td>
              <Td>
                <InlineMd text={a.kill} />
              </Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 text-small text-neutral-600">
      {items.map((it, i) => (
        <li key={i}>
          <InlineMd text={it} />
        </li>
      ))}
    </ul>
  );
}

function GenericTable({ header, rows }: { header: string[]; rows: string[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-micro">
        <thead>
          <tr>
            {header.map((h, i) => (
              <Th key={i}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((c, j) => (
                <Td key={j}>
                  <InlineMd text={c} />
                </Td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BlockView({ block }: { block: BriefingBlock }) {
  if (block.type === "para") {
    return (
      <p className="max-w-[var(--container-max-prose)] text-body text-neutral-600">
        <InlineMd text={block.text} />
      </p>
    );
  }
  if (block.type === "bullets") return <BulletList items={block.items} />;
  return <GenericTable header={block.header} rows={block.rows} />;
}

// Compact card for the overview page: flag counts, the status table, and the
// top recommended actions, linking through to the full briefing at /cmo.
export function BriefingSummaryCard({ b }: { b: BriefingSummary }) {
  const top = b.actions.slice(0, 3);
  return (
    <Link href="/cmo" className="panel block p-5 transition-colors hover:border-primary">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-h4">{b.title}</h3>
          <div className="mt-0.5 font-mono-data text-micro text-neutral-600">
            briefing date {b.date}
          </div>
        </div>
        <FlagChips counts={b.flagCounts} />
      </div>
      {b.statusRows.length > 0 && (
        <div className="mt-4">
          <StatusTable rows={b.statusRows} compact />
        </div>
      )}
      {top.length > 0 && (
        <div className="mt-4">
          <div className="micro-label mb-1.5">Top recommended actions</div>
          <ol className="list-decimal space-y-1 pl-5 text-micro text-neutral-600">
            {top.map((a) => (
              <li key={a.n}>
                <InlineMd text={a.action} />
                {a.owner && <span className="text-neutral-400"> ({a.owner})</span>}
              </li>
            ))}
          </ol>
          {b.actions.length > top.length && (
            <div className="mt-1 text-micro text-neutral-400">
              and {b.actions.length - top.length} more in the full briefing
            </div>
          )}
        </div>
      )}
      <div className="tag-lockup mt-4 text-micro text-primary">Read the full briefing →</div>
    </Link>
  );
}

// The executive summary on /cmo: intro prose, status table, what changed, the
// prioritized action list with owner/cost/kill criterion, user decisions, and
// the deferred list, all parsed from the briefing artifact.
export function BriefingExec({ b }: { b: Briefing }) {
  return (
    <section className="panel space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h3">Executive summary</h2>
        <FlagChips counts={countsOf(b.statusRows)} />
      </div>
      {b.intro.length > 0 && (
        <div className="space-y-3">
          {b.intro.map((blk, i) => (
            <BlockView key={i} block={blk} />
          ))}
        </div>
      )}
      {b.statusRows.length > 0 && <StatusTable rows={b.statusRows} />}
      {b.changed.length > 0 && (
        <div>
          <div className="micro-label mb-2">What changed</div>
          <BulletList items={b.changed} />
        </div>
      )}
      {b.actions.length > 0 && (
        <div>
          <div className="micro-label mb-2">Recommended actions</div>
          <ActionsTable actions={b.actions} />
        </div>
      )}
      {b.decisions.length > 0 && (
        <div>
          <div className="micro-label mb-2">User decisions recorded</div>
          <BulletList items={b.decisions} />
        </div>
      )}
      {b.deferred.length > 0 && (
        <div>
          <div className="micro-label mb-2">Deferred or unchanged</div>
          <BulletList items={b.deferred} />
        </div>
      )}
    </section>
  );
}

// The complete current report: every section of the briefing rendered in
// order, prose included. The raw markdown is shown below it on /cmo.
export function BriefingReport({ b }: { b: Briefing }) {
  return (
    <section className="panel space-y-5 p-6">
      <h2 className="text-h3">Full report</h2>
      {b.intro.length > 0 && (
        <div className="space-y-3">
          {b.intro.map((blk, i) => (
            <BlockView key={`intro-${i}`} block={blk} />
          ))}
        </div>
      )}
      {b.sections.map((s, i) => (
        <div key={i} className="space-y-3">
          <h3 className="border-b-2 border-neutral-300 pb-1.5 text-h4">{s.heading}</h3>
          {s.blocks.map((blk, j) => (
            <BlockView key={j} block={blk} />
          ))}
        </div>
      ))}
    </section>
  );
}
