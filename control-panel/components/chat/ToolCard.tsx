"use client";

import { useState } from "react";
import { describe } from "./describe";
import type { Turn } from "./state";

/**
 * One action the assistant took, rendered as a sentence rather than a command.
 *
 * The CEO reads a session as a list of sentences. The detail behind each one
 * (the command and its raw result) is the backend, so only the operator can open
 * it, to see exactly what happened when something looks wrong.
 */

type Props = { turn: Extract<Turn, { kind: "tool" }>; operator?: boolean };

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max)}…`;
}

/** An Edit reads as a before and after, never as a diff. */
function EditDetail({ input }: { input: Record<string, unknown> }) {
  const before = typeof input.old_string === "string" ? input.old_string : "";
  const after = typeof input.new_string === "string" ? input.new_string : "";
  if (!before && !after) return null;

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div>
        <p className="micro-label mb-1">Before</p>
        <p className="panel-quiet whitespace-pre-wrap p-3 text-small text-neutral-600">
          {truncate(before, 600) || "(nothing)"}
        </p>
      </div>
      <div>
        <p className="micro-label mb-1">After</p>
        <p className="panel-quiet whitespace-pre-wrap p-3 text-small text-ink">
          {truncate(after, 600) || "(nothing)"}
        </p>
      </div>
    </div>
  );
}

export function ToolCard({ turn, operator = false }: Props) {
  const [open, setOpen] = useState(false);
  const { label, sentence } = describe(turn.toolName, turn.input);
  const isEdit = turn.toolName === "Edit" || turn.toolName === "Write";

  if (!operator) {
    return (
      <div className="panel-quiet flex items-center gap-3 px-4 py-3">
        <span
          className={`micro-label shrink-0 ${turn.isError ? "text-secondary" : ""}`}
          aria-hidden
        >
          {turn.isError ? "Blocked" : label}
        </span>
        <span className="flex-1 text-small text-ink">{sentence}</span>
        {turn.done ? null : (
          <span className="font-mono-data text-micro text-neutral-400">working</span>
        )}
      </div>
    );
  }

  return (
    <div className="panel-quiet px-4 py-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 text-left"
        aria-expanded={open}
      >
        <span
          className={`micro-label shrink-0 ${turn.isError ? "text-secondary" : ""}`}
          aria-hidden
        >
          {turn.isError ? "Blocked" : label}
        </span>
        <span className="flex-1 text-small text-ink">{sentence}</span>
        <span className="font-mono-data text-micro text-neutral-400">
          {turn.done ? (open ? "hide" : "details") : "working"}
        </span>
      </button>

      {open ? (
        <div className="mt-3 border-t-2 border-neutral-300 pt-3">
          {isEdit ? <EditDetail input={turn.input} /> : null}

          {turn.toolName === "Bash" && typeof turn.input.command === "string" ? (
            <div className="mb-3">
              <p className="micro-label mb-1">Command</p>
              <p className="panel px-3 py-2 font-mono-data text-micro break-all text-neutral-600">
                {turn.input.command}
              </p>
            </div>
          ) : null}

          {turn.result ? (
            <div>
              <p className="micro-label mb-1">{turn.isError ? "What went wrong" : "Result"}</p>
              <pre className="panel max-h-64 overflow-auto whitespace-pre-wrap p-3 font-mono-data text-micro text-neutral-600">
                {truncate(turn.result, 4000)}
              </pre>
            </div>
          ) : (
            <p className="text-small text-neutral-600">Still working on this.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
