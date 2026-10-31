import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

/**
 * Git for the team runtime.
 *
 * Every run gets its own worktree on a `team/<agent>/<run-id>` branch, so an
 * agent edits files without the shared checkout ever moving (control-panel
 * invariant 6). Inside its private worktree the runtime may use porcelain:
 * nobody else works there.
 *
 * Approved work lands on one branch only the runtime writes, `team-approved` by
 * default, the same pattern as `new-chat` and `pipeline-data`. The operator
 * merges that branch into `main`. Moving `refs/heads/main` underneath a checkout
 * of `main` would leave the operator's working tree showing the approved change
 * as a pending revert, so the runtime refuses to write any branch that is
 * checked out anywhere.
 *
 * The landing is a real three-way merge (`merge-tree --write-tree`, git 2.38+)
 * and the ref moves with a compare-and-swap (`update-ref <ref> <new> <old>`), so
 * a run that started from an older tip can never undo work that landed after it.
 */

const run = promisify(execFile);

const IDENTITY = {
  GIT_AUTHOR_NAME: "mkt-agents team",
  GIT_AUTHOR_EMAIL: "team@mkt-agents.local",
  GIT_COMMITTER_NAME: "mkt-agents team",
  GIT_COMMITTER_EMAIL: "team@mkt-agents.local",
};

export async function git(cwd: string, args: string[], raw = false): Promise<string> {
  const { stdout } = await run("git", args, {
    cwd,
    env: { ...process.env, ...IDENTITY },
    maxBuffer: 32 * 1024 * 1024,
  });
  return raw ? stdout : stdout.trim();
}

export async function resolve(cwd: string, ref: string): Promise<string | null> {
  try {
    return await git(cwd, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  } catch {
    return null;
  }
}

/** Branches checked out in any worktree of this repository. */
export async function checkedOutBranches(repo: string): Promise<Set<string>> {
  const out = await git(repo, ["worktree", "list", "--porcelain"]);
  const set = new Set<string>();
  for (const line of out.split("\n")) {
    const m = line.match(/^branch refs\/heads\/(.+)$/);
    if (m) set.add(m[1]);
  }
  return set;
}

/**
 * Make sure the approved branch exists. It starts from `main` (or HEAD on a
 * repo with no main) the first time and is only ever moved by `land`.
 */
export async function ensureApprovedBranch(repo: string, branch: string): Promise<string> {
  const existing = await resolve(repo, `refs/heads/${branch}`);
  if (existing) return existing;
  const base = (await resolve(repo, "refs/heads/main")) ?? (await resolve(repo, "HEAD"));
  if (!base) throw new Error("repository has no commits");
  await git(repo, ["update-ref", `refs/heads/${branch}`, base, ""]);
  return base;
}

export interface Worktree {
  dir: string;
  branch: string;
  base: string;
}

/**
 * Directories a run needs that git does not carry: the shared fetch cache
 * (invariant 1 of AGENTS.md: never re-fetch what is cached) and installed
 * node_modules. Symlinked from the shared checkout, never copied.
 */
const SHARED_IGNORED = ["research/.cache", "website/node_modules", "control-panel/node_modules"];

export async function createWorktree(
  repo: string,
  worktreesDir: string,
  agent: string,
  runId: string,
  baseBranch: string,
): Promise<Worktree> {
  const base = await resolve(repo, `refs/heads/${baseBranch}`);
  if (!base) throw new Error(`base branch ${baseBranch} does not exist`);
  const branch = `team/${agent}/${runId}`;
  const dir = path.join(worktreesDir, runId);
  fs.mkdirSync(worktreesDir, { recursive: true });
  await git(repo, ["worktree", "add", "--quiet", "-b", branch, dir, base]);
  for (const rel of SHARED_IGNORED) {
    const src = path.join(repo, rel);
    const dst = path.join(dir, rel);
    if (fs.existsSync(src) && !fs.existsSync(dst)) {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.symlinkSync(src, dst);
    }
  }
  return { dir, branch, base };
}

/** Repo-relative paths the run changed, staged or not, including new files. */
export async function changedPaths(dir: string): Promise<string[]> {
  // Raw: trimming would eat the leading space of the first " M path" entry.
  const out = await git(dir, ["status", "--porcelain=v1", "-z", "--untracked-files=all"], true);
  const paths: string[] = [];
  const parts = out.split("\0").filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    const code = entry.slice(0, 2);
    paths.push(entry.slice(3));
    if (code.startsWith("R") || code.startsWith("C")) i++; // the rename source follows
  }
  return paths;
}

/**
 * Commit the run's owned changes on its branch. Anything outside `owns` stays
 * uncommitted and is dropped with the worktree: scratch files, and any edit a
 * script made to a path another agent owns.
 */
export async function commitOwned(
  wt: Worktree,
  owned: (rel: string) => boolean,
  message: string,
): Promise<{ sha: string | null; committed: string[]; dropped: string[] }> {
  const changed = await changedPaths(wt.dir);
  const committed = changed.filter(owned);
  const dropped = changed.filter((p) => !owned(p));
  if (committed.length === 0) return { sha: null, committed, dropped };
  await git(wt.dir, ["add", "-A", "--", ...committed]);
  await git(wt.dir, ["commit", "--quiet", "--no-verify", "-m", message]);
  return { sha: await git(wt.dir, ["rev-parse", "HEAD"]), committed, dropped };
}

export async function diffStat(dir: string, base: string): Promise<string> {
  return git(dir, ["diff", "--stat", "--no-color", base, "HEAD"]);
}

export async function diffText(dir: string, base: string, maxChars = 60_000): Promise<string> {
  const d = await git(dir, ["diff", "--no-color", base, "HEAD"]);
  return d.length > maxChars ? `${d.slice(0, maxChars)}\n… (truncated)` : d;
}

export type LandResult =
  | { ok: true; sha: string }
  | { ok: false; reason: "conflict" | "checked-out" | "moved"; detail: string };

/**
 * Merge a run branch into the approved branch without a checkout.
 *
 *   merge-tree --write-tree target run   -> tree (exit 1 on conflict)
 *   commit-tree tree -p target -p run    -> merge commit
 *   update-ref refs/heads/target new old -> only if target has not moved
 *
 * A fast-forward is not special-cased: when target is an ancestor of the run
 * branch, the merged tree is the run's tree and the result reads the same.
 */
export async function land(repo: string, target: string, runBranch: string, message: string): Promise<LandResult> {
  if ((await checkedOutBranches(repo)).has(target)) {
    return {
      ok: false,
      reason: "checked-out",
      detail: `${target} is checked out in a working tree, and moving it there would leave that tree out of step. Check out another branch there, or set approved_branch in roster.yaml to a branch nobody works on.`,
    };
  }
  const old = await resolve(repo, `refs/heads/${target}`);
  const runSha = await resolve(repo, `refs/heads/${runBranch}`);
  if (!old || !runSha) return { ok: false, reason: "moved", detail: "a branch is missing" };

  let tree: string;
  try {
    tree = (await git(repo, ["merge-tree", "--write-tree", "--no-messages", old, runSha])).split("\n")[0];
  } catch (err) {
    const out = String((err as { stdout?: string }).stdout ?? (err as Error).message);
    return { ok: false, reason: "conflict", detail: out.split("\n").slice(1).join("\n").trim() || out };
  }

  const sha = await git(repo, ["commit-tree", tree, "-p", old, "-p", runSha, "-m", message]);
  try {
    await git(repo, ["update-ref", `refs/heads/${target}`, sha, old]);
  } catch (err) {
    return { ok: false, reason: "moved", detail: (err as Error).message };
  }
  return { ok: true, sha };
}

/** Remove the worktree and, unless asked to keep it, its branch. */
export async function removeWorktree(repo: string, wt: Worktree, keepBranch = false): Promise<void> {
  await git(repo, ["worktree", "remove", "--force", wt.dir]).catch(() => {
    fs.rmSync(wt.dir, { recursive: true, force: true });
  });
  await git(repo, ["worktree", "prune"]).catch(() => {});
  if (!keepBranch) await git(repo, ["branch", "-D", wt.branch]).catch(() => {});
}

/** Read a file as it stands on a branch, or null. */
export async function showFile(repo: string, branch: string, rel: string): Promise<string | null> {
  try {
    return await git(repo, ["show", `${branch}:${rel}`]);
  } catch {
    return null;
  }
}
