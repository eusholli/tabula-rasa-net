import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { REPO_ROOT } from "./config.ts";

/**
 * Git, written with plumbing so the working tree never moves.
 *
 * The agent's cwd is the one shared repo checkout: the dashboard's sync reads
 * it, the operator works in it, and several chat sessions may be live in it at
 * once. `git checkout -b chat/<session>` would drag all of that onto a new
 * branch, which is precisely the clash a per-session branch is meant to avoid.
 *
 * So nothing here touches the working tree, HEAD, or the operator's index. A
 * commit is assembled out of plumbing against a private temporary index:
 *
 *   hash-object -> read-tree (temp index) -> update-index -> write-tree
 *   -> commit-tree -> update-ref refs/heads/chat/<session>
 *
 * The result is a real branch with a real commit that `git log` and `git show`
 * read normally, built while `git status` stays clean.
 */

const run = promisify(execFile);

/** Identity for transcript commits. Deliberately not the operator's own. */
const IDENTITY = {
  GIT_AUTHOR_NAME: "mkt-agents console",
  GIT_AUTHOR_EMAIL: "console@mkt-agents.local",
  GIT_COMMITTER_NAME: "mkt-agents console",
  GIT_COMMITTER_EMAIL: "console@mkt-agents.local",
};

export interface GitEnv {
  [key: string]: string | undefined;
}

/** Run a git command in the repo, returning trimmed stdout. */
export async function git(args: string[], env: GitEnv = {}, stdin?: string): Promise<string> {
  const child = run("git", args, {
    cwd: REPO_ROOT,
    env: { ...process.env, ...IDENTITY, ...env },
    maxBuffer: 16 * 1024 * 1024,
  });
  if (stdin !== undefined) {
    child.child.stdin?.end(stdin);
  }
  const { stdout } = await child;
  return stdout.trim();
}

/** Resolve a ref to a commit sha, or null when it does not exist. */
export async function resolve(ref: string): Promise<string | null> {
  try {
    return await git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  } catch {
    return null;
  }
}

/**
 * The first commit a chat branch hangs off. `origin/main` when we can see it,
 * so a transcript branch does not carry the operator's unpushed local work,
 * falling back to local `main` and then to `HEAD` on a fresh clone.
 */
export async function baseCommit(): Promise<string | null> {
  return (
    (await resolve("refs/remotes/origin/main")) ??
    (await resolve("refs/heads/main")) ??
    (await resolve("HEAD"))
  );
}

/** Write file contents into the object store and return the blob sha. */
export async function writeBlob(relPath: string, contents: string): Promise<string> {
  return git(["hash-object", "-w", "--path", relPath, "--stdin"], {}, contents);
}

/**
 * Build a commit containing `entries` on top of `parent`, and point `ref` at it.
 *
 * `GIT_INDEX_FILE` is the whole trick: every index operation lands in a private
 * scratch file that git deletes with the process, so the operator's staged work
 * is neither read nor disturbed.
 */
export async function commitEntries(
  ref: string,
  parent: string | null,
  entries: { path: string; blob: string }[],
  message: string,
): Promise<string> {
  const indexFile = `${REPO_ROOT}/.git/mkt-console-index-${process.pid}-${Date.now()}`;
  const env = { GIT_INDEX_FILE: indexFile };

  try {
    if (parent) await git(["read-tree", parent], env);
    for (const e of entries) {
      await git(["update-index", "--add", "--cacheinfo", `100644,${e.blob},${e.path}`], env);
    }
    const tree = await git(["write-tree"], env);
    const parentArgs = parent ? ["-p", parent] : [];
    const sha = await git(["commit-tree", tree, ...parentArgs, "-m", message], env);
    await git(["update-ref", ref, sha]);
    return sha;
  } finally {
    await run("rm", ["-f", indexFile]).catch(() => {});
  }
}

/** Every chat ref currently on disk, newest tip first. */
export async function listChatRefs(): Promise<{ ref: string; sha: string; committedAt: number }[]> {
  const out = await git([
    "for-each-ref",
    "--format=%(refname)%09%(objectname)%09%(committerdate:unix)",
    "refs/heads/chat",
  ]);
  if (!out) return [];
  return out
    .split("\n")
    .map((line) => {
      const [ref, sha, at] = line.split("\t");
      return { ref, sha, committedAt: Number(at) };
    })
    .sort((a, b) => b.committedAt - a.committedAt);
}

/** The blobs a ref's tree holds under `prefix`, as commit entries. */
export async function treeEntries(
  ref: string,
  prefix: string,
): Promise<{ path: string; blob: string }[]> {
  const out = await git(["ls-tree", "-r", "-z", ref, "--", prefix]);
  if (!out) return [];
  return out
    .split("\0")
    .filter(Boolean)
    .map((row) => {
      const [meta, filePath] = row.split("\t");
      const [, type, blob] = meta.split(/\s+/);
      return type === "blob" ? { path: filePath, blob } : null;
    })
    .filter((e): e is { path: string; blob: string } => e !== null);
}

/** True when a remote of this name is configured. */
export async function hasRemote(name: string): Promise<boolean> {
  const out = await git(["remote"]);
  return out.split("\n").includes(name);
}

/** Update our view of the remote. Never touches the working tree. */
export async function fetchRemote(name: string): Promise<void> {
  await git(["fetch", "--quiet", "--prune", name]);
}

/** Publish one commit to a named remote branch. Explicit refspec, never --all, never --force. */
export async function pushCommit(remote: string, sha: string, branch: string): Promise<void> {
  await git(["push", remote, `${sha}:refs/heads/${branch}`]);
}

/** Delete a local ref, but only if it still points where we think it does. */
export async function deleteRef(ref: string, expectedSha: string): Promise<void> {
  await git(["update-ref", "-d", ref, expectedSha]);
}

/** The ref a session's transcript commits land on. */
export function chatRef(sessionId: string): string {
  return `refs/heads/chat/${sessionId}`;
}

/**
 * Commit one transcript revision. The file is written whole every turn rather
 * than appended, so a duplicate or out-of-order collection converges on the
 * latest content instead of producing half a conversation.
 *
 * Never throws. A git problem must not cost the client their conversation, and
 * the transcript is already on disk regardless.
 */
export async function commitTranscript(
  relPath: string,
  contents: string,
  sessionId: string,
  turn: number,
): Promise<void> {
  try {
    const ref = chatRef(sessionId);
    const parent = (await resolve(ref)) ?? (await baseCommit());
    const blob = await writeBlob(relPath, contents);
    await commitEntries(
      ref,
      parent,
      [{ path: relPath, blob }],
      `chat: ${sessionId.slice(0, 8)} turn ${turn}`,
    );
  } catch (err) {
    console.error(`[agent] transcript commit failed: ${(err as Error).message}`);
  }
}
