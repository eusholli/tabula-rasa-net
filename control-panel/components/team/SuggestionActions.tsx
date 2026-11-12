"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const button =
  "rounded-md border-2 border-neutral-300 px-3 py-1 text-small transition-colors hover:border-primary hover:text-primary disabled:opacity-50";

/**
 * Start and Delete on one suggestion. Start opens the conversation the work runs in; Delete hides the
 * item here at once, and the runtime removes it from the inbox file on its next write.
 */
export function SuggestionActions({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function send(act: "start" | "delete") {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/team/suggestions/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ do: act }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string; thread?: string };
      if (!res.ok) throw new Error(body.error ?? "That did not go through. Try again.");
      if (act === "start" && body.thread) return router.push(`/team/${body.thread}`);
      setGone(true);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (gone) return <p className="text-micro text-neutral-600">Deleted.</p>;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy} onClick={() => void send("start")}>
          Start
        </button>
        <button type="button" className={button} disabled={busy} onClick={() => void send("delete")}>
          Delete
        </button>
      </div>
      {err ? <p className="text-micro text-neutral-600" role="alert">{err}</p> : null}
    </div>
  );
}
