import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { handleRequest, handleShow } from "./external.ts";
import { CardWaits, chunks } from "./slack.ts";

/**
 * request_external: nothing runs without Approve, and what runs is the command
 * the card showed, in the worktree, with the run's environment.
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

const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "team-ext-"));
const marker = path.join(cwd, "ran.txt");
const command = `printf "$PROBE_KEY" > ran.txt`;
const shown: string[] = [];
const deps = (answer: boolean) => ({
  cwd,
  env: { PROBE_KEY: "k1" },
  approve: async (_title: string, detail: string) => {
    shown.push(detail);
    return answer;
  },
  trace: () => {},
});

const tampered = await handleRequest({ ...deps(true), unowned: async () => [".cline/shared/scripts/gtm.py"] }, { command, why: "test" });
check("a run that touched unowned files is refused", tampered.isError === true && JSON.stringify(tampered.content).includes("gtm.py"));
check("the user is not asked", shown.length === 0);
check("nothing ran", !fs.existsSync(marker));

const declined = await handleRequest(deps(false), { command, why: "test" });
check("declined is an error to the model", declined.isError === true);
check("declined runs nothing", !fs.existsSync(marker));
check("the card shows the exact command", shown[0] === command);

const approved = await handleRequest(deps(true), { command, why: "test" });
check("approved succeeds", approved.isError === false, JSON.stringify(approved));
const leaked = await handleRequest({ ...deps(true), env: { CLAUDE_CODE_OAUTH_TOKEN: "t", SLACK_BOT_TOKEN: "s" } }, { command: 'printf "${CLAUDE_CODE_OAUTH_TOKEN}${SLACK_BOT_TOKEN}" > leak.txt', why: "test" });
check("approved commands never get runtime credentials", leaked.isError === false && fs.readFileSync(path.join(cwd, "leak.txt"), "utf8") === "");
check("approved runs in the worktree with the run env", fs.existsSync(marker) && fs.readFileSync(marker, "utf8") === "k1");

const failing = await handleRequest(deps(true), { command: "exit 3", why: "test" });
check("a failing command reports its exit", failing.isError === true && JSON.stringify(failing.content).includes("exit 3"));

// publish_document sends the file from disk, and only from the worktree.
const posted: { rel: string; content: string }[] = [];
const showDeps = {
  cwd,
  show: async (rel: string) => {
    posted.push({ rel, content: fs.readFileSync(path.join(cwd, rel), "utf8") });
    return "Sent.";
  },
  trace: () => {},
};
fs.mkdirSync(path.join(cwd, "research"), { recursive: true });
const draft = "# A draft\n\nWith **bold** and a line.\n";
fs.writeFileSync(path.join(cwd, "research", "post.md"), draft);
fs.writeFileSync(path.join(cwd, ".env"), "SECRET=1\n");
const shownFile = await handleShow(showDeps, { path: "research/post.md" });
check("publish_document sends the file on disk", !shownFile.isError && posted.length === 1 && posted[0].content === draft && posted[0].rel === path.join("research", "post.md"));
for (const p of ["../outside.md", "/etc/hosts", ".env", "research/missing.md", "research"]) {
  const r = await handleShow(showDeps, { path: p });
  check(`show_file refuses ${p}`, r.isError === true);
}
check("refusals post nothing", posted.length === 1);

// Long answers are split at line breaks and lose nothing.
const long = Array.from({ length: 400 }, (_, i) => `line ${i} ${"x".repeat(60)}`).join("\n");
const parts = chunks(long, 11_000);
check("long answers split under the limit", parts.length > 1 && parts.every((p) => p.length <= 11_000));
check("splitting loses nothing", parts.join("\n") === long);
check("short answers stay whole", chunks("hi", 11_000).length === 1);

// A card nobody decides ends on its fallback, once, and a late click changes nothing.
const expired: string[] = [];
const waits = new CardWaits(30, (id) => expired.push(id));
const stale = await waits.wait("c1", "reject");
check("an undecided card is rejected at expiry", stale.value === "reject" && expired.join() === "c1");
check("a click after expiry is ignored", waits.settle("c1", "approve", "U1") === false);
const usage = await waits.wait("c2", "cancel");
check("the usage-limit card is cancelled at expiry", usage.value === "cancel");
const clicked = waits.wait("c3", "reject");
waits.settle("c3", "approve", "U1");
const decided = await clicked;
await new Promise((r) => setTimeout(r, 60));
check("a click before expiry wins and nothing expires", decided.value === "approve" && !expired.includes("c3"));

fs.rmSync(cwd, { recursive: true, force: true });
console.log(failed ? `external: ${failed} failed` : "external: all pass");
if (failed) process.exit(1);
