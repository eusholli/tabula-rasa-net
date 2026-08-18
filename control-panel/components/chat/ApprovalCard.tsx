"use client";

import { useState } from "react";
import type { Turn } from "./state";

/**
 * The permission interrupt, as the client experiences it.
 *
 * The run is genuinely parked while this is on screen: the agent service is
 * holding the tool call open waiting for an answer. So the card states what
 * would happen, what it costs when it costs anything, and offers exactly two
 * answers. No third "always allow" option — a standing grant is a policy
 * change, and policy lives in `agent/permissions.ts` where it can be reviewed,
 * not in a checkbox a client clicked once at speed.
 */

type Props = {
  turn: Extract<Turn, { kind: "approval" }>;
  onRespond: (requestId: string, approved: boolean) => Promise<void>;
};

export function ApprovalCard({ turn, onRespond }: Props) {
  const [sending, setSending] = useState(false);
  const answered = turn.approved !== undefined;

  async function answer(approved: boolean) {
    setSending(true);
    try {
      await onRespond(turn.requestId, approved);
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className={`panel border-l-[6px] px-4 py-4 ${
        answered ? "border-l-neutral-400" : "border-l-secondary"
      }`}
    >
      <p className="micro-label mb-1">
        {answered ? (turn.approved ? "You approved" : "You declined") : "Needs your say-so"}
      </p>
      <h3 className="text-h5">{turn.title}</h3>
      <p className="mt-2 text-small text-neutral-600">{turn.reason}</p>

      {turn.estimatedCostUsd ? (
        <p className="mt-3 font-mono-data text-small text-ink">
          Estimated cost: ${turn.estimatedCostUsd.toFixed(2)}
        </p>
      ) : null}

      {answered ? null : (
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={sending}
            onClick={() => answer(true)}
            className="rounded-md border-2 border-primary bg-primary px-4 py-2 text-small text-panel transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            Yes, go ahead
          </button>
          <button
            type="button"
            disabled={sending}
            onClick={() => answer(false)}
            className="rounded-md border-2 border-neutral-300 bg-panel px-4 py-2 text-small text-ink transition-colors hover:border-neutral-400 disabled:opacity-50"
          >
            No, skip it
          </button>
        </div>
      )}
    </div>
  );
}
