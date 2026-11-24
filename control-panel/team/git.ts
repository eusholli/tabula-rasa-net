import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { settings } from "./config.ts";
import { hasOwnLedger, reconcileLedger, rewriteTags, type IdMap } from "./registers.ts";

/**
 * Git for the team runtime.
 *
 * Every run gets its own worktree on a `team/<agent>/<run-id>` branch, so an
 * agent edits files without the shared checkout ever moving (control-panel
 * invariant 6). Inside its private worktree the runtime may use porcelain:
 * nobody else works there.
 *
 * Approved work lands on one branch only the runtime writes, `team-approved` by
 * default, the same pattern as `pipeline-data`. With `publish:
 * none` the operator merges that branch into `main`; with `publish: main` (a
 * server) `publish()` pushes it to the remote's main on Approve. Moving `refs/heads/main` underneath a checkout
 * of `main` would leave the operator's working tree showing the approved change
 * as a pending revert, so the runtime refuses to write any branch that is
 * checked out anywhere.
 *
 * The landing is a real three-way merge (`merge-tree --write-tree`, git 2.38+)
 * and the ref moves with a compare-and-swap (`update-ref <ref> <new> <old>`), so
 * a run that started from an older tip can never undo work that landed after it.
 */

const run = promisify(execFile);

/**
 * MKT_AGENTS_GIT_EMAIL in .env gives an email the git host links to the repo
 * owner: Vercel blocks a deployment whose commit author it cannot match to an
 * account, so an approved site change would otherwise never go live.
 */
const EMAIL = settings().MKT_AGENTS_GIT_EMAIL || "team@mkt-agents.local";
const IDENTITY = {
  GIT_AUTHOR_NAME: "mkt-agents team",
  GIT_AUTHOR_EMAIL: EMAIL,
  GIT_COMMITTER_NAME: "mkt-agents team",
  GIT_COMMITTER_EMAIL: EMAIL,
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
export async function ensureApprovedBranch(repo: string, branch: string, from = "main"): Promise<string> {
  const existing = await resolve(repo, `refs/heads/${branch}`);
  if (existing) return existing;
  const base = (await resolve(repo, `refs/heads/${from}`)) ?? (await resolve(repo, "HEAD"));
  if (!base) throw new Error("repository has no commits");
  await git(repo, ["update-ref", `refs/heads/${branch}`, base, ""]);
  return base;
}

export interface Worktree {
  dir: string;
  branch: string;
  base: string;
  /** Paths symlinked from the shared checkout. Never a change of the run's. */
  linked: string[];
}

/**
 * What a run needs that git does not carry, symlinked from the shared checkout,
 * never copied:
 *
 *   .env           the scripts load it from their repo root, which in a run is
 *                  the worktree. Without it every key-backed script degrades
 *                  quietly and a run reports "no signal" that is really a
 *                  missing key. The policy still refuses the model reading it.
 *   research/.cache the shared fetch cache (AGENTS.md invariant 1)
 *   website        only when it is ignored: a site kept in its own repository
 *                  (site_repo) is a read-only clone the runs read and never change
 *   node_modules   installed dependencies
 *   work dirs      each skill's ignored working state under research/<slug>/
 *   raw dirs       each skill's ignored inputs: the platform reports a person
 *                  drops into paid-media/raw/, outbound's audiences under
 *                  gtm-os/raw/. A run reads them and, for audiences, writes them,
 *                  so they must be the shared checkout's, not a missing folder.
 */
const SHARED_IGNORED = [".env", "research/.cache", "website", "website/node_modules", "control-panel/node_modules"];

/** Every work/ and raw/ dir up to research/<slug>/<skill>/<x>/, where they exist. */
function workDirs(repo: string): string[] {
  const out: string[] = [];
  const research = path.join(repo, "research");
  if (!fs.existsSync(research)) return out;
  const walk = (rel: string, depth: number) => {
    const abs = path.join(repo, rel);
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(abs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
      const child = path.join(rel, e.name);
      if (e.name === "work" || e.name === "raw") out.push(child);
      else if (depth < 3) walk(child, depth + 1);
    }
  };
  walk("research", 0);
  return out;
}

export async function createWorktree(
  repo: string,
  worktreesDir: string,
  agent: string,
  runId: string,
  baseBranch: string,
  /** The directory's name, when it must stay the same across runs (a thread's turns); the run id otherwise. */
  dirName = runId,
): Promise<Worktree> {
  const base = await resolve(repo, `refs/heads/${baseBranch}`);
  if (!base) throw new Error(`base branch ${baseBranch} does not exist`);
  const branch = `team/${agent}/${runId}`;
  const dir = path.join(worktreesDir, dirName);
  fs.mkdirSync(worktreesDir, { recursive: true });
  if (fs.existsSync(dir)) {
    // A turn that died left its tree; whatever it had not committed to its branch is gone with it.
    await git(repo, ["worktree", "remove", "--force", dir]).catch(() => fs.rmSync(dir, { recursive: true, force: true }));
    await git(repo, ["worktree", "prune"]).catch(() => {});
  }
  await git(repo, ["worktree", "add", "--quiet", "-b", branch, dir, base]);
  const linked: string[] = [];
  for (const rel of [...SHARED_IGNORED, ...workDirs(repo)]) {
    const src = path.join(repo, rel);
    const dst = path.join(dir, rel);
    if (fs.existsSync(src) && !fs.existsSync(dst) && (await isIgnored(repo, rel))) {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.symlinkSync(src, dst);
      linked.push(rel);
    }
  }
  return { dir, branch, base, linked };
}

/** Only an ignored path is linked: a tracked one would show up as a change in the run. */
async function isIgnored(repo: string, rel: string): Promise<boolean> {
  try {
    await git(repo, ["check-ignore", "-q", rel]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Bring the user's own work on `source` (main) into the approved branch, so
 * agents start from current company state rather than the day the branch was
 * made. Nothing to do when source is already contained. A conflict stops the
 * run: the user resolves it by merging team-approved into main.
 */
export async function syncFrom(repo: string, target: string, source: string): Promise<LandResult | null> {
  const src = await resolve(repo, `refs/heads/${source}`);
  const tgt = await resolve(repo, `refs/heads/${target}`);
  if (!src || !tgt) return null;
  if (await isAncestor(repo, src, tgt)) return null;
  // Once publish() has put the approved branch on main, main contains it, and a
  // merge would only add an empty "bring main in" commit per run. Move the ref.
  if (await isAncestor(repo, tgt, src)) {
    if ((await checkedOutBranches(repo)).has(target)) {
      return { ok: false, reason: "checked-out", detail: `${target} is checked out in a working tree` };
    }
    try {
      await git(repo, ["update-ref", `refs/heads/${target}`, src, tgt]);
    } catch (err) {
      return { ok: false, reason: "moved", detail: (err as Error).message };
    }
    return { ok: true, sha: src };
  }
  return land(repo, target, source, `team: bring ${source} into ${target}`);
}

/** True when `a` is an ancestor of `b` (or the same commit). */
export async function isAncestor(repo: string, a: string, b: string): Promise<boolean> {
  try {
    await git(repo, ["merge-base", "--is-ancestor", a, b]);
    return true;
  } catch {
    return false;
  }
}

export type PublishResult =
  | { ok: true; sha: string }
  | { ok: false; reason: "conflict"; branch: string | null; detail: string }
  | { ok: false; reason: "failed"; detail: string };

export interface PublishOptions {
  remote?: string;
  /** The branch on the remote that approved work merges into. */
  main?: string;
  /** Names the conflict branch, team-conflict/<runId>. */
  runId: string;
  /** Lock file shared with the deploy scripts, so two writers never move the tree at once. */
  lockFile?: string;
  /** A seam for git.test.ts to move the remote between fetch and push. Never set in the runtime. */
  testOnlyBeforePush?: (attempt: number) => Promise<void>;
}

/**
 * Put the approved branch on the remote's main, the step that makes Approve in
 * Slack reach GitHub. The remote is the master: this never forces, never merges
 * into a checked-out tree and never resolves a conflict.
 *
 *   fetch remote main
 *   merge approved into it with plumbing (merge-tree, commit-tree), no checkout
 *   push that commit as a fast-forward; a rejection refetches and retries, 3 times
 *   move local main and the approved branch to it
 *
 * On a conflict the approved branch is pushed as team-conflict/<runId>, so the work
 * is safe on the remote for the operator to merge, and the approved branch is reset
 * to the remote's main so the next run starts from what the remote holds.
 */
export async function publish(repo: string, approved: string, opts: PublishOptions): Promise<PublishResult> {
  const remote = opts.remote ?? "origin";
  const main = opts.main ?? "main";
  const tracking = `refs/remotes/${remote}/${main}`;
  let lastErr = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await git(repo, ["fetch", "--quiet", remote, `+refs/heads/${main}:${tracking}`]);
    } catch (err) {
      lastErr = `fetch failed: ${(err as Error).message.slice(0, 300)}`;
      continue;
    }
    const theirs = await resolve(repo, tracking);
    const ours = await resolve(repo, `refs/heads/${approved}`);
    if (!theirs || !ours) return { ok: false, reason: "failed", detail: `missing ${theirs ? approved : tracking}` };

    let sha: string;
    if (await isAncestor(repo, ours, theirs)) {
      sha = theirs; // nothing the remote lacks
    } else if (await isAncestor(repo, theirs, ours)) {
      sha = ours; // a fast-forward needs no merge commit
    } else {
      let tree: string;
      try {
        tree = (await git(repo, ["merge-tree", "--write-tree", "--no-messages", theirs, ours])).split("\n")[0];
      } catch (err) {
        const out = String((err as { stdout?: string }).stdout ?? (err as Error).message);
        return conflict(repo, remote, approved, ours, theirs, opts.runId, out.split("\n").slice(1).join("\n").trim() || out);
      }
      const who = await carriedTrailers(repo, theirs, ours);
      sha = await git(repo, ["commit-tree", tree, "-p", theirs, "-p", ours, "-m", `team: merge ${approved} into ${main}${who ? `\n\n${who}` : ""}`]);
    }

    if (sha !== theirs) {
      await opts.testOnlyBeforePush?.(attempt);
      try {
        await git(repo, ["push", "--quiet", remote, `${sha}:refs/heads/${main}`]);
      } catch (err) {
        lastErr = (err as Error).message.slice(0, 300);
        continue; // the remote moved; refetch and merge again
      }
      await git(repo, ["update-ref", tracking, sha]).catch(() => {});
    }
    await moveLocal(repo, main, sha, opts.lockFile);
    await git(repo, ["update-ref", `refs/heads/${approved}`, sha, ours]).catch(() => {});
    return { ok: true, sha };
  }
  return { ok: false, reason: "failed", detail: lastErr || "push rejected three times" };
}

/**
 * The Requested-by and Approved-by trailers of every commit a publish merge carries, once each,
 * so main's own merge names whose work it brings and who agreed to it (audit.ts).
 */
export async function carriedTrailers(repo: string, theirs: string, ours: string): Promise<string> {
  const out = await git(repo, ["log", "--format=%(trailers:key=Requested-by,key=Approved-by)", `${theirs}..${ours}`]).catch(() => "");
  return [...new Set(out.split("\n").map((l) => l.trim()).filter(Boolean))].join("\n");
}

async function conflict(repo: string, remote: string, approved: string, ours: string, theirs: string, runId: string, detail: string): Promise<PublishResult> {
  const branch = `team-conflict/${runId}`;
  let pushed: string | null = branch;
  try {
    await git(repo, ["push", "--quiet", remote, `${ours}:refs/heads/${branch}`]);
  } catch (err) {
    pushed = null;
    detail += `\nThe conflict branch could not be pushed either (${(err as Error).message.slice(0, 200)}), so the approved work stays on ${approved} on this machine.`;
  }
  // Only once the work is safe on the remote does the approved branch let it go.
  if (pushed) await git(repo, ["update-ref", `refs/heads/${approved}`, theirs, ours]).catch(() => {});
  return { ok: false, reason: "conflict", branch: pushed, detail };
}

/**
 * Code a service on the box runs, as sync-company.sh's patterns name it: the console, the agent
 * and the team, less docs and Markdown, plus the agent cards and the roster the team reads at
 * start. Only the sync timer moves the checkout onto such a change, because only it builds,
 * restarts and checks what it brings in.
 */
const SERVICE_CODE = /^control-panel\/|^\.cline\/agents\/|^research\/[^/]+\/team\/roster\.yaml$/;
const NOT_SERVICE_CODE = /^control-panel\/(docs|deploy)\/|\.md$/;
export function touchesServiceCode(files: string[]): boolean {
  return files.some((f) => SERVICE_CODE.test(f) && !(f.startsWith("control-panel/") && NOT_SERVICE_CODE.test(f)));
}

/**
 * Bring local main to a commit that contains it. When main is the checked-out
 * branch of the shared checkout, that is a fast-forward merge of the tree (the
 * same move `git pull` makes), taken under the deploy scripts' lock. Otherwise
 * the ref moves with a compare-and-swap. Best effort: the sync timer resets the
 * checkout to the remote anyway, so a failure here is never an error. A change to
 * service code is left for the sync timer (touchesServiceCode).
 */
async function moveLocal(repo: string, main: string, sha: string, lockFile?: string): Promise<void> {
  const old = await resolve(repo, `refs/heads/${main}`);
  if (!old || old === sha || !(await isAncestor(repo, old, sha))) return;
  // A server pinned at an older commit (remote.sh rollback) stays there; sync-company.sh writes
  // this marker while the pin holds. The publish itself is already on GitHub.
  if (fs.existsSync(path.join(repo, ".git", "mkt-pinned"))) return;
  // Code nobody has built or checked stays off the tree. Were it moved here, a crash, a reboot or
  // `restart` in #hq before the next sync would start it, and a failure would have no good commit
  // to fall back to. The sync timer moves the tree within 15 minutes, with the build and the check.
  const files = (await git(repo, ["diff", "--name-only", old, sha]).catch(() => "control-panel/unknown")).split("\n").filter(Boolean);
  if (touchesServiceCode(files)) return;
  const head = await git(repo, ["symbolic-ref", "--quiet", "HEAD"]).catch(() => "");
  if (head !== `refs/heads/${main}`) {
    if ((await checkedOutBranches(repo)).has(main)) return;
    await git(repo, ["update-ref", `refs/heads/${main}`, sha, old]).catch(() => {});
    return;
  }
  const args = ["merge", "--ff-only", "--quiet", sha];
  if (lockFile && (await hasFlock())) {
    await run("flock", ["-w", "120", lockFile, "git", ...args], { cwd: repo, env: { ...process.env, ...IDENTITY } }).catch(() => {});
  } else {
    await git(repo, args).catch(() => {});
  }
}

let flockKnown: boolean | undefined;
async function hasFlock(): Promise<boolean> {
  if (flockKnown === undefined) {
    flockKnown = await run("flock", ["--version"]).then(() => true, () => false);
  }
  return flockKnown;
}

/** Push a run's own branch for review, for work that should not reach main on Approve. */
export async function pushForReview(repo: string, runBranch: string, name: string, remote = "origin"): Promise<{ ok: true } | { ok: false; detail: string }> {
  try {
    await git(repo, ["push", "--quiet", remote, `refs/heads/${runBranch}:refs/heads/${name}`]);
    return { ok: true };
  } catch (err) {
    return { ok: false, detail: (err as Error).message.slice(0, 300) };
  }
}

/** A GitHub compare link for a branch, when the remote is on GitHub. */
export async function compareUrl(repo: string, branch: string, base = "main", remote = "origin"): Promise<string | null> {
  const url = await git(repo, ["remote", "get-url", remote]).catch(() => "");
  const m = url.match(/github\.com[:/](.+?)(?:\.git)?$/);
  return m ? `https://github.com/${m[1]}/compare/${base}...${branch}` : null;
}

/** Repo-relative paths the run changed, staged or not, including new files. */
export async function changedPaths(dir: string, linked: string[] = []): Promise<string[]> {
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
  // A symlinked dir is untracked to git when its ignore rule ends in "/".
  return paths.filter((p) => !linked.includes(p.replace(/\/$/, "")) && !isSandboxMountPoint(dir, p));
}

/**
 * Files the agent SDK write-protects in a command's working directory. On Linux, bubblewrap
 * protects one that does not exist yet by mounting over an empty file it creates, and that file
 * stays behind. Left in, it reads as a change the run does not own, and request_external then
 * refuses every card. The list is the SDK's own; check it when the SDK is upgraded.
 */
const SANDBOX_PROTECTED = new Set([
  ".gitconfig", ".gitmodules", ".bashrc", ".bash_profile", ".zshrc", ".zprofile", ".profile", ".zshenv",
  ".zlogin", ".zlogout", ".bash_login", ".bash_aliases", ".bash_logout", ".envrc", ".ripgreprc", ".mcp.json",
  ".claude.json", ".npmrc", ".yarnrc", ".yarnrc.yml", ".pnp.cjs", ".pnp.loader.mjs", ".pnpmfile.cjs",
  "bunfig.toml", ".bunfig.toml", ".bazelrc", ".bazelversion", ".bazeliskrc", ".pre-commit-config.yaml",
  "lefthook.yml", ".lefthook.yml", "lefthook.yaml", ".lefthook.yaml", "gradle-wrapper.properties",
  "maven-wrapper.properties", ".devcontainer.json", "pyrightconfig.json",
]);

/** An empty file under a protected name: the sandbox's leftover, never something a run wrote. */
function isSandboxMountPoint(dir: string, rel: string): boolean {
  if (!SANDBOX_PROTECTED.has(path.basename(rel).toLowerCase())) return false;
  try {
    return fs.statSync(path.join(dir, rel)).size === 0;
  } catch {
    return false;
  }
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
  const changed = await changedPaths(wt.dir, wt.linked);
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

export async function diffText(dir: string, base: string, maxChars = 60_000, paths?: string[]): Promise<string> {
  const d = await git(dir, ["diff", "--no-color", base, "HEAD", ...(paths?.length ? ["--", ...paths] : [])]);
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

/**
 * A save card's pin: what `files` hold at `ref`, as one hash. A card pins the content of the files it
 * shows, not the conversation's commit, so an edit to another file leaves the card where it is.
 */
export async function contentPin(repo: string, ref: string, files: string[]): Promise<string> {
  const parts: string[] = [];
  for (const f of [...new Set(files)].sort()) {
    const entry = await git(repo, ["ls-tree", ref, "--", f]).catch(() => "");
    parts.push(`${f}\0${entry ? entry.split("\t")[0].split(" ")[2] : "-"}`);
  }
  return crypto.createHash("sha1").update(parts.join("\n")).digest("hex");
}

export type Split = { ok: true; free: string; rest: string; freeFiles: string[]; restFiles: string[] } | { ok: false; detail: string };

/**
 * Splits a conversation's held work in two without a checkout: `free` holds only the files `isFree`
 * picks, on top of `target`'s tip, and `rest` sits on `free` with everything else. Landing `free`
 * then leaves `rest` holding exactly the other files against the target. Work saved on the target
 * since the held work began is brought in first; a conflict there refuses the split, and the caller
 * keeps everything held as before.
 */
export async function splitHeld(repo: string, target: string, held: string, isFree: (rel: string) => boolean, message: string): Promise<Split> {
  const tip = await resolve(repo, `refs/heads/${target}`);
  let head = await resolve(repo, held);
  if (!tip || !head) return { ok: false, detail: "a branch is missing" };
  if (!(await isAncestor(repo, tip, head))) {
    let tree: string;
    try {
      tree = (await git(repo, ["merge-tree", "--write-tree", "--no-messages", head, tip])).split("\n")[0];
    } catch (err) {
      return { ok: false, detail: `the held work and ${target} changed the same lines: ${String((err as { stdout?: string }).stdout ?? (err as Error).message).slice(0, 300)}` };
    }
    head = await git(repo, ["commit-tree", tree, "-p", head, "-p", tip, "-m", `team: bring saved work in before a split save`]);
  }
  const files = (await git(repo, ["diff", "-z", "--name-only", "--no-renames", tip, head])).split("\0").filter(Boolean);
  const freeFiles = files.filter(isFree);
  const restFiles = files.filter((f) => !isFree(f));

  // The free commit's tree: the target's, with each free file as the held work has it, in a private index.
  const index = path.join(os.tmpdir(), `team-split-${process.pid}-${Date.now()}.index`);
  const env = { ...process.env, ...IDENTITY, GIT_INDEX_FILE: index };
  const g = async (args: string[]) => (await run("git", args, { cwd: repo, env, maxBuffer: 32 * 1024 * 1024 })).stdout.trim();
  try {
    await g(["read-tree", tip]);
    for (const f of freeFiles) {
      const entry = await g(["ls-tree", head, "--", f]);
      if (entry) {
        const [meta] = entry.split("\t");
        const [mode, , blob] = meta.split(" ");
        await g(["update-index", "--add", "--cacheinfo", `${mode},${blob},${f}`]);
      } else {
        await g(["update-index", "--force-remove", "--", f]);
      }
    }
    const tree = await g(["write-tree"]);
    const free = await git(repo, ["commit-tree", tree, "-p", tip, "-m", message]);
    const rest = await git(repo, ["commit-tree", `${head}^{tree}`, "-p", free, "-m", `team: held for an approver after a split save`]);
    return { ok: true, free, rest, freeFiles, restFiles };
  } finally {
    fs.rmSync(index, { force: true });
  }
}

export type CatchUp = { ok: true; renumbered: string[] } | { ok: false; detail: string };

/**
 * Before a run lands: when the run and the approved branch both changed a shared
 * ledger since the run started, merge the approved branch into the run's branch
 * with the ledger rebuilt (registers.ts), so the landing is clean and every ID
 * is unique. Nothing happens when only one side touched the ledgers; the normal
 * three-way merge in `land` handles everything else, conflicts included.
 */
export async function catchUpRegisters(repo: string, wt: Worktree, target: string, registers: string[]): Promise<CatchUp> {
  const tip = await resolve(repo, `refs/heads/${target}`);
  if (!tip) return { ok: true, renumbered: [] };
  const head = await git(wt.dir, ["rev-parse", "HEAD"]);
  const mb = await git(wt.dir, ["merge-base", head, tip]);
  if (mb === tip) return { ok: true, renumbered: [] };
  const touched = async (from: string, to: string, rel: string) =>
    (await git(wt.dir, ["diff", "--name-only", from, to, "--", rel])).length > 0;

  const rebuilt = new Map<string, string>();
  const maps: Record<"S" | "A", IdMap> = { S: new Map(), A: new Map() };
  for (const rel of registers) {
    if (!(await touched(mb, head, rel)) || !(await touched(mb, tip, rel))) continue;
    const [base, mine, theirs] = await Promise.all([mb, head, tip].map((c) => showFile(repo, c, rel).then((t) => t ?? "")));
    let text = theirs;
    for (const prefix of ["S", "A"] as const) {
      const r = reconcileLedger(base, mine, text, prefix);
      if (!r.ok) return { ok: false, detail: `${rel}: ${r.detail}` };
      text = r.text;
      for (const [a, b] of r.map) maps[prefix].set(a, b);
    }
    rebuilt.set(rel, mine.endsWith("\n") && !text.endsWith("\n") ? `${text}\n` : text);
  }
  if (rebuilt.size === 0) return { ok: true, renumbered: [] };

  // The run's own files follow the new IDs, before the approved branch's versions come in.
  // Edits the run made outside what it owns were never committed and die with the
  // worktree; dropping them now keeps them out of the commits below.
  await git(wt.dir, ["checkout", "--quiet", "--", "."]);
  const map: IdMap = new Map([...maps.S, ...maps.A]);
  if (map.size) {
    const moved: string[] = [];
    const changed = (await git(wt.dir, ["diff", "--name-only", mb, head])).split("\n").filter((p) => p && !registers.includes(p));
    for (const rel of changed) {
      const f = path.join(wt.dir, rel);
      if (!/\.(md|mdx|txt|json|ya?ml|csv|html)$/i.test(rel) || !fs.existsSync(f)) continue;
      const was = fs.readFileSync(f, "utf8");
      if (hasOwnLedger(was)) continue;
      const now = rewriteTags(was, map);
      if (now === was) continue;
      fs.writeFileSync(f, now);
      moved.push(rel);
    }
    if (moved.length) {
      await git(wt.dir, ["add", "--", ...moved]);
      await git(wt.dir, ["commit", "--quiet", "--no-verify", "-m", "team: move this run's ledger tags to their landed IDs"]);
    }
  }

  // Bring the approved branch in. A ledger conflict is expected and settled by the rebuilt text;
  // any other conflict is real, so the merge is abandoned and land reports it as before.
  try {
    await git(wt.dir, ["merge", "--no-ff", "--no-commit", "--quiet", tip]);
  } catch (err) {
    // A conflict leaves MERGE_HEAD; anything else (an untracked file in the way) stops here.
    if (!(await resolve(wt.dir, "MERGE_HEAD"))) {
      await git(wt.dir, ["reset", "--quiet", "--hard", head]).catch(() => {});
      return { ok: false, detail: `could not bring ${target} in: ${(err as Error).message.slice(0, 300)}` };
    }
  }
  for (const [rel, text] of rebuilt) {
    fs.writeFileSync(path.join(wt.dir, rel), text);
    await git(wt.dir, ["add", "--", rel]);
  }
  const unmerged = (await git(wt.dir, ["diff", "--name-only", "--diff-filter=U"])).split("\n").filter(Boolean);
  if (unmerged.length) {
    await git(wt.dir, ["merge", "--abort"]).catch(() => {});
    await git(wt.dir, ["reset", "--quiet", "--hard", head]).catch(() => {});
    return { ok: false, detail: `conflicts with work landed since the run started: ${unmerged.join(", ")}` };
  }
  await git(wt.dir, ["commit", "--quiet", "--no-verify", "-m", `team: bring ${target} into this run, ledger IDs renumbered`]);
  return { ok: true, renumbered: [...map].map(([a, b]) => `${a}->${b}`) };
}

/** Remove the worktree and, unless asked to keep it, its branch. */
export async function removeWorktree(repo: string, wt: Worktree, keepBranch = false): Promise<void> {
  await git(repo, ["worktree", "remove", "--force", wt.dir]).catch(() => {
    fs.rmSync(wt.dir, { recursive: true, force: true });
  });
  await git(repo, ["worktree", "prune"]).catch(() => {});
  if (!keepBranch) await git(repo, ["branch", "-D", wt.branch]).catch(() => {});
}

/**
 * Put the repository back in step with the runs that are alive. A process that
 * dies mid-run (a crash, a reboot, Ctrl-C) leaves its worktree and its
 * team/<agent>/<run> branch behind, and nothing else would ever clean them.
 * Returns what it removed, for the startup log.
 */
export async function reconcile(repo: string, worktreesDir: string, live: Set<string>): Promise<string[]> {
  const removed: string[] = [];
  await git(repo, ["worktree", "prune"]).catch(() => {});
  if (fs.existsSync(worktreesDir)) {
    for (const id of fs.readdirSync(worktreesDir)) {
      if (live.has(id)) continue;
      const dir = path.join(worktreesDir, id);
      await git(repo, ["worktree", "remove", "--force", dir]).catch(() => fs.rmSync(dir, { recursive: true, force: true }));
      removed.push(`worktree ${id}`);
    }
  }
  await git(repo, ["worktree", "prune"]).catch(() => {});
  const branches = (await git(repo, ["for-each-ref", "--format=%(refname:short)", "refs/heads/team/"]).catch(() => ""))
    .split("\n")
    .filter(Boolean);
  for (const b of branches) {
    if (live.has(b.split("/").at(-1) ?? "")) continue;
    await git(repo, ["branch", "-D", b]).catch(() => {});
    removed.push(`branch ${b}`);
  }
  return removed;
}

/** Files changed on `branch` since it left `from`: what saving it would bring. */
export async function changedSince(repo: string, from: string, branch: string): Promise<string[]> {
  const out = await git(repo, ["diff", "--name-only", `${from}...${branch}`]).catch(() => "");
  return out.split("\n").filter(Boolean);
}

/** Read a file as it stands on a branch, or null. */
export async function showFile(repo: string, branch: string, rel: string): Promise<string | null> {
  try {
    return await git(repo, ["show", `${branch}:${rel}`]);
  } catch {
    return null;
  }
}
