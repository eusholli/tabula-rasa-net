"use client";

import { useState } from "react";
import useSWR from "swr";
import { RunLog } from "@/components/RunLog";
import { StatusBadge } from "@/components/StatusBadge";
import { fetcher } from "@/lib/api";
import type { RunRow } from "@/lib/types";

const ACTIVE = new Set(["queued", "running"]);

export default function RunsPage() {
  const { data } = useSWR<{ runs: RunRow[] }>("/api/runs", fetcher, { refreshInterval: 3000 });
  const [openId, setOpenId] = useState<number | null>(null);

  const runs = data?.runs ?? [];
  const openRun = runs.find((r) => r.id === openId) ?? null;

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Runs</h1>
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Skill</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Trigger</th>
              <th className="px-3 py-2">Params</th>
              <th className="px-3 py-2">Created</th>
              <th className="px-3 py-2">Error</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr
                key={r.id}
                onClick={() => setOpenId(openId === r.id ? null : r.id)}
                className={`cursor-pointer border-t border-gray-100 hover:bg-gray-50 ${
                  openId === r.id ? "bg-blue-50/50" : ""
                }`}
              >
                <td className="px-3 py-2 text-gray-400">{r.id}</td>
                <td className="px-3 py-2">{r.skillId}</td>
                <td className="px-3 py-2">
                  <StatusBadge s={r.status} />
                </td>
                <td className="px-3 py-2 text-gray-500">{r.trigger}</td>
                <td className="max-w-48 truncate px-3 py-2 font-mono text-xs text-gray-500">
                  {JSON.stringify(r.params)}
                </td>
                <td className="px-3 py-2 text-gray-500">{new Date(r.createdAt).toLocaleString()}</td>
                <td className="max-w-48 truncate px-3 py-2 text-xs text-red-600">{r.error}</td>
              </tr>
            ))}
            {runs.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-4 text-center text-gray-400">
                  no runs yet — trigger one from the Overview skill cards
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {openRun && (
        <RunLog runId={openRun.id} active={ACTIVE.has(openRun.status)} key={openRun.id} />
      )}
    </div>
  );
}
