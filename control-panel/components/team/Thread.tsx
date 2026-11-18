"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { InlineMd } from "@/components/InlineMd";
import type { Entry, PanelCard, ThreadView } from "@/server/state/web";
import { AssistantText } from "./AssistantText";
import { Composer, sendMessage } from "./Composer";

/**
 * One conversation with the team, as the runtime wrote it. The page asks for it every second and a
 * half while the team works or a first message waits to be taken, and every ten seconds otherwise.
 * A decision the team needs waits in Slack's #approvals and, for an approver, here as well: the
 * approver's view carries the cards they may decide, with Approve and Reject beside each. Everyone
 * else sees that it waits, and the decision when it comes. The first decision, here or in Slack, wins.
 */

// null: the runtime has not opened it yet. "deleted": someone deleted it.
const fetcher = async (url: string): Promise<ThreadView | null | "deleted"> => {
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 410) return "deleted";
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

function Said({ e, last, onAnswer, canWrite, replaced }: { e: Entry; last: boolean; onAnswer: (o: string) => void; canWrite: boolean; replaced?: boolean }) {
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
        <AssistantText text={e.text} note />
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
      // A later card offers the same document: this one steps aside, so only the newest offers files.
      if (replaced)
        return (
          <p className="px-4 text-small text-neutral-600">
            {e.title}
            {e.v ? `, version ${e.v}` : ""}, replaced by a newer copy below.
          </p>
        );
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
          <p className="micro-label">Waiting</p>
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

const button =
  "rounded-md border-2 border-neutral-300 px-3 py-1 text-small transition-colors hover:border-primary hover:text-primary disabled:opacity-50";

// The words on each decision, fixed here; a choice the page does not know keeps its own name.
const LABELS: Record<string, string> = {
  approve: "Approve",
  reject: "Reject",
  reason: "Reject with reason",
  wait: "Wait for the reset",
  api: "Continue at extra cost",
  cancel: "Cancel this",
};

/**
 * One card an approver may decide here. The page sends the choice and waits for the runtime: the
 * card leaves the list when it is decided, and the decision appears in the conversation.
 */
function Decide({ id, c, onDone }: { id: string; c: PanelCard; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sentChoice, setSentChoice] = useState<string | null>(null);
  const [why, setWhy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function send(choice: string, reason?: string) {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/team/threads/${id}/decide`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ card: c.card, choice, reason }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "That did not go through. Try again.");
      setSentChoice(choice);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="panel space-y-3 border-l-4 border-secondary p-4" role="group" aria-label="A decision for an approver">
      <p className="micro-label">For you to decide</p>
      <p className="text-small text-ink">
        <InlineMd text={c.what} />
      </p>
      {sentChoice ? (
        <p className="text-small text-neutral-600" aria-live="polite">
          Sent: {LABELS[sentChoice] ?? sentChoice}. The decision shows here once the team has it.
        </p>
      ) : why !== null ? (
        <div className="space-y-2">
          <label className="block space-y-1">
            <span className="text-small text-ink">Why not? The person who asked reads this.</span>
            <textarea className="w-full rounded-md border-2 border-neutral-300 p-2 text-small" rows={2} maxLength={2000} value={why} onChange={(e) => setWhy(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => void send("reason", why)}>
              Reject
            </button>
            <button type="button" className={button} disabled={busy} onClick={() => setWhy(null)}>
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {c.choices.map((choice) => (
            <button key={choice} type="button" className={button} disabled={busy} onClick={() => (choice === "reason" ? setWhy("") : void send(choice))}>
              {LABELS[choice] ?? choice}
            </button>
          ))}
        </div>
      )}
      <p className="text-micro text-neutral-600">The same card waits in Slack. Whoever decides first, here or there, decides it.</p>
      {err ? <p className="text-small text-secondary">{err}</p> : null}
    </div>
  );
}

/**
 * Archive and Reopen. Archive is not offered while the team works or a decision waits, and
 * asks first when changes are held: save them, drop them, or keep them held. The runtime does it and
 * says so in the conversation, so the page only sends the choice.
 */
function Actions({ id, view, canWrite, canDelete, onDone }: { id: string; view: ThreadView; canWrite: boolean; canDelete: boolean; onDone: () => void }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = view.thread;
  async function send(action: "archive" | "unarchive" | "delete", choice?: "save" | "drop" | "keep") {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(`/api/team/threads/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, choice }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "That did not go through. Try again.");
      setAsking(false);
      if (action === "delete") return router.push("/team?view=archived");
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!canWrite) return null;
  if (t.archived) {
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => void send("unarchive")}>
            Reopen
          </button>
          {canDelete && !deleting ? (
            <button type="button" className={button} disabled={busy} onClick={() => setDeleting(true)}>
              Delete
            </button>
          ) : null}
        </div>
        {deleting ? (
          <div className="panel space-y-3 p-4" role="dialog" aria-label="Delete this conversation">
            <p className="text-small text-ink">
              Delete this conversation for everyone? What was said in it and the files in it go, and cannot be brought back.
              {t.held ? " Its unsaved changes are thrown away too." : ""}
            </p>
            <p className="text-micro text-neutral-600">Anything it already saved stays saved, and the audit log keeps a line saying who deleted it.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={busy} onClick={() => void send("delete")}>
                Delete it
              </button>
              <button type="button" className={button} disabled={busy} onClick={() => setDeleting(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
        {err ? <p className="text-small text-secondary">{err}</p> : null}
      </div>
    );
  }
  if (t.working || t.waiting || t.archiving) return null;
  return (
    <div className="space-y-2">
      {asking ? (
        <div className="panel space-y-3 p-4" role="dialog" aria-label="Unsaved changes">
          <p className="text-small text-ink">This conversation holds changes that are not saved. What should happen to them?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => void send("archive", "save")}>
              Save, then archive
            </button>
            <button type="button" className={button} disabled={busy} onClick={() => void send("archive", "drop")}>
              Drop them and archive
            </button>
            <button type="button" className={button} disabled={busy} onClick={() => void send("archive", "keep")}>
              Keep them held and archive
            </button>
            <button type="button" className={button} disabled={busy} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
          <p className="text-micro text-neutral-600">A change to the strategy, the company specification, the brand or the website needs an approver. If you are not one, that part waits for their decision, and the conversation is archived once it is decided.</p>
        </div>
      ) : (
        <button type="button" className={button} disabled={busy} onClick={() => (t.held ? setAsking(true) : void send("archive"))}>
          Archive
        </button>
      )}
      {err ? <p className="text-small text-secondary">{err}</p> : null}
    </div>
  );
}

export function Thread({ id, canWrite, who, canDelete = false }: { id: string; canWrite: boolean; who: string | null; canDelete?: boolean }) {
  const [sent, setSent] = useState<string | null>(null);
  // It was here once: if it is not there now, it was deleted, not still waiting to be opened.
  const [seen, setSeen] = useState(false);
  const { data: raw, error, mutate } = useSWR(`/api/team/threads/${id}`, fetcher, {
    refreshInterval: (d) => (d === "deleted" || (d === null && seen) ? 0 : !d || d.thread.working ? 1500 : 10_000),
    revalidateOnFocus: true,
    onSuccess: (d) => {
      if (d && d !== "deleted") setSeen(true);
    },
  });
  const gone = raw === "deleted" || (raw === null && seen);
  const data = raw === "deleted" || gone ? undefined : raw;

  async function send(text: string, file: File | null) {
    await sendMessage(text, file, id);
    setSent(text || (file ? `Sent ${file.name}` : ""));
    await mutate();
  }

  const entries = data?.entries ?? [];
  const lastUser = entries.findLastIndex((e) => e.kind === "user");
  const lastAsk = entries.findLastIndex((e) => e.kind === "ask");
  // A document card is replaced when a later card offers the same document, which its library link names.
  const replaced = new Set<number>();
  const newer = new Set<string>();
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.kind !== "doc" || !e.libraryUrl) continue;
    if (newer.has(e.libraryUrl)) replaced.add(e.seq);
    newer.add(e.libraryUrl);
  }
  // A message sent is shown until the runtime has written it into the conversation.
  const showSent = sent && !(lastUser >= 0 && entries[lastUser].kind === "user" && (entries[lastUser] as { text: string }).text === sent);

  return (
    <div className="space-y-section-sm">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href={data?.thread.archived ? "/team?view=archived" : "/team"} className="text-small text-neutral-600 underline hover:text-primary">
            {data?.thread.archived ? "Archived conversations" : "All conversations"}
          </Link>
          <div className="flex flex-wrap items-start gap-2">
            {data ? <Actions id={id} view={data} canWrite={canWrite} canDelete={canDelete} onDone={() => void mutate()} /> : null}
            {canWrite ? (
              <Link href="/team#new" className={button}>
                New conversation
              </Link>
            ) : null}
          </div>
        </div>
        <h1 className="text-h2">{data?.thread.title ?? (gone ? "Deleted conversation" : "New conversation")}</h1>
        {data ? (
          <p className="text-small text-neutral-600">
            Started by {data.thread.startedBy}, {time(data.thread.startedAt)}
            {data.thread.with ? `. With ${data.thread.with}.` : "."}
          </p>
        ) : null}
        {data?.thread.archived ? (
          <p className="panel-quiet p-3 text-small text-neutral-600">
            {data.thread.archived.auto ? "Archived automatically after 14 quiet days" : `Archived by ${data.thread.archived.by}`}, {time(data.thread.archived.at)}
            {data.thread.held ? ", with changes still held and not saved" : ""}. Reopen it, or reply, to use it again.
          </p>
        ) : null}
      </div>

      {error ? <p className="text-small text-secondary">{(error as Error).message}</p> : null}
      {data === null ? <p className="text-small text-neutral-600">Sending your message to the team.</p> : null}
      {gone ? (
        <p className="panel-quiet p-4 text-small text-neutral-600">
          This conversation was deleted. <Link href="/team" className="underline hover:text-primary">Back to the Team page</Link>
        </p>
      ) : null}

      <ol className="space-y-4">
        {entries.map((e, i) => (
          <li key={e.seq}>
            <Said e={e} last={i === lastAsk && lastAsk > lastUser} canWrite={canWrite} replaced={replaced.has(e.seq)} onAnswer={(o) => void send(o, null).catch(() => {})} />
          </li>
        ))}
        {(data?.decisions ?? []).map((c) => (
          <li key={c.card}>
            <Decide id={id} c={c} onDone={() => void mutate()} />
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

      {gone ? null : canWrite ? (
        <Composer disabled={!data} placeholder={data ? "Reply to the team" : "Waiting for the team to take your message"} onSend={send} />
      ) : (
        <p className="panel-quiet p-4 text-small text-neutral-600">
          The panel does not know who you are, so you can read this conversation but not write in it.
        </p>
      )}
    </div>
  );
}
