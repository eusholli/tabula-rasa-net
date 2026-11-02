"use client";

import { useState } from "react";
import useSWR from "swr";
import { ArtifactCard } from "@/components/ArtifactCard";
import { BriefingSummaryCard } from "@/components/BriefingView";
import { KpiCard } from "@/components/KpiCard";
import { fetcher, postJson } from "@/lib/api";
import type { DashboardData, SyncInfo } from "@/lib/types";

// Status dashboard. The only action here is "Sync now", which re-imports repo
// artifacts into the metrics projection (idempotent, local). Everything else
// is computed from research/<slug>/ on every poll.
export default function OverviewPage() {
  // Artifacts land when a session finishes, not by the second: a minute is fresh enough, and
  // returning to the tab refreshes at once.
  const { data, mutate } = useSWR<DashboardData>("/api/dashboard", fetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!data) return <div className="micro-label">loading…</div>;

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
    <div className="space-y-section-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="font-mono-data text-micro text-neutral-600">
          last checked {new Date(data.sync.syncedAt).toLocaleTimeString()} · {imported}
          {error && <span className="text-secondary"> · {error}</span>}
        </div>
        <button
          onClick={syncNow}
          disabled={busy}
          className="tag-lockup rounded-md border-2 border-neutral-300 px-3 py-1.5 text-micro transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
        >
          {busy ? "Syncing…" : "Sync now"}
        </button>
      </div>

      <section>
        <h2 className="mb-3 text-h3">Key performance flags</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {data.kpis.map((k) => (
            <KpiCard key={k.key} kpi={k} />
          ))}
        </div>
        <p className="mt-3 max-w-[var(--container-max-prose)] text-micro text-neutral-600">
          Flags come from research/&lt;slug&gt;/kpi-targets.json, the same file the cmo skill
          reads. Trend claims need 3+ frozen-spine sweeps; a single-run shift is sampling noise.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-h3">Artifact status</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {data.artifacts.map((a) => (
            <ArtifactCard key={a.id} a={a} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-h3">Latest CMO briefing</h2>
        {data.briefing ? (
          <BriefingSummaryCard b={data.briefing} />
        ) : (
          <div className="panel-empty p-5 text-small text-neutral-600">
            No briefing yet. The cmo skill writes one in Review mode, dated and verify-gated, to
            research/&lt;slug&gt;/cmo/. Ask head-of-marketing in #hq for a status briefing, or run /cmo in a
            session.
          </div>
        )}
      </section>

      <p className="max-w-[var(--container-max-prose)] text-micro text-neutral-600">
        Analysis and execution happen in skill sessions. Ask the cmo skill (/cmo) what to do
        next; it reads the same artifacts and targets shown here.
      </p>
    </div>
  );
}
