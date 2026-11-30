import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AGENTS_DIR, ROSTER_PATH, settings } from "./config.ts";
import { loadCards, loadRoster, RETIRED } from "./roster.ts";
import { isEmailEntry } from "./approvers.ts";

/**
 * Setup step 5, done against Slack instead of by hand: npm run slack-setup.
 *
 * It creates every channel the roster needs (hq, approvals, team-log and the
 * channel of each enabled agent), joins the bot to any that already exist,
 * writes their ids into research/<slug>/team/roster.yaml (copied from the
 * example first if absent), and fills slack.approvers when it is empty.
 *
 * Idempotent: a second run finds the channels, changes nothing that is right,
 * and reports what it left alone. The roster is edited as text, line by line,
 * so its comments survive. Needs SLACK_BOT_TOKEN with channels:manage and
 * channels:join (slack-manifest.yaml). Holds no state of its own.
 *
 *   npm run slack-setup                  # create, join, write the roster
 *   npm run slack-setup -- --dry-run     # say what it would do, change nothing
 *   npm run slack-setup -- --approver you@example.com   # set the approver explicitly (email, or a U... id)
 */

const EXAMPLE = path.join(path.dirname(new URL(import.meta.url).pathname), "roster.example.yaml");
const FIXED = ["hq", "approvals", "team-log"];

interface Channel { id: string; name: string; is_member: boolean; is_general?: boolean; is_archived?: boolean; creator?: string }

// Slack's Web API answers untyped JSON whose shape differs by method; callers read the fields their method returns.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function slack(token: string, method: string, args: Record<string, string> = {}): Promise<Record<string, any>> {
  const res = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(args),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (await res.json()) as Record<string, any>;
  if (!data.ok) {
    const hint = data.error === "missing_scope" ? ` (needs ${data.needed}; add it under OAuth & Permissions and reinstall the app)` : "";
    throw new Error(`${method}: ${data.error}${hint}`);
  }
  return data;
}

async function listChannels(token: string): Promise<Channel[]> {
  const out: Channel[] = [];
  let cursor = "";
  do {
    const page = await slack(token, "conversations.list", { types: "public_channel", limit: "200", ...(cursor ? { cursor } : {}) });
    out.push(...(page.channels as Channel[]));
    cursor = page.response_metadata?.next_cursor ?? "";
  } while (cursor);
  return out;
}

/** Channel names the roster needs: the three fixed ones, then each enabled agent's. */
function neededChannels(enabled: string[]): string[] {
  const cards = loadCards(AGENTS_DIR);
  const names = [...FIXED];
  for (const agent of enabled) {
    const card = cards.get(agent);
    // A retired id left in an old roster's `enabled` needs no channel of its own: its successor's serves.
    if (!card && RETIRED[agent]) continue;
    if (!card) throw new Error(`roster enables ${agent}, which has no card in .cline/agents/`);
    if (!names.includes(card.channel)) names.push(card.channel);
  }
  return names;
}

/**
 * Write the ids into slack.channels and, when empty, slack.approvers. Text edits
 * only: an existing key's value is replaced, a missing key is added after the
 * last one in the block.
 */
export function editRoster(text: string, ids: Record<string, string>, approver?: string): string {
  const lines = text.split("\n");
  const slackAt = lines.findIndex((l) => /^slack:\s*$/.test(l));
  if (slackAt < 0) throw new Error("roster has no top-level slack: block");
  let channelsAt = -1;
  for (let i = slackAt + 1; i < lines.length && !/^\S/.test(lines[i]); i++) {
    if (/^  channels:\s*$/.test(lines[i])) channelsAt = i;
    if (approver && /^  approvers:\s*\[\s*\]\s*$/.test(lines[i])) lines[i] = `  approvers: [${approver}]`;
  }
  if (channelsAt < 0) throw new Error("roster has no slack.channels block");
  const seen = new Set<string>();
  let last = channelsAt;
  for (let i = channelsAt + 1; i < lines.length; i++) {
    const m = lines[i].match(/^    ([a-z0-9_-]+):\s*(\S*)(.*)$/);
    if (m) {
      seen.add(m[1]);
      if (ids[m[1]]) lines[i] = `    ${m[1]}: ${ids[m[1]]}${m[3]}`;
      last = i;
    } else if (/^    #/.test(lines[i]) || lines[i].trim() === "") continue;
    else break;
  }
  const added = Object.keys(ids).filter((k) => !seen.has(k)).map((k) => `    ${k}: ${ids[k]}`);
  lines.splice(last + 1, 0, ...added);
  return lines.join("\n");
}

/** A member's profile email, or undefined when Slack will not say. */
async function emailFor(token: string, id: string): Promise<string | undefined> {
  try {
    const u = await slack(token, "users.info", { user: id });
    return (u.user?.profile?.email as string | undefined)?.toLowerCase();
  } catch {
    return undefined;
  }
}

/** The member with this email, or undefined. */
async function idFor(token: string, email: string): Promise<string | undefined> {
  try {
    const u = await slack(token, "users.lookupByEmail", { email });
    return u.user?.id as string | undefined;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const dry = argv.includes("--dry-run");
  const approverArg = argv[argv.indexOf("--approver") + 1];
  const explicitApprover = argv.includes("--approver") ? approverArg : undefined;
  if (explicitApprover !== undefined && !/^[UW][A-Z0-9]+$/.test(explicitApprover) && !isEmailEntry(explicitApprover)) throw new Error("--approver takes an email, or a Slack member id U...");

  const token = settings().SLACK_BOT_TOKEN;
  if (!token) throw new Error("SLACK_BOT_TOKEN is not set in .env (setup step 2).");
  const who = await slack(token, "auth.test");
  console.log(`Workspace ${who.team} (${who.url}), bot @${who.user}`);

  const fresh = !fs.existsSync(ROSTER_PATH);
  const text = fresh ? fs.readFileSync(EXAMPLE, "utf8") : fs.readFileSync(ROSTER_PATH, "utf8");
  if (fresh) console.log(`No roster yet: starting from roster.example.yaml`);
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "roster-")), "roster.yaml");
  fs.writeFileSync(tmp, text);
  const roster = (() => { try { return loadRoster(tmp); } finally { fs.rmSync(path.dirname(tmp), { recursive: true }) } })();

  const existing = await listChannels(token);
  const byName = new Map(existing.filter((c) => !c.is_archived).map((c) => [c.name, c]));
  const ids: Record<string, string> = {};
  for (const name of neededChannels(roster.enabled)) {
    const found = byName.get(name);
    if (!found) {
      if (existing.some((c) => c.name === name && c.is_archived)) throw new Error(`#${name} exists but is archived. Unarchive it in Slack, or rename it, and run again.`);
      if (dry) { console.log(`  #${name}: would create`); ids[name] = "C_NEW"; continue; }
      const made = await slack(token, "conversations.create", { name });
      ids[name] = made.channel.id;
      console.log(`  #${name}: created ${ids[name]}`);
    } else if (!found.is_member) {
      if (!dry) await slack(token, "conversations.join", { channel: found.id });
      ids[name] = found.id;
      console.log(`  #${name}: ${dry ? "would join" : "joined"} ${found.id}`);
    } else {
      ids[name] = found.id;
      console.log(`  #${name}: already in it, ${found.id}`);
    }
  }

  // The approver. A fresh workspace's general channel was created by its owner,
  // who is the person running this setup; --approver overrides that guess.
  // Written to the roster as an email, the easier entry to administer (approvers.ts); a member id
  // is kept only when Slack gives no email for it.
  let approver: string | undefined;
  if (roster.approvers.length) console.log(`Approvers already set: ${roster.approvers.join(", ")}. Left as they are.`);
  else {
    const found = explicitApprover ?? existing.find((c) => c.is_general)?.creator;
    approver = found && !isEmailEntry(found) ? ((await emailFor(token, found)) ?? found) : found?.toLowerCase();
    if (approver) console.log(`Approver: ${approver}${explicitApprover ? "" : ", the workspace's creator. If it is not you, run again with --approver <your email>"}`);
    else console.log("Approver: none found. Run again with --approver <your email>, or anyone in the workspace can decide a card.");
  }

  // A channel the bot created has only the bot in it. Bring the approvers in, by member id.
  const people: string[] = [];
  for (const entry of approver ? [approver] : roster.approvers) {
    if (!isEmailEntry(entry)) people.push(entry);
    else {
      const id = await idFor(token, entry);
      if (id) people.push(id);
      else console.log(`Approver ${entry}: Slack has no member with that email, so they are not invited and approve nothing in Slack until it is fixed.`);
    }
  }
  if (!dry) {
    for (const [name, id] of Object.entries(ids)) {
      for (const user of people) {
        try {
          await slack(token, "conversations.invite", { channel: id, users: user });
          console.log(`  #${name}: invited ${user}`);
        } catch (e) {
          if (!String(e).includes("already_in_channel")) console.log(`  #${name}: could not invite ${user}: ${e instanceof Error ? e.message : e}`);
        }
      }
    }
  }

  const next = editRoster(text, ids, approver);
  if (dry) { console.log(`\nDry run: ${ROSTER_PATH} not written.`); return; }
  fs.mkdirSync(path.dirname(ROSTER_PATH), { recursive: true });
  fs.writeFileSync(ROSTER_PATH, next);

  // Read it back with the runtime's own loader, so what was written is what runs.
  const check = loadRoster(ROSTER_PATH);
  const missing = neededChannels(check.enabled).filter((n) => !/^C[A-Z0-9]+$/.test(check.channels[n] ?? ""));
  if (missing.length) throw new Error(`roster written but these channels have no id: ${missing.join(", ")}`);
  // Who each approver is by email. The panel matches its login to these, so an approver's Caddy
  // login must be this address for their saves on the Team page to count as theirs.
  for (const id of check.approvers.filter((e) => !isEmailEntry(e))) {
    try {
      const u = await slack(token, "users.info", { user: id });
      const email = u.user?.profile?.email as string | undefined;
      console.log(email ? `Approver ${id}: ${email}. Their panel login must be this address.` : `Approver ${id}: Slack gave no email, so their panel saves raise a card.`);
    } catch (e) {
      console.log(`Approver ${id}: email unknown (${e instanceof Error ? e.message : e}). Add users:read and users:read.email to the app and reinstall it, or every request is recorded by member id.`);
    }
  }
  console.log(`\nWrote ${path.relative(process.cwd(), ROSTER_PATH) || ROSTER_PATH}. Commit it in the company repo; never send it upstream.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  main().catch((e) => { console.error(`slack-setup: ${e instanceof Error ? e.message : e}`); process.exit(1); });
}
