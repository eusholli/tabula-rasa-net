import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { AGENTS_DIR, REPO_ROOT, ROSTER_PATH, SKILLS_DIR, SLUG } from "./config.ts";

/**
 * Two inputs, kept apart on purpose.
 *
 * The agent cards (.cline/agents/*.md) are engine files: who may load which
 * skill and write which path. They travel upstream. The roster
 * (research/<slug>/team/roster.yaml) is company data: times, Slack channel IDs,
 * which agents are on, spend caps. It never does.
 */

export type RunClass = "A" | "B" | "C";

export interface AgentCard {
  name: string;
  description: string;
  /** Skills listed on the card. */
  skills: string[];
  /** Listed skills that exist on disk; the only ones a run enables. */
  availableSkills: string[];
  /** Repo-relative paths, slug substituted, each a file or a directory ending in "/". */
  owns: string[];
  channel: string;
  /** A card kept on disk but not in use; its work goes to `successor`. Nothing is deleted. */
  parked: boolean;
  /** The agent that takes this one's work while it is parked, e.g. comms -> campaigns. */
  successor?: string;
  /** The card body, appended to the run's system prompt. */
  body: string;
}

export interface ScheduleEntry {
  id: string;
  agent: string;
  /** "daily HH:MM", "weekdays HH:MM", "mon HH:MM" (any day name), or "monthly D HH:MM". Local time. */
  when: string;
  class: RunClass;
  skill?: string;
  mode?: string;
  /** What the run is asked to do. */
  task: string;
  /** An agent channel the run's closing message is posted to, for work a person should see promptly. */
  postTo?: string;
  /** The job's name as the user reads it, e.g. "Daily market radar". Falls back to the id in words. */
  title?: string;
}

export interface Roster {
  /** Branch approved work lands on. Bot-only; the operator merges it. */
  approvedBranch: string;
  /**
   * Branch every run starts from, merged into approvedBranch first. main, except to
   * test an unmerged engine branch, and then only with its own approvedBranch.
   */
  baseBranch: string;
  /**
   * Where approved work goes after it lands on approvedBranch. "none" leaves it
   * there for the operator to merge (a Mac). "main" pushes it to the remote's main
   * at once (a server, git.ts publish()). A publish: line in the roster wins;
   * without one, TEAM_PUBLISH in the environment (a server sets it) decides, so one
   * roster serves both.
   */
  publish: "none" | "main";
  /**
   * With publish: main, "main" sends an approved website/ change to main like any
   * other, so a site deployed from main goes live; "branch" pushes it as
   * team-review/<run-id> for a second look instead.
   */
  publishWebsite: "main" | "branch";
  /** Slack channel IDs by name: hq, approvals, ops-log (or its old name team-log), and one per agent. */
  channels: Record<string, string>;
  /** The name the user sees for each agent ("intel" -> "Market Intel"). reader.ts has the defaults. */
  display: Record<string, string>;
  /** Slack user ids whose clicks count. Empty means anyone in the workspace. */
  approvers: string[];
  /** Hours a card waits for a decision before it is rejected (Cancel for the usage-limit card). */
  cardExpiryHours: number;
  enabled: string[];
  caps: {
    /**
     * Per-task budget when a run is on the paid route (OpenRouter or the API key, auth.ts). The one
     * spending limit the runtime holds: each key's limit at its provider holds spending over time
     * (credit.ts). An old roster's api_daily_usd and fallback_weekly_usd are ignored.
     */
    apiPerRunUsd: number;
    maxTurns: number;
  };
  concurrency: number;
  /**
   * The company's timezone, an IANA name: each person's daily budget resets at its midnight
   * (budget.ts). America/Los_Angeles when the roster names none.
   */
  timezone?: string;
  schedule: ScheduleEntry[];
}

/** Where each day's budgets reset when the roster names no timezone. Decided 2026-11-18 (D3). */
export const DEFAULT_TIMEZONE = "America/Los_Angeles";

const DEFAULT_ROSTER: Roster = {
  approvedBranch: "team-approved",
  baseBranch: "main",
  publish: "none",
  publishWebsite: "main",
  channels: {},
  display: {},
  approvers: [],
  cardExpiryHours: 72,
  enabled: [],
  caps: { apiPerRunUsd: 2, maxTurns: 80 },
  concurrency: 2,
  schedule: [],
};

function splitFrontmatter(text: string): { fm: Record<string, unknown>; body: string } {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { fm: {}, body: text };
  return { fm: (YAML.parse(m[1]) ?? {}) as Record<string, unknown>, body: m[2].trim() };
}

function asStrings(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String) : [];
}

/**
 * The skills a run can load: those with a SKILL.md on the branch runs check out. The roster and the
 * router read this, so neither offers a skill a run will not find. Null when git cannot say, and the
 * caller falls back to the checked-out tree.
 */
export function skillsOn(branch: string, root = REPO_ROOT): Set<string> | null {
  try {
    const out = execFileSync("git", ["ls-tree", "-r", "--name-only", branch, "--", ".cline/skills"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const m = [...out.matchAll(/^\.cline\/skills\/([^/]+)\/SKILL\.md$/gm)].map((x) => x[1]);
    return new Set(m);
  } catch {
    return null;
  }
}

/** Paths under the team's definitions (.cline/skills, .cline/agents) where the checked-out tree and the branch differ. */
export function definitionDrift(branch: string, root = REPO_ROOT): string[] {
  try {
    const out = execFileSync("git", ["diff", "--name-only", branch, "--", ".cline/skills", ".cline/agents"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    return out.split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

export function parseCard(text: string, slug = SLUG, skillsDir = SKILLS_DIR, onBranch?: Set<string> | null): AgentCard {
  const { fm, body } = splitFrontmatter(text);
  const skills = asStrings(fm.skills);
  return {
    name: String(fm.name ?? ""),
    description: String(fm.description ?? ""),
    skills,
    availableSkills: skills.filter((s) => (onBranch ? onBranch.has(s) : fs.existsSync(path.join(skillsDir, s, "SKILL.md")))),
    owns: asStrings(fm.owns).map((p) => p.replaceAll("{slug}", slug)),
    channel: String(fm.channel ?? fm.name ?? ""),
    parked: fm.parked === true,
    successor: typeof fm.successor === "string" && fm.successor.trim() ? fm.successor.trim() : undefined,
    body,
  };
}

/**
 * Cards deleted in the 2026-11 areas refactor, each with the agent that does its work now and the
 * Slack channel it held. An old queue row, thread trailer, roster line or channel naming one still
 * reaches the successor, with no card left on disk.
 */
export const RETIRED: Record<string, { successor: string; channel: string }> = {
  "head-of-marketing": { successor: "campaigns", channel: "head-of-marketing" },
  strategist: { successor: "company", channel: "strategist" },
  search: { successor: "web", channel: "seo" },
  comms: { successor: "campaigns", channel: "comms" },
  social: { successor: "campaigns", channel: "social" },
  demand: { successor: "campaigns", channel: "demand" },
};

/** The retired card that held a Slack channel, if one did. */
export function retiredByChannel(channel: string): string | undefined {
  return Object.entries(RETIRED).find(([, r]) => r.channel === channel)?.[0];
}

/**
 * The agent that does an agent's work now. An enabled agent does its own; a
 * switched-off one with a successor hands it on, so an old queue row, request,
 * thread or channel that names "comms" reaches Campaigns. Anything else comes
 * back unchanged, and the caller reports it as switched off.
 */
export function activeAgent(id: string, cards: Map<string, AgentCard>, enabled: string[]): string {
  let a = id;
  for (let hop = 0; hop < 4; hop++) {
    // A parked card left in `enabled` still hands its work on: it owns nothing at run time.
    if (enabled.includes(a) && cards.has(a) && !cards.get(a)!.parked) return a;
    const next = cards.get(a)?.successor ?? (cards.has(a) ? undefined : RETIRED[a]?.successor);
    if (!next) break;
    a = next;
  }
  if (enabled.includes(a) && cards.has(a)) return a;
  // A retired id has no card of its own, so it names the last real card it reached, switched off
  // or not, and the caller reports that one as off.
  return cards.has(id) || !cards.has(a) ? id : a;
}

/** The cards. Given the branch runs check out, a card's available skills are the ones a run there can load. */
export function loadCards(dir = AGENTS_DIR, branch?: string): Map<string, AgentCard> {
  const cards = new Map<string, AgentCard>();
  if (!fs.existsSync(dir)) return cards;
  const onBranch = branch ? skillsOn(branch) : null;
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith(".md") || f === "README.md") continue;
    const card = parseCard(fs.readFileSync(path.join(dir, f), "utf8"), SLUG, SKILLS_DIR, onBranch);
    if (card.name) cards.set(card.name, card);
  }
  return cards;
}

/** roster.yaml as written, before defaults. */
interface RawRoster {
  approved_branch?: string;
  base_branch?: string;
  publish?: string;
  publish_website?: string;
  slack?: { channels?: Record<string, string>; approvers?: unknown; card_expiry_hours?: number };
  enabled?: unknown;
  display?: Record<string, unknown>;
  caps?: { api_per_run_usd?: number; api_daily_usd?: number; fallback_weekly_usd?: number; max_turns?: number };
  concurrency?: number;
  timezone?: string;
  schedule?: Record<string, unknown>[];
  /** Agent-to-agent suggestions, retired 2026-11: an older roster's block is read and ignored. */
  requests?: unknown;
}

export function loadRoster(file = ROSTER_PATH): Roster {
  if (!fs.existsSync(file)) return DEFAULT_ROSTER;
  const raw = (YAML.parse(fs.readFileSync(file, "utf8")) ?? {}) as RawRoster;
  const caps = raw.caps ?? {};
  const approvedBranch = String(raw.approved_branch ?? DEFAULT_ROSTER.approvedBranch);
  const baseBranch = String(raw.base_branch ?? DEFAULT_ROSTER.baseBranch);
  // A test branch merged into the real approved branch would reach main with the next
  // merge of team-approved, which nobody decided. A test gets an approved branch of its own.
  if (baseBranch !== DEFAULT_ROSTER.baseBranch && approvedBranch === DEFAULT_ROSTER.approvedBranch) {
    throw new Error(`roster: base_branch ${baseBranch} needs its own approved_branch, not ${approvedBranch}`);
  }
  if (baseBranch === approvedBranch) throw new Error("roster: base_branch and approved_branch must differ");
  // An explicit roster line wins, so holding a company's work is a push from the Mac; the
  // server's TEAM_PUBLISH only sets the default.
  const publish = String(raw.publish || process.env.TEAM_PUBLISH || DEFAULT_ROSTER.publish);
  if (publish !== "none" && publish !== "main") throw new Error(`roster: publish is "none" or "main", not ${publish}`);
  // A test base branch publishing to main would put unmerged engine work there.
  if (publish === "main" && baseBranch !== DEFAULT_ROSTER.baseBranch) throw new Error("roster: publish: main needs base_branch main");
  const publishWebsite = String(raw.publish_website ?? DEFAULT_ROSTER.publishWebsite);
  if (publishWebsite !== "main" && publishWebsite !== "branch") throw new Error(`roster: publish_website is "main" or "branch", not ${publishWebsite}`);
  const timezone = String(raw.timezone ?? DEFAULT_TIMEZONE);
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    throw new Error(`roster: timezone is an IANA name such as America/Los_Angeles, not ${timezone}`);
  }
  return {
    approvedBranch,
    baseBranch,
    publish,
    publishWebsite,
    channels: (raw.slack?.channels ?? {}) as Record<string, string>,
    display: Object.fromEntries(Object.entries((raw.display ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v)])),
    approvers: asStrings(raw.slack?.approvers),
    cardExpiryHours: Number(raw.slack?.card_expiry_hours ?? DEFAULT_ROSTER.cardExpiryHours),
    enabled: asStrings(raw.enabled),
    caps: {
      apiPerRunUsd: Number(caps.api_per_run_usd ?? DEFAULT_ROSTER.caps.apiPerRunUsd),
      maxTurns: Number(caps.max_turns ?? DEFAULT_ROSTER.caps.maxTurns),
    },
    concurrency: Number(raw.concurrency ?? DEFAULT_ROSTER.concurrency),
    timezone,
    schedule: ((raw.schedule ?? []) as Record<string, unknown>[]).map((s, i) => ({
      id: String(s.id ?? `sched-${i}`),
      agent: String(s.agent),
      when: String(s.when),
      class: String(s.class ?? "B") as RunClass,
      skill: s.skill ? String(s.skill) : undefined,
      mode: s.mode ? String(s.mode) : undefined,
      task: String(s.task ?? ""),
      postTo: s.post_to ? String(s.post_to) : undefined,
      title: s.title ? String(s.title) : undefined,
    })),
  };
}

