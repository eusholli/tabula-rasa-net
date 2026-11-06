"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { InlineMd } from "@/components/InlineMd";
import type { Entry, ThreadView } from "@/server/state/web";
import { AssistantText } from "./AssistantText";
import { Composer, sendMessage } from "./Composer";

/**
 * One conversation with the team, as the runtime wrote it. The page asks for it every second and a
 * half while the team works or a first message waits to be taken, and every ten seconds otherwise.
 * A decision the team needs is made in Slack's #approvals; this page only says that it waits, and
 * shows the decision when it comes.
 */

const fetcher = async (url: string): Promise<ThreadView | null> => {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("The conversation could not be loaded.");
  return (await res.json()) as ThreadView;
};

function size(n: number): string {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KB`;
  return `${n} B`;
}

function time(at: string): string {
  const d = new Date(at);
  return d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function Said({ e, last, onAnswer, canWrite }: { e: Entry; last: boolean; onAnswer: (o: string) => void; canWrite: boolean }) {
  switch (e.kind) {
    case "user":
      return (
        <div className="space-y-1">
          <p className="micro-label">{e.by}</p>
          <p className="whitespace-pre-wrap text-body text-ink">{e.text}</p>
          {e.files?.length ? <p className="text-small text-neutral-600">Sent {e.files.join(", ")}</p> : null}
        </div>
      );
    case "agent":
      return (
        <div className="panel space-y-2 p-4">
          <p className="micro-label">{e.from ?? "The team"}</p>
          <AssistantText text={e.text} />
        </div>
      );
    case "team":
      return (
        <p className="text-small text-neutral-600">
          <InlineMd text={e.text} />
        </p>
      );
    case "ask":
      return (
        <div className="panel space-y-3 p-4">
          <p className="micro-label">{e.from ?? "The team"} asks</p>
          <AssistantText text={e.text} />
          {last && canWrite ? (
            <div className="flex flex-wrap gap-2">
              {e.options.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => onAnswer(o)}
                  className="rounded-md border-2 border-primary px-4 py-2 text-small text-primary transition-colors hover:bg-primary hover:text-panel"
                >
                  {o}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      );
    case "doc":
      return (
        <div className="panel space-y-2 p-4">
          <p className="micro-label">{e.from ?? "The team"} sent a document</p>
          <p className="text-body text-ink">
            {e.title}
            {e.v ? <span className="text-neutral-600">, version {e.v}</span> : null}
          </p>
          {e.note ? (
            <p className="text-small text-neutral-600">
              <InlineMd text={e.note} />
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3 text-small">
            {e.files.map((f) => (
              <a key={f.kind} href={f.href} className="rounded-md border-2 border-neutral-300 px-3 py-1 hover:border-primary hover:text-primary">
                {f.label} ({size(f.size)})
              </a>
            ))}
            {e.libraryUrl ? (
              <Link href={e.libraryUrl} className="underline hover:text-primary">
                In Documents
              </Link>
            ) : null}
          </div>
        </div>
      );
    case "file":
      return (
        <div className="panel space-y-1 p-4">
          <p className="micro-label">{e.from ?? "The team"} sent a file</p>
          {e.comment ? <AssistantText text={e.comment} /> : null}
          <a href={e.href} className="text-small underline hover:text-primary">
            {e.title ?? e.name} ({size(e.size)})
          </a>
        </div>
      );
    case "pending":
      return (
        <div className="panel-quiet space-y-1 border-l-4 border-secondary p-4">
          <p className="micro-label">Waiting for an approver</p>
          <p className="text-small">
            <InlineMd text={e.text} />
          </p>
        </div>
      );
    case "decision":
      return (
        <div className="panel-quiet space-y-1 p-4">
          <p className="micro-label">Decided</p>
          <p className="text-small">
            <InlineMd text={e.text} />
          </p>
        </div>
      );
  }
}

export function Thread({ id, canWrite, who }: { id: string; canWrite: boolean; who: string | null }) {
  const [sent, setSent] = useState<string | null>(null);
  const { data, error, mutate } = useSWR(`/api/team/threads/${id}`, fetcher, {
    refreshInterval: (d) => (!d || d.thread.working ? 1500 : 10_000),
    revalidateOnFocus: true,
  });

  async function send(text: string, file: File | null) {
    await sendMessage(text, file, id);
    setSent(text || (file ? `Sent ${file.name}` : ""));
    await mutate();
  }

  const entries = data?.entries ?? [];
  const lastUser = entries.findLastIndex((e) => e.kind === "user");
  const lastAsk = entries.findLastIndex((e) => e.kind === "ask");
  // A message sent is shown until the runtime has written it into the conversation.
  const showSent = sent && !(lastUser >= 0 && entries[lastUser].kind === "user" && (entries[lastUser] as { text: string }).text === sent);

  return (
    <div className="space-y-section-sm">
      <div className="space-y-1">
        <Link href="/team" className="text-small text-neutral-600 underline hover:text-primary">
          All conversations
        </Link>
        <h1 className="text-h2">{data?.thread.title ?? "New conversation"}</h1>
        {data ? (
          <p className="text-small text-neutral-600">
            Started by {data.thread.startedBy}, {time(data.thread.startedAt)}
            {data.thread.with ? `. With ${data.thread.with}.` : "."}
          </p>
        ) : null}
      </div>

      {error ? <p className="text-small text-secondary">{(error as Error).message}</p> : null}
      {data === null ? <p className="text-small text-neutral-600">Sending your message to the team.</p> : null}

      <ol className="space-y-4">
        {entries.map((e, i) => (
          <li key={e.seq}>
            <Said e={e} last={i === lastAsk && lastAsk > lastUser} canWrite={canWrite} onAnswer={(o) => void send(o, null).catch(() => {})} />
          </li>
        ))}
        {showSent ? (
          <li className="space-y-1 opacity-60">
            <p className="micro-label">{who ?? "You"}</p>
            <p className="whitespace-pre-wrap text-body text-ink">{sent}</p>
          </li>
        ) : null}
      </ol>

      {data?.thread.working ? (
        <p className="flex items-center gap-2 text-small text-primary" aria-live="polite">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-primary" />
          {data.thread.working} is working on it
        </p>
      ) : null}

      {canWrite ? (
        <Composer disabled={!data} placeholder={data ? "Reply to the team" : "Waiting for the team to take your message"} onSend={send} />
      ) : (
        <p className="panel-quiet p-4 text-small text-neutral-600">
          The panel does not know who you are, so you can read this conversation but not write in it.
        </p>
      )}
    </div>
  );
}
