"use client";

import { useState } from "react";
import useSWR from "swr";
import { ArtifactCard } from "@/components/ArtifactCard";
import { BriefingSummaryCard } from "@/components/BriefingView";
import { BudgetSettings } from "@/components/BudgetSettings";
import { DailyDigest } from "@/components/DailyDigest";
import { HarnessSwitch } from "@/components/HarnessSwitch";
import { KpiCard } from "@/components/KpiCard";
import { fetcher, postJson } from "@/lib/api";
import type { DashboardData, SyncInfo } from "@/lib/types";
import type { PeopleSpend } from "@/server/state/peopleSpend";
import type { Spend } from "@/server/state/spend";

// The operator's view: the old Overview, kept whole. "Sync now" re-imports repo artifacts
// into the metrics projection (idempotent, local); everything else is computed from
// research/<slug>/ on every poll. The CEO's pages are Home, Scorecard and Documents; this one
// speaks the backend's language on purpose and is linked last in the navigation.
export default function OpsPage() {
  // Artifacts land when a session finishes, not by the second: a minute is fresh enough, and
  // returning to the tab refreshes at once.
  const { data, mutate } = useSWR<DashboardData>("/api/dashboard", fetcher, {
    refreshInterval: 60_000,
    revalidateOnFocus: true,
  });
  // The paid route in the operator's words: who bills now and the key's raw figures (team/credit.ts).
  const { data: spendData } = useSWR<{ spend: Spend | null }>("/api/spend", fetcher, { refreshInterval: 60_000, revalidateOnFocus: true });
  // Model cost by who asked (team/budget.ts): the ledger per-person daily budgets will read.
  const { data: peopleData } = useSWR<{ spend: PeopleSpend | null }>("/api/team/people-spend", fetcher, { refreshInterval: 60_000, revalidateOnFocus: true });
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
      <div>
        <h1 className="text-h2">Operations</h1>
        <p className="mt-1 text-small text-neutral-600">
          The operator&apos;s view: metric keys, artifact status, the raw briefing, and{" "}
          <a className="underline hover:text-primary" href="/outbound">outbound</a>,{" "}
          <a className="underline hover:text-primary" href="/pipeline">pipeline</a> and{" "}
          <a className="underline hover:text-primary" href="/cmo">briefing</a> pages.
        </p>
      </div>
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

      {spendData?.spend ? <PaidRoute s={spendData.spend} /> : null}

      <HarnessSwitch />

      <BudgetSettings />

      {peopleData?.spend ? <SpendByPerson s={peopleData.spend} /> : null}

      <DailyDigest />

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

const BILLER: Record<Spend["route"], string> = {
  openrouter: "OpenRouter key",
  fallback: "Anthropic key (backup: OpenRouter credit is used up)",
  direct: "Anthropic key (no OpenRouter key set)",
  none: "nothing: no paid key",
};

const money = (n: number) => `$${n.toFixed(2)}`;

function SpendByPerson({ s }: { s: PeopleSpend }) {
  return (
    <section>
      <h2 className="mb-1 text-h3">Spend by person</h2>
      <p className="mb-3 text-small text-neutral-600">
        Model cost of each run at list price, whoever paid, charged to the person whose message started it. Today began{" "}
        {new Date(s.dayStart).toLocaleString()}. Budgets and grants are set above.
      </p>
      {s.people.length === 0 ? (
        <div className="font-mono-data text-micro text-neutral-600">no runs in the last seven days</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full font-mono-data text-micro">
            <thead className="text-left text-neutral-600">
              <tr>
                <th className="py-1 pr-4 font-normal">who</th>
                <th className="py-1 pr-4 text-right font-normal">today</th>
                <th className="py-1 pr-4 text-right font-normal">runs today</th>
                <th className="py-1 pr-4 text-right font-normal">last 7 days</th>
                <th className="py-1 font-normal">last run</th>
              </tr>
            </thead>
            <tbody>
              {s.people.map((p) => (
                <tr key={p.who} className="border-t border-neutral-300">
                  <td className="py-1 pr-4 break-all">{p.who === "unknown" ? "unknown (before this was recorded)" : p.who}</td>
                  <td className="py-1 pr-4 text-right">{money(p.today)}</td>
                  <td className="py-1 pr-4 text-right">{p.runsToday}</td>
                  <td className="py-1 pr-4 text-right">{money(p.week)}</td>
                  <td className="py-1">{new Date(p.lastAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-1 font-mono-data text-micro text-neutral-600">updated {new Date(s.updatedAt).toLocaleTimeString()}</div>
    </section>
  );
}

function PaidRoute({ s }: { s: Spend }) {
  const p = s.period;
  return (
    <div className="font-mono-data text-micro text-neutral-600">
      paid runs bill: {BILLER[s.route]} · state {s.state}
      {s.stoppedReason ? ` (${s.stoppedReason} until ${s.resumesAt ? new Date(s.resumesAt).toLocaleString() : "?"})` : ""}
      {p ? ` · OpenRouter ${p.interval ?? "no-reset"} $${p.spent.toFixed(4)} of ${p.limit === null ? "no limit" : `$${p.limit}`}, resets ${new Date(p.resetsAt).toLocaleString()}` : ""}
      {` · paying ${s.paying}${s.subscription ? " (subscription set up)" : ""} · per task $${s.perRunCap}`}
      {s.fallback.available ? ` · backup ready${s.fallback.active ? " (active)" : ""}` : ""}
      {s.strandsActive ? " · research runs on Strands bill OpenRouter, and move to Claude Code if its credit runs out" : ""}
      {` · key read ${s.checkedAt ? new Date(s.checkedAt).toLocaleTimeString() : "never"}${s.stale ? " (stale)" : ""}`}
    </div>
  );
}
