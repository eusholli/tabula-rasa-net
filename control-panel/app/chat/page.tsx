"use client";

import { Composer } from "@/components/chat/Composer";
import { Transcript } from "@/components/chat/Transcript";
import { useAgentStream } from "@/components/chat/useAgentStream";

/**
 * The conversation surface.
 *
 * Everything the client does with the engagement happens here or is reachable
 * from here. The status strip carries the three facts that decide what they can
 * do next: whether the assistant is working, whether the connection is live,
 * and what the session has cost so far.
 */

function statusLine(
  phase: string,
  connected: boolean,
  sessionId: string | null,
): { label: string; tone: string } {
  if (!sessionId) return { label: "Connecting", tone: "text-neutral-600" };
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

export default function ChatPage() {
  const chat = useAgentStream();
  const status = statusLine(chat.phase, chat.connected, chat.sessionId);

  const placeholder =
    chat.phase === "awaiting_approval"
      ? "Answer the question above to carry on"
      : chat.busy
        ? "Working on the last message…"
        : "Ask for anything, or say what you want to work on";

  return (
    // The header is 2px border + ~73px tall; the composer sits at the bottom
    // and the transcript takes what is left, so long runs scroll internally
    // rather than pushing the input off screen.
    <div className="flex h-[calc(100vh-5.5rem)] flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-neutral-300 pb-3">
        <div className="flex items-baseline gap-3">
          <span className={`micro-label ${status.tone}`}>{status.label}</span>
          {chat.skills.length > 0 ? (
            <span className="font-mono-data text-micro text-neutral-400">
              {chat.skills.length} skills available
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-4">
          {chat.costUsd > 0 ? (
            <span className="font-mono-data text-micro text-neutral-600">
              ${chat.costUsd.toFixed(2)} this conversation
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
              onClick={() => void chat.startNew()}
              className="rounded-md border-2 border-neutral-300 px-3 py-1 text-micro text-neutral-600 transition-colors hover:border-primary hover:text-primary"
            >
              New conversation
            </button>
          )}
        </div>
      </div>

      {chat.turns.length === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <div className="panel-empty max-w-lg px-6 py-8 text-center">
            <p className="micro-label mb-2">Nothing here yet</p>
            <h2 className="text-h4">What would you like to work on?</h2>
            <p className="mt-3 text-small text-neutral-600">
              Ask a question about the company, the strategy or the website. Anything that
              costs money or reaches outside the project will stop and check with you first.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden pt-4">
          <Transcript turns={chat.turns} onRespond={chat.respond} />
        </div>
      )}

      {chat.error ? (
        <p className="pb-2 text-small text-secondary">{chat.error}</p>
      ) : null}

      <div className="-mx-gutter">
        <Composer
          disabled={chat.busy || !chat.sessionId}
          placeholder={placeholder}
          onSend={chat.send}
        />
      </div>
    </div>
  );
}
