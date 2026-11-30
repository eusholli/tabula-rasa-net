import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { REPO_ROOT } from "./config.ts";
import { savedOn, settleDrafts, threadsOf, type DocVersion, type Settled } from "./documents.ts";
import { readerContext } from "./reader-context.ts";
import { loadRoster } from "./roster.ts";
import { liveRunIds } from "./state.ts";
import { keyOf, WIP_PREFIX } from "./thread-session.ts";

/**
 * When a library draft ends. A version is a draft only while the work that made it is undecided:
 * its run is live, or a thread it was made or offered in is mid-turn or holds unsaved changes on
 * its conversation branch. Everything here is read from the repo and the runtime's own state, so a
 * restart rebuilds it.
 */

const exec = promisify(execFile);

/** The conversation keys with a held branch. */
async function heldKeys(): Promise<Set<string>> {
  try {
    const { stdout } = await exec("git", ["for-each-ref", "--format=%(refname:short)", `refs/heads/${WIP_PREFIX}`], { cwd: REPO_ROOT });
    return new Set(stdout.split("\n").filter(Boolean).map((r) => r.slice(WIP_PREFIX.length)));
  } catch {
    return new Set();
  }
}

/** Whether a draft's work is still going on, read once for a whole settle. */
export async function liveness(): Promise<(ver: DocVersion) => boolean> {
  let live = new Set<string>();
  try {
    live = liveRunIds();
  } catch {
    /* no run has started on this machine */
  }
  const held = await heldKeys();
  return (ver) => {
    if (ver.origin && live.has(ver.origin.run)) return true;
    return threadsOf(ver).some((k) => {
      const thread = k.slice(k.indexOf("|") + 1);
      if (!thread) return false;
      const key = keyOf(thread);
      return held.has(key) || live.has(key);
    });
  };
}

/**
 * Settles the drafts of one run, one thread ("channel|thread"), or, with neither, every draft whose
 * work has ended. Never throws: a settle that fails leaves drafts for the next one.
 */
export async function settleFinished(match: { run?: string; thread?: string }, opts: { dryRun?: boolean; legacy?: boolean; branch?: string } = {}): Promise<Settled[]> {
  try {
    // Saved means saved on either branch: the team lands on the approved branch, and the people
    // who run it commit to the base branch, which the approved branch only catches up with later.
    const roster = loadRoster();
    const ctx = opts.legacy ? await readerContext() : undefined;
    const checks = await Promise.all([...new Set([opts.branch ?? roster.approvedBranch, roster.baseBranch])].map((b) => savedOn(b, ctx)));
    const saved = async (entry: Parameters<(typeof checks)[number]>[0], ver: DocVersion): Promise<boolean | null> => {
      const seen = await Promise.all(checks.map((c) => c(entry, ver)));
      return seen.includes(true) ? true : seen.includes(false) ? false : null;
    };
    return await settleDrafts(match, { live: await liveness(), saved, dryRun: opts.dryRun });
  } catch (e) {
    console.error(`[drafts] settle: ${(e as Error).message}`);
    return [];
  }
}

/** The backstop: at start and hourly, every draft whose work has ended, legacy versions included. */
export function reconcileDrafts(dryRun = false): Promise<Settled[]> {
  return settleFinished({}, { dryRun, legacy: true });
}
