"use client";

import { useState } from "react";
import { postJson } from "@/lib/api";
import type { ActionItemRow } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

// One HITL decision card. Approve executes the parked tool call (a run starts);
// reject records the decision with an optional note.
export function ApprovalCard({
  action,
  onChange,
}: {
  action: ActionItemRow;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = action.status === "proposed";

  const decide = async (decision: "approve" | "reject") => {
    setBusy(decision);
    setError(null);
    try {
      await postJson(`/api/approvals/${action.id}`, { decision });
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium">{action.title}</div>
        <StatusBadge s={action.status} />
      </div>
      <div className="mt-1 text-sm text-gray-700">{action.rationale}</div>
      <div className="mt-1 text-xs text-gray-400">
        {action.toolName} · risk {action.riskTier} · {new Date(action.createdAt).toLocaleString()}
        {action.runId ? ` · run #${action.runId}` : ""}
      </div>
      {pending && (
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => decide("approve")}
            disabled={busy !== null}
            className="rounded-lg bg-green-600 px-3 py-1 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
          >
            {busy === "approve" ? "…" : "Approve"}
          </button>
          <button
            onClick={() => decide("reject")}
            disabled={busy !== null}
            className="rounded-lg border border-gray-300 px-3 py-1 text-xs hover:bg-gray-50 disabled:opacity-50"
          >
            {busy === "reject" ? "…" : "Reject"}
          </button>
        </div>
      )}
      {action.decisionNote && (
        <div className="mt-2 text-xs text-gray-500">note: {action.decisionNote}</div>
      )}
      {error && <div className="mt-2 text-xs text-red-600">{error}</div>}
    </div>
  );
}
