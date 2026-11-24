/**
 * One live two-turn conversation through runTask, without Slack: turn one writes
 * a draft and asks with buttons, turn two resumes the session and saves on the
 * user's "Save". Not part of npm test: it calls the model (Haiku, a few cents).
 * Branches, runtime state and documents are throwaway; verify is stubbed.
 *
 *   npm run e2e-thread
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AskSpec } from "./ask.ts";

// Throwaway runtime state, document store and branches; Haiku for plumbing.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "team-e2e-"));
process.env.TEAM_DATA_DIR = path.join(tmp, "data");
process.env.TEAM_DOCS_DIR = path.join(tmp, "docs");
process.env.TEAM_MODEL_QUALITY = "claude-haiku-5-5";
process.env.TEAM_EFFORT_QUALITY = "low";

const { runTask } = await import("./runner.ts");
const { loadRoster, loadCards } = await import("./roster.ts");
const { registerThread, threadOwner } = await import("./delivery.ts");
const G = await import("./git.ts");
const { REPO_ROOT, SLUG } = await import("./config.ts");
const here = (await G.git(REPO_ROOT, ["rev-parse", "--abbrev-ref", "HEAD"])).trim();

const log: string[] = [];
const approver = {
  reply: async (_t: unknown, text: string) => void log.push(`REPLY ${text}`),
  post: async (channel: string, text: string) => (log.push(`POST #${channel} ${text}`), { channel, thread: "1700000000.000001" }),
  shareFile: async (_t: unknown, f: { name: string }) => void log.push(`FILE ${f.name}`),
  offerDocument: async (_t: unknown, o: { title: string }) => void log.push(`CARD ${o.title}`),
  log: async (text: string) => void log.push(`OPS ${text}`),
  announce: async (text: string) => void log.push(`HQ ${text}`),
  approveAction: async () => "reject" as const,
  approveDiff: async () => ({ verdict: "reject" as const, by: "U1" }),
  chooseFallback: async () => "cancel" as const,
  ask: async (_t: unknown, spec: AskSpec) => void log.push(`ASK ${spec.questions.map((q) => `${q.question}${q.multiSelect ? " (multi)" : ""} [${q.options.map((o) => o.label).join(" | ")}]`).join(" || ")}`),
  approveRequest: async () => ({ choice: "reject" as const, by: "e2e" }),
};
const verified: string[] = [];
const roster = { ...loadRoster(), baseBranch: here, approvedBranch: "team-approved-e2e", publish: "none" as const };
const deps = { roster, cards: loadCards(), approver: approver as never, verify: async (_c: string, rel: string) => (verified.push(rel), { ok: true, output: "" }) };
const to = { channel: "hq", thread: "1700000000.000001" };
const key = "te2e1";
const file = `research/${SLUG}/company/e2e-note.md`;
registerThread(to, { agent: "company", task: "e2e" });

let failed = 0;
const check = (n: string, ok: boolean, d = "") => { if (!ok) { failed++; console.error(`FAIL ${n} ${d}`); } else console.log(`ok   ${n}`); };

try {
  const o1 = await runTask({ id: "e2e-1", agent: "company", class: "C", replyTo: to, task: `The user asked you directly: "Create the file ${file} with the single line 'hello from the thread'. Then use AskUserQuestion to ask me whether to save it, with the options Save and Keep editing. Do not save it yet."`, turn: { key, mode: "co-create", userTurn: true, words: "create it" } } as never, deps as never);
  const s1 = threadOwner(to)?.session;
  check("turn 1 holds, nothing landed", o1.status === "nothing-to-land", JSON.stringify(o1));
  check("turn 1 recorded a session", !!s1?.id && s1.wip === true, JSON.stringify(s1));
  check("held branch exists", (await G.resolve(REPO_ROOT, `refs/heads/team-thread/${key}`)) !== null);
  check("not on the approved branch", (await G.showFile(REPO_ROOT, "team-approved-e2e", file)) === null);
  check("question posted with buttons", log.some((l) => l.startsWith("ASK ") && /Save/.test(l)), log.filter((l) => l.startsWith("ASK")).join("\n"));

  const o2 = await runTask({ id: "e2e-2", agent: "company", class: "C", replyTo: to, task: `The user replied in the thread: "Save"`, turn: { key, resume: s1?.id, mode: "co-create", userTurn: true, words: "Save" } } as never, deps as never);
  const s2 = threadOwner(to)?.session;
  check("turn 2 landed", o2.status === "landed", JSON.stringify(o2));
  check("verify ran on the gated draft", verified.includes(file), verified.join());
  check("draft on the approved branch", /hello from the thread/.test((await G.showFile(REPO_ROOT, "team-approved-e2e", file)) ?? ""));
  check("held branch gone", (await G.resolve(REPO_ROOT, `refs/heads/team-thread/${key}`)) === null);
  check("session resumed and not held", s2?.id === s1?.id && s2?.wip === false, JSON.stringify(s2));
  check("user's words logged with the save", log.some((l) => l.startsWith("OPS") && /on the user's word/.test(l)));
} finally {
  console.log("---- transcript\n" + log.map((l) => l.slice(0, 300)).join("\n"));
  await G.git(REPO_ROOT, ["branch", "-D", "team-approved-e2e"]).catch(() => {});
  await G.git(REPO_ROOT, ["branch", "-D", `team-thread/${key}`]).catch(() => {});
  console.log(failed ? `e2e: ${failed} failed` : "e2e: all pass");
  process.exit(failed ? 1 : 0);
}
