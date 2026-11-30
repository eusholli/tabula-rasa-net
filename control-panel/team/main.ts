import fs from "node:fs";
import path from "node:path";
import { available, paidProvider } from "./auth.ts";
import { DATA_DIR, REPO_ROOT, ROSTER_PATH, SLUG, settings } from "./config.ts";
import { audit } from "./audit.ts";
import { forgetThread, threadOwner } from "./delivery.ts";
import { ensureApprovedBranch, git, reconcile, syncFrom } from "./git.ts";
import { isApprover } from "./identity.ts";
import { emailOf } from "./people.ts";
import { definitionDrift, loadCards, loadRoster } from "./roster.ts";
import { copy } from "./copy.ts";
import { handOverHandler, inboundHandler } from "./inbound.ts";
import { scanInbox, type InboxItem } from "./returns.ts";
import { draftsIn, publishStanding, threadKey } from "./documents.ts";
import { reconcileDrafts, settleFinished } from "./drafts.ts";
import { pruneOutbox } from "./outbox.ts";
import { readerContext, setDisplayNames } from "./reader-context.ts";
import { modelClassifier } from "./routing.ts";
import { askIdle, holdTurn, keyOf, releaseTurn, wipBranch } from "./thread-session.ts";
import { dropOldUvCache, missingCredentials } from "./sandbox.ts";
import { SlackApprover } from "./slack.ts";
import { Surfaces } from "./surfaces.ts";
import { newThreadId, readIndex, readMeta, THREAD_ID, WebSurface, type WebTurn } from "./web.ts";
import { isWeb, WEB, type ReplyTarget } from "./approver.ts";
import { clearOwnLocks, interruptStale, liveRunIds } from "./state.ts";
import { clearLiveWaits, clearRunning, dropWaiting } from "./status.ts";
import { Team } from "./team.ts";
import type { Task } from "./runner.ts";
import { approverEmails, approvesEmail } from "./approvers.ts";
import { applyChange, catalogue, readSetting, writeHarnessStatus } from "./harness-setting.ts";
import { STRANDS_SKILLS } from "./tiers.ts";
import { paidRoute, writeSpend } from "./credit.ts";

/**
 * The long-running team process. launchd keeps it alive on the Mac
 * (install-launchd.sh); systemd does the same on the VPS.
 */

async function main(): Promise<void> {
  const s = settings();
  const roster = loadRoster();
  // Bring the base branch in now, as every run does first, so the cards, the router and the drift line
  // below read what the next run will see rather than what the last one saw. A clash waits for that run.
  await ensureApprovedBranch(REPO_ROOT, roster.approvedBranch, roster.baseBranch);
  const caughtUp = await syncFrom(REPO_ROOT, roster.approvedBranch, roster.baseBranch).catch((e: Error) => ({ ok: false as const, reason: "error", detail: e.message }));
  if (caughtUp && !caughtUp.ok) console.error(`[team] could not bring ${roster.baseBranch} into ${roster.approvedBranch} (${caughtUp.reason}); the next run will say so`);
  // A card offers only the skills a run can load, which are the approved branch's.
  const cards = loadCards(undefined, roster.approvedBranch);
  // Every word to the user names agents as they see them (reader-context.ts).
  setDisplayNames(roster.display);
  if (!fs.existsSync(ROSTER_PATH)) throw new Error(`No roster at ${ROSTER_PATH}. Run npm run slack-setup in control-panel/team/, or copy roster.example.yaml there.`);
  if (!s.SLACK_BOT_TOKEN || !s.SLACK_APP_TOKEN) throw new Error("SLACK_BOT_TOKEN and SLACK_APP_TOKEN must be set in .env.");
  const creds = available();
  if (!creds.subscription && !creds.api) throw new Error("Set CLAUDE_CODE_OAUTH_TOKEN (preferred), OPENROUTER_API_KEY or ANTHROPIC_API_KEY in .env.");

  // A previous process's runs cannot be resumed: they died with it.
  clearOwnLocks();
  // Nothing from before the restart is running or open now; held conversations are still held.
  clearRunning();
  clearLiveWaits();
  const stopped = interruptStale();
  const removed = await reconcile(REPO_ROOT, path.join(DATA_DIR, "worktrees"), liveRunIds());
  if (removed.length) console.log(`[team] cleaned up after dead runs: ${removed.join(", ")}`);

  // The message handler is built before the Team it hands work to.
  const ref = {} as { team: Team; slack?: SlackApprover; surfaces?: Surfaces; stopWebInbox?: () => void };
  const web = new WebSurface();
  /**
   * The backstop: library drafts whose work ended without saying so (a process that died, a Slack
   * thread nobody closed) end here, and each panel conversation that listed one is brought up to date.
   */
  const sweepDrafts = async (): Promise<void> => {
    const ended = await reconcileDrafts();
    if (!ended.length) return;
    console.log(`[team] settled ${ended.length} draft(s) whose work had ended: ${ended.map((x) => `${x.title} v${x.v} ${x.status}`).join(", ")}`);
    for (const m of readIndex() ?? []) if (m.drafts?.length) await web.settle({ channel: WEB, thread: m.id });
  };
  // Drafts whose work died with the last process end now, as their runs' own ends would have ended them.
  await sweepDrafts();
  const shutdown = async () => {
    ref.stopWebInbox?.();
    ref.team?.stop();
    await ref.slack?.stop().catch(() => {});
    process.exit(0);
  };
  const classify = modelClassifier(creds.subscription ? "subscription" : "api");
  const inbound = { roster, cards, classify, team: { status: () => ref.team.status(), runCommand: (...a: Parameters<Team["runCommand"]>) => ref.team.runCommand(...a), enqueue: (t: Task) => ref.team.enqueue(t) }, slack: () => ref.slack, shutdown,
    // A reply queued behind a busy turn is answered when it is taken: a note on the panel, a reply in Slack.
    say: async (to: ReplyTarget, text: string) => (isWeb(to) ? web.note(to, text) : ref.slack?.reply(to, text)) };
  const onMessage = inboundHandler(inbound);

  // An upload from the panel's document library opens a conversation on the panel's Team page,
  // then goes the way a file sent there would.
  const fromLibrary = async (item: InboxItem, sidecar: string): Promise<void> => {
    const email = item.email?.toLowerCase() ?? "panel";
    const id = item.thread && THREAD_ID.test(item.thread) && !readMeta(item.thread) ? item.thread : newThreadId();
    web.createThread(id, email, item.note ?? "", [{ name: item.name }]);
    // The upload and its sidecar, in done/ now, go when the conversation is deleted.
    web.keep(id, [`done/${path.basename(item.file)}`, `done/${path.basename(sidecar)}`]);
    web.appendUser(id, email, item.note ?? "", [item.name]);
    const to = { channel: WEB, thread: id };
    await web.note(to, copy.fromLibrary(item.name, item.note));
    const reply = await onMessage({
      channelName: WEB,
      text: item.note ?? "",
      user: email,
      ts: id,
      files: [{ name: item.name, path: item.file }],
      docHint: item.doc ? { id: item.doc, v: item.v } : undefined,
      from: item.email ? { surface: "web", email } : undefined,
    });
    if (reply) await web.note(to, reply);
  };

  /**
   * Delete, from the panel: an archived conversation, by the person who started it or an approver.
   * Its held changes go with it (the branch), then what was said and its files. The audit log and
   * the commits it already landed stay.
   */
  const deleteFromPanel = async (to: { channel: string; thread: string }, email: string): Promise<void> => {
    const m = readMeta(to.thread);
    if (!m) return;
    if (m.working) return void (await web.note(to, copy.deleteBusy));
    if (m.startedBy.toLowerCase() !== email && !isApprover({ surface: "web", email }, roster.approvers, emailOf)) return void (await web.note(to, copy.deleteNotAllowed));
    // The session's key, or the thread's own when the record is gone, so a held branch is never orphaned.
    const key = threadOwner(to)?.session?.key ?? keyOf(to.thread);
    if (!holdTurn(key)) return void (await web.note(to, copy.deleteBusy));
    try {
      const tree = path.join(DATA_DIR, "worktrees", key);
      if (fs.existsSync(tree)) await git(REPO_ROOT, ["worktree", "remove", "--force", tree]).catch(() => "");
      await git(REPO_ROOT, ["branch", "-D", wipBranch(key)]).catch(() => "");
      // Still there: refuse, rather than say the changes went when they did not.
      const left = await git(REPO_ROOT, ["rev-parse", "--verify", "--quiet", `refs/heads/${wipBranch(key)}`]).catch(() => "");
      if (left.trim()) return void (await web.note(to, copy.deleteBusy));
    } finally {
      releaseTurn(key);
    }
    // A card still waiting here, such as a save someone asked an approver for, is withdrawn as an
    // expiry would end it. That runs first, so what its fallback records about the thread is cleared below.
    for (const p of m.pending) await ref.slack?.withdraw(p.card, copy.cardWithdrawn(email)).catch(() => {});
    dropWaiting(`unsaved:${key}`);
    dropWaiting(`q:${to.thread}`);
    // Its drafts go with it, as the Delete dialog warned, unless what they show is already saved.
    const gone = (await settleFinished({ thread: threadKey(to) })).filter((x) => x.status === "rejected").map((x) => x.title);
    const left = draftsIn(to);
    forgetThread(to);
    if (!web.remove(to.thread)) return;
    const drafts = gone.length ? `, with its draft(s) ${gone.join(", ")} taken out of the library` : "";
    audit({ event: "deleted", by: email, agent: m.agent, surface: "web", what: `panel conversation ${to.thread}, "${m.title}", ${m.archived ? "archived" : "in use"}, started by ${m.startedBy}${m.held ? ", with unsaved changes" : ""}${m.pending.length ? `, with ${m.pending.length} decision(s) waiting` : ""}${drafts}${left.length ? `; still open elsewhere: ${left.join(", ")}` : ""}` });
    await ref.slack?.log(`:wastebasket: ${email} deleted the panel conversation "${m.title}", started by ${m.startedBy}${m.held ? ", and the changes it held" : ""}${gone.length ? `, and its drafts: ${gone.join(", ")}` : ""}`).catch(() => {});
  };

  /** The Admin page's harness switch. Approvers only; the result goes to the status file the page reads. */
  const changeHarness = async (want: { harness: string; model?: string }, email: string, id: string): Promise<void> => {
    await catalogue();
    const before = readSetting();
    const result = applyChange(want, email, (e) => approvesEmail(roster.approvers, e), undefined, id);
    harnessStatus();
    writeSpend();
    if (result !== "ok") {
      console.log(`[team] harness change by ${email} refused: ${result}`);
      return;
    }
    const now = readSetting();
    audit({ event: "setting", by: email, surface: "web", what: `agent harness ${before.harness} (${before.model}) to ${now.harness} (${now.model})` });
    await ref.slack?.log(`:gear: ${email} set the agent harness to ${now.harness === "strands" ? `Strands on ${now.model}, for ${[...STRANDS_SKILLS].join(", ")}` : "Claude Code"}`).catch(() => {});
  };

  // A message on the panel's Team page: the same steps as one in #hq, answered on the panel.
  const fromPanel = async ({ to, msg, files }: WebTurn): Promise<void> => {
    const email = msg.email.toLowerCase();
    if (msg.setting) return changeHarness(msg.setting, email, msg.id);
    if (msg.budget) {
      const r = await ref.team.budgetFromPanel(msg.budget, email);
      if (r !== "ok") console.log(`[team] budget change by ${email} refused: ${r}`);
      return;
    }
    // An approver's Approve or Reject inside the conversation: the login is checked again here, and
    // the card must be one that waits in this conversation. The first decision, here or in Slack, wins.
    if (msg.decide) {
      const d = msg.decide;
      const r = !ref.team.approves(email)
        ? "not-approver"
        : !web.waitsHere(msg.thread, d.card)
          ? "not-here"
          : ((await ref.slack?.decideFromPanel(msg.thread, d.card, d.choice, email, d.reason)) ?? "gone");
      if (r !== "ok") console.log(`[team] panel decision by ${email} on ${d.card} refused: ${r}`);
      return;
    }
    if (msg.action === "delete") return deleteFromPanel(to, email);
    // Archive and reopen: the panel's buttons, not words for the team. Save and Drop go in as the person's own words.
    if (msg.action) {
      await web.act(to, msg, (text) => onMessage({ channelName: WEB, text, user: email, ts: msg.id, threadTs: msg.thread, from: { surface: "web", email } }));
      if (msg.choice === "drop") {
        web.endedUnsaved(to);
        await web.settle(to);
      }
      return;
    }
    const reply = await onMessage({
      channelName: WEB,
      text: msg.text,
      user: email,
      ts: msg.new ? msg.thread : msg.id,
      threadTs: msg.new ? undefined : msg.thread,
      files: files.length ? files : undefined,
      from: { surface: "web", email },
    });
    if (reply) await web.note(to, reply);
    // A typed "drop" runs no turn, so nothing else records that the conversation's work ended.
    if (reply === copy.dropped) {
      web.endedUnsaved(to);
      await web.settle(to);
    }
  };
  const inbox = setInterval(() => {
    if (ref.slack) void scanInbox(fromLibrary).catch((e) => console.error(`[team] inbox: ${(e as Error).message}`));
  }, 15_000);
  inbox.unref();

  // Once an hour: a conversation holding unsaved changes for IDLE_DAYS gets one "save or drop" message.
  // The same hour, the backstop for any draft whose work ended without saying so.
  const idle = setInterval(() => {
    if (ref.surfaces) void askIdle(ref.surfaces).catch((e) => console.error(`[team] idle check: ${(e as Error).message}`));
    void sweepDrafts().catch((e) => console.error(`[team] drafts: ${(e as Error).message}`));
  }, 3_600_000);
  idle.unref();

  // The marketing plan sits in the document library for the scorecard to link to; a review
  // that changes it lands a new version within the hour (and at startup, below).
  const standing = async () => {
    const out = await publishStanding(await readerContext());
    if (out.length) console.log(`[team] library: published ${out.join(", ")}`);
  };
  const standingTimer = setInterval(() => {
    void standing().catch((e) => console.error(`[team] library: ${(e as Error).message}`));
    // Files held for a document card's Download button go after a month.
    const pruned = pruneOutbox();
    if (pruned) console.log(`[team] outbox: removed ${pruned} held file(s)`);
  }, 3_600_000);
  standingTimer.unref();

  const slack = new SlackApprover({ bot: s.SLACK_BOT_TOKEN, app: s.SLACK_APP_TOKEN }, roster.channels, roster.approvers, onMessage, roster.cardExpiryHours, { publish: roster.publish, publishWebsite: roster.publishWebsite });
  const surfaces = new Surfaces(slack, web);
  const team = new Team(roster, cards, surfaces);
  // A run that hands the user's request on goes through the same steps as the user naming the agent.
  team.handOver = handOverHandler(inbound);
  ref.team = team;
  ref.slack = slack;
  ref.surfaces = surfaces;
  await slack.start();
  team.start();
  // Who the panel offers Delete to; resolved emails, so after slack.start. The runtime still decides.
  // What the Admin page shows of the harness switch: the setting, whether it is in force, the catalogue.
  const harnessStatus = () => {
    try {
      writeHarnessStatus({ route: paidRoute(), benchDir: path.join(REPO_ROOT, "research", SLUG, "work", "eval", "bench") });
    } catch (e) {
      console.error(`[team] harness status: ${(e as Error).message}`);
    }
  };
  void catalogue().then(harnessStatus);
  setInterval(() => void catalogue().then(harnessStatus), 300_000).unref();
  const approvers = () => web.writeApprovers(approverEmails(roster.approvers), roster.approvers.length === 0);
  approvers();
  setInterval(approvers, 3_600_000).unref();
  // Spend by person for the Admin page; the day rolls over on its own, so it is rewritten on a timer too.
  team.writeSpend();
  setInterval(() => {
    void team
      .catchUpDay()
      .catch((e) => console.error(`[team] budget day: ${(e as Error).message}`))
      .finally(() => team.writeSpend());
  }, 300_000).unref();
  const asked = await web.afterRestart();
  if (asked) console.log(`[team] panel: ${asked} conversation(s) told a decision they waited on is gone`);
  ref.stopWebInbox = web.watch(fromPanel);
  // After the catch-up above, only what is not on the base branch is left: a branch checked out, or an edit not committed.
  const drift = definitionDrift(roster.approvedBranch);
  if (drift.length) {
    const named = `${drift.slice(0, 5).join(", ")}${drift.length > 5 ? ", …" : ""}`;
    await slack.log(`:information_source: ${drift.length} skill or agent file(s) here are not on \`${roster.baseBranch}\` (${named}). Runs start from \`${roster.baseBranch}\`, so the team cannot use those changes until they are committed there.`).catch(() => {});
  }
  void standing().catch((e) => console.error(`[team] library: ${(e as Error).message}`));

  dropOldUvCache();
  const on = roster.enabled.filter((a) => cards.has(a));
  console.log(`[team] up: ${on.length} agents (${on.join(", ")}), approved branch ${roster.approvedBranch}, credentials ${JSON.stringify(creds)}, paid route ${paidProvider()}`);
  const gone = missingCredentials(s);
  const keys = gone.length ? ` Keys not set here, so the skills that read them report no signal: ${gone.join(", ")}.` : "";
  const lands = roster.publish === "main" ? "Approved work is pushed to `main` on GitHub." : `Approved work lands on \`${roster.approvedBranch}\`.`;
  const lost = stopped.length
    ? ` Stopped by the last restart, before they landed: ${stopped.join(", ")}. Ask in #hq for any you still want.`
    : "";
  await slack.log(`:robot_face: Team runtime started: ${on.join(", ") || "no agents enabled"}. ${lands}${keys}${lost}`);

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error(`[team] ${(err as Error).message}`);
  process.exit(1);
});
