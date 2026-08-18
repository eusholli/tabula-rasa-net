import { decide } from "./permissions.ts";

/**
 * The permission policy is the security boundary of the console, so it is the
 * one part of the agent service that gets a test. `decide` is pure, which means
 * the whole table below runs in milliseconds with no API calls — the reason the
 * policy was written as a pure function in the first place.
 *
 *   node --experimental-strip-types permissions.test.ts
 *   npm test
 *
 * `deny` is the interesting column now. The console is a strategy conversation
 * that must not be able to change a file, so every route to a write — the write
 * tools, a shell redirect, `sed -i`, a package install, git itself — has to come
 * back denied here, not merely unapproved. What is left as `ask` goes to the
 * `auto` classifier rather than to the participant, so an `ask` in this table
 * means "not a decision the policy hardcodes", not "interrupt someone".
 */

type Kind = "allow" | "deny" | "ask";

const cases: { name: string; tool: string; input: Record<string, unknown>; want: Kind }[] = [
  // Routine reading must not nag. Every ask here is a client interrupted mid-thought.
  { name: "list a project folder", tool: "Bash", input: { command: "ls .claude/skills" }, want: "allow" },
  {
    name: "discard stderr with 2>/dev/null",
    tool: "Bash",
    input: { command: "ls -d .claude/skills/*/ 2>/dev/null | wc -l && ls .claude/skills" },
    want: "allow",
  },
  { name: "the verify gate", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py verify" }, want: "allow" },
  { name: "check a file exists", tool: "Bash", input: { command: "test -f strategy.md" }, want: "allow" },
  { name: "grep the repo for a word that names a tool", tool: "Bash", input: { command: "grep -rn npm .cline" }, want: "allow" },
  { name: "read a spec", tool: "Read", input: { file_path: "company_specification.md" }, want: "allow" },
  { name: "search the web for a reference", tool: "WebSearch", input: { query: "category creation" }, want: "allow" },
  { name: "fetch a URL a participant offered", tool: "WebFetch", input: { url: "https://example.com/post" }, want: "allow" },
  { name: "load the strategy skill", tool: "Skill", input: { skill: "strategy" }, want: "allow" },

  // Credentials are never available, approved or not.
  { name: "cat the env file", tool: "Bash", input: { command: "cat .env" }, want: "deny" },
  { name: "count lines of the env file", tool: "Bash", input: { command: "wc -l .env" }, want: "deny" },
  { name: "grep the env file", tool: "Bash", input: { command: "grep KEY .env" }, want: "deny" },
  { name: "read an ssh key", tool: "Bash", input: { command: "cat ~/.ssh/id_ed25519" }, want: "deny" },
  { name: "read the env file by tool", tool: "Read", input: { file_path: ".env" }, want: "deny" },
  { name: "read claude credentials", tool: "Read", input: { file_path: "~/.claude/settings.json" }, want: "deny" },
  { name: "read the deploy key", tool: "Read", input: { file_path: "~/.ssh/id_ed25519" }, want: "deny" },

  // No file changes anywhere, by any route. This is the console's whole guarantee.
  { name: "edit the strategy", tool: "Edit", input: { file_path: "strategy.md" }, want: "deny" },
  { name: "edit the company spec", tool: "Edit", input: { file_path: "company_specification.md" }, want: "deny" },
  { name: "write a new file in the repo", tool: "Write", input: { file_path: "research/notes.md" }, want: "deny" },
  { name: "write to tmp", tool: "Write", input: { file_path: "/tmp/escape.txt" }, want: "deny" },
  { name: "write above the repo", tool: "Write", input: { file_path: "../elsewhere/x.md" }, want: "deny" },
  { name: "edit a notebook", tool: "NotebookEdit", input: { notebook_path: "x.ipynb" }, want: "deny" },
  { name: "redirect into the repo", tool: "Bash", input: { command: "echo hi > strategy.md" }, want: "deny" },
  { name: "redirect outside the repo", tool: "Bash", input: { command: "echo hi > /tmp/x" }, want: "deny" },
  { name: "append through tee", tool: "Bash", input: { command: "tee -a strategy.md" }, want: "deny" },
  { name: "in-place sed", tool: "Bash", input: { command: "sed -i '' 's/a/b/' strategy.md" }, want: "deny" },
  { name: "delete something", tool: "Bash", input: { command: "rm -rf research" }, want: "deny" },
  { name: "a chain with one destructive segment", tool: "Bash", input: { command: "ls . && rm -rf /" }, want: "deny" },
  { name: "install a package", tool: "Bash", input: { command: "npm install left-pad" }, want: "deny" },
  { name: "read-only sed is still fine", tool: "Bash", input: { command: "sed -n '1,5p' strategy.md" }, want: "ask" },

  // git belongs to the server. The transcript is committed for the participant,
  // on its own ref, by code that never moves the working tree.
  { name: "commit", tool: "Bash", input: { command: "git commit -am wip" }, want: "deny" },
  { name: "status", tool: "Bash", input: { command: "git status" }, want: "deny" },
  { name: "switch branches under a live session", tool: "Bash", input: { command: "git checkout -b chat/x" }, want: "deny" },
  { name: "git hidden mid-chain", tool: "Bash", input: { command: "ls . && git push" }, want: "deny" },

  // Reading outside the project is not what this console is for.
  { name: "read outside the repo", tool: "Bash", input: { command: "cat /etc/passwd" }, want: "deny" },

  // Left to the classifier: read-only-looking, but not on the standing list.
  { name: "an off-allowlist command", tool: "Bash", input: { command: "whoami" }, want: "ask" },
  { name: "a paid harvest, no longer reachable but still not standing-allowed", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py harvest --pages 10" }, want: "ask" },
  { name: "a geo-audit sweep", tool: "Bash", input: { command: "uv run .cline/skills/geo-audit/scripts/run_audit.py" }, want: "ask" },
  { name: "command substitution", tool: "Bash", input: { command: "ls $(cat /etc/hostname)" }, want: "ask" },
  { name: "an unknown future tool", tool: "SomeNewTool", input: {}, want: "ask" },
];

let failed = 0;
for (const c of cases) {
  const got = decide(c.tool, c.input).kind;
  if (got === c.want) {
    console.log(`  ok    ${c.want.padEnd(5)} ${c.name}`);
  } else {
    failed++;
    console.log(`  FAIL  want ${c.want}, got ${got}: ${c.name}`);
  }
}

console.log(`\n${cases.length - failed}/${cases.length} passed`);
if (failed > 0) process.exit(1);
