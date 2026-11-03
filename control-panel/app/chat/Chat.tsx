"use client";

import { useState } from "react";
import { Composer } from "@/components/chat/Composer";
import { Transcript } from "@/components/chat/Transcript";
import { useAgentStream, type Identity } from "@/components/chat/useAgentStream";

/**
 * The strategy conversation.
 *
 * One subject and one guarantee, both stated on the page rather than left to be
 * inferred: this talks about the strategy, and it cannot change a file. What it
 * does produce is a transcript, which the next strategy session reads.
 *
 * The status strip carries what decides the client's next move: whether the
 * console is working and whether the connection is live. What the conversation
 * has cost, and the token counts behind it, show to the operator only.
 */

function statusLine(
  phase: string,
  connected: boolean,
  sessionId: string | null,
): { label: string; tone: string } {
  if (!sessionId) return { label: "Not started", tone: "text-neutral-600" };
  if (!connected) return { label: "Reconnecting", tone: "text-secondary" };
  switch (phase) {
    case "running":
      return { label: "Working", tone: "text-primary" };
    case "awaiting_approval":
      return { label: "Waiting for you", tone: "text-secondary" };
    case "error":
      return { label: "Something went wrong", tone: "text-secondary" };
    default:
      return { label: "Ready", tone: "text-neutral-600" };
  }
}

function compact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

/** Who is speaking. Asked once, then remembered by this browser. */
function IdentityForm({
  known,
  onStart,
}: {
  known: Identity | null;
  onStart: (who: Identity) => Promise<void>;
}) {
  const [name, setName] = useState(known?.name ?? "");
  const [role, setRole] = useState(known?.role ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onStart({ name, role });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel-empty w-full max-w-lg px-6 py-8">
      <p className="micro-label mb-2">Before we start</p>
      <h2 className="text-h4">Who is speaking?</h2>
      <p className="mt-3 text-small text-neutral-600">
        Your name and role go on the record of this conversation, so the next strategy review
        knows whose view it is weighing.
      </p>

      <label className="mt-5 block">
        <span className="micro-label">Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoFocus
          className="mt-1 w-full rounded-md border-2 border-neutral-300 bg-panel px-3 py-2 text-body text-ink outline-none focus:border-primary"
          placeholder="Jo Sandberg"
        />
      </label>

      <label className="mt-3 block">
        <span className="micro-label">Role</span>
        <input
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="mt-1 w-full rounded-md border-2 border-neutral-300 bg-panel px-3 py-2 text-body text-ink outline-none focus:border-primary"
          placeholder="Head of sales"
        />
      </label>

      {error ? <p className="mt-3 text-small text-secondary">{error}</p> : null}

      <button
        type="submit"
        disabled={!name.trim() || busy}
        className="mt-5 w-full rounded-md border-2 border-primary px-4 py-2 text-body text-primary transition-colors hover:bg-primary hover:text-panel disabled:opacity-40"
      >
        {busy ? "Starting…" : "Start"}
      </button>

      <p className="mt-5 border-t-2 border-neutral-300 pt-4 text-small text-neutral-600">
        This conversation is about the market strategy: what we decided, why, and what you would
        change. Nothing said here edits the strategy, the company specification or the website.
        The console can read them and search the web; it cannot change them. Your points reach the
        next strategy review, where each one is argued and either adopted or declined.
      </p>
      <p className="mt-3 text-small text-neutral-600">
        If you can paste a link behind a claim, do. A claim with a source can become evidence; one
        without stays an assumption.
      </p>
    </form>
  );
}

export function Chat({ operator }: { operator: boolean }) {
  const chat = useAgentStream();
  const [switching, setSwitching] = useState(false);
  const status = statusLine(chat.phase, chat.connected, chat.sessionId);
  const showForm = switching || (chat.needsIdentity && !chat.sessionId);

  const placeholder =
    chat.phase === "awaiting_approval"
      ? "Answer the question above to carry on"
      : chat.busy
        ? "Working on the last message…"
        : "Ask about the strategy, or say what you would change";

  return (
    // The header is 2px border + ~73px tall; the composer sits at the bottom
    // and the transcript takes what is left, so long runs scroll internally
    // rather than pushing the input off screen.
    <div className="flex h-[calc(100vh-5.5rem)] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-neutral-300 pb-3">
        <div className="flex items-baseline gap-3">
          <span className={`micro-label ${status.tone}`}>{status.label}</span>
          <span className="font-mono-data text-micro text-neutral-400">
            strategy, read only
          </span>
          {chat.participant?.name ? (
            <span className="font-mono-data text-micro text-neutral-400">
              {chat.participant.name}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-4">
          {operator && chat.costUsd > 0 ? (
            <span className="font-mono-data text-micro text-neutral-600">
              ${chat.costUsd.toFixed(2)} estimated
              {chat.tokens
                ? ` · ${compact(chat.tokens.input + chat.tokens.cacheRead)} in / ${compact(chat.tokens.output)} out`
                : ""}
            </span>
          ) : null}
          {chat.busy ? (
            <button
              type="button"
              onClick={() => void chat.interrupt()}
              className="rounded-md border-2 border-neutral-300 px-3 py-1 text-micro text-neutral-600 transition-colors hover:border-secondary hover:text-secondary"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSwitching(true)}
              className="rounded-md border-2 border-neutral-300 px-3 py-1 text-micro text-neutral-600 transition-colors hover:border-primary hover:text-primary"
            >
              New conversation
            </button>
          )}
        </div>
      </div>

      {showForm ? (
        <div className="flex flex-1 items-center justify-center overflow-y-auto py-6">
          <IdentityForm
            known={chat.knownIdentity}
            onStart={async (who) => {
              await chat.startNew(who);
              setSwitching(false);
            }}
          />
        </div>
      ) : chat.turns.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <div className="panel-empty max-w-lg px-6 py-8 text-center">
            <p className="micro-label mb-2">Nothing here yet</p>
            <h2 className="text-h4">What should we talk about?</h2>
            <p className="mt-3 text-small text-neutral-600">
              Ask what the strategy says and why, or argue with it. Nothing said here changes it.
              The conversation is kept and read at the next strategy review.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden pt-4">
          <Transcript turns={chat.turns} onRespond={chat.respond} operator={operator} />
        </div>
      )}

      {chat.error ? <p className="pb-2 text-small text-secondary">{chat.error}</p> : null}

      {showForm ? null : (
        <div className="-mx-gutter">
          <Composer
            disabled={chat.busy || !chat.sessionId}
            placeholder={placeholder}
            onSend={chat.send}
          />
        </div>
      )}
    </div>
  );
}
