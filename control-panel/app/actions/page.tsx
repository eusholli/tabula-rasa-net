"use client";

import useSWR from "swr";
import { ApprovalCard } from "@/components/ApprovalCard";
import { StatusBadge } from "@/components/StatusBadge";
import { fetcher } from "@/lib/api";
import type { ActionItemRow } from "@/lib/types";

export default function ActionsPage() {
  const { data, mutate } = useSWR<{ actions: ActionItemRow[] }>("/api/actions", fetcher, {
    refreshInterval: 3000,
  });

  const actions = data?.actions ?? [];
  const proposed = actions.filter((a) => a.status === "proposed");
  const rest = actions.filter((a) => a.status !== "proposed");

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Approvals</h1>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">
          Pending your decision ({proposed.length})
        </h2>
        {proposed.length === 0 ? (
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-400">
            Nothing waiting. High-impact actions the CMO agent proposes land here.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {proposed.map((a) => (
              <ApprovalCard key={a.id} action={a} onChange={() => mutate()} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-gray-700">History</h2>
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs text-gray-500">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Run</th>
                <th className="px-3 py-2">Created</th>
                <th className="px-3 py-2">Decided</th>
              </tr>
            </thead>
            <tbody>
              {rest.map((a) => (
                <tr key={a.id} className="border-t border-gray-100">
                  <td className="px-3 py-2 text-gray-400">{a.id}</td>
                  <td className="px-3 py-2">{a.title}</td>
                  <td className="px-3 py-2">
                    <StatusBadge s={a.status} />
                  </td>
                  <td className="px-3 py-2 text-gray-500">{a.runId ? `#${a.runId}` : "—"}</td>
                  <td className="px-3 py-2 text-gray-500">
                    {new Date(a.createdAt).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 text-gray-500">
                    {a.decidedAt ? new Date(a.decidedAt).toLocaleString() : "—"}
                  </td>
                </tr>
              ))}
              {rest.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-4 text-center text-gray-400">
                    no history yet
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
