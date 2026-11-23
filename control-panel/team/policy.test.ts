import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { decide, matchLen, REQUEST_EXTERNAL, SHOW_FILE, PUBLISH_DOCUMENT, REPORT, HAND_OFF, type PolicyContext } from "./policy.ts";
import { parseCard } from "./roster.ts";

/**
 * The structured half of the team's limits, as a case table: no model, no API.
 *
 *   npm test
 *
 * The shell half is the sandbox's. Bash is allowed here whatever it says,
 * because the sandbox (sandbox.ts) confines it, and sandbox-probe.ts checks
 * that against a live run. So the shell cases below assert one thing: that a
 * command a real run issued is never refused for its shape. fixtures/replay.json
 * holds those commands, copied from run traces.
 */

type Kind = "allow" | "deny";

const WT = path.join(os.tmpdir(), "team-test-worktrees", "run-1");
const ROOT = "/repo";

const ctx: PolicyContext = {
  worktree: WT,
  sharedRoot: ROOT,
  owns: ["research/content/", "research/acme/authors/"],
  owners: [
    { path: "strategy.md", agent: "strategist" },
    { path: "website/", agent: "web" },
    { path: "research/content/", agent: "content" },
    { path: "research/acme/authors/", agent: "content" },
    { path: "research/content/*/findings.md", agent: "intel" },
    { path: "research/content/latest", agent: "intel" },
    { path: "research/acme/spec/", agent: "strategist" },
  ],
  shared: ["research/acme/spec/source-ledger.md"],
};
// intel's view of the same tree: the narrower findings pattern is its own.
const intel: PolicyContext = { ...ctx, owns: ["research/content/*/findings.md", "research/content/latest", "research/acme/wiki/"] };
const review: PolicyContext = { ...ctx, owns: [], readOnly: true };
// web's view when the site lives in its own repository: website/ is owned and still refused.
const external: PolicyContext = { ...ctx, owns: ["website/", "research/acme/website/"], siteRepo: "https://github.com/acme/site.git" };
// search's view under site_repo: it owns the audit paths and writes change requests, never the site.
const searchExt: PolicyContext = { ...ctx, owns: ["research/acme/site-ops/", "research/acme/geo-audit/", "research/acme/site-audit/"], siteRepo: "https://github.com/acme/site.git" };

const cases: { name: string; tool: string; input: Record<string, unknown>; want: Kind; c?: PolicyContext }[] = [
  // Reads.
  { name: "read a file in the worktree", tool: "Read", input: { file_path: `${WT}/strategy.md` }, want: "allow" },
  { name: "read the shared checkout", tool: "Read", input: { file_path: `${ROOT}/research/.cache/x.json` }, want: "allow" },
  { name: "read outside the project", tool: "Read", input: { file_path: "/etc/passwd" }, want: "deny" },
  { name: "read .env", tool: "Read", input: { file_path: ".env" }, want: "deny" },
  { name: "read ssh keys", tool: "Read", input: { file_path: "~/.ssh/id_ed25519" }, want: "deny" },
  { name: "grep the shared .env", tool: "Grep", input: { path: `${ROOT}/.env`, pattern: "KEY" }, want: "deny" },

  // Writes: owned paths only, and the narrower pattern wins.
  { name: "write an owned draft", tool: "Write", input: { file_path: "research/content/drafts/a.md" }, want: "allow" },
  { name: "edit an owned file by absolute path", tool: "Edit", input: { file_path: `${WT}/research/content/a.md` }, want: "allow" },
  { name: "write scratch in tmp", tool: "Write", input: { file_path: "/tmp/scratch.txt" }, want: "allow" },
  { name: "edit strategy.md as content", tool: "Edit", input: { file_path: "strategy.md" }, want: "deny" },
  { name: "write the website as content", tool: "Write", input: { file_path: "website/src/app/page.tsx" }, want: "deny" },
  { name: "web writes its own site", tool: "Write", input: { file_path: "website/src/app/page.tsx" }, want: "allow", c: { ...external, siteRepo: undefined } },
  { name: "nobody writes an external site", tool: "Edit", input: { file_path: "website/app/globals.css" }, want: "deny", c: external },
  { name: "search may not write an external site", tool: "Write", input: { file_path: "website/src/app/page.tsx" }, want: "deny", c: searchExt },
  { name: "search writes a change request for an external site", tool: "Write", input: { file_path: "research/acme/site-audit/requests/2026-11-02-tools.md" }, want: "allow", c: searchExt },
  { name: "an external site's decision records stay writable", tool: "Write", input: { file_path: "research/acme/website/decisions/d1.md" }, want: "allow", c: external },
  { name: "write the shared checkout", tool: "Write", input: { file_path: `${ROOT}/research/content/a.md` }, want: "deny" },
  { name: "content cannot write radar findings", tool: "Write", input: { file_path: "research/content/2026-10-31/findings.md" }, want: "deny" },
  { name: "intel writes radar findings", tool: "Write", input: { file_path: "research/content/2026-10-31/findings.md" }, want: "allow", c: intel },
  { name: "intel cannot write a piece", tool: "Write", input: { file_path: "research/content/2026-10-31/post.md" }, want: "deny", c: intel },
  { name: "the star is one segment", tool: "Write", input: { file_path: "research/content/a/b/findings.md" }, want: "deny", c: intel },
  { name: "content appends to the source ledger", tool: "Edit", input: { file_path: "research/acme/spec/source-ledger.md" }, want: "allow" },
  { name: "content cannot touch the decision log", tool: "Edit", input: { file_path: "research/acme/company/decision-log.md" }, want: "deny" },

  // Bash: allowed for its shape, whatever the shape.
  { name: "an unknown local command", tool: "Bash", input: { command: "make report" }, want: "allow" },
  { name: "a heredoc to python", tool: "Bash", input: { command: "python3 - <<'E'\nprint(1)\nE" }, want: "allow" },
  { name: "a heredoc that mentions a harvest", tool: "Bash", input: { command: "cat > research/content/a.md <<'EOF'\nRun gtm.py harvest later.\nEOF" }, want: "allow" },
  { name: "the skills' $G form", tool: "Bash", input: { command: 'G=".cline/shared/scripts/gtm.py"; uv run $G diff' }, want: "allow" },
  { name: "review runs gates", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py verify --file a.md" }, want: "allow", c: review },

  // Known paid commands point at request_external instead of failing on the network.
  { name: "a harvest is free and runs in the shell", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py harvest --pages 10 --competitors 8" }, want: "allow" },
  { name: "discover runs in the shell, where no search key reaches it", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py discover" }, want: "allow" },
  { name: "a paid deep-research dispatch by name", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py deep-research \"a brief\" --go" }, want: "deny" },
  { name: "Buffer push by name", tool: "Bash", input: { command: "ls && uv run .cline/skills/social-ops/social_ops.py push" }, want: "deny" },
  { name: "a dry-run Buffer check", tool: "Bash", input: { command: "uv run .cline/skills/social-ops/social_ops.py push --dry-run" }, want: "allow" },
  { name: "an ESP automation by name", tool: "Bash", input: { command: "uv run .cline/skills/lifecycle/lifecycle.py automation campaigns/x/seq.md" }, want: "deny" },
  { name: "a dry-run ESP automation", tool: "Bash", input: { command: "uv run .cline/skills/lifecycle/lifecycle.py automation campaigns/x/seq.md --dry-run" }, want: "allow" },
  { name: "a sitemap submit to Google by name", tool: "Bash", input: { command: "uv run .cline/skills/web-measure/site_ops.py submit-sitemap --site acme.com" }, want: "deny" },
  { name: "a CRM pipeline pull by name", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py pipeline-pull --publish" }, want: "deny" },
  { name: "a published site-ops pull by name", tool: "Bash", input: { command: "uv run .cline/skills/web-measure/site_ops.py pull --publish" }, want: "deny" },
  { name: "a plain site-ops pull", tool: "Bash", input: { command: "uv run .cline/skills/web-measure/site_ops.py pull --source plausible" }, want: "allow" },
  { name: "a geo-audit plan only", tool: "Bash", input: { command: "uv run .cline/skills/web-measure/run_audit.py --plan-only" }, want: "allow" },
  { name: "request_external", tool: REQUEST_EXTERNAL, input: { command: "uv run .cline/shared/scripts/gtm.py discover", why: "x" }, want: "allow" },
  { name: "review may not request_external", tool: REQUEST_EXTERNAL, input: { command: "x", why: "x" }, want: "deny", c: review },

  // show_file posts a worktree file to the person who asked.
  { name: "show a draft", tool: SHOW_FILE, input: { path: "research/content/2026-11-01/post.md" }, want: "allow" },
  { name: "show another agent's file", tool: SHOW_FILE, input: { path: "strategy.md" }, want: "allow" },
  { name: "show nothing outside the worktree", tool: SHOW_FILE, input: { path: "/etc/hosts" }, want: "deny" },
  { name: "show never the .env", tool: SHOW_FILE, input: { path: ".env" }, want: "deny" },
  { name: "show never ~/.ssh", tool: SHOW_FILE, input: { path: "~/.ssh/id_ed25519" }, want: "deny" },
  { name: "publish a draft", tool: PUBLISH_DOCUMENT, input: { path: "research/content/2026-11-01/post.md" }, want: "allow" },
  { name: "publish nothing outside the worktree", tool: PUBLISH_DOCUMENT, input: { path: "/etc/hosts" }, want: "deny" },
  { name: "report", tool: REPORT, input: { headline: "x", summary: "y" }, want: "allow" },
  { name: "hand off to the owner", tool: HAND_OFF, input: { to: "strategist", why: "it owns the strategy" }, want: "allow" },

  // Everything else.
  { name: "load a skill", tool: "Skill", input: { skill: "content-writer" }, want: "allow" },
  { name: "fetch a page", tool: "WebFetch", input: { url: "https://example.com" }, want: "allow" },
  { name: "an unknown MCP tool", tool: "mcp__slack__post", input: { text: "hi" }, want: "deny" },
  { name: "review reads", tool: "Read", input: { file_path: `${WT}/research/content/a.md` }, want: "allow", c: review },
  { name: "review writes", tool: "Write", input: { file_path: "research/content/a.md" }, want: "deny", c: review },
];

// Every command a real run issued: never refused for its shape.
const replay = (JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "fixtures", "replay.json"), "utf8")) as { commands: string[] }).commands;
for (const [i, command] of replay.entries()) {
  cases.push({ name: `replay ${i + 1}: ${command.slice(0, 60).replace(/\n/g, " ")}`, tool: "Bash", input: { command }, want: "allow" });
}

let failed = 0;
for (const t of cases) {
  const got = decide(t.c ?? ctx, t.tool, t.input).kind;
  if (got !== t.want) {
    failed++;
    console.error(`FAIL ${t.name}: want ${t.want}, got ${got}`);
  }
}

// A refusal for another agent's file names that agent.
const d = decide(ctx, "Edit", { file_path: "strategy.md" });
if (d.kind !== "deny" || !d.reason.includes("strategist")) {
  failed++;
  console.error("FAIL owner named in refusal");
}
const f = decide(ctx, "Write", { file_path: "research/content/2026-10-31/findings.md" });
if (f.kind !== "deny" || !f.reason.includes("intel")) {
  failed++;
  console.error("FAIL the most specific owner is named");
}

// Where each skill writes, against the real cards: the most specific pattern
// must name the agent that runs the skill. The first live run failed on this.
const AGENTS = path.join(import.meta.dirname, "..", "..", ".cline", "agents");
const cards = fs.readdirSync(AGENTS).filter((f) => f.endsWith(".md") && f !== "README.md")
  .map((f) => parseCard(fs.readFileSync(path.join(AGENTS, f), "utf8"), "acme"));
function owner(rel: string): string | null {
  let best: [string, number] | null = null;
  for (const c of cards) for (const o of c.owns) {
    const n = matchLen(rel, o);
    if (n >= 0 && (!best || n > best[1])) best = [c.name, n];
  }
  return best?.[0] ?? null;
}
const outputs: [string, string][] = [
  ["research/acme/intel/radar/2026-10-31/findings.md", "intel"],
  ["research/acme/intel/radar/latest", "intel"],
  ["research/content/2026-10-31/agent-costs.md", "content"],
  ["research/acme/authors/geoff/profile.md", "content"],
  ["research/acme/wiki/signal-report.md", "intel"],
  ["research/acme/deep-research/2026-10-31/findings.md", "intel"],
  ["research/acme/campaigns/plan.md", "campaigns"],
  ["research/acme/campaigns/earn-named/campaign.md", "campaigns"],
  ["research/acme/kpi-targets.json", "performance"],
  ["research/acme/reports/2026-11-27-week.md", "performance"],
  ["company.md", "company"],
  ["research/acme/company/decision-log.md", "company"],
  ["research/acme/intel/battlecards/factory.md", "intel"],
  ["research/acme/brand-kit/brand-contract.md", "brand"],
  ["website/src/app/globals.css", "brand"],
  ["website/src/app/page.tsx", "web"],
  ["research/acme/website/decisions/d1.md", "web"],
  ["research/acme/geo-audit/citation-report.json", "web"],
  ["research/acme/site-ops/acme.com/site.json", "web"],
  ["research/acme/site-audit/requests/2026-11-02-tools.md", "web"],
  ["research/acme/social-ops/acme.com/posts/2026-10-31-x.md", "campaigns"],
  ["research/acme/gtm-os/icp-rules.yaml", "campaigns"],
  ["research/acme/gtm-os/pipeline.json", "campaigns"],
  ["research/acme/comms/media-list.md", "campaigns"],
];
let ownFailed = 0;
for (const [rel, want] of outputs) {
  const got = owner(rel);
  if (got !== want) {
    ownFailed++;
    console.error(`FAIL owner of ${rel}: want ${want}, got ${got}`);
  }
}
failed += ownFailed;

console.log(`policy: ${cases.length + 2 + outputs.length - failed}/${cases.length + 2 + outputs.length} pass`);
if (failed) process.exit(1);
