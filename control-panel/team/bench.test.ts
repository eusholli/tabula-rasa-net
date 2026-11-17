import assert from "node:assert/strict";
import {
  blind, candidate, caseRow, classify, countable, depthShares, entrantLabel, estimateCell, globToRe, infraError, nextLabel, overall,
  parseFlags, parseSuite, parseVerdict, planCells, sameModel, winRate, type BenchCase, type Judgment, type RunScore, type TrialRow,
} from "./bench.ts";

const SUITE = `
budget_usd: 25
run_cap_usd: 3
repeats: 3
judge: { model: anthropic/claude-opus-5.5 }
anchors:
  - { harness: claude-code, model: claude-opus-5-5 }
  - { harness: strands, model: anthropic/claude-opus-5.5 }
challengers:
  - { harness: strands, model: deepseek/deepseek-v4.1-flash-1017 }
cases:
  - name: radar-harness
    agent: intel
    skill: content-radar
    base: f0ac0b8
    output: research/content/*/findings.md
    task: >
      Run today's content radar.
`;

// The suite: defaults, and the guards that catch a broken file before it spends.
const s = parseSuite(SUITE);
assert.equal(s.budgetUsd, 25);
assert.equal(s.judge.enabled, true);
assert.equal(s.cases[0].task, "Run today's content radar.");
assert.equal(s.cases[0].base, "f0ac0b8");
assert.throws(() => parseSuite("cases: []\nanchors: []"), /anchor/);
assert.throws(() => parseSuite(SUITE.replace("harness: strands, model: deep", "harness: opencode, model: deep")), /harness/);
assert.throws(() => parseSuite(SUITE.replace("name: radar-harness", "name: Radar Harness")), /lowercase/);

// Labels match the trials' own, so earlier runs line up.
assert.equal(entrantLabel(s.anchors[0]), "cc-opus");
assert.equal(entrantLabel(s.anchors[1]), "strands-opus");
assert.equal(entrantLabel(s.challengers[0]), "strands-deepseek-v4-1-flash-1017");
assert.equal(nextLabel([{ label: "cc-opus-1" } as TrialRow], "cc-opus", ["cc-opus-2"]), "cc-opus-3");

// One model under its Anthropic id and its OpenRouter slug.
assert.ok(sameModel("claude-opus-5-5", "anthropic/claude-opus-5.5"));
assert.ok(!sameModel("claude-opus-5-5", "anthropic/claude-sonnet-5.5"));

// A dated output folder matches; a nested one does not.
assert.ok(globToRe("research/content/*/findings.md").test("research/content/2026-11-17/findings.md"));
assert.ok(!globToRe("research/content/*/findings.md").test("research/content/a/b/findings.md"));

// Reuse: same harness, model, base and task count; another prompt hash or task does not; errors never count.
const c: BenchCase = s.cases[0];
const row = (o: Partial<TrialRow>): TrialRow => ({
  label: "x", model: "anthropic/claude-opus-5.5", harness: "strands", prompt: "h1", effort: null, base: "f0ac0b8",
  task: "Run today's content radar.", runId: "r", status: "rejected", files: [], at: "2026-11-17T00:00:00Z", spentUsd: 1, ...o,
});
const rows = [row({ label: "strands-opus-1" }), row({ label: "strands-opus-2", prompt: "old" }), row({ label: "strands-opus-3", status: "error" }), row({ label: "strands-opus-4", task: "Other" })];
assert.deepEqual(countable(rows, c, s.anchors[1], undefined, "h1").map((r) => r.label), ["strands-opus-1"]);
assert.deepEqual(countable([row({ label: "a", group: "bench-2026-11-17" }), row({ label: "b", group: "harness-spike" })], c, s.anchors[1], "bench-2026-11-17", "h1").map((r) => r.label), ["a"]);
// A claude-code run needs no prompt hash.
assert.equal(countable([row({ harness: "claude-code", model: "claude-opus-5-5", prompt: undefined })], c, s.anchors[0], undefined, "h1").length, 1);

// Outcomes: the score decides when there is one; otherwise why the run stopped.
const sc = (o: Partial<RunScore>): RunScore => ({ sha: "s", file: "f.md", truth: "PASS", verifiedSources: [], verifiedFigures: [], words: 10, ledgerRows: 0, ...o });
assert.equal(classify(row({}), sc({})), "pass");
assert.equal(classify(row({}), sc({ truth: "FAIL" })), "fail");
assert.equal(classify(row({ status: "stopped", reason: "error_max_turns" }), undefined), "turns");
assert.equal(classify(row({ status: "stopped", reason: "error_max_budget_usd" }), undefined), "capped");
assert.equal(classify(row({ status: "stopped" }), undefined), "no-output");
assert.equal(classify(row({}), sc({ mismatch: "ran on strands" })), "error");
// A provider's refusal is not the model's result: never counted, classed as an error.
const limited = row({ label: "strands-opus-9", status: "stopped", reason: "openai/gpt-6.1-sol is temporarily rate-limited upstream. Please retry shortly" });
assert.ok(infraError(limited));
assert.equal(classify(limited, undefined), "error");
assert.equal(countable([limited], c, s.anchors[1], undefined, "h1").length, 0);
assert.ok(!infraError(row({ status: "stopped", reason: "error_max_turns" })));
// The turn ceiling is a suite setting, 80 when unset, and must be a whole number.
assert.equal(s.maxTurns, 80);
assert.equal(parseSuite(SUITE + "max_turns: 200\n").maxTurns, 200);
assert.throws(() => parseSuite(SUITE + "max_turns: 0\n"), /max_turns/);

// Depth is a share of what all runs verified, keyed by page, so a run with nothing holds 0.
const d = depthShares({ a: sc({ verifiedSources: ["x.com/1", "y.com"], verifiedFigures: ["x.com/1|76"] }), b: sc({ verifiedSources: ["y.com"] }), c: undefined });
assert.equal(d.a, 1);
assert.equal(d.b, 1 / 3);
assert.equal(d.c, 0);

// Estimates: past spend first, then past tokens at catalogue rates with cache reads priced, never above the cap.
const price = { input: 1e-7, output: 4e-7, cacheRead: 1e-8, cacheWrite: 1e-7 };
assert.deepEqual(estimateCell(s.anchors[0], [{ harness: "claude-code", model: "anthropic/claude-opus-5.5", spentUsd: 1.6 }, { harness: "claude-code", model: "claude-opus-5-5", spentUsd: 1.4 }], null, 3), { usd: 1.5, basis: "past runs" });
const est = estimateCell(s.challengers[0], [{ harness: "strands", model: "other", tokens: { input: 100_000, output: 50_000, cacheRead: 6_000_000, cacheWrite: 0 } }], price, 3);
assert.equal(est.basis, "tokens");
assert.ok(Math.abs(est.usd - (0.01 + 0.02 + 0.06)) < 1e-9);
assert.deepEqual(estimateCell(s.challengers[0], [], null, 3), { usd: 3, basis: "cap" });

// Budget: anchors first, then one repeat of each challenger before the next, judging held back.
const cell = (anchor: boolean, repeat: number, usd: number) => ({ case: c, entrant: anchor ? s.anchors[0] : s.challengers[0], repeat, anchor, usd });
const plan = planCells([cell(false, 1, 1), cell(false, 2, 1), cell(true, 1, 2)], 4, 1);
assert.deepEqual(plan.run.map((x) => [x.anchor, x.repeat]), [[true, 1], [false, 1]]);
assert.equal(plan.dropped.length, 1);

// The judge: a verdict in JSON, a win counts 1 and a tie a half, from either side.
assert.deepEqual(parseVerdict('Sure. {"winner": "B", "why": "more named firms"}'), { winner: "B", why: "more named firms" });
assert.equal(parseVerdict('{"winner": "C"}'), null);
const j = (a: string, b: string, winner: Judgment["winner"]): Judgment => ({ a, b, winner, why: "", costUsd: 0.05, group: "g", rubric: "r" });
assert.equal(winRate("x", [j("x", "o", "A"), j("o", "x", "tie"), j("o", "x", "A")]), 0.5);
assert.equal(winRate("z", [j("x", "o", "A")]), null);

// Blinding strips frontmatter, comments, run ids and self-description, and keeps the body.
const b = blind("---\nmodel: x\n---\n# Findings\n<!-- by opus -->\nRun 2026-11-17-86601cf4 found\nmodel: deepseek\nBody.");
assert.ok(!/opus|deepseek|86601cf4|---/.test(b), b);
assert.ok(b.includes("# Findings") && b.includes("Body."));

// Rows: an anchor carries no win rate; the Ops page rows put the first anchor first.
const scores = { "cc-opus-1": sc({ verifiedSources: ["a"] }), "strands-deepseek-v4-1-flash-1017-1": sc({ truth: "FAIL" }) };
const ccRows = [row({ label: "cc-opus-1", harness: "claude-code", model: "claude-opus-5-5", prompt: undefined, spentUsd: 1.6 })];
const dsRows = [row({ label: "strands-deepseek-v4-1-flash-1017-1", model: "deepseek/deepseek-v4.1-flash-1017", spentUsd: 0.1 })];
const depth = depthShares(scores);
const js = [j("strands-deepseek-v4-1-flash-1017-1", "cc-opus-1", "B"), j("cc-opus-1", "strands-deepseek-v4-1-flash-1017-1", "A")];
const anchorRow = caseRow(c, s.anchors[0], ccRows, scores, depth, js, "d", true);
const dsRow = caseRow(c, s.challengers[0], dsRows, scores, depth, js, "d", false);
assert.equal(anchorRow.judgeWinRate, null);
assert.equal(anchorRow.truthPassRate, 1);
assert.equal(dsRow.truthPassRate, 0);
assert.equal(dsRow.judgeWinRate, 0);
assert.equal(dsRow.finishRate, 1);
const v = candidate(dsRow, anchorRow);
assert.ok(!v.ok && v.why.includes("truth below the anchor") && v.why.includes("judge win rate under 40%"));
const ops = overall([dsRow, anchorRow], [...s.anchors, ...s.challengers], "d");
assert.equal(ops[0].harness, "claude-code");
assert.equal(ops.length, 2);

// Flags.
const fl = parseFlags(["--dry-run", "--only", "radar-harness", "--catalogue", "qwen", "coder"]);
assert.equal(fl.dryRun, true);
assert.equal(fl.only, "radar-harness");
assert.deepEqual(fl.catalogue, ["qwen", "coder"]);
assert.equal(parseFlags([]).catalogue, null);

console.log("bench: all checks passed");
