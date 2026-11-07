import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { codesFrom, findLeaks, fixMechanical, gateText, isRewriteOf, stripLeaks } from "./reader.ts";

/**
 * The reader gate, tested on text agents really wrote. Fixtures are lines from
 * the 2026-11-02 briefing and the 2026-11-03 radar findings, held here so the
 * test does not depend on company data.
 */

const plan = [
  "| O1 | Grow the audience the weekly update reaches | manual | 59 | growth | 2027-01-31 |",
  "| O3 | Get cited by an answer engine | x | none | any | 2027-01-31 |",
  "| W1 | Weekly update: scan, publish the change log entry | O1, O4 | maintainer | x | x | x | x | x |",
  "| W4 | Answer-engine and search readiness: baseline `geo-audit` sweep | O2, O3 | x | x | x | x | x | x |",
  "| W5 | X test | O1 | `social` | x | x | x | x | x |",
  "| X1 | 2026-11-02 | Decide who runs W1, W5 and the W4 site fixes: enable `social` and `web`, or reassign | W1 | user | C | x | open | | |",
].join("\n");
const codes = codesFrom(plan);
assert.equal(codes.W1, "Weekly update");
assert.equal(codes.W4, "Answer-engine and search readiness");
assert.equal(codes.O3, "Get cited by an answer engine");
assert.equal(codes.X1, "Decide who runs Weekly update, X test and the Answer-engine and search readiness site...");

const ctx = {
  names: { strategist: "Strategy", intel: "Market Intel", social: "Social", web: "Website", search: "Search" },
  codes,
  sources: { S1: { name: "Acme home page", url: "https://acme.example/" } },
  assumptions: { A6: "media, analysts and influencers amplify a weekly sourced update" },
};

// Real lines from the briefing. After the gate each must carry no backend term.
const briefing = [
  "LinkedIn is the only channel sending readers: 12 of 40 weekly visitors [Inferred] (`research/acme/site-ops/acme.example/reports/2026-11-02-weekly.md`).",
  "The most urgent finding is structural: the plan gives W1 and W5 to `social` and W4's site fixes to `web`, and neither agent is enabled in `research/acme/team/roster.yaml`.",
  "The site itself is primary evidence of what it publishes [S1].",
  "Search, answer engines and amplifiers have produced almost nothing yet, and no `geo-audit` sweep has run, so O3 has no value.",
  "1. A6, that media, analysts and influencers amplify a weekly sourced update [A6].",
  "No ledger row is stale by evidence. `gtm.py verify` shows no stale pin on the operating plan.",
  "Values come from `gtm.py validate`, `kpi-targets.json` and the `geo-audit` summary run today.",
];
for (const line of briefing) {
  const out = fixMechanical(line, ctx);
  assert.deepEqual(findLeaks(out, ctx), [], `left a leak in: ${out}`);
}
assert.equal(
  fixMechanical(briefing[0], ctx),
  "LinkedIn is the only channel sending readers: 12 of 40 weekly visitors.",
);
assert.match(fixMechanical(briefing[1], ctx), /gives the "Weekly update" work and the "X test" work to Social/);
assert.match(fixMechanical(briefing[1], ctx), /enabled in the team settings\.$/);
assert.equal(fixMechanical(briefing[2], ctx), "The site itself is primary evidence of what it publishes [Acme home page](https://acme.example/).");
assert.match(fixMechanical(briefing[3], ctx), /no AI-answer check has run, so the "Get cited by an answer engine" goal has no value/);
assert.match(fixMechanical(briefing[5], ctx), /the document check shows/i);

// Real lines from the radar findings.
const findings = [
  "Owner: `content`. Brief 1 goes to `content-writer` once the dated move log has primary sources (Class C).",
  "Hand to `intel` for a `deep-research` plan-only brief on the vendor churn claims.",
];
for (const line of findings) assert.deepEqual(findLeaks(fixMechanical(line, ctx), ctx), [], fixMechanical(line, ctx));

// Ordinary English that happens to use an agent or skill word passes untouched.
const plain = [
  "The content of the page is thin, and the search for a neutral guide found none.",
  "Our strategy is to publish weekly. The web is full of vendor guides.",
  "Intel from three readers says the update is useful.",
  "Read it here: https://acme.example/research/tools/cursor.md",
  "[Weekly report](https://example.com/research/acme/x.md) is attached.",
];
for (const line of plain) {
  assert.deepEqual(findLeaks(line, ctx), [], line);
  assert.equal(fixMechanical(line, ctx), line);
}

// Machine identifiers the runtime used to send.
const runtime = [
  "Landed on `team-approved` as 1a9c282f. Branch team/strategist/r-1a2b3c4d removed.",
  "[ch-weekly-plan-2026-11-03T09:00 · r-1a2b3c4d · `intel->content`] *intel* asks *content*, Class B",
  "Fired `weekly-plan` for *head-of-marketing* (Class A) as weekly-plan-now-1762160000000.",
  "Run `uv run .cline/shared/scripts/gtm.py harvest --pages 10` first.",
];
for (const line of runtime) {
  const out = stripLeaks(line, ctx);
  assert.deepEqual(findLeaks(out, ctx).filter((l) => l.kind !== "agent-id"), [], `left: ${out}`);
  assert.doesNotMatch(out, /team-approved|r-1a2b3c4d|1a9c282f|gtm\.py|Class [ABC]|->/, out);
}

// The full gate: the rewrite is used when it comes back clean, and the strip when not.
const leaky = "Under W9, `foo/bar.md` and Class A apply.";
assert.equal(await gateText(leaky, ctx, async () => "Under the new plan, the work is routine."), "Under the new plan, the work is routine.");
const stripped = await gateText(leaky, ctx, async () => null);
assert.doesNotMatch(stripped, /foo\/bar|Class A/);
// A rewrite that declines or comments is not used: the strip goes out instead.
const refused = await gateText(leaky, ctx, async () => "I can't finish that rewrite here, so I've stopped. I can help with a different version or another task.");
assert.doesNotMatch(refused, /can't finish|rewrite/);
assert.doesNotMatch(refused, /foo\/bar|Class A/);
const long = "The change adds one line at the end of the Voice section and nothing else. ".repeat(6) + "See `research/x/brand.md`.";
assert.equal(isRewriteOf(long, "Fine."), false, "a rewrite far shorter than the message is not used");
assert.equal(isRewriteOf(long, long.replace(" See `research/x/brand.md`.", "")), true);

// Frontmatter never reaches the user.
assert.equal(fixMechanical("---\ndate: 2026-11-02\n---\n# Title\nBody", ctx), "# Title\nBody");

// A skill name before the noun it modifies reads as a modifier, not as a phrase with its own article.
assert.equal(fixMechanical("Weekly site-ops report: acme.example", ctx), "Weekly website report: acme.example");
assert.equal(fixMechanical("The `geo-audit` findings are in.", ctx), "The AI-answer findings are in.");
assert.equal(fixMechanical("No `geo-audit` sweep has run.", ctx), "No AI-answer check has run.");
// Lines from the operating plan: a cadence word moves in front, an assumption is named once,
// and the planning skill as an actor is the Head of Marketing.
assert.equal(fixMechanical("taken in the order of the seven fixes in the 2026-11-02 `site-ops` weekly report.", ctx), "taken in the order of the seven fixes in the 2026-11-02 weekly website report.");
assert.equal(fixMechanical("(`site-ops` weekly report)", ctx), "(weekly website report)");
assert.equal(fixMechanical("which fits assumption A6.", ctx), "which fits the assumption that media, analysts and influencers amplify a weekly sourced update.");
assert.equal(fixMechanical("Strategy bet A6, unproven.", ctx), "Strategy bet the assumption that media, analysts and influencers amplify a weekly sourced update, unproven.");
assert.equal(fixMechanical("Proposed by `cmo` in Plan mode.", ctx), "Proposed by the Head of Marketing in Plan mode.");
assert.equal(fixMechanical("First `cmo` Review briefing", ctx), "First marketing plan Review briefing");
// The live documents, when this is a company clone: every line of the briefing passes
// the rules plus the strip with no path, tag, command or branch left.
const root = path.resolve(import.meta.dirname, "../..");
for (const rel of ["research/acme/cmo/2026-11-02.md", "research/content/2026-11-03/findings.md"]) {
  const file = path.join(root, rel);
  if (!fs.existsSync(file)) continue;
  const out = stripLeaks(fs.readFileSync(file, "utf8"), ctx);
  const hard = findLeaks(out, ctx).filter((l) => ["path", "source-tag", "assumption-tag", "command", "branch", "commit", "run-id", "frontmatter"].includes(l.kind));
  assert.deepEqual(hard, [], `${rel}: ${hard.map((l) => l.text).join(" | ")}`);
}

console.log("reader: all pass");
