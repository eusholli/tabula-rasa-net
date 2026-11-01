import fs from "node:fs";
import path from "node:path";
import { available } from "./auth.ts";
import { DATA_DIR, REPO_ROOT, ROSTER_PATH, settings } from "./config.ts";
import { reconcile } from "./git.ts";
import { loadCards, loadRoster } from "./roster.ts";
import { SlackApprover, type InboundMessage } from "./slack.ts";
import { clearOwnLocks, liveRunIds } from "./state.ts";
import { Team } from "./team.ts";

/**
 * The long-running team process. launchd keeps it alive on the Mac
 * (install-launchd.sh); systemd does the same on the VPS.
 */

async function main(): Promise<void> {
  const s = settings();
  const roster = loadRoster();
  const cards = loadCards();
  if (!fs.existsSync(ROSTER_PATH)) throw new Error(`No roster at ${ROSTER_PATH}. Copy control-panel/team/roster.example.yaml there.`);
  if (!s.SLACK_BOT_TOKEN || !s.SLACK_APP_TOKEN) throw new Error("SLACK_BOT_TOKEN and SLACK_APP_TOKEN must be set in .env.");
  const creds = available();
  if (!creds.subscription && !creds.api) throw new Error("Set CLAUDE_CODE_OAUTH_TOKEN (preferred) or ANTHROPIC_API_KEY in .env.");

  // A previous process's runs cannot be resumed: they died with it.
  clearOwnLocks();
  const removed = await reconcile(REPO_ROOT, path.join(DATA_DIR, "worktrees"), liveRunIds());
  if (removed.length) console.log(`[team] cleaned up after dead runs: ${removed.join(", ")}`);

  // The message handler is built before the Team it hands work to.
  const ref = {} as { team: Team };
  const onMessage = async (m: InboundMessage): Promise<string | null> => {
    const text = m.text.trim();
    if (/^status\b/i.test(text)) return ref.team.status();
    if (m.channelName === "hq") {
      const trust = (await ref.team.trustCommand(text, m.user)) ?? (await ref.team.runCommand(text, m.user));
      if (trust) return trust;
    }
    const agent = m.channelName === "hq" ? "head-of-marketing" : [...cards.values()].find((c) => c.channel === m.channelName)?.name;
    if (!agent) return null;
    const b = /^b:\s*/i.test(text);
    const body = text.replace(/^b:\s*/i, "");
    const err = ref.team.enqueue({
      id: `adhoc-${m.ts.replace(".", "")}`,
      agent,
      class: b ? "B" : "C",
      replyTo: { channel: m.channelName, thread: m.ts },
      task: m.channelName === "hq"
        ? `The user, who is the CEO, posted this in #hq: "${body}". If it is a goal, write a cmo Plan-mode proposal for it with queue rows, and do not change the approved plan. If it is a question, answer it from the artifacts.`
        : `The user asked you directly: "${body}"`,
    });
    return err ?? `Queued for *${agent}* as Class ${b ? "B" : "C"}. The answer comes back in this thread${b ? "" : ", and anything that changes files waits on a card"}.`;
  };

  const slack = new SlackApprover({ bot: s.SLACK_BOT_TOKEN, app: s.SLACK_APP_TOKEN }, roster.channels, roster.approvers, onMessage, roster.cardExpiryHours);
  const team = new Team(roster, cards, slack);
  ref.team = team;
  await slack.start();
  team.start();

  const on = roster.enabled.filter((a) => cards.has(a));
  console.log(`[team] up: ${on.length} agents (${on.join(", ")}), approved branch ${roster.approvedBranch}, credentials ${JSON.stringify(creds)}`);
  await slack.log(`:robot_face: Team runtime started: ${on.join(", ") || "no agents enabled"}. Approved work lands on \`${roster.approvedBranch}\`.`);

  const shutdown = async () => {
    team.stop();
    await slack.stop().catch(() => {});
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((err) => {
  console.error(`[team] ${(err as Error).message}`);
  process.exit(1);
});
