import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The split save: which files wait for an approver (exceptions.ts), and splitting held work so
 * the routine part lands and only the protected part stays held (git.ts splitHeld), against a
 * throwaway repository. No Slack and no model. npm test.
 */

process.env.COMPANY_SLUG = "acme";

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const main = async () => {
  const E = await import("./exceptions.ts");
  const G = await import("./git.ts");

  // The list.
  for (const f of ["strategy.md", "strategy.reader.md", "company_specification.md", "website/src/app/globals.css", "website/content/blog/a-post.md", "research/acme/brand-kit/brand-contract.md", "research/acme/campaigns/plan.md", "research/acme/campaigns/plan.reader.md", "research/acme/kpi-targets.json"]) {
    check(`${f} waits for an approver`, E.isException(f));
  }
  for (const f of ["research/acme/spec/source-ledger.md", "research/content/drafts/a-post.md", "research/acme/campaigns/budget.md", "research/acme/campaigns/q1-launch.md", "research/acme/intel/report.md", "websites.md"]) {
    check(`${f} saves freely`, !E.isException(f));
  }
  check("names read as a list", E.namesOf(["strategy.md", "website/a.md", "website/b.md", "research/x.md"]) === "the strategy and the website", E.namesOf(["strategy.md", "website/a.md", "website/b.md"]));
  check("three names", E.namesOf(["strategy.md", "company_specification.md", "website/a"]) === "the strategy, the company specification and the website");

  // The split.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-split-"));
  const repo = path.join(tmp, "repo");
  fs.mkdirSync(repo);
  const write = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), text);
  };
  await G.git(repo, ["init", "--quiet", "-b", "main"]);
  write("strategy.md", "one\n");
  write("report.md", "one\n");
  write("old.md", "one\n");
  write("other.md", "one\n");
  await G.git(repo, ["add", "."]);
  await G.git(repo, ["commit", "--quiet", "-m", "init"]);
  await G.ensureApprovedBranch(repo, "team-approved");

  // Held work: a routine edit, a deleted routine file, a new routine file and a strategy change.
  await G.git(repo, ["branch", "team-thread/k", "team-approved"]);
  await G.git(repo, ["switch", "--quiet", "team-thread/k"]);
  write("strategy.md", "two\n");
  write("report.md", "two\n");
  write("new.md", "new\n");
  fs.rmSync(path.join(repo, "old.md"));
  await G.git(repo, ["add", "-A"]);
  await G.git(repo, ["commit", "--quiet", "-m", "held"]);
  await G.git(repo, ["switch", "--quiet", "main"]);

  // Meanwhile the approved branch saves an unrelated change.
  const wt = await G.createWorktree(repo, path.join(tmp, "wt"), "x", "r0", "team-approved");
  fs.writeFileSync(path.join(wt.dir, "other.md"), "two\n");
  await G.commitOwned(wt, () => true, "elsewhere");
  check("unrelated change lands", (await G.land(repo, "team-approved", wt.branch, "elsewhere")).ok);

  const s = await G.splitHeld(repo, "team-approved", "team-thread/k", (f) => !E.isException(f), "routine part");
  check("split made", s.ok, JSON.stringify(s));
  if (s.ok) {
    check("free part names the routine files", [...s.freeFiles].sort().join() === "new.md,old.md,report.md", s.freeFiles.join());
    check("rest names the strategy only", s.restFiles.join() === "strategy.md", s.restFiles.join());
    check("free part has the routine edit", (await G.showFile(repo, s.free, "report.md")) === "two");
    check("free part has the new file", (await G.showFile(repo, s.free, "new.md")) === "new");
    check("free part drops the deleted file", (await G.showFile(repo, s.free, "old.md")) === null);
    check("free part leaves the strategy alone", (await G.showFile(repo, s.free, "strategy.md")) === "one");
    check("free part keeps work saved meanwhile", (await G.showFile(repo, s.free, "other.md")) === "two");
    await G.git(repo, ["update-ref", "refs/heads/team-split/r1", s.free]);
    const l = await G.land(repo, "team-approved", "team-split/r1", "land routine");
    check("free part lands", l.ok);
    check("strategy not saved", (await G.showFile(repo, "team-approved", "strategy.md")) === "one");
    await G.git(repo, ["update-ref", "refs/heads/team-thread/k", s.rest]);
    // What just landed comes in at once, so a later turn finds nothing to bring in and the pin holds.
    check("bring-in after the split", (await G.land(repo, "team-thread/k", "team-approved", "bring in")).ok);
    check("later turn leaves the branch alone", await G.isAncestor(repo, "team-approved", "team-thread/k"));
    check("held now is the strategy only", (await G.changedSince(repo, "team-approved", "team-thread/k")).join() === "strategy.md");
    const later = await G.land(repo, "team-approved", "team-thread/k", "approved later");
    check("held part lands on approval", later.ok && (await G.showFile(repo, "team-approved", "strategy.md")) === "two");
    check("routine part survives the later landing", (await G.showFile(repo, "team-approved", "report.md")) === "two" && (await G.showFile(repo, "team-approved", "other.md")) === "two");
  }

  // A conflict with what landed meanwhile refuses the split and moves nothing.
  await G.git(repo, ["branch", "team-thread/c", "team-approved"]);
  const w2 = await G.createWorktree(repo, path.join(tmp, "wt"), "x", "r2", "team-thread/c");
  fs.writeFileSync(path.join(w2.dir, "report.md"), "mine\n");
  fs.writeFileSync(path.join(w2.dir, "strategy.md"), "mine\n");
  await G.commitOwned(w2, () => true, "held c");
  await G.git(repo, ["update-ref", "refs/heads/team-thread/c", await G.git(w2.dir, ["rev-parse", "HEAD"])]);
  const w3 = await G.createWorktree(repo, path.join(tmp, "wt"), "x", "r3", "team-approved");
  fs.writeFileSync(path.join(w3.dir, "report.md"), "theirs\n");
  await G.commitOwned(w3, () => true, "theirs");
  await G.land(repo, "team-approved", w3.branch, "theirs");
  const tipBefore = await G.resolve(repo, "refs/heads/team-approved");
  const heldBefore = await G.resolve(repo, "refs/heads/team-thread/c");
  const c = await G.splitHeld(repo, "team-approved", "team-thread/c", (f) => !E.isException(f), "routine part");
  check("conflict refuses the split", !c.ok);
  check("conflict moves no branch", (await G.resolve(repo, "refs/heads/team-approved")) === tipBefore && (await G.resolve(repo, "refs/heads/team-thread/c")) === heldBefore);

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed) {
    console.error(`${failed} save-split check(s) failed`);
    process.exit(1);
  }
  console.log("save-split: all checks passed");
};

void main();
