"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { InlineMd } from "@/components/InlineMd";
import { answerText, isSimple, type AskQuestion } from "@/lib/answers";
import type { Entry, HeldChoice, PanelCard, ThreadAction, ThreadView } from "@/server/state/web";
import { AssistantText } from "./AssistantText";
import { Composer, sendMessage } from "./Composer";
import { actionButton, archiveBlocked, DeleteConfirm, HeldPrompt, StateFlag } from "./ConversationActions";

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

// Opens a PDF the team sent in a new tab; the routes show it in the browser only for ?view=1.
const openButton = "rounded-md border-2 border-primary px-3 py-1 text-primary transition-colors hover:bg-primary hover:text-panel";
const pdfOf = (files: { kind: string; href: string }[]) => files.find((f) => f.kind === "pdf")?.href;

const answerButton = "rounded-md border-2 border-primary px-4 py-2 text-small text-primary transition-colors hover:bg-primary hover:text-panel";

/**
 * A question the team asked. One question with one answer is a button per option, and a press is
 * the reply. Several answers, or several questions, are a form sent once, as one message, with a
 * line per question (lib/answers.ts). Either way the person may type their own reply instead.
 * Only the newest unanswered question takes an answer; the rest show their words.
 */
function Asked({ from, questions, open, onAnswer }: { from?: string; questions: AskQuestion[]; open: boolean; onAnswer: (o: string) => void }) {
  const [picks, setPicks] = useState<string[][]>(() => questions.map(() => []));
  const simple = isSimple(questions);
  const ready = questions.every((q, i) => !q.options.length || (picks[i]?.length ?? 0) > 0);
  function toggle(i: number, label: string, multi: boolean) {
    setPicks((now) => now.map((p, n) => (n !== i ? p : multi ? (p.includes(label) ? p.filter((x) => x !== label) : [...p, label]) : [label])));
  }
  return (
    <div className="panel space-y-4 p-4">
      <p className="micro-label">{from ?? "The team"} asks</p>
      {questions.map((q, i) => (
        <fieldset key={i} className="space-y-2">
          <legend className="sr-only">{q.header ?? q.question}</legend>
          {q.header && questions.length > 1 ? <p className="micro-label">{q.header}</p> : null}
          <AssistantText text={q.question} />
          {q.multiSelect && open ? <p className="text-small text-neutral-600">Choose all that apply.</p> : null}
          {!open ? null : simple ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2">
                {q.options.map((o) => (
                  <button key={o.label} type="button" onClick={() => onAnswer(o.label)} className={answerButton} title={o.description}>
                    {o.label}
                  </button>
                ))}
              </div>
              {q.options.some((o) => o.description) ? (
                <ul className="space-y-1 text-small text-neutral-600">
                  {q.options
                    .filter((o) => o.description)
                    .map((o) => (
                      <li key={o.label}>
                        <span className="text-ink">{o.label}</span>: {o.description}
                      </li>
                    ))}
                </ul>
              ) : null}
            </div>
          ) : (
            <div className="space-y-2">
              {q.options.map((o) => (
                <label key={o.label} className="flex cursor-pointer items-start gap-2 text-body text-ink">
                  <input
                    type={q.multiSelect ? "checkbox" : "radio"}
                    name={`ask-${i}`}
                    className="mt-1 accent-primary"
                    checked={picks[i]?.includes(o.label) ?? false}
                    onChange={() => toggle(i, o.label, !!q.multiSelect)}
                  />
                  <span>
                    {o.label}
                    {o.description ? <span className="block text-small text-neutral-600">{o.description}</span> : null}
                  </span>
                </label>
              ))}
            </div>
          )}
        </fieldset>
      ))}
      {open && !simple ? (
        <button type="button" disabled={!ready} onClick={() => onAnswer(answerText(questions, picks))} className={`${answerButton} disabled:cursor-not-allowed disabled:opacity-50`}>
          Send answers
        </button>
      ) : null}
      {open ? <p className="text-small text-neutral-600">Or reply below in your own words.</p> : null}
    </div>
  );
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
      return <Asked from={e.from} questions={e.questions} open={last && canWrite} onAnswer={onAnswer} />;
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
            {pdfOf(e.files) ? (
              <a href={`${pdfOf(e.files)}?view=1`} target="_blank" rel="noopener" className={openButton}>
                Open
              </a>
            ) : null}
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
          <div className="flex flex-wrap items-center gap-3 text-small">
            {/\.pdf$/i.test(e.name) ? (
              <a href={`${e.href}?view=1`} target="_blank" rel="noopener" className={openButton}>
                Open
              </a>
            ) : null}
            <a href={e.href} className="underline hover:text-primary">
              {e.title ?? e.name} ({size(e.size)})
            </a>
          </div>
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
      <p className="micro-label">{c.revising ? "Being revised" : "For you to decide"}</p>
      <p className="text-small text-ink">
        <InlineMd text={c.what} />
      </p>
      {c.revising ? (
        <p className="text-small text-neutral-600" aria-live="polite">
          The team is revising this after the last message. A new card follows when the work is done, and that is the one to decide.
        </p>
      ) : sentChoice ? (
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
      {c.revising ? null : <p className="text-micro text-neutral-600">The same card waits in Slack. Whoever decides first, here or there, decides it.</p>}
      {err ? <p className="text-small text-secondary">{err}</p> : null}
    </div>
  );
}

/**
 * Archive, Reopen and Delete. Archive is not offered while the team works or a decision waits, and
 * asks first when changes are held: save them, drop them, or keep them held. Delete is offered,
 * archived or not, to the starter or an approver while the team is not working. The runtime does it
 * and says so in the conversation, so the page only sends the choice.
 */
function Actions({ id, view, canWrite, canDelete, onDone }: { id: string; view: ThreadView; canWrite: boolean; canDelete: boolean; onDone: () => void }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const t = view.thread;
  async function send(action: ThreadAction, choice?: HeldChoice) {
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
      if (action === "delete") return router.push(t.archived ? "/team?view=archived" : "/team");
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!canWrite || t.working) return null;
  const mayArchive = !t.archived && !archiveBlocked(t);
  const open = asking || deleting;
  if (!t.archived && !mayArchive && !canDelete) return null;
  return (
    <div className="space-y-2">
      {!open ? (
        <div className="flex flex-wrap gap-2">
          {t.archived ? (
            <button type="button" className={actionButton} disabled={busy} onClick={() => void send("unarchive")}>
              Reopen
            </button>
          ) : mayArchive ? (
            <button type="button" className={actionButton} disabled={busy} onClick={() => (t.held ? setAsking(true) : void send("archive"))}>
              Archive
            </button>
          ) : null}
          {canDelete ? (
            <button type="button" className={actionButton} disabled={busy} onClick={() => setDeleting(true)}>
              Delete
            </button>
          ) : null}
        </div>
      ) : null}
      {asking ? <HeldPrompt count={1} busy={busy} onChoose={(c) => void send("archive", c)} onCancel={() => setAsking(false)} /> : null}
      {deleting ? <DeleteConfirm count={1} held={t.held ? 1 : 0} drafts={t.drafts} busy={busy} onConfirm={() => void send("delete")} onCancel={() => setDeleting(false)} /> : null}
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
  // Each card an approver may decide, keyed by the line it sits on; one whose line is not loaded goes last.
  const seqs = new Set(entries.map((e) => e.seq));
  const placed = new Map((data?.decisions ?? []).filter((c) => c.after !== undefined && seqs.has(c.after)).map((c) => [c.after!, c]));
  const unplaced = (data?.decisions ?? []).filter((c) => c.after === undefined || !seqs.has(c.after));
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
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-h2">{data?.thread.title ?? (gone ? "Deleted conversation" : "New conversation")}</h1>
          {data ? <StateFlag state={data.thread.state} /> : null}
        </div>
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
        {entries.map((e, i) => {
          // A card an approver decides sits on its latest line, so what was said after it reads below it.
          const here = e.kind === "pending" ? placed.get(e.seq) : undefined;
          return (
            <li key={e.seq}>
              {here ? (
                <Decide id={id} c={here} onDone={() => void mutate()} />
              ) : (
                <Said e={e} last={i === lastAsk && lastAsk > lastUser} canWrite={canWrite} replaced={replaced.has(e.seq)} onAnswer={(o) => void send(o, null).catch(() => {})} />
              )}
            </li>
          );
        })}
        {unplaced.map((c) => (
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
        <Composer
          disabled={!data}
          placeholder={
            !data
              ? "Waiting for the team to take your message"
              : data.thread.state === "waiting"
                ? "Reply to change this before it is saved"
                : "Reply to the team"
          }
          onSend={send}
          draftKey={`thread:${id}`}
        />
      ) : (
        <p className="panel-quiet p-4 text-small text-neutral-600">
          The panel does not know who you are, so you can read this conversation but not write in it.
        </p>
      )}
    </div>
  );
}
