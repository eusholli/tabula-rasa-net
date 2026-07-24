import Link from "next/link";
import { notFound } from "next/navigation";
import { BriefingExec, BriefingReport } from "@/components/BriefingView";
import { listBriefings, loadBriefing } from "@/server/state/briefing";

export const dynamic = "force-dynamic";

// The CMO briefing viewer: executive summary of the latest analysis and
// advice, the full current report, and past briefings via ?date=YYYY-MM-DD.
// Read-only: briefings are written by the cmo skill in Cline sessions.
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
        <Link href="/" className="text-xs text-blue-600 hover:underline">
          ← Overview
        </Link>
        <h1 className="text-lg font-semibold">CMO Briefings</h1>
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-4 text-sm text-gray-500">
          No briefing yet. Run the cmo skill (/cmo) in a Cline session; it writes dated,
          verify-gated briefings to research/&lt;slug&gt;/cmo/.
        </div>
      </div>
    );
  }

  const b = loadBriefing(date);
  if (!b) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/" className="text-xs text-blue-600 hover:underline">
          ← Overview
        </Link>
        <nav className="flex flex-wrap gap-2 text-xs">
          {dates.map((d) => (
            <Link
              key={d}
              href={`/cmo?date=${d}`}
              className={
                d === b.date
                  ? "rounded-md border border-blue-300 bg-blue-50 px-2 py-0.5 font-medium text-blue-700"
                  : "rounded-md border border-gray-200 px-2 py-0.5 text-gray-500 hover:border-gray-300"
              }
            >
              {d}
            </Link>
          ))}
        </nav>
      </div>

      <div>
        <h1 className="text-lg font-semibold">{b.title}</h1>
        <div className="mt-0.5 text-xs text-gray-400">
          parsed from research/&lt;slug&gt;/cmo/{b.date}.md · written by the cmo skill, verify-gated
        </div>
      </div>

      <BriefingExec b={b} />
      <BriefingReport b={b} />

      <details className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <summary className="cursor-pointer text-sm font-semibold text-gray-700">Raw markdown</summary>
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap font-mono text-xs text-gray-600">
          {b.rawMarkdown}
        </pre>
      </details>
    </div>
  );
}