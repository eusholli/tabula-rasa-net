import { REPO_ROOT } from "./config.ts";
import { git } from "./git.ts";
import { activeAgent, retiredByChannel, type AgentCard, type Roster } from "./roster.ts";
import { copy, dn } from "./copy.ts";
import { threadKey } from "./documents.ts";
import { settleFinished } from "./drafts.ts";
import { noteSaid, registerThread, threadOwner, updateThread } from "./delivery.ts";
import { attachedText, inspectReturned, returnTask, type Returned } from "./returns.ts";
import { namedAgent, routeHq, routeTo, skillDescription, type Candidate, type Classify } from "./routing.ts";
import { APPROVE, DROP, holdTurn, isTurning, keyOf, releaseTurn, whenTurnFree, wipBranch, type Mode, type ThreadTurn } from "./thread-session.ts";
import type { InboundMessage, SlackApprover } from "./slack.ts";
import { liveRunIds } from "./state.ts";
import { jobTitle, type Team } from "./team.ts";
import { isWeb, type ReplyTarget } from "./approver.ts";
import type { Task } from "./runner.ts";
import { isApprover, label, logWho, type Actor } from "./identity.ts";
import { emailOf } from "./people.ts";
import { approvesSlack } from "./approvers.ts";

/**
 * Every message the user sends the team, from Slack or from the panel's library, and what
 * becomes of it: a command, a reply in a live conversation, a returned document handed to
 * the agent that owns it, or a new ask routed to an agent. What it returns is posted in the
 * thread. Kept apart from main.ts so a test can drive it with a stand-in team.
 */

export interface InboundDeps {
  roster: Roster;
  cards: Map<string, AgentCard>;
  classify: Classify;
  team: Pick<Team, "status" | "runCommand" | "enqueue">;
  /**
   * Slack, once it is up: the ops log, and the diff card that waits on a conversation's work, which a
   * reply there revises and an approver's "save it" approves.
   */
  slack: () => (Pick<SlackApprover, "log"> & Partial<Pick<SlackApprover, "waitsOnDiff" | "reviseFromThread" | "approveFromThread">>) | undefined;
  /** Posts what a queued reply's late turn says, where the message was written; without it a busy thread turns replies away. */
  say?: (to: ReplyTarget, text: string) => Promise<void>;
  shutdown: () => Promise<void>;
}

/** What the router reads about one agent: its card, its skills, and what it owns. */
function candidateOf(d: InboundDeps, a: string): Candidate {
  const card = d.cards.get(a)!;
  return {
    name: a,
    description: card.description,
    display: dn(a),
    skills: card.availableSkills.map((k) => ({ name: k, description: skillDescription(k, undefined, d.roster.approvedBranch) })),
    owns: card.owns,
  };
}

/**
 * The thread becomes `agent`'s, and a new session starts there on the user's words. Every way a
 * thread gets a new owner comes through here: the router's pick, the user naming an agent, a
 * returned document reaching its owner, and a run's hand_off. registerThread replaces the record,
 * so what the old owner held for the thread (its session, a spend approval) does not carry over.
 */
function takeThread(here: { channel: string; thread: string }, agent: string, mode: Mode, words: string, task: string, said?: string, startedBy?: Actor): ThreadTurn {
  registerThread(here, { agent, task, said, startedBy });
  return { key: keyOf(here.thread), mode, userTurn: true, words };
}

/**
 * A run handed the user's request to the agent that owns it (the hand_off tool). The thread and
 * the request go to that agent exactly as if the user had started the message with its name: the
 * thread changes owner (which drops what the old owner held for it, such as a spend approval), the
 * router picks the receiver's skill and mode, and a new session starts on the thread. The user's
 * message is still the request, so nothing asks again. A received hand-off cannot be handed on.
 */
export function handOverHandler(d: InboundDeps): (from: Task, to: string, why: string) => Promise<string | null> {
  return async (from, to, why) => {
    const here = from.replyTo;
    if (!here?.thread) return "the request has no thread";
    const agent = activeAgent(to, d.cards, d.roster.enabled);
    if (!d.roster.enabled.includes(agent) || !d.cards.has(agent)) return `${agent} is not enabled`;
    const words = from.turn?.words ?? "";
    const prior = threadOwner(here);
    const route = await routeTo(words, [candidateOf(d, agent)], d.classify);
    const turn = takeThread({ channel: here.channel, thread: here.thread }, agent, route.mode, words, words || prior?.task || from.task.slice(0, 1500), prior?.said, prior?.startedBy);
    return d.team.enqueue({
      id: `${from.id}-to-${agent}`,
      agent,
      class: from.class,
      skill: route.skill,
      replyTo: here,
      task: [
        `The user asked ${dn(from.agent)} this in Slack, and ${dn(from.agent)} handed it and the thread to you, because ${why}: "${words}"`,
        prior?.said ? `What was said in the thread before this message, oldest first:\n${prior.said}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      turn,
      handedFrom: from.agent,
      // The same person's request, now with another agent.
      requester: from.requester,
    });
  };
}

/** A command that works only in #hq: restart, or run a scheduled job now. */
export function slackOnly(text: string, roster: Pick<Roster, "schedule">): boolean {
  const t = text.trim();
  if (/^restart$/i.test(t)) return true;
  const run = t.match(/^run\s+(?:the\s+)?(.+?)[.!]?$/i);
  if (!run) return false;
  const want = run[1].toLowerCase().trim();
  return (roster.schedule ?? []).some((e) => e.id === want || jobTitle(e).toLowerCase() === want) || /^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(want);
}

/**
 * Replies that arrived while their thread's turn ran, by conversation key. They are taken together as
 * one message once the turn is free, so nothing the user wrote is dropped or answered out of order.
 */
const queuedReplies = new Map<string, InboundMessage[]>();

/** Several queued replies as the one message the next turn reads: the first author's, the newest file. */
export function mergeReplies(all: InboundMessage[]): InboundMessage {
  if (all.length === 1) return all[0];
  const first = all[0];
  const last = all[all.length - 1];
  return { ...first, ts: last.ts, text: all.map((x) => x.text.trim()).filter(Boolean).join("\n\n"), files: [...all].reverse().find((x) => x.files?.length)?.files };
}

function queueReply(key: string, here: ReplyTarget, m: InboundMessage, handle: (m: InboundMessage) => Promise<string | null>, say: NonNullable<InboundDeps["say"]>): void {
  const waiting = queuedReplies.get(key);
  if (waiting) return void waiting.push(m);
  queuedReplies.set(key, [m]);
  whenTurnFree(key, () => {
    const all = queuedReplies.get(key) ?? [];
    queuedReplies.delete(key);
    if (!all.length) return;
    void handle(mergeReplies(all))
      .then((r) => (r ? say(here, r) : undefined))
      .catch((e) => console.error(`[team] a queued reply in ${key} failed: ${(e as Error).message}`));
  });
}

export function inboundHandler(d: InboundDeps): (m: InboundMessage) => Promise<string | null> {
  const handle = async (m: InboundMessage): Promise<string | null> => {
    const text = m.text.trim();
    /** Who wrote this message: the person a save from this turn is checked against, and recorded by. */
    const who: Actor = m.from ?? { surface: "slack", slackId: m.user };
    // A message carrying a file is never a command: its words go with the file.
    const commands = !m.files?.length;
    if (commands && /^status\b/i.test(text)) return d.team.status();
    // The panel takes one command. The rest change how the team runs, and stay in Slack's #hq.
    const web = isWeb({ channel: m.channelName, thread: "" });
    if (commands && web && slackOnly(text, d.roster)) return copy.slackOnlyCommand;
    // The server defers an engine update while runs are live (deploy/sync-company.sh).
    // `restart` applies it now: the process exits and systemd starts the new code.
    if (commands && m.channelName === "hq" && /^restart$/i.test(text)) {
      if (!approvesSlack(d.roster.approvers, m.user)) return copy.restartNotAllowed;
      const live = liveRunIds();
      if (live.size) await d.slack()?.log(`:arrows_counterclockwise: restart by <@${m.user}>; open runs stop with it: ${[...live].join(", ")}`);
      setTimeout(() => void d.shutdown(), 2000);
      return copy.restarting(live.size);
    }
    if (commands && m.channelName === "hq") {
      const said = await d.team.runCommand(text, m.user, { channel: m.channelName, thread: m.threadTs ?? m.ts });
      if (said) return said;
    }
    // `b:` saves without a card, so only an approver's counts; anyone else's runs with a card, as any task does.
    const b = /^b:\s*/i.test(text) && isApprover(who, d.roster.approvers, emailOf);
    let body = text.replace(/^b:\s*/i, "");
    const thread = m.threadTs ?? m.ts;
    const here = { channel: m.channelName, thread };
    // #hq and a direct message to the team are the places the user writes without naming anyone.
    // The panel's Team page is the same: one conversation per thread, routed like #hq.
    const open = m.channelName === "hq" || m.channelName.startsWith("dm-") || web;
    const enabled = d.roster.enabled.filter((a) => d.cards.has(a));
    const candidate = (a: string): Candidate => candidateOf(d, a);
    const owner = m.threadTs ? threadOwner(here) : undefined;
    // A thread or channel that belonged to a parked agent goes to the one doing its work now.
    const prior = owner ? { ...owner, agent: activeAgent(owner.agent, d.cards, d.roster.enabled) } : undefined;

    // The conversation's change waits on its card. A reply is the next step of the same work, not a
    // new ask to turn away: it goes to the agent that made the change, which revises it, and the card
    // then holds the latest. An approver's "save it" is the card's Approve (AGENTS.md: a request is
    // the approval). A file still goes the ordinary way, once the turn is free.
    const slack = d.slack();
    if (prior && m.threadTs && !m.files?.length && !m.notOnCard && slack?.waitsOnDiff?.(here)) {
      if (APPROVE.test(body.trim()) && slack.approveFromThread) {
        if (!isApprover(who, d.roster.approvers, emailOf)) return copy.onlyApproverSaves;
        noteSaid(here, label(who), body);
        const user = who.surface === "web" ? who.email : who.surface === "slack" ? who.slackId : m.user;
        const got = await slack.approveFromThread(here, user);
        if (got === "ok") return copy.approvedInThread;
        if (got === "revising") return copy.waitForRevision(prior.agent);
      } else if (slack.reviseFromThread) {
        noteSaid(here, label(who), body);
        const key = prior.session?.key ?? keyOf(thread);
        // Called on the object: the approver's methods read its own state, so a detached call throws.
        void slack
          .reviseFromThread(here, body, who)
          .then((ok) => {
            // Decided between the check and the call: the reply waits for the turn to end, as any other.
            if (!ok && d.say) queueReply(key, here, { ...m, text: body }, handle, d.say);
          })
          .catch(async (e) => {
            // Never only a log line: the person is told, and their words still reach the agent.
            console.error(`[team] a reply on the card in ${thread} failed: ${(e as Error).message}`);
            if (!d.say) return;
            await d.say(here, copy.reviseFailed).catch(() => {});
            queueReply(key, here, { ...m, text: body, notOnCard: true }, handle, d.say);
          });
        return copy.revisingOnCard(prior.agent);
      }
    }

    // "drop" discards what a conversation holds unsaved. It is the user's word, so nothing asks again.
    if (prior?.session && DROP.test(body.trim())) {
      const sess = prior.session;
      if (!sess.wip) return copy.nothingToDrop;
      if (!holdTurn(sess.key)) return copy.stillWorking;
      try {
        await git(REPO_ROOT, ["branch", "-D", wipBranch(sess.key)]).catch(() => "");
        updateThread(here, prior.agent, (o) => ({
          ...o,
          session: { ...sess, wip: false, idleAsked: false, asks: undefined, lastAt: new Date().toISOString(), lastOutcome: "The user dropped the changes held in this conversation; they are gone, and nothing was saved." },
        }));
      } finally {
        releaseTurn(sess.key);
      }
      // The drafts the conversation made go with its changes, unless what they show is already saved.
      const gone = (await settleFinished({ thread: threadKey(here) })).filter((x) => x.status === "rejected").map((x) => x.title);
      await d.slack()?.log(`:wastebasket: ${logWho(who)} dropped the unsaved changes of *${prior.agent}* conversation ${sess.key}${gone.length ? `, and its drafts: ${gone.join(", ")}` : ""}`);
      return copy.dropped;
    }

    // A file the user attached: a document of ours sent back edited, or something new for the agent to read.
    const file = m.files?.[0];
    let returned: Returned | undefined;
    let fileNote = m.files && m.files.length > 1 ? ` ${copy.oneFileAtATime}` : "";
    if (file) {
      returned = await inspectReturned(file.path, file.name, { thread: m.threadTs ? here : undefined, hint: m.docHint });
      if (returned.kind === "unreadable") {
        if (returned.why === "converter") await d.slack()?.log(`:warning: A Word file came back (${file.name}) and pandoc is not installed on this machine; run deploy/bootstrap-server.sh.`);
        if (!body.trim()) return copy.fileUnreadable(file.name, returned.why);
        fileNote = ` ${copy.fileUnreadable(file.name, returned.why)}`;
        returned = undefined;
      }
    }
    const matched = returned?.kind === "matched" ? returned : undefined;
    const attached = returned?.kind === "unmatched" ? `\n\n${attachedText(returned)}` : "";
    // A returned document goes to the agent that owns it, wherever it was dropped.
    const docAgent = matched ? activeAgent(matched.entry.agent, d.cards, d.roster.enabled) : undefined;
    const docOwner = docAgent && enabled.includes(docAgent) && d.cards.has(docAgent) ? docAgent : undefined;
    if (docOwner && prior && prior.agent !== docOwner && prior.session?.wip) return copy.heldByOther(prior.agent);
    // What the router reads when the user wrote nothing with the file.
    const routeText = body.trim() || (returned?.kind === "unmatched" ? `The user attached a file, "${returned.name}". It begins:\n${returned.text.slice(0, 1500)}` : body);

    let agent: string | undefined;
    let note = "";
    let task: string;
    let skill: string | undefined;
    let turn: ThreadTurn;
    // A thread stays with its agent, so a follow-up needs no name: a thread a person started, a post a
    // scheduled run opened (delivery.ts), and a thread in an agent's own channel. Naming another agent
    // in #hq hands the thread to it.
    const renamed = prior && open ? namedAgent(body, enabled, Object.fromEntries(enabled.map((a) => [a, dn(a)]))) : null;
    if (prior && (!renamed || renamed.agent === prior.agent) && d.cards.has(prior.agent) && (!docOwner || docOwner === prior.agent)) {
      agent = prior.agent;
      if (renamed) body = renamed.body;
      const sess = prior.session;
      // A reply to a finished task is a conversation about it: changes from here on save on the user's word.
      const mode: Mode = sess ? (sess.mode === "task" ? "co-create" : sess.mode) : "co-create";
      turn = { key: sess?.key ?? keyOf(thread), resume: sess?.id, mode, userTurn: true, words: body };
      skill = sess?.skill;
      const since = sess?.lastOutcome ? `\n(Since your last turn: ${sess.lastOutcome})` : "";
      task = matched
        ? `${returnTask(matched, body)}${since}`
        : sess?.id
        ? `The user replied in the thread: "${body}"${since}${attached}`
        : [
            `The user asked you directly: "${body}"`,
            `This follows earlier work in the same thread, which began: "${prior.task.slice(0, 1500)}"`,
            prior.said ? `What was said in the thread before this message, oldest first:\n${prior.said}` : "",
            attached,
          ]
            .filter(Boolean)
            .join("\n");
      note = matched ? copy.returnedOnIt(agent, matched.entry.title, matched.sent.v) : copy.followUp(agent);
    } else {
      // A live card wins a channel over a parked one that kept its name, and company keeps the retired
      // strategist's #strategist; a parked card alone in its channel still hands on to its successor.
      const inChannel = [...d.cards.values()].filter((c) => c.channel === m.channelName);
      const byChannel = (inChannel.find((c) => !c.parked) ?? inChannel[0])?.name ?? retiredByChannel(m.channelName);
      const own = docOwner ?? (open || !byChannel ? undefined : activeAgent(byChannel, d.cards, d.roster.enabled));
      if (!open && !own) return null;
      const asked = matched ? `The user sent back an edited copy of "${matched.entry.title}". ${body}` : routeText;
      const route = own ? await routeTo(asked, [candidate(own)], d.classify) : await routeHq(routeText, enabled.map(candidate), d.classify);
      agent = own ?? route.agent;
      if (!matched) body = route.body;
      skill = route.skill;
      // Merging the user's own edits is a conversation: it holds the changes until they say save.
      const mode: Mode = matched ? "co-create" : route.mode;
      turn = takeThread(here, agent, mode, body, matched ? `the edited copy of "${matched.entry.title}" the user sent back` : body || routeText.slice(0, 300), prior?.said, prior?.startedBy ?? who);
      task = matched ? returnTask(matched, body) : `The user asked you directly: "${body}"${attached}`;
      note = matched
        ? copy.returnedOnIt(agent, matched.entry.title, matched.sent.v)
        : open && !own
          ? `${copy.onIt(agent, route.how === "model" ? route.why : undefined)} ${copy.renameTip(dn("company"))}`
          : copy.onIt(agent);
    }
    // One turn at a time. A reply while the last one runs waits for it and is taken next, never dropped.
    if (isTurning(turn.key)) {
      if (!d.say) return copy.stillWorking;
      queueReply(turn.key, here, m, handle, d.say);
      return copy.queuedReply;
    }
    noteSaid(here, label(who), file ? `${body}${body ? " " : ""}(sent the file "${file.name}")` : body);
    const err = d.team.enqueue({
      id: `adhoc-${m.ts.replace(".", "")}`,
      agent,
      class: b ? "B" : "C",
      skill,
      replyTo: here,
      task,
      turn,
      requester: who,
    });
    if (err) return err;
    return `${turn.mode === "task" && !b ? `${note} ${copy.askBeforeSaving}` : note}${fileNote}`;
  };
  return handle;
}
