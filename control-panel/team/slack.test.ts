// The Slack exit, with a stubbed client: a Word file goes up as bytes into the
// thread it belongs to, and every part of a long message has passed the reader gate.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { SlackApprover } from "./slack.ts";

// Bolt checks the bot token when the app is built; the fake token fails that check, and nothing else depends on it.
process.on("unhandledRejection", (e) => {
  if ((e as { data?: { error?: string } }).data?.error === "invalid_auth") return;
  throw e;
});

const calls: { method: string; args: Record<string, unknown> }[] = [];
const fake = {
  chat: {
    postMessage: async (args: Record<string, unknown>) => (calls.push({ method: "postMessage", args }), { ts: "111.222" }),
    postEphemeral: async (args: Record<string, unknown>) => (calls.push({ method: "postEphemeral", args }), {}),
  },
  files: { uploadV2: async (args: Record<string, unknown>) => (calls.push({ method: "uploadV2", args }), {}) },
};

const s = new SlackApprover({ bot: "xoxb-test", app: "xapp-test" }, { hq: "C1", approvals: "C2", "team-log": "C3", search: "C4" }, [], async () => null);
(s as unknown as { app: { client: unknown } }).app.client = fake;

// A binary document: uploaded from its bytes, unchanged, in the thread, under its own name.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "slack-test-"));
const docx = path.join(dir, "Weekly website report, version 1.docx");
const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0xfe, 0x80, 0x81]);
fs.writeFileSync(docx, bytes);
await s.shareFile({ channel: "search", thread: "999.000" }, { name: path.basename(docx), title: "Weekly website report", path: docx });
const up = calls.find((c) => c.method === "uploadV2");
assert.ok(up, "no upload");
assert.equal(up.args.channel_id, "C4");
assert.equal(up.args.thread_ts, "999.000");
assert.equal(up.args.filename, "Weekly website report, version 1.docx");
assert.ok(Buffer.isBuffer(up.args.file), "the file went as text, not bytes");
assert.ok((up.args.file as Buffer).equals(bytes), "the bytes changed on the way");
assert.equal(up.args.content, undefined);

// A long post: split into several messages, and no part of it carries a path, tag or command.
calls.length = 0;
const para = (i: number) => `Paragraph ${i}: the report in \`research/acme/site-ops/2026-11-02.md\` shows 12 of 40 visitors from LinkedIn [S1], per \`gtm.py verify\`. ${"Plain words follow. ".repeat(40)}`;
const long = Array.from({ length: 30 }, (_, i) => para(i)).join("\n\n");
const to = await s.post("search", long);
assert.equal(to?.thread, "111.222");
const parts = calls.filter((c) => c.method === "postMessage").map((c) => String(c.args.text));
assert.ok(parts.length > 1, `expected a split post, got ${parts.length} part(s)`);
for (const p of parts) {
  assert.doesNotMatch(p, /research\/|gtm\.py|\[S\d+\]/, `an ungated part reached Slack: ${p.slice(0, 120)}`);
}
// Every part after the first is in the first part's thread.
for (const c of calls.filter((c) => c.method === "postMessage").slice(1)) assert.equal(c.args.thread_ts, "111.222");

fs.rmSync(dir, { recursive: true, force: true });
console.log("slack: all pass");
