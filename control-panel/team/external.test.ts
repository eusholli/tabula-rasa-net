import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { handleRequest } from "./external.ts";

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

fs.rmSync(cwd, { recursive: true, force: true });
console.log(failed ? `external: ${failed} failed` : "external: all pass");
if (failed) process.exit(1);
