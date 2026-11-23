"use client";

import type { HeldChoice, ThreadState, ThreadSummary } from "@/server/state/web";

/**
 * What the conversation page and the Team list share for Archive, Reopen and Delete: the button
 * style, why a conversation cannot be archived or deleted now, the one question about held changes
 * and the one confirm before a delete. The runtime decides every one; these only ask the person first.
 */

export const actionButton =
  "rounded-md border-2 border-neutral-300 px-3 py-1 text-small transition-colors hover:border-primary hover:text-primary disabled:opacity-50 disabled:hover:border-neutral-300 disabled:hover:text-inherit";

/** The one label a conversation carries for where it stands. The panel's own words, never the team's. */
const STATE: Record<ThreadState, { label: string; cls: string; why: string }> = {
  working: { label: "Working", cls: "flag-met", why: "The team is working on it now." },
  waiting: { label: "Waiting for a decision", cls: "flag-watch", why: "A decision waits for an approver." },
  unsaved: { label: "Unsaved changes", cls: "flag-watch", why: "Something made here is not saved yet: changes held, or a draft in the library." },
  done: { label: "Done", cls: "flag-none", why: "Nothing here is open: anything made is saved or was turned down." },
};

export function StateFlag({ state }: { state: ThreadState }) {
  const s = STATE[state];
  return (
    <span className={`flag ${s.cls}`} title={s.why}>
      {s.label}
    </span>
  );
}

/** Why Archive is greyed out on this conversation, or null when it can be archived. */
export function archiveBlocked(t: Pick<ThreadSummary, "working" | "waiting" | "archiving">): string | null {
  if (t.working) return `${t.working} is working on it`;
  if (t.waiting) return "A decision waits for an approver";
  if (t.archiving) return "It is saving before it is archived";
  return null;
}

/** Why Delete is greyed out on this conversation, or null when this person can delete it. */
export function deleteBlocked(t: Pick<ThreadSummary, "working">, mayDelete: boolean): string | null {
  if (t.working) return `${t.working} is working on it`;
  if (!mayDelete) return "Only the person who started it, or an approver, can delete it";
  return null;
}

/** Asks once what to do with held changes; the choice goes to every conversation archived with it. */
export function HeldPrompt({ count, total = count, busy, onChoose, onCancel }: { count: number; total?: number; busy: boolean; onChoose: (c: HeldChoice) => void; onCancel: () => void }) {
  const text =
    total <= 1
      ? "This conversation holds changes that are not saved. What should happen to them?"
      : count === 1
        ? `One of these ${total} conversations holds changes that are not saved. What should happen to them?`
        : `${count} of these ${total} conversations hold changes that are not saved. What should happen to them? The choice applies to all ${count}.`;
  return (
    <div className="panel space-y-3 p-4" role="dialog" aria-label="Unsaved changes">
      <p className="text-small text-ink">{text}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={actionButton} disabled={busy} onClick={() => onChoose("save")}>
          Save, then archive
        </button>
        <button type="button" className={actionButton} disabled={busy} onClick={() => onChoose("drop")}>
          Drop them and archive
        </button>
        <button type="button" className={actionButton} disabled={busy} onClick={() => onChoose("keep")}>
          Keep them held and archive
        </button>
        <button type="button" className={actionButton} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
      <p className="text-micro text-neutral-600">
        A change to the strategy, the company specification, the brand or the website needs an approver. If you are not one, that part waits for their decision, and the conversation is archived once it is decided.
      </p>
    </div>
  );
}

/**
 * The one confirm before a delete, for one conversation or several. It names how many hold unsaved
 * changes, which go too, and how many of those chosen are left alone, and why.
 */
export function DeleteConfirm({
  count,
  held,
  drafts = [],
  skipped = [],
  busy,
  onConfirm,
  onCancel,
}: {
  count: number;
  held: number;
  /** The titles of the library drafts these conversations made and never saved: they leave the library too. */
  drafts?: string[];
  skipped?: { reason: string; n: number }[];
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const one = count === 1;
  const left = skipped.reduce((s, x) => s + x.n, 0);
  return (
    <div className="panel space-y-3 p-4" role="dialog" aria-label={one ? "Delete this conversation" : "Delete these conversations"}>
      {count ? (
        <p className="text-small text-ink">
          {one
            ? "Delete this conversation for everyone? What was said in it and the files in it go, and cannot be brought back."
            : `Delete these ${count} conversations for everyone? What was said in them and the files in them go, and cannot be brought back.`}
          {held ? (one ? " Its unsaved changes are thrown away too." : ` ${held} of them hold changes not saved yet; those changes go too.`) : ""}
          {drafts.length
            ? ` ${drafts.length === 1 ? "A draft document" : `${drafts.length} draft documents`} offered ${one ? "here" : "in them"} and never saved ${drafts.length === 1 ? "leaves" : "leave"} the library: ${drafts.join(", ")}.`
            : ""}
        </p>
      ) : (
        <p className="text-small text-ink">None of the conversations you chose can be deleted by you now.</p>
      )}
      {left ? (
        <ul className="space-y-1 text-small text-neutral-600">
          {skipped.map((s) => (
            <li key={s.reason}>
              {s.n} left alone. {s.reason}.
            </li>
          ))}
        </ul>
      ) : null}
      {count ? <p className="text-micro text-neutral-600">Anything already saved stays saved, and the audit log keeps a line saying who deleted it.</p> : null}
      <div className="flex flex-wrap gap-2">
        {count ? (
          <button type="button" className={actionButton} disabled={busy} onClick={onConfirm}>
            {one ? "Delete it" : `Delete ${count}`}
          </button>
        ) : null}
        <button type="button" className={actionButton} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
