import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadRoster } from "./roster.ts";
import { editRoster } from "./slack-setup.ts";

/** The roster text edit slack-setup makes, without Slack. npm test */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const example = fs.readFileSync(new URL("./roster.example.yaml", import.meta.url), "utf8");
const ids = { hq: "C0HQ", approvals: "C0AP", "team-log": "C0TL", intel: "C0IN", content: "C0CO", ops: "C0OP", strategist: "C0ST" };
const out = editRoster(example, ids, "U0ME");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slack-setup-"));
const file = path.join(dir, "roster.yaml");
fs.writeFileSync(file, out);
const r = loadRoster(file);
fs.rmSync(dir, { recursive: true });

check("every placeholder is replaced", !/C00000000/.test(out));
check("the loader reads each id", r.channels.hq === "C0HQ" && r.channels["team-log"] === "C0TL" && r.channels.ops === "C0OP");
check("a channel the example lacks is added", r.channels.strategist === "C0ST");
check("an empty approvers list is filled", r.approvers.length === 1 && r.approvers[0] === "U0ME");
check("comments survive", out.includes("# Channel ids (right-click a channel") && out.includes("#  - enablement"));
check("the rest of the roster is untouched", r.enabled.join() === "company,intel,campaigns,content,performance,ops" && r.schedule.length === 3);

const again = editRoster(out, ids, "U0OTHER");
check("a second run changes nothing", again === out);
check("set approvers are left alone", !again.includes("U0OTHER"));

console.log(failed ? `slack-setup: ${failed} failed` : "slack-setup: all pass");
process.exit(failed ? 1 : 0);
