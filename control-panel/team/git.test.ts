import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as G from "./git.ts";
import { loadRoster } from "./roster.ts";
import { trailers } from "./audit.ts";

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

  // 6. The user's work on main reaches the approved branch; nothing to do twice.
  fs.writeFileSync(path.join(repo, "c.md"), "from the user\n");
  await G.git(repo, ["add", "c.md"]);
  await G.git(repo, ["commit", "--quiet", "-m", "user work on main"]);
  const s1 = await G.syncFrom(repo, "team-approved", "main");
  check("sync from main lands", s1 !== null && s1.ok, JSON.stringify(s1));
  check("main's file on approved", (await G.showFile(repo, "team-approved", "c.md")) === "from the user");
  check("second sync is a no-op", (await G.syncFrom(repo, "team-approved", "main")) === null);

  // 7. A main change that conflicts with approved work stops, and moves nothing.
  fs.writeFileSync(path.join(repo, "a.md"), "user edit\n");
  await G.git(repo, ["commit", "--quiet", "-am", "user edits a.md"]);
  const approvedBefore = await G.resolve(repo, "team-approved");
  const s2 = await G.syncFrom(repo, "team-approved", "main");
  check("conflicting sync refused", s2 !== null && !s2.ok && s2.reason === "conflict", JSON.stringify(s2));
  check("approved unmoved after conflicting sync", (await G.resolve(repo, "team-approved")) === approvedBefore);

  // 8. Ignored files the scripts need are linked into a run; tracked ones are not.
  fs.writeFileSync(path.join(repo, ".gitignore"), ".env\nresearch/acme/radar/work/\n/website\n");
  fs.mkdirSync(path.join(repo, "website/app"), { recursive: true });
  fs.writeFileSync(path.join(repo, "website/app/page.tsx"), "x");
  await G.git(repo, ["add", ".gitignore"]);
  await G.git(repo, ["commit", "--quiet", "-m", "ignore"]);
  fs.writeFileSync(path.join(repo, ".env"), "KEY=1\n");
  fs.mkdirSync(path.join(repo, "research/acme/radar/work"), { recursive: true });
  fs.writeFileSync(path.join(repo, "research/acme/radar/work/state.json"), "{}");
  fs.mkdirSync(path.join(repo, "research/acme/tracked/work"), { recursive: true });
  fs.writeFileSync(path.join(repo, "research/acme/tracked/work/kept.md"), "x");
  await G.git(repo, ["add", "research/acme/tracked"]);
  await G.git(repo, ["commit", "--quiet", "-m", "tracked work dir"]);
  await G.git(repo, ["update-ref", "refs/heads/team-approved", "main"]);
  const w7 = await G.createWorktree(repo, wts, "intel", "r7", "team-approved");
  check(".env linked", fs.lstatSync(path.join(w7.dir, ".env")).isSymbolicLink());
  check("ignored work dir linked", fs.lstatSync(path.join(w7.dir, "research/acme/radar/work")).isSymbolicLink());
  check("ignored site clone linked", fs.lstatSync(path.join(w7.dir, "website")).isSymbolicLink() && w7.linked.includes("website"));
  check("tracked work dir left alone", !fs.lstatSync(path.join(w7.dir, "research/acme/tracked/work")).isSymbolicLink());
  check("links are not changes", (await G.changedPaths(w7.dir, w7.linked)).length === 0, JSON.stringify(await G.changedPaths(w7.dir, w7.linked)));
  // bubblewrap's empty mount points under protected names are not changes; a written one is.
  fs.writeFileSync(path.join(w7.dir, ".bashrc"), "");
  fs.mkdirSync(path.join(w7.dir, "research/acme"), { recursive: true });
  fs.writeFileSync(path.join(w7.dir, "research/acme/.mcp.json"), "");
  check("sandbox mount points are not changes", (await G.changedPaths(w7.dir, w7.linked)).length === 0, JSON.stringify(await G.changedPaths(w7.dir, w7.linked)));
  fs.writeFileSync(path.join(w7.dir, ".bashrc"), "export X=1\n");
  check("a written protected file is a change", (await G.changedPaths(w7.dir, w7.linked)).includes(".bashrc"));
  await G.removeWorktree(repo, w7);

  // 9. A dead run's worktree and branch are cleaned up; a live run's are left.
  const dead = await G.createWorktree(repo, wts, "intel", "dead-1", "team-approved");
  const alive = await G.createWorktree(repo, wts, "intel", "alive-1", "team-approved");
  const removed = await G.reconcile(repo, wts, new Set(["alive-1"]));
  check("dead worktree removed", !fs.existsSync(dead.dir), JSON.stringify(removed));
  check("dead branch removed", (await G.resolve(repo, `refs/heads/${dead.branch}`)) === null);
  check("live worktree kept", fs.existsSync(alive.dir));
  check("live branch kept", (await G.resolve(repo, `refs/heads/${alive.branch}`)) !== null);
  await G.removeWorktree(repo, alive);

  // 10. A test base branch gets its own approved branch, started from it, and main stays put.
  await G.git(repo, ["branch", "engine/x", "main"]);
  fs.writeFileSync(path.join(repo, "skill.md"), "new skill\n");
  await G.git(repo, ["add", "skill.md"]);
  await G.git(repo, ["commit", "--quiet", "-m", "on main for now"]);
  await G.git(repo, ["update-ref", "refs/heads/engine/x", "HEAD"]);
  await G.git(repo, ["reset", "--quiet", "--hard", "HEAD~1"]);
  const mainNow = await G.resolve(repo, "main");
  await G.ensureApprovedBranch(repo, "team-approved-test", "engine/x");
  check("test approved branch starts at the base", (await G.resolve(repo, "team-approved-test")) === (await G.resolve(repo, "engine/x")));
  check("base's skill visible to a run", (await G.showFile(repo, "team-approved-test", "skill.md")) === "new skill");
  check("main has no test skill", (await G.showFile(repo, "main", "skill.md")) === null);
  check("main unmoved by test base", (await G.resolve(repo, "main")) === mainNow);

  // 11. The roster refuses a test base that would land on the real approved branch.
  const rf = path.join(tmp, "roster.yaml");
  fs.writeFileSync(rf, "base_branch: engine/x\n");
  let refused = false;
  try { loadRoster(rf); } catch { refused = true; }
  check("base_branch alone refused", refused);
  fs.writeFileSync(rf, "base_branch: engine/x\napproved_branch: team-approved-test\n");
  const r = loadRoster(rf);
  check("base_branch with own approved branch read", r.baseBranch === "engine/x" && r.approvedBranch === "team-approved-test");
  check("default base is main", loadRoster(path.join(tmp, "absent.yaml")).baseBranch === "main");

  // 12. Two runs from one tip each add a ledger row: both land, every ID is unique,
  // and the second run's tags follow its row. A source already landed is not added twice.
  const L = "research/acme/spec/source-ledger.md";
  const head12 = "## Source Ledger\n\n| ID | Source | URL | Retrieved | Short |\n|---|---|---|---|---|\n| S1 | One (Tier A) | https://one.example | 2026-11-01 | one |\n";
  fs.mkdirSync(path.join(repo, "research/acme/spec"), { recursive: true });
  fs.writeFileSync(path.join(repo, L), head12);
  await G.git(repo, ["add", L]);
  await G.git(repo, ["commit", "--quiet", "-m", "ledger"]);
  await G.git(repo, ["update-ref", "refs/heads/team-approved", "main"]);
  const row = (id: string, url: string) => `| ${id} | Page (Tier B) | ${url} | 2026-11-01 | page |\n`;
  const ra = await G.createWorktree(repo, wts, "intel", "ra", "team-approved");
  const rb = await G.createWorktree(repo, wts, "strategist", "rb", "team-approved");
  const rc = await G.createWorktree(repo, wts, "content", "rc", "team-approved");
  fs.writeFileSync(path.join(ra.dir, L), head12 + row("S2", "https://two.example"));
  fs.writeFileSync(path.join(ra.dir, "fa.md"), "A claim [S2].\n");
  fs.writeFileSync(path.join(rb.dir, L), head12 + row("S2", "https://three.example"));
  fs.writeFileSync(path.join(rb.dir, "fb.md"), "Another claim [S2], and an old one [S1].\n");
  fs.writeFileSync(path.join(rb.dir, "scratch.md"), "dropped\n");
  fs.writeFileSync(path.join(rc.dir, L), head12 + row("S2", "https://www.two.example/"));
  fs.writeFileSync(path.join(rc.dir, "fc.md"), "Same source [S2].\n");
  for (const w of [ra, rb, rc]) await G.commitOwned(w, (p) => p !== "scratch.md", w.branch);
  const regs = [L];
  check("first ledger run needs nothing", JSON.stringify(await G.catchUpRegisters(repo, ra, "team-approved", regs)) === JSON.stringify({ ok: true, renumbered: [] }));
  check("first ledger run lands", (await G.land(repo, "team-approved", ra.branch, "ra")).ok);
  const cb = await G.catchUpRegisters(repo, rb, "team-approved", regs);
  check("second run renumbered", cb.ok && cb.renumbered.join() === "S2->S3", JSON.stringify(cb));
  check("second ledger run lands", (await G.land(repo, "team-approved", rb.branch, "rb")).ok);
  const cc = await G.catchUpRegisters(repo, rc, "team-approved", regs);
  check("known source maps to its row", cc.ok && cc.renumbered.length === 0, JSON.stringify(cc));
  check("third ledger run lands", (await G.land(repo, "team-approved", rc.branch, "rc")).ok);
  const led = (await G.showFile(repo, "team-approved", L)) ?? "";
  const ids = [...led.matchAll(/^\| (S\d+) \|/gm)].map((m) => m[1]);
  check("ledger IDs unique and in order", ids.join() === "S1,S2,S3", led);
  check("second source kept", /\| S3 \| Page \(Tier B\) \| https:\/\/three\.example/.test(led), led);
  check("second run's tag follows its row", (await G.showFile(repo, "team-approved", "fb.md")) === "Another claim [S3], and an old one [S1].");
  check("first run's tag untouched", (await G.showFile(repo, "team-approved", "fa.md")) === "A claim [S2].");
  check("same source cites the landed row", (await G.showFile(repo, "team-approved", "fc.md")) === "Same source [S2].");
  check("dropped file never lands", (await G.showFile(repo, "team-approved", "scratch.md")) === null);
  for (const w of [ra, rb, rc]) await G.removeWorktree(repo, w);

  // 13. Another conflict alongside the ledger still stops the landing.
  const rd = await G.createWorktree(repo, wts, "intel", "rd", "team-approved");
  const re2 = await G.createWorktree(repo, wts, "intel", "re", "team-approved");
  const now13 = (await G.showFile(repo, "team-approved", L)) + "\n";
  fs.writeFileSync(path.join(rd.dir, L), now13 + row("S4", "https://four.example"));
  fs.writeFileSync(path.join(rd.dir, "a.md"), "rd\n");
  fs.writeFileSync(path.join(re2.dir, L), now13 + row("S4", "https://five.example"));
  fs.writeFileSync(path.join(re2.dir, "a.md"), "re\n");
  for (const w of [rd, re2]) await G.commitOwned(w, () => true, w.branch);
  check("rd lands", (await G.land(repo, "team-approved", rd.branch, "rd")).ok);
  const tip13 = await G.resolve(repo, "team-approved");
  const ce = await G.catchUpRegisters(repo, re2, "team-approved", regs);
  check("real conflict still refused", !ce.ok && /a\.md/.test(ce.detail), JSON.stringify(ce));
  check("approved unmoved by refused catch-up", (await G.resolve(repo, "team-approved")) === tip13);
  for (const w of [rd, re2]) await G.removeWorktree(repo, w);

  // 14. Ignored raw/ inputs are linked like work/ dirs.
  fs.writeFileSync(path.join(repo, ".gitignore"), ".env\nresearch/acme/radar/work/\nresearch/*/paid-media/raw/\n");
  await G.git(repo, ["commit", "--quiet", "-am", "ignore raw"]);
  await G.git(repo, ["update-ref", "refs/heads/team-approved", "main"]);
  fs.mkdirSync(path.join(repo, "research/acme/paid-media/raw"), { recursive: true });
  fs.writeFileSync(path.join(repo, "research/acme/paid-media/raw/report.csv"), "campaign,spend\n");
  const rr = await G.createWorktree(repo, wts, "demand", "rr", "team-approved");
  check("ignored raw dir linked", fs.existsSync(path.join(rr.dir, "research/acme/paid-media/raw/report.csv")) && fs.lstatSync(path.join(rr.dir, "research/acme/paid-media/raw")).isSymbolicLink());
  check("raw link is not a change", (await G.changedPaths(rr.dir, rr.linked)).length === 0);
  await G.removeWorktree(repo, rr);

  // 15. publish: approved work reaches the remote's main, as a fast-forward, with retries, and a
  // conflict goes to a branch of its own while the approved branch follows the remote.
  const origin = path.join(tmp, "origin.git");
  const srv = path.join(tmp, "srv");
  const mac = path.join(tmp, "mac");
  await G.git(tmp, ["init", "--quiet", "--bare", "-b", "main", origin]);
  await G.git(tmp, ["clone", "--quiet", repo, mac]);
  await G.git(mac, ["push", "--quiet", origin, "HEAD:refs/heads/main"]);
  await G.git(tmp, ["clone", "--quiet", origin, srv]);
  await G.git(mac, ["remote", "set-url", "origin", origin]);
  await G.git(mac, ["fetch", "--quiet", "origin"]);
  const srvWts = path.join(tmp, "srv-wt");
  const landRun = async (id: string, file: string, text: string, message = id) => {
    await G.ensureApprovedBranch(srv, "team-approved");
    await G.syncFrom(srv, "team-approved", "main");
    const w = await G.createWorktree(srv, srvWts, "content", id, "team-approved");
    fs.mkdirSync(path.dirname(path.join(w.dir, file)), { recursive: true });
    fs.writeFileSync(path.join(w.dir, file), text);
    await G.commitOwned(w, () => true, id);
    const l = await G.land(srv, "team-approved", w.branch, message);
    await G.removeWorktree(srv, w);
    return l;
  };
  check("p1 lands", (await landRun("p1", "p.md", "one\n")).ok);
  const p1 = await G.publish(srv, "team-approved", { runId: "p1" });
  check("publish fast-forwards the remote", p1.ok && (await G.git(origin, ["rev-parse", "main"])) === (p1.ok ? p1.sha : ""), JSON.stringify(p1));
  check("published file on remote main", (await G.showFile(origin, "main", "p.md")) === "one");
  check("server checkout moved with it", fs.readFileSync(path.join(srv, "p.md"), "utf8") === "one\n");
  check("approved branch is main after publish", (await G.resolve(srv, "team-approved")) === (await G.resolve(srv, "main")));
  check("nothing new: next sync is a no-op", (await G.syncFrom(srv, "team-approved", "main")) === null);

  // The Mac pushes something else; the server's next publish merges onto it.
  await G.git(mac, ["pull", "--quiet", "--ff-only", "origin", "main"]);
  fs.writeFileSync(path.join(mac, "mac.md"), "from the mac\n");
  await G.git(mac, ["add", "mac.md"]);
  await G.git(mac, ["commit", "--quiet", "-m", "mac work"]);
  await G.git(mac, ["push", "--quiet", "origin", "HEAD:main"]);
  const who = trailers({ surface: "web", email: "colleague@example.com" }, "ceo@example.com (in conversation)");
  check("p2 lands", (await landRun("p2", "q.md", "two\n", `team: land content run p2\n\nthe task\n\n${who}`)).ok);
  const landMsg = await G.git(srv, ["log", "-1", "--format=%(trailers:key=Requested-by,key=Approved-by)", "team-approved"]);
  check("land commit carries the trailers", landMsg.includes("Requested-by: colleague@example.com") && landMsg.includes("Approved-by: ceo@example.com (in conversation)"), landMsg);
  const p2 = await G.publish(srv, "team-approved", { runId: "p2" });
  check("publish merges onto a moved remote", p2.ok && (await G.showFile(origin, "main", "mac.md")) === "from the mac" && (await G.showFile(origin, "main", "q.md")) === "two", JSON.stringify(p2));
  const mergeMsg = await G.git(origin, ["log", "-1", "--format=%B", "main"]);
  check("publish merge carries the trailers of what it brings", mergeMsg.includes("Requested-by: colleague@example.com") && mergeMsg.includes("Approved-by: ceo@example.com (in conversation)"), mergeMsg);

  // A push rejected because the remote moved in between is refetched and retried.
  check("p3 lands", (await landRun("p3", "r.md", "three\n")).ok);
  await G.git(mac, ["pull", "--quiet", "--ff-only", "origin", "main"]);
  let raced = false;
  const p3 = await G.publish(srv, "team-approved", {
    runId: "p3",
    testOnlyBeforePush: async (attempt) => {
      if (attempt !== 1) return;
      fs.writeFileSync(path.join(mac, "race.md"), "raced\n");
      await G.git(mac, ["add", "race.md"]);
      await G.git(mac, ["commit", "--quiet", "-m", "race"]);
      await G.git(mac, ["push", "--quiet", "origin", "HEAD:main"]);
      raced = true;
    },
  });
  check("rejected push retried", raced && p3.ok && (await G.showFile(origin, "main", "race.md")) === "raced" && (await G.showFile(origin, "main", "r.md")) === "three", JSON.stringify(p3));

  // A clash with the remote goes to team-conflict/<run>, and the approved branch follows the remote.
  await G.git(mac, ["pull", "--quiet", "--ff-only", "origin", "main"]);
  fs.writeFileSync(path.join(mac, "p.md"), "mac edit\n");
  await G.git(mac, ["commit", "--quiet", "-am", "mac edits p.md"]);
  await G.git(mac, ["push", "--quiet", "origin", "HEAD:main"]);
  const remoteBefore = await G.git(origin, ["rev-parse", "main"]);
  check("p4 lands", (await landRun("p4", "p.md", "server edit\n")).ok);
  const approvedP4 = await G.resolve(srv, "team-approved");
  const p4 = await G.publish(srv, "team-approved", { runId: "p4" });
  check("conflict reported with a branch", !p4.ok && p4.reason === "conflict" && p4.branch === "team-conflict/p4", JSON.stringify(p4));
  check("remote main untouched by conflict", (await G.git(origin, ["rev-parse", "main"])) === remoteBefore);
  check("conflict branch holds the work", (await G.git(origin, ["rev-parse", "team-conflict/p4"])) === approvedP4);
  check("approved branch follows the remote", (await G.resolve(srv, "team-approved")) === remoteBefore);

  // 16. The checkout follows a publish only when no service code changed: the sync timer moves it
  // onto code, because it builds and checks what it brings in.
  check("service code: console source", G.touchesServiceCode(["control-panel/app/page.tsx"]));
  check("service code: agent card", G.touchesServiceCode([".cline/agents/web.md"]));
  check("service code: roster", G.touchesServiceCode(["research/acme/team/roster.yaml"]));
  check("not service code: docs and research", !G.touchesServiceCode(["control-panel/docs/x.md", "control-panel/deploy/box.sh", "research/acme/a.md", "website/page.tsx"]));
  check("p6 lands", (await landRun("p6", "control-panel/docs/note.md", "doc\n")).ok);
  const p6 = await G.publish(srv, "team-approved", { runId: "p6" });
  check("docs-only publish moves the checkout", p6.ok && fs.existsSync(path.join(srv, "control-panel/docs/note.md")), JSON.stringify(p6));
  const srvMain = await G.resolve(srv, "main");
  check("p5 lands", (await landRun("p5", "control-panel/x.ts", "code\n")).ok);
  const p5 = await G.publish(srv, "team-approved", { runId: "p5" });
  check("code publish reaches the remote", p5.ok && (await G.showFile(origin, "main", "control-panel/x.ts")) === "code", JSON.stringify(p5));
  check("code publish leaves the checkout", !fs.existsSync(path.join(srv, "control-panel/x.ts")) && (await G.resolve(srv, "main")) === srvMain);
  check("approved branch still follows the remote", p5.ok && (await G.resolve(srv, "team-approved")) === p5.sha);

  // 17. A conversation: turn one's change is held on team-thread/<key>, saved work moves on
  // underneath it, turn two rebuilds the same directory from the held branch, and only the
  // conversation's own change is pending when it saves.
  {
    const wip = "team-thread/tK";
    const t1 = await G.createWorktree(repo, wts, "strategist", "c1", "team-approved", "tK");
    fs.writeFileSync(path.join(t1.dir, "talk.md"), "draft\n");
    const k1 = await G.commitOwned(t1, () => true, "c1");
    await G.git(repo, ["update-ref", `refs/heads/${wip}`, k1.sha!]);
    await G.removeWorktree(repo, t1);
    check("held change is not saved", (await G.showFile(repo, "team-approved", "talk.md")) === null);
    const other = await G.createWorktree(repo, wts, "content", "c-other", "team-approved");
    fs.writeFileSync(path.join(other.dir, "other.md"), "theirs\n");
    await G.commitOwned(other, () => true, "c-other");
    check("other work lands meanwhile", (await G.land(repo, "team-approved", other.branch, "other")).ok);
    await G.removeWorktree(repo, other);
    check("saved work is brought into the conversation", (await G.land(repo, wip, "team-approved", "catch up")).ok);
    const t2 = await G.createWorktree(repo, wts, "strategist", "c2", wip, "tK");
    check("same directory every turn", t2.dir === path.join(wts, "tK"));
    check("turn two sees its draft and the saved work", fs.readFileSync(path.join(t2.dir, "talk.md"), "utf8") === "draft\n" && fs.existsSync(path.join(t2.dir, "other.md")));
    const pending = await G.changedSince(repo, "team-approved", t2.base);
    check("only the conversation's change is pending", pending.join() === "talk.md", pending.join());
    const k2 = await G.commitOwned(t2, () => true, "c2");
    check("save lands the held draft", (await G.land(repo, "team-approved", k2.sha ? t2.branch : wip, "save")).ok && (await G.showFile(repo, "team-approved", "talk.md")) === "draft");
    await G.removeWorktree(repo, t2);
    await G.git(repo, ["branch", "-D", wip]);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failed ? `git: ${failed} failed` : "git: all pass");
  if (failed) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
