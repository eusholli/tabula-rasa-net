import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AskQuestion } from "@/lib/answers";
import { REPO_ROOT } from "@/server/paths";
import { areas, plain } from "@/server/state/team";

// The Team page's conversations. The team runtime (control-panel/team/web.ts) is the only writer of
// data/team/web/threads/, and every word in it already passed the reader gate, so the panel shows
// it as written. The panel's one write is a message dropped in data/team/web/inbox/, by rename,
// which the runtime takes. Shapes are copied, not imported, because the panel does not build the
// runtime.

const DATA = process.env.TEAM_DATA_DIR ?? path.join(/*turbopackIgnore: true*/ REPO_ROOT, "control-panel", "data", "team");
const WEB = path.join(/*turbopackIgnore: true*/ DATA, "web");
const THREADS = path.join(/*turbopackIgnore: true*/ WEB, "threads");
const INBOX = path.join(/*turbopackIgnore: true*/ WEB, "inbox");
const INDEX = path.join(/*turbopackIgnore: true*/ WEB, "index.json");
const APPROVERS = path.join(/*turbopackIgnore: true*/ WEB, "approvers.json");
/** How many archived conversations one view of the list shows before Show more. */
export const ARCHIVED_PAGE = 50;
const OUTBOX = path.join(/*turbopackIgnore: true*/ DATA, "outbox");

export const THREAD_ID = /^w[a-z0-9]{6,40}$/;
const TOKEN = /^[0-9a-f-]{36}$/;
/** What one message may carry, the same as a file sent in Slack. */
export const ATTACH_LIMIT = 20 * 1024 * 1024;
export const TEXT_LIMIT = 8000;

interface RawMeta {
  id: string;
  title: string;
  startedBy: string;
  startedAt: string;
  lastAt: string;
  agent?: string;
  working?: string;
  answeredAt?: string;
  pending: { card: string; what: string; since: string; choices?: string[]; revising?: boolean }[];
  seq: number;
  held?: boolean;
  drafts?: string[];
  archived?: { at: string; by: string; auto?: boolean };
  archiveAfterSave?: { by: string };
}

/**
 * Where a conversation stands, one word each: the team is at work, a decision waits, something it
 * made is not saved yet (held changes or a draft in the library), or nothing in it is open.
 */
export type ThreadState = "working" | "waiting" | "unsaved" | "done";

export interface ThreadSummary {
  id: string;
  title: string;
  startedBy: string;
  startedAt: string;
  lastAt: string;
  /** The area the conversation is with, by its name. */
  with?: string;
  /** The area at work on it now, by its name. */
  working?: string;
  /** When an agent last finished a turn here. */
  answeredAt?: string;
  /** How many decisions it waits on, in Slack's #approvals and, for an approver, here. */
  waiting: number;
  seq: number;
  /** It holds changes not saved yet; archiving asks what to do with them. */
  held: boolean;
  /** The titles of library drafts made or offered here and not saved yet. Delete names them, since they go with it. */
  drafts: string[];
  /** Where it stands, from the fields above; the runtime writes them, the panel only reads. */
  state: ThreadState;
  /** Put away, by whom and when (auto when the team did it after the idle days); anyone can reopen it. */
  archived?: { at: string; by: string; auto?: boolean };
  /** Saving before it is archived. */
  archiving: boolean;
}

export interface Link {
  kind: string;
  label: string;
  size: number;
  href: string;
}

type Body =
  | { kind: "user"; by: string; text: string; files?: string[] }
  | { kind: "agent"; agent?: string; text: string }
  | { kind: "team"; text: string }
  /** One AskUserQuestion call. An entry from before 2026-11-23 has only `text` and `options`; the projection fills `questions`. */
  | { kind: "ask"; agent?: string; text: string; options: string[]; questions: AskQuestion[] }
  | { kind: "doc"; agent?: string; title: string; v?: number; note?: string; files: Link[]; libraryUrl?: string }
  | { kind: "file"; agent?: string; name: string; title?: string; href: string; size: number; comment?: string }
  | { kind: "pending"; card?: string; text: string }
  | { kind: "decision"; card?: string; text: string };

/** An entry as the browser gets it: an agent named by its area, never by its id. */
type View<B> = B extends unknown ? Omit<B, "agent"> & { from?: string; seq: number; at: string } : never;
export type Entry = View<Body>;

/** A card an approver may decide inside the conversation: its handle, what it asks, the decisions it offers. */
export interface PanelCard {
  card: string;
  what: string;
  since: string;
  choices: string[];
  /** The seq of the card's latest line in the conversation: the page shows the card there, in order. */
  after?: number;
  /** The agent is revising it: no one may decide it until the new version is up. */
  revising?: boolean;
}

export interface ThreadView {
  thread: ThreadSummary;
  entries: Entry[];
  /** Only for an approver: the cards waiting here that they may decide. */
  decisions?: PanelCard[];
}

function names(): (agent: string | undefined) => string | undefined {
  const map = new Map(areas().map((a) => [a.agent, a.name]));
  return (agent) => (agent ? (map.get(agent) ?? "The team") : undefined);
}

function readMeta(id: string): RawMeta | null {
  if (!THREAD_ID.test(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ THREADS, `${id}.json`), "utf8")) as RawMeta;
  } catch {
    return null;
  }
}

function summary(m: RawMeta, name: (a: string | undefined) => string | undefined): ThreadSummary {
  return {
    id: m.id,
    title: m.title,
    startedBy: m.startedBy,
    startedAt: m.startedAt,
    lastAt: m.lastAt,
    with: name(m.agent),
    working: name(m.working),
    answeredAt: m.answeredAt,
    waiting: m.pending?.length ?? 0,
    seq: m.seq,
    held: !!m.held,
    drafts: m.drafts ?? [],
    state: m.working || m.pending?.some((p) => p.revising) ? "working" : m.pending?.length ? "waiting" : m.held || m.drafts?.length ? "unsaved" : "done",
    archived: m.archived,
    archiving: !!m.archiveAfterSave,
  };
}

/** One conversation's summary, without reading what was said in it; null when it is not there. */
export function threadSummary(id: string): ThreadSummary | null {
  const m = readMeta(id);
  return m ? summary(m, names()) : null;
}

/** Whether someone deleted this conversation: the runtime keeps the ids in its index. */
export function wasDeleted(id: string): boolean {
  if (!THREAD_ID.test(id)) return false;
  try {
    const deleted = (JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ INDEX, "utf8")) as { deleted?: unknown }).deleted;
    return Array.isArray(deleted) && deleted.includes(id);
  } catch {
    return false;
  }
}

/**
 * Every conversation's summary, from the one index file the runtime keeps, so a refresh reads one
 * file however many conversations there are. Before the runtime has written one, each file is read.
 */
function allMeta(): RawMeta[] {
  try {
    return (JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ INDEX, "utf8")) as { threads: RawMeta[] }).threads;
  } catch {
    try {
      return fs
        .readdirSync(/*turbopackIgnore: true*/ THREADS)
        .filter((f) => f.endsWith(".json"))
        .map((f) => readMeta(f.slice(0, -5)))
        .filter((m): m is RawMeta => !!m);
    } catch {
      return [];
    }
  }
}

/**
 * The conversations in use, or the archived ones, the most recent first, and how many match.
 * Everyone with panel access sees all of them. `q` finds words in the title, who started it, the
 * area it is with and who archived it; `limit` caps how many come back.
 */
export function listThreads(o: { archived?: boolean; q?: string; limit?: number } = {}): { threads: ThreadSummary[]; total: number } {
  const name = names();
  const words = (o.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const all = allMeta()
    .filter((m) => !!m.archived === !!o.archived)
    .map((m) => summary(m, name))
    .filter((t) => {
      if (!words.length) return true;
      const hay = [t.title, t.startedBy, t.with ?? "", t.archived?.by ?? ""].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return { threads: o.limit ? all.slice(0, o.limit) : all, total: all.length };
}

/** How many conversations are archived, for the link to them. */
export function archivedCount(): number {
  return allMeta().filter((m) => !!m.archived).length;
}

/**
 * Whether the panel offers this person Delete: the one who started the conversation, or an
 * approver, as the runtime last wrote them. The runtime checks again and refuses anyone else.
 */
export function mayDelete(id: string, who: string | null): boolean {
  if (!who) return false;
  const m = readMeta(id);
  if (!m) return false;
  if (m.startedBy.toLowerCase() === who.toLowerCase()) return true;
  return isApprover(who);
}

export type ThreadAction = "archive" | "unarchive" | "delete";
export type HeldChoice = "save" | "drop" | "keep";

/**
 * Why the panel will not drop this archive, reopen or delete in the inbox, or null when it will.
 * The one check behind both the single and the bulk route, so the two cannot drift. The runtime
 * checks again: it refuses while the team works, and deletes only for the starter or an approver.
 */
export function refuseAction(t: ThreadSummary, who: string, action: ThreadAction, choice?: HeldChoice): { status: number; error: string } | null {
  if (action === "delete") {
    if (t.working) return { status: 409, error: "Not while the team is working in it." };
    if (!mayDelete(t.id, who)) return { status: 403, error: "Only the person who started it, or an approver, can delete it." };
  }
  if (action === "archive") {
    if (t.archived) return { status: 409, error: "It is archived already." };
    if (t.working || t.waiting || t.archiving) return { status: 409, error: "Not while the team is working or a decision waits." };
    if (t.held && !choice) return { status: 400, error: "Say what to do with the unsaved changes." };
  }
  if (action === "unarchive" && !t.archived) return { status: 409, error: "It is in use already." };
  return null;
}

/** Whether this person is an approver, as the runtime last wrote them. The runtime checks again. */
export function isApprover(who: string | null): boolean {
  if (!who) return false;
  try {
    const a = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ APPROVERS, "utf8")) as { everyone?: boolean; emails?: string[] };
    return !!a.everyone || (a.emails ?? []).includes(who.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * The cards waiting in a conversation that the panel can decide, with their handles. Only an
 * approver's view carries them (the thread route asks isApprover first); the runtime checks again.
 */
export function panelCards(id: string): PanelCard[] {
  const waiting = (readMeta(id)?.pending ?? []).filter((p) => Array.isArray(p.choices) && p.choices.length > 0);
  if (!waiting.length) return [];
  // Where each card sits: its latest line, so a revised card shows below the answer that revised it.
  const at = new Map<string, number>();
  try {
    for (const l of fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ THREADS, `${id}.jsonl`), "utf8").split("\n")) {
      if (!l.includes('"pending"')) continue;
      try {
        const e = JSON.parse(l) as { kind?: string; card?: string; seq?: number };
        if (e.kind === "pending" && e.card && typeof e.seq === "number") at.set(e.card, e.seq);
      } catch {
        // A line half-written as it was read.
      }
    }
  } catch {
    // No log yet: the cards show after the conversation.
  }
  return waiting.map((p) => ({
    card: p.card,
    // The runtime's line reads "Waiting for an approver: ..."; beside the approver's own buttons only the request is said.
    what: plain(p.what).replace(/^Waiting for an approver:\s*/, ""),
    since: p.since,
    choices: p.choices!,
    ...(at.has(p.card) ? { after: at.get(p.card) } : {}),
    ...(p.revising ? { revising: true } : {}),
  }));
}

/** An approver's decision on a card in this conversation, for the runtime (team/web.ts, validDecide). */
export function dropDecision(m: { thread: string; email: string; card: string; choice: string; reason?: string }): { id: string } {
  fs.mkdirSync(/*turbopackIgnore: true*/ INBOX, { recursive: true });
  const id = newId("m");
  const decide = { card: m.card, choice: m.choice, ...(m.reason ? { reason: m.reason } : {}) };
  const msg = { id, thread: m.thread, text: "", email: m.email, at: new Date().toISOString(), decide };
  const tmp = path.join(/*turbopackIgnore: true*/ INBOX, `.${id}.json.tmp`);
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(msg));
  fs.renameSync(/*turbopackIgnore: true*/ tmp, path.join(/*turbopackIgnore: true*/ INBOX, `${id}.json`));
  return { id };
}

/**
 * One conversation, with what was said after entry `after`; null when there is no such conversation
 * yet. Card handles are stripped from the entries; an approver gets them through panelCards.
 */
export function readThread(id: string, after = 0): ThreadView | null {
  const m = readMeta(id);
  if (!m) return null;
  const name = names();
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ THREADS, `${id}.jsonl`), "utf8").split("\n").filter(Boolean);
  } catch {
    lines = [];
  }
  const entries: Entry[] = [];
  for (const l of lines) {
    try {
      const e = JSON.parse(l) as Body & { seq: number; at: string; agent?: string };
      if (e.seq <= after) continue;
      const { agent, ...rest } = e;
      // The team's words are written as Slack writes them; the page reads plain markdown. A person's are shown as typed.
      if ("text" in rest && rest.kind !== "user") rest.text = plain(rest.text);
      if (rest.kind === "doc" && rest.note) rest.note = plain(rest.note);
      if (rest.kind === "file" && rest.comment) rest.comment = plain(rest.comment);
      if (rest.kind === "ask") {
        const asked: AskQuestion[] = Array.isArray(rest.questions) && rest.questions.length ? rest.questions : [{ question: rest.text, options: (rest.options ?? []).map((label) => ({ label })) }];
        rest.questions = asked.map((q) => ({
          question: plain(q.question),
          ...(q.header ? { header: q.header } : {}),
          ...(q.multiSelect ? { multiSelect: true } : {}),
          options: q.options.map((o) => (o.description ? { label: o.label, description: plain(o.description) } : { label: o.label })),
        }));
      }
      // A card's id is the runtime's handle on it. Only an approver needs it, and gets it from panelCards.
      if (rest.kind === "pending" || rest.kind === "decision") delete (rest as { card?: string }).card;
      entries.push({ ...rest, ...(e.kind === "agent" || e.kind === "ask" || e.kind === "doc" || e.kind === "file" ? { from: name(agent) } : {}) } as Entry);
    } catch {
      // A line half-written as it was read; the next poll has it whole.
    }
  }
  return { thread: summary(m, name), entries };
}

export function newId(prefix: "m" | "w"): string {
  return `${prefix}${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
}

function safeName(name: string): string {
  const base = path.basename(name).replace(/[^\w.\- ]+/g, "_").replace(/^\.+/, "").slice(0, 120);
  return base || "file";
}

/**
 * Drops one message in the runtime's inbox: any attachment first, then the message naming it, each
 * by rename, so the runtime never reads half of either. A message with no thread starts one; the
 * panel picks its id, so the browser can open it before the runtime has answered.
 */
export function dropMessage(m: { thread?: string; text: string; email: string; file?: { name: string; bytes: Buffer } }): { id: string; thread: string } {
  fs.mkdirSync(/*turbopackIgnore: true*/ INBOX, { recursive: true });
  const id = newId("m");
  const thread = m.thread ?? newId("w");
  const files: { name: string; stored: string }[] = [];
  if (m.file) {
    const name = safeName(m.file.name);
    const stored = `${id}-0-${name}`;
    const tmp = path.join(/*turbopackIgnore: true*/ INBOX, `.${stored}.tmp`);
    fs.writeFileSync(/*turbopackIgnore: true*/ tmp, m.file.bytes);
    fs.renameSync(/*turbopackIgnore: true*/ tmp, path.join(/*turbopackIgnore: true*/ INBOX, stored));
    files.push({ name, stored });
  }
  const msg = { id, thread, ...(m.thread ? {} : { new: true }), text: m.text, email: m.email, at: new Date().toISOString(), ...(files.length ? { files } : {}) };
  const tmp = path.join(/*turbopackIgnore: true*/ INBOX, `.${id}.json.tmp`);
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(msg));
  fs.renameSync(/*turbopackIgnore: true*/ tmp, path.join(/*turbopackIgnore: true*/ INBOX, `${id}.json`));
  return { id, thread };
}

/**
 * Archive or reopen, dropped in the inbox like a message. The runtime decides: it refuses while the
 * team works or a decision waits, and carries out what the person chose for held changes.
 */
export function dropAction(m: { thread: string; email: string; action: ThreadAction; choice?: HeldChoice }): { id: string } {
  fs.mkdirSync(/*turbopackIgnore: true*/ INBOX, { recursive: true });
  const id = newId("m");
  const msg = { id, thread: m.thread, text: "", email: m.email, at: new Date().toISOString(), action: m.action, ...(m.choice ? { choice: m.choice } : {}) };
  const tmp = path.join(/*turbopackIgnore: true*/ INBOX, `.${id}.json.tmp`);
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(msg));
  fs.renameSync(/*turbopackIgnore: true*/ tmp, path.join(/*turbopackIgnore: true*/ INBOX, `${id}.json`));
  return { id };
}

/**
 * The Ops page's agent harness switch, dropped in the inbox like a message. It names no conversation
 * (the thread id is new and never opened); the runtime checks the sender is an approver and that the
 * model is in OpenRouter's catalogue, then writes the setting and the status file this page reads.
 */
export function dropSetting(m: { email: string; harness: "claude-code" | "strands"; model?: string }): { id: string } {
  fs.mkdirSync(/*turbopackIgnore: true*/ INBOX, { recursive: true });
  const id = newId("m");
  const msg = { id, thread: newId("w"), text: "", email: m.email, at: new Date().toISOString(), setting: { harness: m.harness, ...(m.model ? { model: m.model } : {}) } };
  const tmp = path.join(/*turbopackIgnore: true*/ INBOX, `.${id}.json.tmp`);
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(msg));
  fs.renameSync(/*turbopackIgnore: true*/ tmp, path.join(/*turbopackIgnore: true*/ INBOX, `${id}.json`));
  return { id };
}

/** A change to the daily budgets from the Ops page, as the runtime reads it (team/web.ts, validBudget). */
export type BudgetChange =
  | { kind: "settings"; defaultUsd?: number; teamUsd?: number; person?: { email: string; usd: number | null | "default" } }
  | { kind: "grant"; who: string; amount: number };

/** Drops a budget change in the runtime's inbox with the login of who sent it; the runtime checks again. */
export function dropBudget(email: string, budget: BudgetChange): { id: string } {
  fs.mkdirSync(/*turbopackIgnore: true*/ INBOX, { recursive: true });
  const id = newId("m");
  const msg = { id, thread: newId("w"), text: "", email, at: new Date().toISOString(), budget };
  const tmp = path.join(/*turbopackIgnore: true*/ INBOX, `.${id}.json.tmp`);
  fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(msg));
  fs.renameSync(/*turbopackIgnore: true*/ tmp, path.join(/*turbopackIgnore: true*/ INBOX, `${id}.json`));
  return { id };
}

/** Is there a conversation with this id for a reply to go to? */
export function threadExists(id: string): boolean {
  return readMeta(id) !== null;
}

/** A file the team shared in a conversation, by its token, confined to the runtime's outbox. */
export function heldFile(token: string): { path: string; name: string } | null {
  if (!TOKEN.test(token)) return null;
  const dir = path.join(/*turbopackIgnore: true*/ OUTBOX, token);
  try {
    const name = fs.readdirSync(/*turbopackIgnore: true*/ dir)[0];
    if (!name) return null;
    const root = fs.realpathSync(/*turbopackIgnore: true*/ OUTBOX);
    const real = fs.realpathSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, name));
    if (!real.startsWith(root + path.sep)) return null;
    return { path: real, name };
  } catch {
    return null;
  }
}
