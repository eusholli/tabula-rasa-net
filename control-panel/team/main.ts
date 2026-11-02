import fs from "node:fs";
import path from "node:path";
import { available } from "./auth.ts";
import { DATA_DIR, REPO_ROOT, ROSTER_PATH, settings } from "./config.ts";
import { reconcile } from "./git.ts";
import { loadCards, loadRoster } from "./roster.ts";
import { noteSaid, registerThread, threadOwner } from "./delivery.ts";
import { modelClassifier, routeHq } from "./routing.ts";
import { missingCredentials } from "./sandbox.ts";
import { SlackApprover, type InboundMessage } from "./slack.ts";
import { clearOwnLocks, interruptStale, liveRunIds } from "./state.ts";
import { Team } from "./team.ts";

/**
 * The long-running team process. launchd keeps it alive on the Mac
 * (install-launchd.sh); systemd does the same on the VPS.
 */

async function main(): Promise<void> {
  const s = settings();
  const roster = loadRoster();
  const cards = loadCards();
  if (!fs.existsSync(ROSTER_PATH)) throw new Error(`No roster at ${ROSTER_PATH}. Run npm run slack-setup in control-panel/team/, or copy roster.example.yaml there.`);
  if (!s.SLACK_BOT_TOKEN || !s.SLACK_APP_TOKEN) throw new Error("SLACK_BOT_TOKEN and SLACK_APP_TOKEN must be set in .env.");
  const creds = available();
  if (!creds.subscription && !creds.api) throw new Error("Set CLAUDE_CODE_OAUTH_TOKEN (preferred) or ANTHROPIC_API_KEY in .env.");

  // A previous process's runs cannot be resumed: they died with it.
  clearOwnLocks();
  const stopped = interruptStale();
  const removed = await reconcile(REPO_ROOT, path.join(DATA_DIR, "worktrees"), liveRunIds());
  if (removed.length) console.log(`[team] cleaned up after dead runs: ${removed.join(", ")}`);

  // The message handler is built before the Team it hands work to.
  const ref = {} as { team: Team; slack?: SlackApprover };
  const shutdown = async () => {
    ref.team?.stop();
    await ref.slack?.stop().catch(() => {});
    process.exit(0);
  };
  const classify = modelClassifier(creds.subscription ? "subscription" : "api");
  const onMessage = async (m: InboundMessage): Promise<string | null> => {
    const text = m.text.trim();
    if (/^status\b/i.test(text)) return ref.team.status();
    // The server defers an engine update while runs are live (deploy/sync-company.sh).
    // `restart` applies it now: the process exits and systemd starts the new code.
    if (m.channelName === "hq" && /^restart$/i.test(text)) {
      if (roster.approvers.length && !roster.approvers.includes(m.user)) return "Only an approver can restart the team.";
      const live = liveRunIds();
      setTimeout(() => void shutdown(), 2000);
      return `Restarting now.${live.size ? ` ${live.size} open run(s) stop with it and land nothing: ${[...live].join(", ")}. Ask again for any you still want.` : ""}`;
    }
    if (m.channelName === "hq") {
      const trust = (await ref.team.trustCommand(text, m.user)) ?? (await ref.team.runCommand(text, m.user, { channel: m.channelName, thread: m.threadTs ?? m.ts }));
      if (trust) return trust;
    }
    const b = /^b:\s*/i.test(text);
    let body = text.replace(/^b:\s*/i, "");
    const thread = m.threadTs ?? m.ts;
    let agent: string | undefined;
    let note = "";
    let earlier = "";
    let said = "";
    if (m.channelName === "hq") {
      // A thread stays with its agent, so a follow-up needs no name. That covers a
      // thread a person started and a post a scheduled run opened (delivery.ts).
      const prior = m.threadTs ? threadOwner({ channel: "hq", thread: m.threadTs }) : undefined;
      const candidates = roster.enabled.filter((a) => cards.has(a)).map((a) => ({ name: a, description: cards.get(a)!.description }));
      const route = await routeHq(body, candidates, classify);
      if (prior && route.how !== "named") {
        agent = prior.agent;
        earlier = prior.task;
        said = prior.said ?? "";
        note = `Follow-up for *${agent}*, which has this thread.`;
      } else {
        agent = route.agent;
        body = route.body;
        note = route.how === "named" ? `Sent to *${agent}*, as you named it.` : `Sent to *${agent}*: ${route.why}.`;
        note += " To send a message to someone else, start it with their name, for example `strategist: ...`.";
      }
      if (!prior || route.how === "named") registerThread({ channel: "hq", thread }, { agent, task: body, said: prior?.said });
      noteSaid({ channel: "hq", thread }, "the user", body);
    } else {
      agent = [...cards.values()].find((c) => c.channel === m.channelName)?.name;
    }
    if (!agent) return null;
    const task =
      agent === "head-of-marketing" && m.channelName === "hq"
        ? `The user, who is the CEO, posted this in #hq: "${body}". If it is a goal, write a cmo Plan-mode proposal for it with queue rows, and do not change the approved plan. If it is a question, answer it from the artifacts.`
        : `The user asked you directly: "${body}"`;
    const err = ref.team.enqueue({
      id: `adhoc-${m.ts.replace(".", "")}`,
      agent,
      class: b ? "B" : "C",
      replyTo: { channel: m.channelName, thread },
      task: earlier
        ? `${task}\nThis follows earlier work in the same thread, which began: "${earlier.slice(0, 1500)}"${said ? `\nWhat was said in the thread before this message, oldest first:\n${said}` : ""}`
        : task,
    });
    const queued = `Queued as Class ${b ? "B" : "C"}. The answer comes back in this thread${b ? "" : ", and anything that changes files waits on a card"}.`;
    return err ?? (note ? `${note}\n${queued}` : `Queued for *${agent}*. ${queued}`);
  };

  const slack = new SlackApprover({ bot: s.SLACK_BOT_TOKEN, app: s.SLACK_APP_TOKEN }, roster.channels, roster.approvers, onMessage, roster.cardExpiryHours, { publish: roster.publish, publishWebsite: roster.publishWebsite });
  const team = new Team(roster, cards, slack);
  ref.team = team;
  ref.slack = slack;
  await slack.start();
  team.start();

  const on = roster.enabled.filter((a) => cards.has(a));
  console.log(`[team] up: ${on.length} agents (${on.join(", ")}), approved branch ${roster.approvedBranch}, credentials ${JSON.stringify(creds)}`);
  const gone = missingCredentials(s);
  const keys = gone.length ? ` Keys not set here, so the skills that read them report no signal: ${gone.join(", ")}.` : "";
  const lands = roster.publish === "main" ? "Approved work is pushed to `main` on GitHub." : `Approved work lands on \`${roster.approvedBranch}\`.`;
  const lost = stopped.length
    ? ` Stopped by the last restart, before they landed: ${stopped.join(", ")}. A queue row among them runs again; ask in #hq for any other you still want.`
    : "";
  await slack.log(`:robot_face: Team runtime started: ${on.join(", ") || "no agents enabled"}. ${lands}${keys}${lost}`);

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error(`[team] ${(err as Error).message}`);
  process.exit(1);
});
