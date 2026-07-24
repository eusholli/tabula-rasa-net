"use client";

import { useState } from "react";
import useSWR from "swr";
import { ArtifactCard } from "@/components/ArtifactCard";
import { BriefingSummaryCard } from "@/components/BriefingView";
import { KpiCard } from "@/components/KpiCard";
import { fetcher, postJson } from "@/lib/api";
import type { DashboardData, SyncInfo } from "@/lib/types";

// Read-only status dashboard. The only action here is "Sync now", which
// re-imports repo artifacts into the metrics projection (idempotent, local).
// Everything else is computed from research/<slug>/ on every poll.
export default function OverviewPage() {
  const { data, mutate } = useSWR<DashboardData>("/api/dashboard", fetcher, {
    refreshInterval: 5000,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!data) return <div className="text-sm text-gray-400">loading…</div>;

  const syncNow = async () => {
    setBusy(true);
    setError(null);
    try {
      await postJson<SyncInfo>("/api/sync", {});
      await mutate();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const imported = data.sync.skipped
    ? "artifacts unchanged"
    : data.sync.keys.length > 0
      ? `imported: ${data.sync.keys.join(", ")}`
      : "no artifacts found";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-gray-400">
          last checked {new Date(data.sync.syncedAt).toLocaleTimeString()} · {imported}
          {error && <span className="text-red-600"> · {error}</span>}
        </div>
        <button
          onClick={syncNow}
          disabled={busy}
          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          {busy ? "Syncing…" : "Sync now"}
        </button>
      </div>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">Latest CMO briefing</h2>
        {data.briefing ? (
          <BriefingSummaryCard b={data.briefing} />
        ) : (
          <div className="rounded-xl border border-dashed border-gray-300 bg-white p-4 text-xs text-gray-500">
            No briefing yet. Run the cmo skill (/cmo) in a Cline session; it writes dated,
            verify-gated briefings to research/&lt;slug&gt;/cmo/.
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">Key performance flags</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {data.kpis.map((k) => (
            <KpiCard key={k.key} kpi={k} />
          ))}
        </div>
        <p className="mt-2 text-xs text-gray-400">
          Flags come from research/&lt;slug&gt;/kpi-targets.json, the same file the cmo skill
          reads. Trend claims need 3+ frozen-spine sweeps; a single-run shift is sampling noise.
        </p>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">Artifact status</h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {data.artifacts.map((a) => (
            <ArtifactCard key={a.id} a={a} />
          ))}
        </div>
      </section>

      <p className="text-xs text-gray-400">
        Read-only by design: all interaction, analysis and execution happen in Cline sessions.
        Ask the cmo skill (/cmo) what to do next; it reads the same artifacts and targets
        shown here.
      </p>
    </div>
  );
}
