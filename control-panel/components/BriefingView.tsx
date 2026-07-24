import Link from "next/link";
import type { Briefing, BriefingBlock } from "@/server/state/briefing";
import type { BriefingAction, BriefingStatusRow, BriefingSummary } from "@/lib/types";
import { InlineMd } from "./InlineMd";
import { StatusBadge } from "./StatusBadge";

// Presentational views over a parsed CMO briefing. Client-safe on purpose:
// only type imports cross the server boundary (the fs-reading parser stays
// server-side), so the client overview page can import the summary card.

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
          <span className="text-xs text-gray-500">×{n}</span>
        </span>
      ))}
    </div>
  );
}

export function StatusTable({ rows, compact = false }: { rows: BriefingStatusRow[]; compact?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className={`w-full border-collapse text-left ${compact ? "text-xs" : "text-sm"}`}>
        <thead>
          <tr>
            {["Metric", "Value", "Target", "Flag"].map((h) => (
              <th key={h} className="border-b border-gray-200 pb-1.5 pr-4 text-xs font-semibold text-gray-500">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              <td className="border-b border-gray-100 py-1.5 pr-4 text-gray-700">{r.metric}</td>
              <td className="border-b border-gray-100 py-1.5 pr-4 whitespace-nowrap text-gray-700">{r.value}</td>
              <td className="border-b border-gray-100 py-1.5 pr-4 whitespace-nowrap text-gray-700">{r.target}</td>
              <td className="border-b border-gray-100 py-1.5 pr-4">
                <StatusBadge s={r.flag} />
              </td>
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
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr>
            {["#", "Action", "Owner", "Cost", "Kill criterion"].map((h) => (
              <th key={h} className="border-b border-gray-200 pb-1.5 pr-4 font-semibold text-gray-500">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {actions.map((a) => (
            <tr key={a.n} className="align-top">
              <td className="border-b border-gray-100 py-1.5 pr-4 text-gray-400">{a.n}</td>
              <td className="border-b border-gray-100 py-1.5 pr-4 text-gray-700">
                <InlineMd text={a.action} />
              </td>
              <td className="border-b border-gray-100 py-1.5 pr-4 whitespace-nowrap text-gray-700">{a.owner}</td>
              <td className="border-b border-gray-100 py-1.5 pr-4 whitespace-nowrap text-gray-700">{a.cost}</td>
              <td className="border-b border-gray-100 py-1.5 pr-4 text-gray-700">
                <InlineMd text={a.kill} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 text-sm text-gray-700">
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
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr>
            {header.map((h, i) => (
              <th key={i} className="border-b border-gray-200 pb-1.5 pr-4 font-semibold text-gray-500">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((c, j) => (
                <td key={j} className="border-b border-gray-100 py-1.5 pr-4 text-gray-700">
                  <InlineMd text={c} />
                </td>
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
      <p className="text-sm leading-6 text-gray-700">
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
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{b.title}</div>
          <div className="text-xs text-gray-400">briefing date {b.date}</div>
        </div>
        <FlagChips counts={b.flagCounts} />
      </div>
      {b.statusRows.length > 0 && (
        <div className="mt-3">
          <StatusTable rows={b.statusRows} compact />
        </div>
      )}
      {top.length > 0 && (
        <div className="mt-3">
          <div className="mb-1 text-xs font-semibold text-gray-500">Top recommended actions</div>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-gray-700">
            {top.map((a) => (
              <li key={a.n}>
                <InlineMd text={a.action} />
                {a.owner && <span className="text-gray-400"> ({a.owner})</span>}
              </li>
            ))}
          </ol>
          {b.actions.length > top.length && (
            <div className="mt-1 text-xs text-gray-400">
              and {b.actions.length - top.length} more in the full briefing
            </div>
          )}
        </div>
      )}
      <div className="mt-3">
        <Link href="/cmo" className="text-xs font-medium text-blue-600 hover:underline">
          Read the full briefing →
        </Link>
      </div>
    </div>
  );
}

// The executive summary on /cmo: intro prose, status table, what changed, the
// prioritized action list with owner/cost/kill criterion, user decisions, and
// the deferred list, all parsed from the briefing artifact.
export function BriefingExec({ b }: { b: Briefing }) {
  return (
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-gray-700">Executive summary</h2>
        <FlagChips counts={countsOf(b.statusRows)} />
      </div>
      {b.intro.length > 0 && (
        <div className="space-y-2">
          {b.intro.map((blk, i) => (
            <BlockView key={i} block={blk} />
          ))}
        </div>
      )}
      {b.statusRows.length > 0 && <StatusTable rows={b.statusRows} />}
      {b.changed.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold text-gray-500">What changed</h3>
          <BulletList items={b.changed} />
        </div>
      )}
      {b.actions.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold text-gray-500">Recommended actions</h3>
          <ActionsTable actions={b.actions} />
        </div>
      )}
      {b.decisions.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold text-gray-500">User decisions recorded</h3>
          <BulletList items={b.decisions} />
        </div>
      )}
      {b.deferred.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold text-gray-500">Deferred or unchanged</h3>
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
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-gray-700">Full report</h2>
      {b.intro.length > 0 && (
        <div className="space-y-2">
          {b.intro.map((blk, i) => (
            <BlockView key={`intro-${i}`} block={blk} />
          ))}
        </div>
      )}
      {b.sections.map((s, i) => (
        <div key={i} className="space-y-2">
          <h3 className="border-b border-gray-100 pb-1 text-sm font-semibold text-gray-700">
            {s.heading}
          </h3>
          {s.blocks.map((blk, j) => (
            <BlockView key={j} block={blk} />
          ))}
        </div>
      ))}
    </section>
  );
}
