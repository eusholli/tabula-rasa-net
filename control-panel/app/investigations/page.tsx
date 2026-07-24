"use client";

import { useState } from "react";
import useSWR from "swr";
import { StatusBadge } from "@/components/StatusBadge";
import { fetcher, postJson } from "@/lib/api";
import type { InvestigationRow } from "@/lib/types";

const KINDS = ["geo_sweep", "content_gap", "brand_refresh", "competitor", "general"];

export default function InvestigationsPage() {
  const { data, mutate } = useSWR<{ investigations: InvestigationRow[] }>(
    "/api/investigations",
    fetcher,
    { refreshInterval: 5000 },
  );
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState(KINDS[0]);
  const [hypothesis, setHypothesis] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await postJson("/api/investigations", { title: title.trim(), kind, hypothesis });
      setTitle("");
      setHypothesis("");
      mutate();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Investigations</h1>

      <form
        onSubmit={create}
        className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
      >
        <div className="flex gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Why did OpenAI citation rate drop?"
            className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <textarea
          value={hypothesis}
          onChange={(e) => setHypothesis(e.target.value)}
          placeholder="Hypothesis (optional): what do you expect to find, and what would change your mind?"
          rows={2}
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !title.trim()}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "…" : "Open investigation"}
        </button>
        {error && <div className="text-xs text-red-600">{error}</div>}
      </form>

      <div className="space-y-2">
        {(data?.investigations ?? []).map((inv) => (
          <div
            key={inv.id}
            className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium">
                #{inv.id} {inv.title}
              </div>
              <StatusBadge s={inv.status === "open" ? "running" : "completed"} />
            </div>
            <div className="mt-1 text-xs text-gray-400">
              {inv.kind} · opened {new Date(inv.openedAt).toLocaleString()} by {inv.openedBy}
            </div>
            {inv.hypothesis && (
              <div className="mt-2 text-sm text-gray-600">Hypothesis: {inv.hypothesis}</div>
            )}
            {inv.summary && <div className="mt-2 text-sm text-gray-600">{inv.summary}</div>}
          </div>
        ))}
        {(data?.investigations ?? []).length === 0 && (
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-400">
            No investigations yet. Group related runs under a question worth answering.
          </div>
        )}
      </div>
    </div>
  );
}
