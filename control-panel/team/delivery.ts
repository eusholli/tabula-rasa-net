import fs from "node:fs";
import path from "node:path";
import type { Approver, DocOffer, ReplyTarget, SharedFile } from "./approver.ts";
import { copy, dn } from "./copy.ts";
import { DATA_DIR } from "./config.ts";
import type { Session } from "./thread-session.ts";
import type { Actor } from "./identity.ts";

/**
 * Where a run's words go: the one place that decides it, so no way of starting
 * a run can be silent.
 *
 *   a person asked in a thread       -> that thread
 *   another agent's request          -> the thread the chain started in, labelled
 *   a schedule, a queue row          -> a new post in #hq (or the entry's post_to
 *                                       channel), headed by the agent and the job
 *
 * #team-log is the record and is written separately; this is the conversation.
 * A post this opens in #hq belongs to its agent, so a reply under it goes back
 * to that agent without naming it.
 */

export interface Deliverable {
  agent: string;
  id: string;
  /** The job's name: a schedule id or a queue row. Defaults to the id. */
  label?: string;
  task: string;
  replyTo?: ReplyTarget;
  postTo?: string;
  request?: { id: string; from: string };
}

export type Destination =
  | { kind: "thread"; to: ReplyTarget; heading?: string }
  | { kind: "post"; channel: string; heading: string };

export function destinationFor(t: Deliverable): Destination {
  const asked = t.request ? `*${dn(t.agent)}*, at *${dn(t.request.from)}*'s suggestion` : undefined;
  if (t.replyTo) return { kind: "thread", to: t.replyTo, heading: asked };
  return { kind: "post", channel: t.postTo ?? "hq", heading: asked ?? `*${dn(t.agent)}*${t.label ? ` · ${t.label}` : ""}` };
}

/**
 * One run's side of the conversation. The first thing said opens the post when
 * the destination is a new one, so a run that fails before it starts still
 * says so, and a run that says nothing opens nothing.
 */
export class Conversation {
  private opened: ReplyTarget | undefined;
  private headed = false;

  constructor(
    private approver: Approver,
    private dest: Destination,
    private owner: { agent: string; task: string },
  ) {
    if (dest.kind === "thread") this.opened = dest.to;
  }

  /** The thread the run's words are in, once there is one. */
  get thread(): ReplyTarget | undefined {
    return this.opened;
  }

  /** The thread, opening the post with a status line if nothing has been said yet. */
  async target(): Promise<ReplyTarget | undefined> {
    if (!this.opened) await this.say(copy.working);
    return this.opened;
  }

  async say(text: string): Promise<void> {
    try {
      if (this.dest.kind === "post" && !this.opened) {
        this.opened = await this.approver.post(this.dest.channel, `${this.dest.heading}\n\n${text}`);
        this.headed = true;
        if (this.opened) {
          registerThread(this.opened, this.owner);
          noteSaid(this.opened, this.owner.agent, text);
        }
        return;
      }
      if (!this.opened) return;
      const lead = this.dest.heading && !this.headed ? `${this.dest.heading}\n\n` : "";
      this.headed = true;
      await this.approver.reply(this.opened, `${lead}${text}`);
      noteSaid(this.opened, this.owner.agent, text);
    } catch (e) {
      console.error(`[team] reply failed: ${(e as Error).message}`);
    }
  }

  async share(file: SharedFile): Promise<void> {
    const to = await this.target();
    if (to) await this.approver.shareFile(to, file);
  }

  /** A card offering a document in the thread; the user taps the format they want. */
  async offer(offer: DocOffer): Promise<void> {
    const to = await this.target();
    if (to) await this.approver.offerDocument(to, offer);
  }
}

// ---- who owns a thread -------------------------------------------------------------

/** A thread in #hq and the agent that has it, so a reply there needs no name. */
export interface ThreadOwner {
  agent: string;
  /** What the thread is about, given to the agent with a follow-up. */
  task: string;
  /** The latest of what was said in the thread, so a follow-up can refer to an earlier answer. */
  said?: string;
  /** The thread's conversation with its agent (thread-session.ts), once a turn has run. */
  session?: Session;
  /**
   * The user approved the usage-limit card in this thread, so its later runs continue at extra
   * cost without asking again, inside the caps. registerThread drops it when the thread changes hands.
   */
  extraSpend?: { approvedAt: string };
  /** Who started the thread, for the record and the panel's list. Not who may save: that is each turn's author. */
  startedBy?: Actor;
}

const MAX_SAID = 6000;

const MAX_THREADS = 500;
const threads = new Map<string, ThreadOwner>();
let loaded = false;

function threadsFile(): string {
  return path.join(DATA_DIR, "threads.json");
}

/** Kept on disk, so a restart does not lose who has which thread. */
function load(): void {
  if (loaded) return;
  loaded = true;
  try {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(threadsFile(), "utf8")) as Record<string, ThreadOwner>)) threads.set(k, v);
  } catch {
    /* none yet */
  }
}

function key(to: ReplyTarget): string {
  return `${to.channel}:${to.thread}`;
}

/** The thread is deleted: forget who has it, and its session. */
export function forgetThread(to: ReplyTarget): void {
  load();
  if (threads.delete(key(to))) save();
}

export function registerThread(to: ReplyTarget, owner: ThreadOwner): void {
  if (!to.thread) return;
  load();
  const startedBy = owner.startedBy ?? threads.get(key(to))?.startedBy;
  threads.delete(key(to));
  // Named field by field on purpose: what the old owner held (a spend approval) does not carry over. Who started it does.
  threads.set(key(to), { agent: owner.agent, task: owner.task.slice(0, 1500), said: owner.said, session: owner.session, startedBy });
  while (threads.size > MAX_THREADS) threads.delete(threads.keys().next().value!);
  save();
}

/** Adds to what was said in a thread the runtime knows; a thread it does not know is left alone. */
export function noteSaid(to: ReplyTarget, who: string, text: string): void {
  load();
  const owner = threads.get(key(to));
  if (!owner || !text.trim() || /^_Working on it\._$/.test(text.trim())) return;
  owner.said = `${owner.said ?? ""}\n\n${who}: ${text.trim()}`.slice(-MAX_SAID);
  save();
}

function save(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(threadsFile(), JSON.stringify(Object.fromEntries(threads), null, 1));
  } catch (e) {
    console.error(`[team] could not save thread owners: ${(e as Error).message}`);
  }
}

export function threadOwner(to: ReplyTarget): ThreadOwner | undefined {
  load();
  return threads.get(key(to));
}

/** Changes a thread's owner record, creating it for `agent` when the thread is new to the runtime. */
export function updateThread(to: ReplyTarget, agent: string, fn: (o: ThreadOwner) => ThreadOwner): void {
  if (!to.thread) return;
  load();
  const k = key(to);
  const prior = threads.get(k) ?? { agent, task: "" };
  threads.delete(k);
  threads.set(k, fn(prior));
  while (threads.size > MAX_THREADS) threads.delete(threads.keys().next().value!);
  save();
}

export function allThreads(): { to: ReplyTarget; owner: ThreadOwner }[] {
  load();
  return [...threads.entries()].map(([k, owner]) => {
    const i = k.lastIndexOf(":");
    return { to: { channel: k.slice(0, i), thread: k.slice(i + 1) }, owner };
  });
}
