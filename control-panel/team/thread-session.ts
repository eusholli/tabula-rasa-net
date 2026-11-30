import type { Approver, ReplyTarget } from "./approver.ts";
import { copy } from "./copy.ts";
import { allThreads, threadOwner, updateThread } from "./delivery.ts";

/**
 * A Slack thread is one conversation with one agent, the way a local Claude
 * Code session is. Each turn resumes the same SDK session (persistSession), so
 * the agent keeps everything it read and said, across restarts and days of
 * quiet, rather than a few thousand characters pasted into a fresh run.
 *
 *   key        the first turn's run id. It names the worktree directory, which
 *              is the same path every turn, so the paths in the session's history
 *              still point at the files, and the branch that holds unsaved work.
 *   mode       answer: a question, answered from the documents.
 *              task: work that saves when it finishes (A/B) or on its card (C).
 *              co-create: a document worked on together, turn by turn. Changes
 *              stay on team-thread/<key> between turns and are saved only when the
 *              user agrees in the thread (save_changes), never at a turn's end.
 *
 * reconcile (git.ts) removes worktrees and team/ branches of dead runs at
 * startup. A thread's worktree is rebuilt each turn, and its unsaved work lives
 * under team-thread/, which reconcile does not touch, so a restart loses nothing.
 */

export type Mode = "answer" | "task" | "co-create";

export const MODES: Mode[] = ["answer", "task", "co-create"];

export interface Session {
  key: string;
  /** The SDK session id, once the first turn has run. */
  id?: string;
  agent: string;
  skill?: string;
  mode: Mode;
  /** The agent harness the session runs on; absent on sessions from before the switch, which are Claude Code. */
  harness?: "claude-code" | "strands";
  /** Unsaved changes are held on the thread's branch. */
  wip?: boolean;
  /** ISO time of the last turn, for the idle prompt. */
  lastAt: string;
  /** What the runtime did after the last turn, told to the agent at the start of the next. */
  lastOutcome?: string;
  /** The idle "save or drop" message has been sent for the current unsaved work. */
  idleAsked?: boolean;
  /** The requests that made the unsaved changes, oldest first, quoted on a save card. Cleared when nothing is held. */
  asks?: { by: string; words: string }[];
  /**
   * The SDK session's running cost and tokens after the last turn. The SDK reports a resumed
   * session's whole total, so the next turn subtracts this to log only its own share.
   */
  costUsd?: number;
  tokens?: { input: number; output: number; cacheRead: number; cacheWrite: number };
}

/** A turn of a thread's conversation, carried on the Task. */
export interface ThreadTurn {
  key: string;
  /** The SDK session to resume; absent on the first turn. */
  resume?: string;
  mode: Mode;
  /** The user's own reply started this turn: the only kind of turn that may save. */
  userTurn: boolean;
  /** The user's words, logged to the operator channel when they authorise a save. */
  words?: string;
}

export const WIP_PREFIX = "team-thread/";

/** "drop", "discard these changes", "throw them away": the whole message, not an instruction about a part. */
export const DROP = /^(?:drop|discard|throw)(?:\s+(?:it|them|these|those|this|the|all|my|your|away))*(?:\s+(?:changes?|edits?|draft))?(?:\s+away)?(?:\s+please)?[.!]?$/i;

/** "save", "save it", "save the changes please": the whole message. It costs a turn but the budget never stops it (agent-team.md, "Budgets"). */
export const SAVE = /^(?:please\s+)?(?:save|keep)(?:\s+(?:it|them|these|those|this|that|the|all|my|your|now|everything|changes?|edits?|draft|work))*(?:\s+please)?[.!]?$/i;

/**
 * An approver's agreement to a waiting diff card, said in the thread: "save it", "approve", "looks
 * good, save it". The whole message, as SAVE is, so "approve it but change the title" is a revision.
 */
export const APPROVE = new RegExp(
  `^(?:${SAVE.source.replace(/^\^|\$$/g, "")}|(?:please\\s+)?approve(?:d)?(?:\\s+(?:it|this|that|them|these|the\\s+changes?))?(?:\\s+please)?[.!]?|(?:looks?\\s+good|lgtm|perfect|great)[,.!]?\\s*(?:please\\s+)?(?:save|approve)(?:\\s+(?:it|this|that|them))?(?:\\s+please)?[.!]?)$`,
  "i",
);

/**
 * Whether the user's latest message asks for a save at all. save_changes needs it: the agent may
 * not read "yes, do the deeper search" as leave to save (agent-team.md, "Conversations").
 */
export function asksToSave(words: string | undefined, heldBefore = false): boolean {
  const w = (words ?? "").trim();
  if (SAVE.test(w) || APPROVE.test(w) || /\b(?:save|saved|saving|approve|approved)\b/i.test(w)) return true;
  // A bare yes answers "save these changes?" only when changes were held before the turn: a tap on
  // the agent's own question sends its label. A yes to more work, with nothing held, is not a save.
  return heldBefore && YES.test(w);
}

/** A short whole-message yes, as a tap on a "save these?" question sends. */
export const YES = /^(?:yes|yep|yeah|ok(?:ay)?|sure|go ahead|do it|please do|yes,?\s*please|yes,?\s*go ahead)[.!]?$/i;

/** A conversation's key from its thread: names the worktree directory and the branch that holds unsaved work. */
export function keyOf(thread: string): string {
  return `t${thread.replace(".", "")}`;
}

export function wipBranch(key: string): string {
  return `${WIP_PREFIX}${key}`;
}

/** Threads idle this long with unsaved work get one "save or drop" message. */
export const IDLE_DAYS = 14;

export function sessionOf(to: ReplyTarget | undefined): Session | undefined {
  return to ? threadOwner(to)?.session : undefined;
}

export function recordSession(to: ReplyTarget, s: Session): void {
  updateThread(to, s.agent, (o) => ({ ...o, session: s }));
}

/** Threads whose unsaved work has sat untouched past IDLE_DAYS and has not been asked about. */
export function idleSessions(now = Date.now()): { to: ReplyTarget; session: Session }[] {
  const cutoff = now - IDLE_DAYS * 86_400_000;
  return allThreads()
    .filter(({ owner }) => owner.session?.wip && !owner.session.idleAsked && Date.parse(owner.session.lastAt) < cutoff)
    .map(({ to, owner }) => ({ to, session: owner.session! }));
}

/** Sends each idle conversation its one "save or drop" message. Returns how many were asked. */
export async function askIdle(approver: Pick<Approver, "reply">, now = Date.now()): Promise<number> {
  const due = idleSessions(now);
  for (const { to, session } of due) {
    await approver.reply(to, copy.idleAsk(session.agent));
    recordSession(to, { ...session, idleAsked: true });
  }
  return due.length;
}

/** One turn at a time per thread: a second message waits until the first turn is done. */
const turning = new Set<string>();

export function holdTurn(key: string): boolean {
  if (turning.has(key)) return false;
  turning.add(key);
  return true;
}

/** A turn of this thread is running, or waiting on its card. */
export function isTurning(key: string): boolean {
  return turning.has(key);
}

/** What to do once a thread's turn is free: the replies that arrived while it was busy. */
const afterTurn = new Map<string, (() => void)[]>();

/** Runs `fn` once this thread's turn is released, or now if none is running. */
export function whenTurnFree(key: string, fn: () => void): void {
  if (!turning.has(key)) return void queueMicrotask(fn);
  afterTurn.set(key, [...(afterTurn.get(key) ?? []), fn]);
}

export function releaseTurn(key: string): void {
  turning.delete(key);
  const next = afterTurn.get(key);
  afterTurn.delete(key);
  for (const fn of next ?? []) queueMicrotask(fn);
}
