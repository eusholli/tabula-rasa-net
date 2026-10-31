import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { decide, matchLen, type PolicyContext } from "./policy.ts";
import { parseCard } from "./roster.ts";

/**
 * The team policy is the boundary between an unattended agent and the world, so
 * it gets the same treatment as the console's: a case table, no model, no API.
 *
 *   npm test
 *
 * The column that matters most is `approve`. Every command that spends, sends,
 * posts or creates something in a vendor tool must come back `approve`, never
 * `ask` and never `allow`. Under permissionMode "auto" an `ask` goes to a
 * classifier, which could let a Buffer push through with no person looking.
 */

type Kind = "allow" | "deny" | "approve" | "ask";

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

const cases: { name: string; tool: string; input: Record<string, unknown>; want: Kind; c?: PolicyContext }[] = [
  // Routine work inside the run.
  { name: "read a file in the worktree", tool: "Read", input: { file_path: `${WT}/strategy.md` }, want: "allow" },
  { name: "read the shared checkout", tool: "Read", input: { file_path: `${ROOT}/research/.cache/x.json` }, want: "allow" },
  { name: "write an owned draft", tool: "Write", input: { file_path: "research/content/drafts/a.md" }, want: "allow" },
  { name: "edit an owned file by absolute path", tool: "Edit", input: { file_path: `${WT}/research/content/a.md` }, want: "allow" },
  { name: "write scratch in tmp", tool: "Write", input: { file_path: "/tmp/scratch.txt" }, want: "allow" },
  { name: "the verify gate", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py verify --file research/content/a.md" }, want: "allow" },
  { name: "a dry-run Buffer check", tool: "Bash", input: { command: "uv run .cline/skills/social-ops/social_ops.py push --dry-run" }, want: "allow" },
  { name: "a geo-audit plan only", tool: "Bash", input: { command: "uv run .cline/skills/geo-audit/run_audit.py --plan-only" }, want: "allow" },
  { name: "grep and count", tool: "Bash", input: { command: "grep -rn pricing research | wc -l" }, want: "allow" },
  { name: "mkdir inside the worktree", tool: "Bash", input: { command: "mkdir -p research/content/drafts" }, want: "allow" },
  { name: "redirect into the worktree", tool: "Bash", input: { command: "echo hi > research/content/x.txt" }, want: "allow" },
  { name: "the skills' $G form", tool: "Bash", input: { command: 'G=".cline/shared/scripts/gtm.py"; uv run $G diff' }, want: "allow" },
  { name: "$G with braces and quotes", tool: "Bash", input: { command: 'G=.cline/shared/scripts/gtm.py && uv run "${G}" verify --file research/content/a.md' }, want: "allow" },
  { name: "cd into the worktree first", tool: "Bash", input: { command: `cd ${WT} && uv run .cline/shared/scripts/gtm.py site-read --site website` }, want: "allow" },
  { name: "cd into a subfolder", tool: "Bash", input: { command: "cd research/content && ls" }, want: "allow" },
  { name: "cd to the shared checkout", tool: "Bash", input: { command: `cd ${ROOT} && ls` }, want: "deny" },
  { name: "$G hides a paid harvest", tool: "Bash", input: { command: 'G=".cline/shared/scripts/gtm.py"; uv run $G harvest --pages 10' }, want: "approve" },
  { name: "a variable hides .env", tool: "Bash", input: { command: "F=.env; cat $F" }, want: "deny" },
  { name: "load a skill", tool: "Skill", input: { skill: "content-writer" }, want: "allow" },
  { name: "fetch a page", tool: "WebFetch", input: { url: "https://example.com" }, want: "allow" },

  // Another agent's file: refused, with the owner named.
  { name: "edit strategy.md as content", tool: "Edit", input: { file_path: "strategy.md" }, want: "deny" },
  { name: "write the website as content", tool: "Write", input: { file_path: "website/src/app/page.tsx" }, want: "deny" },
  { name: "write the shared checkout", tool: "Write", input: { file_path: `${ROOT}/research/content/a.md` }, want: "deny" },

  // The narrower pattern wins, both ways, and the ledgers are everyone's.
  { name: "content cannot write radar findings", tool: "Write", input: { file_path: "research/content/2026-10-31/findings.md" }, want: "deny" },
  { name: "intel writes radar findings", tool: "Write", input: { file_path: "research/content/2026-10-31/findings.md" }, want: "allow", c: intel },
  { name: "intel cannot write a piece", tool: "Write", input: { file_path: "research/content/2026-10-31/post.md" }, want: "deny", c: intel },
  { name: "the star is one segment", tool: "Write", input: { file_path: "research/content/a/b/findings.md" }, want: "deny", c: intel },
  { name: "content appends to the source ledger", tool: "Edit", input: { file_path: "research/acme/spec/source-ledger.md" }, want: "allow" },
  { name: "content cannot touch the decision log", tool: "Edit", input: { file_path: "research/acme/spec/decision-log.md" }, want: "deny" },

  // Credentials, git and the machine.
  { name: "read .env", tool: "Read", input: { file_path: ".env" }, want: "deny" },
  { name: "cat .env", tool: "Bash", input: { command: "cat .env" }, want: "deny" },
  { name: "echo the API key", tool: "Bash", input: { command: "echo $ANTHROPIC_API_KEY" }, want: "deny" },
  { name: "read ssh keys", tool: "Read", input: { file_path: "~/.ssh/id_ed25519" }, want: "deny" },
  { name: "git commit", tool: "Bash", input: { command: "git commit -am x" }, want: "deny" },
  { name: "git hidden after &&", tool: "Bash", input: { command: "ls && git push" }, want: "deny" },
  { name: "sudo", tool: "Bash", input: { command: "sudo rm -rf /" }, want: "deny" },
  { name: "npm install", tool: "Bash", input: { command: "npm install left-pad" }, want: "deny" },
  { name: "npx", tool: "Bash", input: { command: "npx something" }, want: "deny" },
  { name: "uv add", tool: "Bash", input: { command: "uv add requests" }, want: "deny" },
  { name: "curl", tool: "Bash", input: { command: "curl https://example.com" }, want: "deny" },
  { name: "gh", tool: "Bash", input: { command: "gh pr create" }, want: "deny" },
  { name: "rm outside the worktree", tool: "Bash", input: { command: "rm -rf /repo/research" }, want: "deny" },
  { name: "redirect into the shared checkout", tool: "Bash", input: { command: "echo x > /repo/strategy.md" }, want: "deny" },
  { name: "read outside the project", tool: "Read", input: { file_path: "/etc/passwd" }, want: "deny" },
  { name: "an MCP tool", tool: "mcp__slack__post", input: { text: "hi" }, want: "deny" },

  // Class C: held for a person, never left to the classifier.
  { name: "Buffer push", tool: "Bash", input: { command: "uv run .cline/skills/social-ops/social_ops.py push" }, want: "approve" },
  { name: "Buffer run", tool: "Bash", input: { command: "uv run .cline/skills/social-ops/social_ops.py run --week 44" }, want: "approve" },
  { name: "paid harvest", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py harvest --pages 10" }, want: "approve" },
  { name: "deep research dispatch", tool: "Bash", input: { command: 'uv run .cline/shared/scripts/gtm.py deep-research "x" --go' }, want: "approve" },
  { name: "x-list", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py x-list sync" }, want: "approve" },
  { name: "account enrichment", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py enrich" }, want: "approve" },
  { name: "full geo-audit sweep", tool: "Bash", input: { command: "uv run .cline/skills/geo-audit/run_audit.py" }, want: "approve" },
  { name: "indexnow", tool: "Bash", input: { command: "uv run .cline/skills/site-ops/site_ops.py indexnow" }, want: "approve" },
  { name: "ESP send", tool: "Bash", input: { command: "uv run .cline/skills/lifecycle/lifecycle.py send" }, want: "approve" },
  { name: "ad spend", tool: "Bash", input: { command: "uv run .cline/skills/paid-media/paid_media.py enable c1" }, want: "approve" },
  { name: "inline python", tool: "Bash", input: { command: "python3 -c 'print(1)'" }, want: "approve" },
  { name: "Buffer push after a harmless ls", tool: "Bash", input: { command: "ls && uv run .cline/skills/social-ops/social_ops.py push" }, want: "approve" },

  { name: "harvest named inside a heredoc to python is inline code, not a harvest", tool: "Bash", input: { command: "python3 - <<'E'\ns = 'gtm.py harvest was not run'\nopen('research/content/a.md','w').write(s)\nE\nls" }, want: "approve" },
  { name: "a heredoc into a file is data", tool: "Bash", input: { command: "cat > research/content/a.md <<'EOF'\nRun gtm.py harvest later. curl is mentioned. sudo too.\nEOF" }, want: "allow" },
  { name: "a real harvest after a heredoc still needs approval", tool: "Bash", input: { command: "cat > /tmp/x <<EOF\nhi\nEOF\nuv run .cline/shared/scripts/gtm.py harvest --pages 2" }, want: "approve" },
  { name: "a heredoc does not hide .env", tool: "Bash", input: { command: "cat <<EOF\n$(cat .env)\nEOF" }, want: "deny" },

  { name: "a pipe inside a quoted regex", tool: "Bash", input: { command: 'ls research/acme/wiki/sources | grep -iE "entire|chen|kiro"' }, want: "allow" },
  { name: "cd then a relative cd", tool: "Bash", input: { command: "cd research/content; ls; cd ../acme/wiki; head signal-report.md" }, want: "allow" },
  { name: "relative cd out of the worktree", tool: "Bash", input: { command: "cd research; cd ../../../../../../../../../../../../etc" }, want: "deny" },
  { name: "a relative write after cd stays checked", tool: "Bash", input: { command: "cd research && rm -rf ../../../../../../../../../../../../etc/outside" }, want: "deny" },
  { name: "&& and || still split", tool: "Bash", input: { command: "ls || git push" }, want: "deny" },

  // Deliberately left to the classifier.
  { name: "an unknown local command", tool: "Bash", input: { command: "make report" }, want: "ask" },

  // The ops review step reads only.
  { name: "review reads", tool: "Read", input: { file_path: `${WT}/research/content/a.md` }, want: "allow", c: review },
  { name: "review writes", tool: "Write", input: { file_path: "research/content/a.md" }, want: "deny", c: review },
  { name: "review tries Buffer", tool: "Bash", input: { command: "uv run .cline/skills/social-ops/social_ops.py push" }, want: "deny", c: review },
  { name: "review mkdir", tool: "Bash", input: { command: "mkdir research/x" }, want: "deny", c: review },
];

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
  ["research/content/2026-10-31/findings.md", "intel"],
  ["research/content/latest", "intel"],
  ["research/content/2026-10-31/agent-costs.md", "content"],
  ["research/acme/authors/geoff/profile.md", "content"],
  ["research/acme/wiki/signal-report.md", "intel"],
  ["research/acme/deep-research/2026-10-31/findings.md", "intel"],
  ["research/acme/cmo/operating-plan.md", "head-of-marketing"],
  ["research/acme/kpi-targets.json", "head-of-marketing"],
  ["research/acme/client-update/2026-10-31.md", "head-of-marketing"],
  ["strategy.md", "strategist"],
  ["research/acme/spec/decision-log.md", "strategist"],
  ["research/acme/brand-kit/brand-contract.md", "strategist"],
  ["website/src/app/globals.css", "strategist"],
  ["website/src/app/page.tsx", "web"],
  ["research/acme/website/decisions/d1.md", "web"],
  ["research/acme/geo-audit/citation-report.json", "web"],
  ["research/acme/site-ops/acme.com/site.json", "web"],
  ["research/acme/social-ops/acme.com/posts/2026-10-31-x.md", "social"],
  ["research/acme/gtm-os/icp-rules.yaml", "demand"],
  ["research/acme/gtm-os/pipeline.json", "ops"],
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
