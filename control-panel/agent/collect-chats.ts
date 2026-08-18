/**
 * Collect finished console conversations onto one remote branch.
 *
 * Run hourly by a timer, or by hand. It is deterministic: no model calls, no
 * API key, no network beyond git. That is what earns it a place in a repo whose
 * doctrine is that skills are invoked by a person — like `wiki-scan`, this is
 * preprocessing, and the judgment still happens later in a `/strategy` session.
 *
 * The shape:
 *
 *   refs/heads/chat/<session>   one per conversation, one commit per turn
 *        │  (skip: still live, or written in the last few minutes)
 *        ▼
 *   one commit, parented on origin/new-chat if it exists, else origin/main
 *        ▼
 *   git push origin <sha>:refs/heads/new-chat
 *        ▼
 *   chat refs deleted; the operator merges new-chat when they choose
 *
 * Two properties make this safe to run against a repo people are working in.
 *
 * First, it never checks anything out. The commit is assembled with plumbing
 * against a private index (git.ts), so the shared working tree, HEAD and the
 * operator's staged work are untouched while this runs.
 *
 * Second, the merge on the other end cannot conflict. Every transcript path
 * carries the session UUID that produced it, so `new-chat` only ever adds files
 * no other branch has. Re-collecting a session is harmless too: the transcript
 * is written whole each turn, so a second collection publishes a newer version
 * of the same path rather than half a conversation.
 *
 *   node --experimental-strip-types collect-chats.ts [--dry-run]
 */

import path from "node:path";
import { rm } from "node:fs/promises";
import {
  baseCommit,
  commitEntries,
  deleteRef,
  fetchRemote,
  git,
  hasRemote,
  listChatRefs,
  pushCommit,
  resolve,
  treeEntries,
} from "./git.ts";
import { PORT, REPO_ROOT, SLUG } from "./config.ts";

const REMOTE = process.env.CONSOLE_GIT_REMOTE ?? "origin";
const BRANCH = process.env.CONSOLE_CHAT_BRANCH ?? "new-chat";
const PREFIX = `research/${SLUG}/strategy/interviews/console`;

/**
 * How long a conversation must be quiet before it is collected.
 *
 * Someone thinking between messages is not someone who has finished. Collecting
 * mid-conversation would work — the next turn simply republishes the file — but
 * it would fill the operator's branch with half-finished readings of what a
 * colleague thinks.
 */
const QUIET_SECONDS = Number(process.env.CONSOLE_CHAT_QUIET_SECONDS ?? 300);

/** Sessions the agent service still has open, so their transcripts are not final. */
async function liveSessions(): Promise<Set<string>> {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/sessions`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return new Set();
    const body = (await res.json()) as { sessions?: { id: string; phase: string }[] };
    return new Set(
      (body.sessions ?? []).filter((s) => s.phase !== "error").map((s) => s.id),
    );
  } catch {
    // The service being down is the normal case for a machine that is not
    // hosting the console. Nothing is live, so nothing is skipped.
    return new Set();
  }
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");

  if (!(await hasRemote(REMOTE))) {
    console.log(`[collect] no '${REMOTE}' remote; nothing to publish to. Leaving chat refs alone.`);
    return;
  }

  const refs = await listChatRefs();
  if (refs.length === 0) {
    console.log("[collect] no chat branches.");
    return;
  }

  const live = await liveSessions();
  const now = Math.floor(Date.now() / 1000);
  const ready: typeof refs = [];

  for (const r of refs) {
    const session = r.ref.replace("refs/heads/chat/", "");
    if (live.has(session)) {
      console.log(`[collect] skip ${session.slice(0, 8)}: still open`);
      continue;
    }
    if (now - r.committedAt < QUIET_SECONDS) {
      console.log(`[collect] skip ${session.slice(0, 8)}: written ${now - r.committedAt}s ago`);
      continue;
    }
    ready.push(r);
  }

  if (ready.length === 0) {
    console.log("[collect] nothing settled yet.");
    return;
  }

  // Newest ref last, so if two refs somehow carry the same path the later
  // conversation wins the index.
  const entries: { path: string; blob: string }[] = [];
  for (const r of [...ready].reverse()) {
    const found = await treeEntries(r.ref, PREFIX);
    if (found.length === 0) {
      console.warn(`[collect] ${r.ref} holds no transcript under ${PREFIX}; skipping`);
      continue;
    }
    entries.push(...found);
  }

  if (entries.length === 0) {
    console.log("[collect] no transcripts found on the settled branches.");
    return;
  }

  console.log(`[collect] ${entries.length} transcript(s) from ${ready.length} conversation(s)`);
  for (const e of entries) console.log(`[collect]   ${e.path}`);

  if (dryRun) {
    console.log("[collect] --dry-run: stopping before the commit.");
    return;
  }

  const sha = await publish(entries);
  if (!sha) {
    console.error("[collect] could not publish; chat branches left in place for the next run.");
    process.exitCode = 1;
    return;
  }

  console.log(`[collect] pushed ${sha.slice(0, 8)} to ${REMOTE}/${BRANCH}`);

  for (const r of ready) {
    try {
      await deleteRef(r.ref, r.sha);
    } catch (err) {
      // A ref that moved since we read it belongs to a conversation that woke
      // back up. Leave it; the next run collects the newer version.
      console.warn(`[collect] left ${r.ref}: ${(err as Error).message}`);
    }
  }

  await dropLocalCopies(entries);
}

/**
 * Remove the working-tree copy of every transcript now safely on the remote.
 *
 * Not tidiness: git refuses to merge a branch that adds a file the working tree
 * already holds as untracked, even when the two are byte-identical. Without
 * this, `git merge origin/new-chat` on the machine that hosts the console aborts
 * on every transcript it wrote.
 *
 * A file is only removed when it still hashes to the blob that was published,
 * so a conversation that woke up and wrote another turn keeps its newer copy and
 * gets collected again next hour.
 */
async function dropLocalCopies(entries: { path: string; blob: string }[]): Promise<void> {
  for (const e of entries) {
    const abs = path.join(REPO_ROOT, e.path);
    try {
      const current = await git(["hash-object", "--path", e.path, "--", abs]);
      if (current !== e.blob) {
        console.log(`[collect] kept ${e.path}: changed since it was read`);
        continue;
      }
      await rm(abs);
    } catch (err) {
      // Already gone, or unreadable. Either way the published copy is the
      // record, and a stray file is a merge annoyance rather than data loss.
      console.warn(`[collect] could not remove ${e.path}: ${(err as Error).message}`);
    }
  }
}

/**
 * Commit and push, rebuilding on the new tip if someone else got there first.
 *
 * A rejected push is refetched and retried rather than forced. `new-chat` is
 * append-only by construction, so losing a race costs one rebuild and never a
 * transcript.
 */
async function publish(entries: { path: string; blob: string }[]): Promise<string | null> {
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const message = [
    `console: ${entries.length} strategy interview${entries.length === 1 ? "" : "s"} (${stamp})`,
    "",
    "Collected from the client console. Transcripts only; no other file is touched.",
    "Read them with the strategy skill's Phase 0 ingest step.",
    "",
    ...entries.map((e) => `- ${e.path}`),
  ].join("\n");

  for (let attempt = 1; attempt <= 3; attempt++) {
    await fetchRemote(REMOTE).catch((err) => {
      console.warn(`[collect] fetch failed: ${(err as Error).message}`);
    });

    const parent =
      (await resolve(`refs/remotes/${REMOTE}/${BRANCH}`)) ??
      (await resolve(`refs/remotes/${REMOTE}/main`)) ??
      (await baseCommit());

    // A scratch ref, so a failed push leaves no branch behind for a human to
    // wonder about.
    const staging = `refs/mkt-console/collect-${process.pid}`;
    try {
      const sha = await commitEntries(staging, parent, entries, message);
      await pushCommit(REMOTE, sha, BRANCH);
      return sha;
    } catch (err) {
      console.warn(`[collect] attempt ${attempt} failed: ${(err as Error).message}`);
    } finally {
      await deleteRefQuietly(staging);
    }
  }
  return null;
}

async function deleteRefQuietly(ref: string): Promise<void> {
  const sha = await resolve(ref);
  if (!sha) return;
  await deleteRef(ref, sha).catch(() => {});
}

await main();
