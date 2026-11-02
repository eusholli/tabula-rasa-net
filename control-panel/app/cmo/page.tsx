import Link from "next/link";
import { notFound } from "next/navigation";
import { BriefingExec, BriefingReport } from "@/components/BriefingView";
import { listBriefings, loadBriefing } from "@/server/state/briefing";

export const dynamic = "force-dynamic";

// The CMO briefing viewer: executive summary of the latest analysis and
// advice, the full current report, and past briefings via ?date=YYYY-MM-DD.
// Briefings are written by the cmo skill in skill sessions.
export default async function CmoPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string | string[] }>;
}) {
  const sp = await searchParams;
  const date = typeof sp.date === "string" ? sp.date : undefined;
  const dates = listBriefings();

  if (dates.length === 0) {
    return (
      <div className="space-y-4">
        <Link href="/" className="tag-lockup text-micro text-primary hover:underline">
          ← Overview
        </Link>
        <h1 className="text-h2">CMO Briefings</h1>
        <div className="panel-empty p-5 text-small text-neutral-600">
          No briefing yet. The cmo skill writes one in Review mode, dated and verify-gated, to
          research/&lt;slug&gt;/cmo/. Ask head-of-marketing in #hq for a status briefing, or run /cmo in a
          session.
        </div>
      </div>
    );
  }

  const b = loadBriefing(date);
  if (!b) notFound();

  return (
    <div className="space-y-section-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="tag-lockup text-micro text-primary hover:underline">
          ← Overview
        </Link>
        <nav className="flex flex-wrap gap-2">
          {dates.map((d) => (
            <Link
              key={d}
              href={`/cmo?date=${d}`}
              className={
                d === b.date
                  ? "font-mono-data rounded-md border-2 border-primary px-2 py-0.5 text-micro text-primary"
                  : "font-mono-data rounded-md border-2 border-neutral-300 px-2 py-0.5 text-micro text-neutral-600 transition-colors hover:border-primary hover:text-primary"
              }
            >
              {d}
            </Link>
          ))}
        </nav>
      </div>

      <div>
        <div className="micro-label">CMO briefing</div>
        <h1 className="mt-1 text-h2">{b.title}</h1>
        <div className="mt-1 font-mono-data text-micro text-neutral-600">
          research/&lt;slug&gt;/cmo/{b.date}.md · written by the cmo skill, verify-gated
        </div>
      </div>

      <BriefingExec b={b} />
      <BriefingReport b={b} />

      <details className="panel p-5">
        <summary className="micro-label cursor-pointer select-none">Raw markdown</summary>
        <pre className="mt-4 overflow-x-auto whitespace-pre-wrap font-mono text-micro text-neutral-600">
          {b.rawMarkdown}
        </pre>
      </details>
    </div>
  );
}
