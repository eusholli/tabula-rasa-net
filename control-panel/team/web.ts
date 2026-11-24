import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { WEB, type DocOffer, type ReplyTarget, type SharedFile } from "./approver.ts";
import { askSummary, gateSpec, type AskQuestion, type AskSpec } from "./ask.ts";
import { DATA_DIR, REPO_ROOT } from "./config.ts";
import { copy } from "./copy.ts";
import { threadOwner } from "./delivery.ts";
import { draftsIn, threadKey } from "./documents.ts";
import { settleFinished } from "./drafts.ts";
import { holdFile, OUTBOX } from "./outbox.ts";
import { forReader } from "./reader-context.ts";
import { INBOX, RETURN_LIMIT, storedName } from "./returns.ts";
import { resolve as resolveRef } from "./git.ts";
import { emoji } from "./slack.ts";
import { wipBranch } from "./thread-session.ts";
import { addWaiting, answeredIn } from "./status.ts";
import type { BudgetChange } from "./team.ts";

const USD = (n: unknown, max = 10_000): boolean => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
const EMAIL = /^[^\s@]{1,100}@[^\s@]{1,100}$/;

/** A budget message as the panel's route writes it; anything else is refused before the runtime sees it. */
export function validBudget(b: unknown): b is BudgetChange {
  const c = b as BudgetChange;
  if (!c || typeof c !== "object") return false;
  if (c.kind === "grant") return (c.who === "schedule" || EMAIL.test(String(c.who))) && USD(c.amount, 500) && c.amount > 0;
  if (c.kind !== "settings") return false;
  if (c.defaultUsd !== undefined && !USD(c.defaultUsd)) return false;
  if (c.teamUsd !== undefined && !USD(c.teamUsd)) return false;
  if (c.person !== undefined && (!EMAIL.test(String(c.person?.email)) || !(c.person.usd === null || c.person.usd === "default" || USD(c.person.usd)))) return false;
  return c.defaultUsd !== undefined || c.teamUsd !== undefined || c.person !== undefined;
}

/**
 * Conversations on the control panel's Team page. They work like threads in #hq and stay on the
 * panel: nothing said here is posted to Slack, and nothing said in Slack shows here. Cards are the
 * one exception, and they go to Slack's #approvals (surfaces.ts); the thread shows a notice while
 * one waits and the decision when it comes.
 *
 * The panel and this process share files, never a socket:
 *
 *   data/team/web/inbox/<msg>.json         the panel's messages, written by rename; read and removed here
 *   data/team/web/inbox/<msg>-<n>-<name>   a file attached to one, written before its .json
 *   data/team/web/threads/<id>.json        a conversation's summary (WebMeta), written only here
 *   data/team/web/threads/<id>.jsonl       what was said in it (WebEntry), appended only here
 *   data/team/web/index.json               every conversation's summary in one file, the panel's list,
 *                                          and the ids deleted, so an open page can say so
 *   data/team/web/approvers.json           the approvers' emails, so the panel offers Delete to them
 *
 * Every word an agent or the runtime says passes the reader gate before it is written, so the panel
 * renders the files as they are.
 */

export const WEB_DIR = path.join(DATA_DIR, "web");
export const WEB_INBOX = path.join(WEB_DIR, "inbox");
export const WEB_THREADS = path.join(WEB_DIR, "threads");
export const WEB_INDEX = path.join(WEB_DIR, "index.json");
export const WEB_APPROVERS = path.join(WEB_DIR, "approvers.json");
/** A conversation nobody has said anything in for this long is archived, when nothing in it waits. */
export const ARCHIVE_IDLE_DAYS = 14;

/** A conversation id: "w" and base-36, so it is also a safe branch and file name (keyOf). */
export const THREAD_ID = /^w[a-z0-9]{6,40}$/;
const MSG_ID = /^m[a-z0-9]{6,40}$/;

export interface WebMeta {
  id: string;
  title: string;
  /** The panel login that started it. */
  startedBy: string;
  startedAt: string;
  lastAt: string;
  /** The agent the conversation is with, once one has it: its id, shown by the panel as the area's name. */
  agent?: string;
  /** Set while an agent works on a turn: its id, which the panel shows as the area's name. */
  working?: string;
  /**
   * The agent whose turn waits on a card raised here: it is not working while a person decides, so
   * the panel shows the card waiting rather than the agent at work, and it is at work again once decided.
   */
  paused?: string;
  /** When an agent last finished a turn here; the panel notifies the starter when it moves. */
  answeredAt?: string;
  /** Cards in #approvals waiting on this conversation. */
  /** Cards raised for this conversation, open until decided; `choices` are the decisions an approver may make here. */
  pending: { card: string; what: string; since: string; choices?: string[]; revising?: boolean }[];
  /** The last entry's number; the panel asks for what came after the one it has. */
  seq: number;
  /** It holds changes not yet saved, as of the end of its last turn. The panel asks before archiving it. */
  held?: boolean;
  /**
   * The titles of library drafts made or offered here and not yet saved or turned down. They leave
   * the library when the conversation's work ends unsaved, so Delete names them first.
   */
  drafts?: string[];
  /** Put away by someone; the main list leaves it out. Anyone can reopen it, and a reply reopens it. */
  archived?: { at: string; by: string; auto?: boolean };
  /** Archive once the save asked for on archiving has landed: set by Save and archive. */
  archiveAfterSave?: { by: string; card?: boolean };
  /**
   * Files people sent into it, as paths under the inbox ("web/<name>", "done/<name>"), so Delete can
   * remove them. A bare name, as written before 2026-11-07, is under "web/".
   */
  stored?: string[];
}

export interface WebLink {
  kind: string;
  label: string;
  size: number;
  href: string;
}

export type WebEntryBody =
  | { kind: "user"; by: string; text: string; files?: string[] }
  | { kind: "agent"; agent?: string; text: string }
  /** The runtime's own line: an acknowledgement, a refusal, a notice. */
  | { kind: "team"; text: string }
  /**
   * One AskUserQuestion call. `questions` holds every question as asked; `text` and `options` are
   * the first question's words and labels, which is all an entry written before 2026-11-23 has.
   */
  | { kind: "ask"; agent?: string; text: string; options: string[]; questions?: AskQuestion[] }
  | { kind: "doc"; agent?: string; title: string; v?: number; note?: string; files: WebLink[]; libraryUrl?: string }
  | { kind: "file"; agent?: string; name: string; title?: string; href: string; size: number; comment?: string }
  | { kind: "pending"; card: string; text: string }
  | { kind: "decision"; card: string; text: string };

export type WebEntry = WebEntryBody & { seq: number; at: string };

/** One message from the panel, as its route writes it. */
export interface WebInboxMessage {
  id: string;
  thread: string;
  /** True for the first message of a conversation; the panel chose the thread id. */
  new?: boolean;
  text: string;
  email: string;
  at?: string;
  /** Attached files, stored beside the message in the inbox. */
  files?: { name: string; stored: string }[];
  /** Not words for the team: archive or reopen the conversation. Archive says what to do with held changes. */
  action?: "archive" | "unarchive" | "delete";
  choice?: "save" | "drop" | "keep";
  /** The Ops page's harness switch (harness-setting.ts): no conversation; the runtime checks the sender is an approver. */
  setting?: { harness: "claude-code" | "strands"; model?: string };
  /** The Ops page's budget controls (team.ts, budgetFromPanel): no conversation; the runtime checks the sender approves. */
  budget?: BudgetChange;
  /**
   * An approver's decision on a card waiting in this conversation (slack.ts, decideFromPanel). It
   * runs outside the conversation's lane, since the turn that raised the card is waiting on it.
   */
  decide?: PanelDecision;
}

export interface PanelDecision {
  card: string;
  choice: string;
  reason?: string;
}

/** A decision as the panel's route writes it. "reason" is Reject with a reason. */
export function validDecide(d: unknown): d is PanelDecision {
  const x = d as PanelDecision;
  if (!x || typeof x !== "object") return false;
  if (typeof x.card !== "string" || !/^[\w.:-]{1,80}$/.test(x.card)) return false;
  if (typeof x.choice !== "string" || !/^[a-z]{2,12}$/.test(x.choice)) return false;
  return x.reason === undefined || (typeof x.reason === "string" && x.reason.length <= 2000);
}

/** Sends words into the conversation as its person would, and gives back the runtime's own reply, if any. */
export type Say = (text: string) => Promise<string | null | undefined>;

/** What the runtime is handed for one panel message: where to answer, and the message itself. */
export interface WebTurn {
  to: ReplyTarget;
  msg: WebInboxMessage;
  /** The attachments, moved to where the runtime reads files a person sent. */
  files: { name: string; path: string }[];
}

export function newThreadId(): string {
  return `w${Date.now().toString(36)}${randomBytes(4).toString("hex")}`;
}

function metaPath(id: string): string {
  return path.join(WEB_THREADS, `${id}.json`);
}

function logPath(id: string): string {
  return path.join(WEB_THREADS, `${id}.jsonl`);
}

function writeJson(p: string, v: unknown): void {
  const tmp = `${p}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 1));
  fs.renameSync(tmp, p);
}

export function readMeta(id: string): WebMeta | undefined {
  if (!THREAD_ID.test(id)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(metaPath(id), "utf8")) as WebMeta;
  } catch {
    return undefined;
  }
}

export function readEntries(id: string, after = 0): WebEntry[] {
  if (!THREAD_ID.test(id)) return [];
  try {
    return fs
      .readFileSync(logPath(id), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as WebEntry)
      .filter((e) => e.seq > after);
  } catch {
    return [];
  }
}

/** Every conversation, from each one's own file: the index's source, and its rebuild. */
export function listThreads(): WebMeta[] {
  try {
    return fs
      .readdirSync(WEB_THREADS)
      .filter((f) => f.endsWith(".json"))
      .map((f) => readMeta(f.slice(0, -5)))
      .filter((m): m is WebMeta => !!m)
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  } catch {
    return [];
  }
}

/** A conversation's first words, as its title in the list. */
function titleOf(text: string, files?: { name: string }[]): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t) return t.length > 80 ? `${t.slice(0, 77)}...` : t;
  return files?.[0] ? `Sent ${files[0].name}` : "New conversation";
}

function sizeOf(p: string): number {
  try {
    return fs.statSync(p).size;
  } catch {
    return 0;
  }
}

interface WebIndex {
  threads: WebMeta[];
  /** Conversations someone deleted, so a page still open on one says so instead of waiting. */
  deleted?: string[];
}

function readIndexFile(): WebIndex | undefined {
  try {
    return JSON.parse(fs.readFileSync(WEB_INDEX, "utf8")) as WebIndex;
  } catch {
    return undefined;
  }
}

/** The index as last written; undefined when there is none yet. */
export function readIndex(): WebMeta[] | undefined {
  return readIndexFile()?.threads;
}

/** The ids of the conversations deleted so far. */
export function deletedIds(): string[] {
  return readIndexFile()?.deleted ?? [];
}

/** One conversation's summary changed, or it is gone: its own file and the index, both by rename. */
function put(id: string, m: WebMeta | null, deleted = false): void {
  if (m) writeJson(metaPath(id), m);
  const was = readIndexFile();
  const all = (was?.threads ?? listThreads()).filter((x) => x.id !== id);
  if (m) all.push(m);
  all.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  const gone = [...(was?.deleted ?? [])];
  if (deleted && !gone.includes(id)) gone.push(id);
  writeJson(WEB_INDEX, gone.length ? { threads: all, deleted: gone } : { threads: all });
}

/** Where a stored entry is, or undefined when it would reach outside the inbox's web/ and done/. */
function storedPath(s: string): string | undefined {
  const rel = s.includes("/") ? s : `web/${s}`;
  const p = path.resolve(INBOX, rel);
  const ok = ["web", "done"].some((d) => path.dirname(p) === path.join(path.resolve(INBOX), d));
  return ok ? p : undefined;
}

export class WebSurface {
  constructor() {
    fs.mkdirSync(WEB_INBOX, { recursive: true });
    fs.mkdirSync(WEB_THREADS, { recursive: true });
    // Rebuilt from the conversations' own files once a start, so the index never drifts for long.
    // The deleted ids have no file to rebuild from, so they are carried over.
    const deleted = readIndexFile()?.deleted;
    writeJson(WEB_INDEX, deleted?.length ? { threads: listThreads(), deleted } : { threads: listThreads() });
  }

  /** The thread's summary changed. Synchronous from read to rename, so two changes never interleave. */
  private change(id: string, f: (m: WebMeta) => WebMeta): WebMeta | undefined {
    const m = readMeta(id);
    if (!m) return undefined;
    const next = f(m);
    put(id, next);
    return next;
  }

  /** The approvers' emails, for the panel to offer Delete; the runtime still decides. */
  writeApprovers(emails: string[], everyone = false): void {
    writeJson(WEB_APPROVERS, { everyone, emails: [...new Set(emails.map((e) => e.toLowerCase()))] });
  }

  /**
   * Archives each conversation nobody has said anything in for `days`, when nothing in it waits:
   * no turn running, no card, no save pending and nothing held. Held changes keep it open, because
   * they are someone's unsaved work.
   */
  async sweep(now = Date.now(), days = ARCHIVE_IDLE_DAYS): Promise<number> {
    let n = 0;
    for (const m of readIndex() ?? listThreads()) {
      if (m.archived || m.working || m.pending.length || m.archiveAfterSave) continue;
      if (now - Date.parse(m.lastAt) < days * 86_400_000) continue;
      const to = { channel: WEB, thread: m.id };
      const held = await this.holds(to);
      if (held) {
        if (!m.held) this.change(m.id, (x) => ({ ...x, held: true }));
        continue;
      }
      this.change(m.id, (x) => ({ ...x, held: false, archived: { at: new Date(now).toISOString(), by: "the team", auto: true } }));
      await this.note(to, copy.archivedIdle(days));
      n++;
    }
    return n;
  }

  /**
   * Deletes a conversation, archived or in use: what was said, the files in it and the record of who
   * has it. The caller has checked who may and that the team is not working in it, and removed any
   * held changes. The audit log keeps that it happened; nothing here touches it or the repository's history.
   */
  remove(id: string): boolean {
    const m = readMeta(id);
    if (!m) return false;
    const tokens = new Set<string>();
    for (const e of readEntries(id)) {
      const hrefs = e.kind === "file" ? [e.href] : e.kind === "doc" ? e.files.map((f) => f.href) : [];
      for (const h of hrefs) {
        const t = /^\/api\/team\/held\/([0-9a-f-]{36})$/.exec(h)?.[1];
        if (t) tokens.add(t);
      }
    }
    for (const t of tokens) fs.rmSync(path.join(OUTBOX, t), { recursive: true, force: true });
    for (const s of m.stored ?? []) {
      const p = storedPath(s);
      if (p) fs.rmSync(p, { force: true });
    }
    fs.rmSync(logPath(id), { force: true });
    fs.rmSync(metaPath(id), { force: true });
    put(id, null, true);
    this.lanes.delete(id);
    return true;
  }

  /** Files sent into the conversation, as paths under the inbox, so Delete removes them too. */
  keep(id: string, rel: string[]): void {
    if (rel.length) this.change(id, (x) => ({ ...x, stored: [...(x.stored ?? []), ...rel] }));
  }

  /** Appends an entry and moves the summary on. Text is already gated. */
  private append(id: string, body: WebEntryBody): WebEntry | undefined {
    const m = readMeta(id);
    if (!m) {
      console.error(`[web] no conversation ${id}; dropped a ${body.kind} entry`);
      return undefined;
    }
    const at = new Date().toISOString();
    const entry = { ...body, seq: m.seq + 1, at } as WebEntry;
    fs.appendFileSync(logPath(id), `${JSON.stringify(entry)}\n`);
    const agent = "agent" in body && body.agent ? body.agent : m.agent;
    put(id, { ...m, seq: entry.seq, lastAt: at, agent });
    return entry;
  }

  private gate(text: string): Promise<string> {
    return forReader(emoji(text));
  }

  /** The agent speaking in a conversation: the one at work on it, else the one that has it. */
  private speaker(to: ReplyTarget): string | undefined {
    return readMeta(to.thread)?.working ?? threadOwner(to)?.agent;
  }

  createThread(id: string, email: string, firstWords: string, files?: { name: string }[]): WebMeta {
    if (!THREAD_ID.test(id)) throw new Error(`not a conversation id: ${id}`);
    const existing = readMeta(id);
    if (existing) return existing;
    const at = new Date().toISOString();
    const meta: WebMeta = { id, title: titleOf(firstWords, files), startedBy: email, startedAt: at, lastAt: at, pending: [], seq: 0 };
    put(id, meta);
    return meta;
  }

  /** A person's message, as they wrote it. Never gated: it is their words, shown to them and their colleagues. */
  appendUser(id: string, email: string, text: string, files?: string[]): void {
    this.append(id, { kind: "user", by: email, text, files: files?.length ? files : undefined });
    // Any reply answers a question asked in the thread, as in Slack.
    answeredIn(id);
  }

  async reply(to: ReplyTarget, text: string): Promise<void> {
    const body = await this.gate(text.trim() || copy.nothingNew);
    this.append(to.thread, { kind: "agent", agent: this.speaker(to), text: body });
  }

  /** The runtime's own words in the conversation (an acknowledgement, a refusal), not an agent's. */
  async note(to: ReplyTarget, text: string): Promise<void> {
    if (!text.trim()) return;
    this.append(to.thread, { kind: "team", text: await this.gate(text) });
  }

  async ask(to: ReplyTarget, spec: AskSpec): Promise<void> {
    const { questions } = await gateSpec(spec, (t) => this.gate(t));
    if (!questions.length) return;
    const first = questions[0];
    this.append(to.thread, { kind: "ask", agent: this.speaker(to), text: first.question, options: first.options.map((o) => o.label), questions });
    const what = askSummary({ questions });
    addWaiting({ id: `q:${to.thread}`, kind: "question", what: what.length > 400 ? `${what.slice(0, 397)}...` : what, thread: to.thread, where: "panel" });
  }

  /** A document card: a link per format, and nothing downloads until the person taps one. */
  async offerDocument(to: ReplyTarget, offer: DocOffer): Promise<void> {
    const ref = offer.ref;
    let files: WebLink[];
    if ("doc" in ref) {
      files = offer.files.map((f) => ({ kind: f.kind, label: f.label, size: f.size, href: `/api/documents/${encodeURIComponent(ref.doc)}/${ref.v}/${f.kind}` }));
    } else {
      files = offer.files.map((f) => ({ kind: f.kind, label: f.label, size: f.size, href: `/api/team/held/${ref.held}` }));
    }
    const title = await this.gate(offer.title);
    const note = offer.note?.trim() ? await this.gate(offer.note) : undefined;
    // The library page is on this same panel, so its path is enough.
    const libraryUrl = "doc" in ref ? `/documents#${encodeURIComponent(ref.doc)}` : undefined;
    this.append(to.thread, { kind: "doc", agent: this.speaker(to), title, v: "doc" in ref ? ref.v : undefined, note, files, libraryUrl });
  }

  /** A file from the run: held in the outbox, because the run's worktree is removed when it ends. */
  async shareFile(to: ReplyTarget, f: SharedFile): Promise<void> {
    let src = f.path;
    let tmp: string | undefined;
    if (!src) {
      tmp = path.join(WEB_DIR, "tmp", `${process.pid}-${Date.now()}-${path.basename(f.name)}`);
      fs.mkdirSync(path.dirname(tmp), { recursive: true });
      fs.writeFileSync(tmp, f.content ?? "");
      src = tmp;
    }
    try {
      const token = holdFile(src, f.name);
      const comment = f.comment ? await this.gate(f.comment) : undefined;
      this.append(to.thread, { kind: "file", agent: this.speaker(to), name: path.basename(f.name), title: f.title, href: `/api/team/held/${token}`, size: sizeOf(src), comment });
    } finally {
      if (tmp) fs.rmSync(tmp, { force: true });
    }
  }

  async working(to: ReplyTarget, agent: string, busy: boolean): Promise<void> {
    // A turn that ends with a card still open stays paused on it; one with nothing waiting is over.
    this.change(to.thread, (m) => ({ ...m, working: busy ? agent : undefined, agent: busy ? agent : m.agent, ...(busy ? {} : { answeredAt: new Date().toISOString(), ...(m.pending.length ? {} : { paused: undefined }) }) }));
    if (!busy) await this.settle(to);
  }

  /** Whether the conversation holds unsaved changes: its branch, which is what a save or a drop removes. */
  private async holds(to: ReplyTarget): Promise<boolean> {
    const key = threadOwner(to)?.session?.key;
    return key ? (await resolveRef(REPO_ROOT, `refs/heads/${wipBranch(key)}`).catch(() => null)) !== null : false;
  }

  /**
   * After a turn, a drop or a decision: records whether changes are held, and finishes a Save and
   * archive. It archives once nothing is held or waiting, and gives up, saying so, when the save
   * is over and the changes are still held.
   */
  /** A Save and archive went to an approver: wait for the card's decision rather than the turn's end. */
  saveRequested(to: ReplyTarget): void {
    this.change(to.thread, (x) => (x.archiveAfterSave ? { ...x, archiveAfterSave: { ...x.archiveAfterSave, card: true } } : x));
  }

  /**
   * The next settle ends with nothing saved: a drop, or a card turned down or expired. Kept in memory,
   * since it only chooses the wording of the closing line that follows within the same process.
   */
  private unsaved = new Set<string>();

  /** What happened says nothing was saved, so the closing line says so too. */
  endedUnsaved(to: ReplyTarget): void {
    this.unsaved.add(to.thread);
  }

  async settle(to: ReplyTarget): Promise<void> {
    const held = await this.holds(to);
    const before = readMeta(to.thread);
    if (!before) return;
    // Nothing runs, waits or is held here: the drafts the conversation made end now, saved or not.
    const idle = !held && !before.working && !before.pending.length;
    if (idle) await settleFinished({ thread: threadKey(to) });
    const drafts = draftsIn(to);
    const m = this.change(to.thread, (x) => ({ ...x, held, drafts: drafts.length ? drafts : undefined }));
    if (!m) return;
    // The closing line, once, as the last open thing ends: a change held, a draft offered.
    if (idle && !drafts.length && (before.held || before.drafts?.length)) {
      const saved = !this.unsaved.has(to.thread);
      await this.note(to, copy.allDone(saved, saved ? [] : (before.drafts ?? [])));
    }
    // A turn-down that left the changes held ended nothing, so it does not word a later close.
    if (idle || held) this.unsaved.delete(to.thread);
    if (!m.archiveAfterSave || m.working || m.pending.length || (held && m.archiveAfterSave.card)) return;
    const by = m.archiveAfterSave.by;
    this.change(to.thread, (x) => ({ ...x, archiveAfterSave: undefined, ...(held ? {} : { archived: { at: new Date().toISOString(), by } }) }));
    await this.note(to, held ? copy.archiveNotSaved : copy.archived(by, false));
  }

  /**
   * Archive or reopen, from the panel. Nothing is archived while the team works in the
   * conversation or a decision on it waits in Slack. Held changes go the way the person chose:
   * saved first (archived when the save lands, which may wait for an approver), dropped, or kept.
   */
  async act(to: ReplyTarget, msg: WebInboxMessage, say: Say): Promise<void> {
    const by = msg.email.toLowerCase();
    const m = readMeta(to.thread);
    if (!m) return;
    if (msg.action === "unarchive") {
      if (!m.archived) return;
      this.change(to.thread, (x) => ({ ...x, archived: undefined }));
      await this.note(to, copy.reopened(by));
      return;
    }
    if (m.archived) return;
    if (m.working) return void (await this.note(to, copy.archiveBusy));
    if (m.pending.length) return void (await this.note(to, copy.archiveWaiting));
    const held = await this.holds(to);
    if (held && msg.choice === "save") {
      this.change(to.thread, (x) => ({ ...x, archiveAfterSave: { by } }));
      this.appendUser(to.thread, by, "save it");
      // The save is a turn like any other; the end of it, or the decision on its card, finishes the archive.
      const reply = await say("save it");
      if (reply) await this.note(to, reply);
      await this.note(to, copy.archiveAfterSave);
      return;
    }
    if (held && msg.choice === "drop") {
      this.appendUser(to.thread, by, "drop");
      const reply = await say("drop");
      if (reply) await this.note(to, reply);
      if (await this.holds(to)) return;
    }
    const keep = held && msg.choice !== "drop";
    this.change(to.thread, (x) => ({ ...x, held: keep, archived: { at: new Date().toISOString(), by } }));
    await this.note(to, copy.archived(by, keep));
  }

  /** A card went up for this conversation: a notice, with no link, since the approver decides in Slack. */
  async pending(to: ReplyTarget, card: string, what: string, choices: string[] = []): Promise<void> {
    const text = await this.gate(copy.pendingOnPanel(what));
    // The drafts this card offers are open until it is decided, so the list shows them meanwhile.
    const drafts = draftsIn(to);
    this.change(to.thread, (m) => ({
      ...m,
      ...(m.working ? { working: undefined, paused: m.working, answeredAt: new Date().toISOString() } : {}),
      drafts: drafts.length ? drafts : undefined,
      pending: [...m.pending.filter((p) => p.card !== card), { card, what: text, since: new Date().toISOString(), ...(choices.length ? { choices } : {}) }],
    }));
    this.append(to.thread, { kind: "pending", card, text });
  }

  /**
   * A reply or question is revising the card. It is withdrawn here until the new version is up: the
   * panel offers no buttons on it, and the conversation shows the agent at work, not a decision.
   */
  async revisingPending(to: ReplyTarget, card: string): Promise<void> {
    if (!readMeta(to.thread)?.pending.some((p) => p.card === card)) return;
    this.change(to.thread, (m) => ({ ...m, pending: m.pending.map((p) => (p.card === card ? { ...p, revising: true } : p)) }));
  }

  /**
   * The revision is done: the card is back, as its new version, below the agent's answer. Its line
   * says what Approve now does, and the panel's buttons sit on this line, not the earlier one.
   */
  async revisedPending(to: ReplyTarget, card: string, what: string): Promise<void> {
    if (!readMeta(to.thread)?.pending.some((p) => p.card === card)) return;
    const text = await this.gate(copy.pendingOnPanel(what));
    this.change(to.thread, (m) => ({ ...m, pending: m.pending.map((p) => (p.card === card ? { ...p, what: text, revising: undefined } : p)) }));
    this.append(to.thread, { kind: "pending", card, text });
  }

  /** Whether this card waits in this conversation: the one place a panel decision may come from. */
  waitsHere(thread: string, card: string): boolean {
    return !!readMeta(thread)?.pending.some((p) => p.card === card);
  }

  /** The card was decided or expired. The run's own reply says what happens next. */
  async decided(to: ReplyTarget, card: string, value: string, o: { by?: string; reason?: string; held?: boolean; hours?: number } = {}): Promise<void> {
    const was = readMeta(to.thread)?.pending.some((p) => p.card === card);
    // The card is decided: from here the approved save's turn, or this, finishes a Save and archive.
    const m = this.change(to.thread, (x) => {
      const rest = x.pending.filter((p) => p.card !== card);
      // The last card decided: the turn that waited on it carries on, so the agent is at work again.
      const resumed = !rest.length && x.paused ? { working: x.paused, paused: undefined } : {};
      return {
      ...x,
      ...resumed,
      pending: rest,
      ...(x.archiveAfterSave ? { archiveAfterSave: { by: x.archiveAfterSave.by } } : {}),
      };
    });
    if (was) this.append(to.thread, { kind: "decision", card, text: await this.gate(copy.decidedOnPanel(value, o.by ?? "an approver", o)) });
    if (value !== "approve" && value !== "trust") this.endedUnsaved(to);
    // Approve runs the save, whose end archives; anything else ends a Save and archive here.
    if (m?.archiveAfterSave && value !== "approve" && value !== "trust") await this.settle(to);
  }

  /**
   * At startup: nothing from the last process is at work, and a card it raised can no longer be
   * answered, so each conversation that waited on one is told to ask again.
   */
  async afterRestart(): Promise<number> {
    let n = 0;
    for (const m of listThreads()) {
      if (m.working || m.paused) this.change(m.id, (x) => ({ ...x, working: undefined, paused: undefined }));
      await this.settle({ channel: WEB, thread: m.id });
      if (!m.pending.length) continue;
      this.change(m.id, (x) => ({ ...x, pending: [] }));
      await this.note({ channel: WEB, thread: m.id }, copy.pendingLostOnRestart);
      n++;
    }
    return n;
  }

  /**
   * Takes every message waiting in the inbox, oldest first, and hands each to `handle`. A message
   * is claimed by rename before it is read, so a second scan never takes it twice; one that cannot
   * be read is set aside as .bad rather than retried forever.
   */
  async scan(handle: (t: WebTurn) => Promise<void>, opts: { wait?: boolean } = {}): Promise<number> {
    const started: Promise<void>[] = [];
    let names: string[];
    try {
      names = fs.readdirSync(WEB_INBOX).filter((f) => f.endsWith(".json")).sort();
    } catch {
      return 0;
    }
    let n = 0;
    for (const name of names) {
      const src = path.join(WEB_INBOX, name);
      const claimed = `${src}.taking`;
      try {
        fs.renameSync(src, claimed);
      } catch {
        continue;
      }
      let msg: WebInboxMessage;
      try {
        msg = JSON.parse(fs.readFileSync(claimed, "utf8")) as WebInboxMessage;
        if (!MSG_ID.test(msg.id) || !THREAD_ID.test(msg.thread) || typeof msg.text !== "string" || typeof msg.email !== "string" || !msg.email.includes("@")) throw new Error("malformed");
        if (msg.action !== undefined && !["archive", "unarchive", "delete"].includes(msg.action)) throw new Error("malformed");
        if (msg.choice !== undefined && !["save", "drop", "keep"].includes(msg.choice)) throw new Error("malformed");
        // A Start or Delete on a suggestion, from a panel older than their retirement: never words for the team.
        if ("suggestion" in msg) throw new Error("malformed: suggestions are retired");
        if (msg.setting !== undefined && (msg.action !== undefined || !["claude-code", "strands"].includes(msg.setting?.harness) || (msg.setting.model !== undefined && (typeof msg.setting.model !== "string" || !/^[\w.:/-]{1,120}$/.test(msg.setting.model))))) throw new Error("malformed");
        if (msg.budget !== undefined && (msg.action !== undefined || msg.setting !== undefined || !validBudget(msg.budget))) throw new Error("malformed");
        if (msg.decide !== undefined && (msg.action !== undefined || msg.setting !== undefined || msg.budget !== undefined || !validDecide(msg.decide))) throw new Error("malformed");
      } catch (e) {
        console.error(`[web] inbox ${name}: ${(e as Error).message}`);
        fs.renameSync(claimed, `${src}.bad`);
        continue;
      }
      fs.rmSync(claimed, { force: true });
      // A setting, a budget change and a decision have no conversation: they go straight to the handler, outside any lane.
      if (msg.setting || msg.budget || msg.decide) {
        n++;
        started.push(Promise.resolve(handle({ to: { channel: WEB, thread: msg.thread }, msg, files: [] })).catch((e) => console.error(`[web] message ${msg.id}: ${(e as Error).message}`)));
        continue;
      }
      const files = msg.action ? [] : this.takeFiles(msg);
      if (msg.new && !msg.action) this.createThread(msg.thread, msg.email.toLowerCase(), msg.text, files);
      if (!readMeta(msg.thread)) {
        console.error(`[web] inbox ${name}: no conversation ${msg.thread}`);
        for (const f of files) fs.rmSync(f.path, { force: true });
        continue;
      }
      if (!msg.action) {
        // A reply reopens an archived conversation: it is in use again.
        if (readMeta(msg.thread)?.archived) this.change(msg.thread, (x) => ({ ...x, archived: undefined }));
        this.keep(msg.thread, files.map((f) => `web/${path.basename(f.path)}`));
        this.appendUser(msg.thread, msg.email.toLowerCase(), msg.text, files.map((f) => f.name));
      }
      n++;
      const turn: WebTurn = { to: { channel: WEB, thread: msg.thread }, msg, files };
      // In order within a conversation, side by side across them: one person's message never waits
      // on another's routing, the same as two Slack threads.
      const prev = this.lanes.get(msg.thread) ?? Promise.resolve();
      const next = prev.then(() => handle(turn)).catch((e) => console.error(`[web] message ${msg.id}: ${(e as Error).message}`));
      this.lanes.set(msg.thread, next);
      void next.then(() => {
        if (this.lanes.get(msg.thread) === next) this.lanes.delete(msg.thread);
      });
      started.push(next);
    }
    if (opts.wait !== false) await Promise.all(started);
    return n;
  }

  /** Each conversation's last message handed on, so the next one in it waits its turn. */
  private lanes = new Map<string, Promise<void>>();

  /** A message's attachments, moved to where the runtime keeps files people send. Only names the panel wrote beside it. */
  private takeFiles(msg: WebInboxMessage): { name: string; path: string }[] {
    const out: { name: string; path: string }[] = [];
    const dir = path.join(INBOX, "web");
    for (const f of (msg.files ?? []).slice(0, 3)) {
      const stored = path.basename(String(f.stored ?? ""));
      if (!stored.startsWith(`${msg.id}-`)) continue;
      const from = path.join(WEB_INBOX, stored);
      if (!fs.existsSync(from) || sizeOf(from) > RETURN_LIMIT) {
        fs.rmSync(from, { force: true });
        continue;
      }
      fs.mkdirSync(dir, { recursive: true });
      const to = path.join(dir, storedName(String(f.name || "file"), msg.id));
      fs.renameSync(from, to);
      out.push({ name: path.basename(String(f.name || "file")), path: to });
    }
    return out;
  }

  /** Watches the inbox: an event as soon as the panel writes, and a timer in case the event is missed. */
  watch(handle: (t: WebTurn) => Promise<void>): () => void {
    let busy = false;
    let again = false;
    const run = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        do {
          again = false;
          await this.scan(handle, { wait: false });
        } while (again);
      } catch (e) {
        console.error(`[web] inbox: ${(e as Error).message}`);
      } finally {
        busy = false;
      }
    };
    let watcher: fs.FSWatcher | undefined;
    try {
      watcher = fs.watch(WEB_INBOX, () => void run());
    } catch {
      /* the timer will do */
    }
    const timer = setInterval(() => void run(), 2000);
    timer.unref();
    void run();
    const sweep = () => void this.sweep().then((n) => n && console.log(`[web] archived ${n} idle conversation(s)`)).catch((e) => console.error(`[web] sweep: ${(e as Error).message}`));
    const hourly = setInterval(sweep, 3_600_000);
    hourly.unref();
    sweep();
    return () => {
      watcher?.close();
      clearInterval(timer);
      clearInterval(hourly);
    };
  }
}
