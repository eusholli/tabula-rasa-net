"use client";

import useSWR from "swr";
import { ApprovalCard } from "@/components/ApprovalCard";
import { KpiCard } from "@/components/KpiCard";
import { SkillCard } from "@/components/SkillCard";
import { StatusBadge } from "@/components/StatusBadge";
import { fetcher } from "@/lib/api";
import type { DashboardData } from "@/lib/types";

export default function OverviewPage() {
  const { data, mutate } = useSWR<DashboardData>("/api/dashboard", fetcher, {
    refreshInterval: 3000,
  });

  if (!data) return <div className="text-sm text-gray-400">loading…</div>;

  return (
    <div className="space-y-6">
      {data.activeRun && (
        <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">
          🟢 run #{data.activeRun.id} ({data.activeRun.skillId}) is active —{" "}
          <a className="underline" href="/runs">
            watch the log
          </a>
        </div>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">Key performance flags</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {data.kpis.map((k) => (
            <KpiCard key={k.key} kpi={k} />
          ))}
        </div>
      </section>

      {data.approvals.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-gray-700">
            Pending approvals ({data.approvals.length})
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {data.approvals.map((a) => (
              <ApprovalCard key={a.id} action={a} onChange={() => mutate()} />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">Skill status</h2>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {data.skills.map((s) => (
            <SkillCard key={s.id} skill={s} onChange={() => mutate()} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">Recent runs</h2>
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Skill</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Trigger</th>
                <th className="px-3 py-2">Created</th>
              </tr>
            </thead>
            <tbody>
              {data.recentRuns.map((r) => (
                <tr key={r.id} className="border-t border-gray-100">
                  <td className="px-3 py-2 text-gray-400">{r.id}</td>
                  <td className="px-3 py-2">{r.skillId}</td>
                  <td className="px-3 py-2">
                    <StatusBadge s={r.status} />
                  </td>
                  <td className="px-3 py-2 text-gray-500">{r.trigger}</td>
                  <td className="px-3 py-2 text-gray-500">
                    {new Date(r.createdAt).toLocaleString()}
                  </td>
                </tr>
              ))}
              {data.recentRuns.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-gray-400">
                    no runs yet
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
