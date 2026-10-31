import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as G from "./git.ts";

/**
 * Landing approved work without a checkout, against a throwaway repository:
 * a clean merge, a conflict, a target that moved after the merge was computed,
 * and a target that is checked out. Each must leave the target branch exactly
 * where the case says.
 *
 *   npm test
 */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

async function main(): Promise<void> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-git-"));
  const repo = path.join(tmp, "repo");
  const wts = path.join(tmp, "wt");
  fs.mkdirSync(repo);
  await G.git(repo, ["init", "--quiet", "-b", "main"]);
  fs.writeFileSync(path.join(repo, "a.md"), "one\n");
  fs.writeFileSync(path.join(repo, "b.md"), "one\n");
  await G.git(repo, ["add", "."]);
  await G.git(repo, ["commit", "--quiet", "-m", "init"]);

  const base = await G.ensureApprovedBranch(repo, "team-approved");
  check("approved branch starts at main", base === (await G.resolve(repo, "main")));

  // 1. A clean landing, with an unowned file dropped.
  const w1 = await G.createWorktree(repo, wts, "content", "r1", "team-approved");
  fs.writeFileSync(path.join(w1.dir, "a.md"), "two\n");
  fs.writeFileSync(path.join(w1.dir, "scratch.txt"), "x\n");
  const c1 = await G.commitOwned(w1, (p) => p === "a.md", "r1");
  check("commitOwned keeps only owned", c1.committed.join() === "a.md" && c1.dropped.join() === "scratch.txt", JSON.stringify(c1));
  const l1 = await G.land(repo, "team-approved", w1.branch, "land r1");
  check("clean land", l1.ok);
  check("landed content", (await G.showFile(repo, "team-approved", "a.md")) === "two");
  check("main untouched", (await G.showFile(repo, "main", "a.md")) === "one");
  check("scratch never lands", (await G.showFile(repo, "team-approved", "scratch.txt")) === null);
  await G.removeWorktree(repo, w1);
  check("worktree removed", !fs.existsSync(w1.dir));

  // 2. Two runs from the same tip touching different files both land.
  const w2 = await G.createWorktree(repo, wts, "content", "r2", "team-approved");
  const w3 = await G.createWorktree(repo, wts, "web", "r3", "team-approved");
  fs.writeFileSync(path.join(w2.dir, "a.md"), "three\n");
  fs.writeFileSync(path.join(w3.dir, "b.md"), "two\n");
  await G.commitOwned(w2, () => true, "r2");
  await G.commitOwned(w3, () => true, "r3");
  check("first of two lands", (await G.land(repo, "team-approved", w2.branch, "r2")).ok);
  check("second of two lands", (await G.land(repo, "team-approved", w3.branch, "r3")).ok);
  check("both changes present", (await G.showFile(repo, "team-approved", "a.md")) === "three" && (await G.showFile(repo, "team-approved", "b.md")) === "two");
  await G.removeWorktree(repo, w2);
  await G.removeWorktree(repo, w3);

  // 3. A conflict leaves the target where it was.
  const w4 = await G.createWorktree(repo, wts, "content", "r4", "team-approved");
  const w5 = await G.createWorktree(repo, wts, "content", "r5", "team-approved");
  fs.writeFileSync(path.join(w4.dir, "a.md"), "four\n");
  fs.writeFileSync(path.join(w5.dir, "a.md"), "five\n");
  await G.commitOwned(w4, () => true, "r4");
  await G.commitOwned(w5, () => true, "r5");
  check("r4 lands", (await G.land(repo, "team-approved", w4.branch, "r4")).ok);
  const before = await G.resolve(repo, "team-approved");
  const l5 = await G.land(repo, "team-approved", w5.branch, "r5");
  check("conflict refused", !l5.ok && l5.reason === "conflict", JSON.stringify(l5));
  check("target unmoved after conflict", (await G.resolve(repo, "team-approved")) === before);
  await G.removeWorktree(repo, w4);
  await G.removeWorktree(repo, w5);

  // 4. The compare-and-swap: a stale old value is refused.
  const head = (await G.resolve(repo, "team-approved"))!;
  let casRefused = false;
  try {
    await G.git(repo, ["update-ref", "refs/heads/team-approved", head, base]);
  } catch {
    casRefused = true;
  }
  check("update-ref refuses a stale old value", casRefused);

  // 5. A checked-out target is never moved.
  const w6 = await G.createWorktree(repo, wts, "content", "r6", "team-approved");
  fs.writeFileSync(path.join(w6.dir, "b.md"), "six\n");
  await G.commitOwned(w6, () => true, "r6");
  const mainBefore = await G.resolve(repo, "main");
  const l6 = await G.land(repo, "main", w6.branch, "r6 onto main");
  check("checked-out target refused", !l6.ok && l6.reason === "checked-out", JSON.stringify(l6));
  check("main unmoved", (await G.resolve(repo, "main")) === mainBefore);
  await G.removeWorktree(repo, w6);

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `git: ${failed} failed` : "git: all pass");
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
