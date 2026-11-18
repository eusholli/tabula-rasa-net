import fs from "node:fs";
import path from "node:path";
import { readAudit } from "./audit.ts";
import * as B from "./budget.ts";
import { REPO_ROOT } from "./config.ts";
import { git } from "./git.ts";
import { readRuns, type RunRecord } from "./state.ts";
import { STATUS_DIR, writeJson } from "./status.ts";

/**
 * The end-of-day digest (D6): per person, what they spent, what saved and which files it changed,
 * and what was granted or refused. Built at the reset for the day that just ended, posted to
 * #team-log and kept for the Ops page in data/team/status/digest.json (the last fourteen days).
 * It informs and never gates: nothing waits on it.
 */

export const DIGEST_FILE = () => path.join(STATUS_DIR, "digest.json");
const KEEP_DAYS = 14;
const FILES_SHOWN = 8;

export interface DigestPerson {
  who: string;
  spent: number;
  runs: number;
  saves: number;
  /** Repo paths the day's saves changed, at most FILES_SHOWN; `more` counts the rest. */
  files: string[];
  more: number;
  granted: number;
  refused: boolean;
  expired: boolean;
}

export interface Digest {
  /** The day the digest covers, YYYY-MM-DD in the roster's timezone. */
  day: string;
  timezone: string;
  from: string;
  to: string;
  spent: number;
  people: DigestPerson[];
}

export interface DigestFile {
  updatedAt: string;
  digests: Digest[];
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The start of a day named by its key: noon UTC on that date is inside it in any zone within 11 hours. */
export function startOfKey(day: string, tz = B.timezone()): number {
  const [y, m, d] = day.split("-").map(Number);
  return B.dayStartOf(Date.UTC(y, m - 1, d, 12), tz);
}

/**
 * The digest for one day, from the run log, the audit log's landings and the day's budget state.
 * `filesOf` names the paths a landing commit changed (git in the runtime, a stand-in in tests).
 */
export async function buildDigest(
  state: B.BudgetState,
  runs: RunRecord[],
  audit: Record<string, unknown>[],
  filesOf: (sha: string) => Promise<string[]>,
  tz = B.timezone(),
): Promise<Digest> {
  const from = startOfKey(state.day, tz);
  const to = B.nextDayStart(from, tz);
  const people = new Map<string, DigestPerson>();
  const person = (who: string): DigestPerson => {
    let p = people.get(who);
    if (!p) people.set(who, (p = { who, spent: 0, runs: 0, saves: 0, files: [], more: 0, granted: 0, refused: false, expired: false }));
    return p;
  };
  for (const r of B.perRun(runs).values()) {
    const at = Date.parse(r.at);
    if (at < from || at >= to || r.who === "unknown") continue;
    const p = person(r.who);
    p.spent += r.cost;
    p.runs++;
  }
  const changed = new Map<string, Set<string>>();
  for (const a of audit) {
    if (a.event !== "landed" || typeof a.at !== "string") continue;
    const at = Date.parse(a.at);
    if (at < from || at >= to) continue;
    const who = typeof a.requester === "string" ? a.requester.toLowerCase() : B.TEAM;
    person(who).saves++;
    const set = changed.get(who) ?? new Set<string>();
    if (typeof a.sha === "string") for (const f of await filesOf(a.sha).catch(() => [])) set.add(f);
    changed.set(who, set);
  }
  for (const [who, set] of changed) {
    const all = [...set].sort();
    const p = person(who);
    p.files = all.slice(0, FILES_SHOWN);
    p.more = all.length - p.files.length;
  }
  for (const [who, amount] of Object.entries(state.grants)) person(who).granted = amount;
  for (const [who, ask] of Object.entries(state.asks)) {
    if (ask.status === "refused") person(who).refused = true;
    else person(who).expired = true;
  }
  const list = [...people.values()].map((p) => ({ ...p, spent: round(p.spent) }));
  list.sort((a, b) => (a.who === B.TEAM ? 1 : b.who === B.TEAM ? -1 : b.spent - a.spent || a.who.localeCompare(b.who)));
  return {
    day: state.day,
    timezone: tz,
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    spent: round(list.reduce((s, p) => s + p.spent, 0)),
    people: list,
  };
}

/** The #team-log post: the operator's channel, so emails and repo paths are in order here. */
export function digestText(d: Digest): string {
  const place = d.timezone.replace(/^.*\//, "").replace(/_/g, " ");
  const n = d.people.filter((p) => p.who !== B.TEAM).length;
  const head = `:ledger: The team's day, ${d.day} (${place}): ${B.usd(d.spent)}, ${n} ${n === 1 ? "person" : "people"}.`;
  if (!d.people.length) return `${head} No runs and no saves.`;
  const lines = d.people.map((p) => {
    const bits = [`${B.usd(p.spent)} over ${p.runs} run${p.runs === 1 ? "" : "s"}`];
    if (p.saves) bits.push(`${p.saves} save${p.saves === 1 ? "" : "s"}${p.files.length ? `: ${p.files.map((f) => `\`${f}\``).join(", ")}${p.more ? ` and ${p.more} more` : ""}` : ""}`);
    if (p.granted) bits.push(`granted ${B.usd(p.granted)}`);
    if (p.refused) bits.push("refused more");
    if (p.expired) bits.push("asked for more, nobody answered");
    return `• ${p.who === B.TEAM ? "scheduled jobs" : p.who}: ${bits.join("; ")}`;
  });
  return [head, ...lines].join("\n");
}

export function readDigests(): DigestFile {
  try {
    const f = JSON.parse(fs.readFileSync(DIGEST_FILE(), "utf8")) as DigestFile;
    return Array.isArray(f.digests) ? f : { updatedAt: "", digests: [] };
  } catch {
    return { updatedAt: "", digests: [] };
  }
}

/** Keeps the newest first, one per day, the last KEEP_DAYS. False when the day already has one. */
export function keepDigest(d: Digest): boolean {
  const f = readDigests();
  if (f.digests.some((x) => x.day === d.day)) return false;
  writeJson(DIGEST_FILE(), { updatedAt: new Date().toISOString(), digests: [d, ...f.digests].slice(0, KEEP_DAYS) });
  return true;
}

/** The runtime's call at the reset: the closed day's digest, kept and returned for #team-log. */
export async function digestFor(state: B.BudgetState): Promise<Digest | null> {
  const from = startOfKey(state.day);
  const d = await buildDigest(state, readRuns(from - 3_600_000), readAudit(), async (sha) =>
    (await git(REPO_ROOT, ["diff-tree", "--no-commit-id", "--name-only", "-r", sha])).split("\n").filter(Boolean),
  );
  return keepDigest(d) ? d : null;
}
