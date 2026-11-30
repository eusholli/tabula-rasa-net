"use client";

import { useState } from "react";
import useSWR from "swr";
import { BudgetSettings } from "@/components/BudgetSettings";
import { DailyDigest } from "@/components/DailyDigest";
import { HarnessSwitch } from "@/components/HarnessSwitch";
import { fetcher, postJson } from "@/lib/api";
import type { SyncInfo } from "@/lib/types";
import type { PeopleSpend } from "@/server/state/peopleSpend";
import type { Spend } from "@/server/state/spend";

// Admin: what the team costs and who may spend it. The paid route, the agent harness switch,
// the daily budgets, spend by person and the end-of-day digest. "Sync now" re-imports the
// AI-answer and outbound figures into the metrics projection (idempotent, local); the
// Performance page does the same on every read, so the button is for an operator in a hurry.
// The file-freshness cards, the spec and strategy flags and the CMO briefing went in the
// 2026-11 areas refactor.
export default function AdminPage() {
  // The paid route in the operator's words: who bills now and the key's raw figures (team/credit.ts).
  const { data: spendData } = useSWR<{ spend: Spend | null }>("/api/spend", fetcher, { refreshInterval: 60_000, revalidateOnFocus: true });
  // Model cost by who asked (team/budget.ts): the ledger per-person daily budgets read.
  const { data: peopleData } = useSWR<{ spend: PeopleSpend | null }>("/api/team/people-spend", fetcher, { refreshInterval: 60_000, revalidateOnFocus: true });
  const [busy, setBusy] = useState(false);
  const [sync, setSync] = useState<SyncInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  const syncNow = async () => {
    setBusy(true);
    setError(null);
    try {
      setSync(await postJson<SyncInfo>("/api/sync", {}));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const imported = !sync
    ? null
    : sync.skipped
      ? "figures unchanged"
      : sync.keys.length > 0
        ? `imported: ${sync.keys.join(", ")}`
        : "no figures found";

  return (
    <div className="space-y-section-sm">
      <div>
        <h1 className="text-h2">Admin</h1>
        <p className="mt-1 text-small text-neutral-600">
          What the team costs, who pays, and each person&apos;s daily budget.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="font-mono-data text-micro text-neutral-600">
          {imported && `last synced ${new Date(sync!.syncedAt).toLocaleTimeString()} · ${imported}`}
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
