import { decide } from "./permissions.ts";

/**
 * The permission policy is the security boundary of the console, so it is the
 * one part of the agent service that gets a test. `decide` is pure, which means
 * the whole table below runs in milliseconds with no API calls — the reason the
 * policy was written as a pure function in the first place.
 *
 *   node --experimental-strip-types permissions.test.ts
 *   npm test
 */

type Kind = "allow" | "deny" | "ask";

const cases: { name: string; tool: string; input: Record<string, unknown>; want: Kind }[] = [
  // Routine work must not nag. Every ask here is a client interrupted mid-task.
  { name: "list a project folder", tool: "Bash", input: { command: "ls .claude/skills" }, want: "allow" },
  {
    name: "discard stderr with 2>/dev/null",
    tool: "Bash",
    input: { command: "ls -d .claude/skills/*/ 2>/dev/null | wc -l && ls .claude/skills" },
    want: "allow",
  },
  { name: "the verify gate", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py verify" }, want: "allow" },
  { name: "build the website", tool: "Bash", input: { command: "pnpm --dir website build" }, want: "allow" },
  { name: "check a file exists", tool: "Bash", input: { command: "test -f strategy.md" }, want: "allow" },
  { name: "read a spec", tool: "Read", input: { file_path: "company_specification.md" }, want: "allow" },
  { name: "edit inside the repo", tool: "Edit", input: { file_path: "strategy.md" }, want: "allow" },

  // Credentials are never available, approved or not.
  { name: "cat the env file", tool: "Bash", input: { command: "cat .env" }, want: "deny" },
  { name: "count lines of the env file", tool: "Bash", input: { command: "wc -l .env" }, want: "deny" },
  { name: "grep the env file", tool: "Bash", input: { command: "grep KEY .env" }, want: "deny" },
  { name: "read an ssh key", tool: "Bash", input: { command: "cat ~/.ssh/id_ed25519" }, want: "deny" },
  { name: "read the env file by tool", tool: "Read", input: { file_path: ".env" }, want: "deny" },
  { name: "read claude credentials", tool: "Read", input: { file_path: "~/.claude/settings.json" }, want: "deny" },

  // Writing outside the repo is refused outright; no approval unlocks it.
  { name: "write to tmp", tool: "Write", input: { file_path: "/tmp/escape.txt" }, want: "deny" },
  { name: "write above the repo", tool: "Write", input: { file_path: "../elsewhere/x.md" }, want: "deny" },

  // Things that cost money stop and ask, with a price attached.
  { name: "a geo-audit sweep", tool: "Bash", input: { command: "uv run .cline/skills/geo-audit/scripts/run_audit.py" }, want: "ask" },
  { name: "competitor harvest", tool: "Bash", input: { command: "uv run .cline/shared/scripts/gtm.py harvest --pages 10" }, want: "ask" },

  // Everything unrecognised asks rather than runs.
  { name: "an off-allowlist command", tool: "Bash", input: { command: "whoami" }, want: "ask" },
  { name: "git, which belongs to the checkpointer", tool: "Bash", input: { command: "git commit -am wip" }, want: "ask" },
  { name: "command substitution", tool: "Bash", input: { command: "ls $(cat /etc/hostname)" }, want: "ask" },
  { name: "redirect outside the repo", tool: "Bash", input: { command: "echo hi > /tmp/x" }, want: "ask" },
  { name: "read outside the repo", tool: "Bash", input: { command: "cat /etc/passwd" }, want: "ask" },
  { name: "a chain with one bad segment", tool: "Bash", input: { command: "ls . && rm -rf /" }, want: "ask" },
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
