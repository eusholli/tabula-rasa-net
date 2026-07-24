"use client";

import { useState } from "react";
import { postJson } from "@/lib/api";
import type { SkillRow } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

interface Preset {
  label: string;
  params: Record<string, unknown>;
}

// Manual trigger presets per executable skill. High-spend paths (live sweep,
// harvest) are deliberately absent here: they go through the agent + approval.
const PRESETS: Record<string, Preset[]> = {
  "geo-audit": [
    { label: "Plan (6 calls)", params: { mode: "plan", maxCalls: 6 } },
    { label: "Summarize trends", params: { mode: "summarize" } },
  ],
  gtm: [
    { label: "Validate spec", params: { command: "validate" } },
    { label: "Cache diff", params: { command: "diff" } },
    { label: "Verify gate", params: { command: "verify" } },
  ],
  "brand-kit": [{ label: "Plan extract", params: { planOnly: true } }],
};

export function SkillCard({ skill, onChange }: { skill: SkillRow; onChange: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const presets = PRESETS[skill.id] ?? [];

  const trigger = async (p: Preset) => {
    setBusy(p.label);
    setError(null);
    try {
      await postJson("/api/runs", { skillId: skill.id, params: p.params });
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const last = skill.lastRun;
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium">{skill.name}</div>
        <StatusBadge s={last ? last.status : "idle"} />
      </div>
      <div className="mt-1 text-xs text-gray-500">{skill.description}</div>
      <div className="mt-1 text-xs text-gray-400">
        {last ? `last run #${last.id} · ${new Date(last.createdAt).toLocaleString()}` : "never run"}
        {last?.error ? ` · ${last.error}` : ""}
      </div>
      {presets.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {presets.map((p) => (
            <button
              key={p.label}
              onClick={() => trigger(p)}
              disabled={busy !== null}
              className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs hover:bg-gray-50 disabled:opacity-50"
            >
              {busy === p.label ? "…" : p.label}
            </button>
          ))}
        </div>
      )}
      {error && <div className="mt-2 text-xs text-red-600">{error}</div>}
    </div>
  );
}
