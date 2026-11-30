"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { agoLabel } from "@/lib/when";
import type { HeldChoice, ThreadAction, ThreadSummary } from "@/server/state/web";
import { actionButton, archiveBlocked, DeleteConfirm, deleteBlocked, HeldPrompt, StateFlag } from "./ConversationActions";

export type ListedThread = ThreadSummary & { mayDelete: boolean };

/**
 * How many fresh lists a row stays hidden for after its action was sent, unchanged, before the list
 * says it did not happen: the page refreshes every fifteen seconds and the runtime reads its inbox
 * as often, so three is about forty-five seconds.
 */
const GIVE_UP_REFRESHES = 3;

const rowButton = `${actionButton} px-2 py-0.5 text-micro`;

/** What a row shows of its state, so the list can tell when the runtime answered by changing it. */
const stateOf = (t: ThreadSummary) => JSON.stringify([t.archived?.at ?? "", t.working ?? "", t.waiting, t.held, t.drafts.length, t.archiving, t.seq]);

const DONE: Record<ThreadAction, string> = { archive: "archived", unarchive: "reopened", delete: "deleted" };

type Ask =
  | { kind: "held"; where: string; ids: string[]; held: number; skipped: Skip[] }
  | { kind: "delete"; where: string; ids: string[]; held: number; drafts: string[]; skipped: Skip[] };
type Skip = { reason: string; n: number };

function grouped(reasons: string[]): Skip[] {
  const by = new Map<string, number>();
  for (const r of reasons) by.set(r, (by.get(r) ?? 0) + 1);
  return [...by].map(([reason, n]) => ({ reason, n }));
}

const skippedLine = (s: Skip[]) => s.map((x) => `${x.n} left alone. ${x.reason}.`).join(" ");

/**
 * The Team page's list, with Archive, Reopen and Delete on each row and for a selection. A press
 * drops one inbox message per conversation through the bulk route; the runtime decides each, about
 * fifteen seconds later. The rows go from the list at once, and one the runtime refused comes back,
 * marked, when the page next refreshes with it unchanged or changed by the runtime's note.
 */
export function ThreadList({ threads, archivedView, canWrite }: { threads: ListedThread[]; archivedView: boolean; canWrite: boolean }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [hidden, setHidden] = useState<Map<string, { action: ThreadAction; state: string; left: number }>>(new Map());
  const [failed, setFailed] = useState<Map<string, ThreadAction>>(new Map());
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [seen, setSeen] = useState(threads);

  // A fresh list from the server: a hidden row it no longer has went; one it still has, changed or
  // past the wait, comes back marked. A row saving before it is archived comes back without a mark.
  if (seen !== threads) {
    setSeen(threads);
    if (hidden.size) {
      const next = new Map(hidden);
      const gaveUp = new Map(failed);
      for (const [id, h] of hidden) {
        const t = threads.find((x) => x.id === id);
        if (!t) next.delete(id);
        else if (h.action === "archive" && t.archiving) next.delete(id);
        // Drop them and archive runs a turn first: still hidden until it ends and the archive lands.
        else if (h.action === "archive" && t.working) next.set(id, { ...h, state: stateOf(t) });
        else if (stateOf(t) !== h.state || h.left <= 1) {
          next.delete(id);
          gaveUp.set(id, h.action);
        } else next.set(id, { ...h, left: h.left - 1 });
      }
      setHidden(next);
      if (gaveUp.size !== failed.size) setFailed(gaveUp);
    }
    const ids = new Set(threads.map((t) => t.id));
    if ([...selected].some((id) => !ids.has(id))) setSelected(new Set([...selected].filter((id) => ids.has(id))));
  }

  const shown = useMemo(() => threads.filter((t) => !hidden.has(t.id)), [threads, hidden]);
  const chosen = shown.filter((t) => selected.has(t.id));
  const allOn = shown.length > 0 && chosen.length === shown.length;

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function send(action: ThreadAction, ids: string[], choice?: HeldChoice, before: Skip[] = []) {
    if (!ids.length) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/team/threads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, action, choice }),
      });
      const body = (await res.json().catch(() => ({}))) as { accepted?: string[]; skipped?: { id: string; reason: string }[]; error?: string };
      if (!res.ok) throw new Error(body.error ?? "That did not go through. Try again.");
      const accepted = body.accepted ?? [];
      setHidden((was) => {
        const next = new Map(was);
        for (const id of accepted) {
          const t = threads.find((x) => x.id === id);
          if (t) next.set(id, { action, state: stateOf(t), left: GIVE_UP_REFRESHES });
        }
        return next;
      });
      setFailed((f) => {
        const n = new Map(f);
        for (const id of accepted) n.delete(id);
        return n;
      });
      setSelected(new Set());
      setAsk(null);
      const left = [...before, ...grouped((body.skipped ?? []).map((s) => s.reason))];
      setNote(left.length ? skippedLine(left) : null);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Archive or Reopen for these rows: blocked ones are left out and named; held changes ask once. */
  function archiveOrReopen(rows: ListedThread[], where: string) {
    setNote(null);
    if (archivedView) return void send("unarchive", rows.map((t) => t.id));
    const blocked = rows.flatMap((t) => (archiveBlocked(t) ? [archiveBlocked(t) as string] : []));
    const ok = rows.filter((t) => !archiveBlocked(t));
    const skipped = grouped(blocked);
    if (!ok.length) return setNote(skippedLine(skipped));
    const held = ok.filter((t) => t.held).length;
    if (held) return setAsk({ kind: "held", where, ids: ok.map((t) => t.id), held, skipped });
    void send("archive", ok.map((t) => t.id), undefined, skipped);
  }

  /** Delete for these rows: always confirmed, naming the held ones and those left alone. */
  function remove(rows: ListedThread[], where: string) {
    setNote(null);
    const ok = rows.filter((t) => !deleteBlocked(t, t.mayDelete));
    const skipped = grouped(rows.flatMap((t) => (deleteBlocked(t, t.mayDelete) ? [deleteBlocked(t, t.mayDelete) as string] : [])));
    setAsk({ kind: "delete", where, ids: ok.map((t) => t.id), held: ok.filter((t) => t.held).length, drafts: [...new Set(ok.flatMap((t) => t.drafts))], skipped });
  }

  function dialog(where: string) {
    if (!ask || ask.where !== where) return null;
    if (ask.kind === "held")
      return <HeldPrompt count={ask.held} total={ask.ids.length} busy={busy} onChoose={(c) => void send("archive", ask.ids, c, ask.skipped)} onCancel={() => setAsk(null)} />;
    return (
      <DeleteConfirm
        count={ask.ids.length}
        held={ask.held}
        drafts={ask.drafts}
        skipped={ask.skipped}
        busy={busy}
        onConfirm={() => void send("delete", ask.ids, undefined, ask.skipped)}
        onCancel={() => setAsk(null)}
      />
    );
  }

  const firstLabel = archivedView ? "Reopen" : "Archive";

  return (
    <div className="space-y-3">
      {canWrite && shown.length ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label className="flex items-center gap-2 text-small text-neutral-600">
            <input type="checkbox" className="size-4 accent-primary" checked={allOn} onChange={() => setSelected(allOn ? new Set() : new Set(shown.map((t) => t.id)))} aria-label="Select every conversation shown" />
            {chosen.length ? `${chosen.length} selected` : "Select all"}
          </label>
          {chosen.length ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={actionButton} disabled={busy} onClick={() => archiveOrReopen(chosen, "bulk")}>
                {firstLabel}
              </button>
              <button type="button" className={actionButton} disabled={busy} onClick={() => remove(chosen, "bulk")}>
                Delete
              </button>
              <button type="button" className={actionButton} disabled={busy} onClick={() => (setSelected(new Set()), setAsk(null))}>
                Clear
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {dialog("bulk")}
      {note ? (
        <p className="text-small text-neutral-600" role="status">
          {note}
        </p>
      ) : null}
      <ul className="space-y-3">
        {shown.map((t) => {
          const noArchive = archivedView ? null : archiveBlocked(t);
          const noDelete = deleteBlocked(t, t.mayDelete);
          const miss = failed.get(t.id);
          return (
            <li key={t.id} className="space-y-2">
              <div className="panel flex flex-wrap items-start gap-3 p-4 transition-colors hover:border-primary">
                {canWrite ? (
                  <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary" checked={selected.has(t.id)} onChange={() => toggle(t.id)} aria-label={`Select "${t.title}"`} />
                ) : null}
                <Link href={`/team/${t.id}`} className="block min-w-0 flex-1 basis-60 space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-body text-ink">{t.title}</span>
                    <span className="flex items-baseline gap-2">
                      <StateFlag state={t.state} />
                      <span className="font-mono-data text-micro text-neutral-600">{agoLabel(t.lastAt)}</span>
                    </span>
                  </div>
                  <p className="text-small text-neutral-600">
                    {t.startedBy}
                    {t.with ? `, with ${t.with}` : ""}
                    {t.working ? `. ${t.working} is working on it` : ""}
                    {t.archiving ? `. Saving, then archiving` : ""}
                    {t.archived ? (t.archived.auto ? ". Archived automatically" : `. Archived by ${t.archived.by}`) : ""}
                  </p>
                  {miss ? <p className="text-small text-secondary">This could not be {DONE[miss]}; the conversation says why.</p> : null}
                </Link>
                {canWrite ? (
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      className={rowButton}
                      disabled={busy || !!noArchive}
                      title={noArchive ?? undefined}
                      onClick={() => archiveOrReopen([t], t.id)}
                    >
                      {firstLabel}
                    </button>
                    <button type="button" className={rowButton} disabled={busy || !!noDelete} title={noDelete ?? undefined} onClick={() => remove([t], t.id)}>
                      Delete
                    </button>
                  </div>
                ) : null}
              </div>
              {dialog(t.id)}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
