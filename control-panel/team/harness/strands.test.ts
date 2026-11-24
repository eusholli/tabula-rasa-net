import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { decide, type PolicyContext } from "../policy.ts";
import type { QueryOptions } from "../runner.ts";
import { deniedHosts } from "../sandbox.ts";
import { buildTools, commandEnv, harnessName, HARNESS_PROMPT_HASH, NO_OUTPUT, tool, meteredFetch, modelFor, runtimeRules, wouldCross, skillCatalog, sseEvents, usageFrom } from "./strands.ts";

/**
 * The Strands harness's contract, without a model or a sandbox: its tools carry Claude Code's names,
 * so policy.decide() settles each one as it does for the Agent SDK; its file tools resolve paths as
 * the policy does; its Bash rules are sandboxFor()'s; and its meter reads OpenRouter's cost from
 * both response shapes. Whether the OS honours the rules is sandbox-probe.ts's job.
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

const wt = fs.mkdtempSync(path.join(os.tmpdir(), "strands-test-"));
fs.mkdirSync(path.join(wt, "research", "acme"), { recursive: true });
fs.mkdirSync(path.join(wt, ".claude", "skills", "content-radar"), { recursive: true });
fs.writeFileSync(path.join(wt, ".claude", "skills", "content-radar", "SKILL.md"), "---\nname: content-radar\ndescription: >\n  Finds what buyers are\n  talking about.\n---\n\n# Content radar\n");
fs.writeFileSync(path.join(wt, ".env"), "SECRET=1\n");
fs.writeFileSync(path.join(wt, "research", "acme", "a.md"), "alpha\nbeta\nalpha\n");

const ctx: PolicyContext = { worktree: wt, sharedRoot: wt, owns: ["research/"] };
const traced: Record<string, unknown>[] = [];
const asks: unknown[] = [];
const opts = {
  prompt: "",
  wt: { dir: wt, branch: "b", base: "main", linked: [] },
  ctx,
  skills: ["content-radar"],
  append: "",
  model: "claude-opus-5-5",
  effort: "medium",
  credential: "api",
  maxTurns: 10,
  onAction: async () => false,
  show: async () => "offered",
  report: () => {},
  ask: async (spec: unknown) => void asks.push(spec),
  save: async () => ({ ok: true, text: "saved" }),
  handoff: async () => ({ ok: true, text: "handed" }),
} as unknown as QueryOptions;
const tools = buildTools({ opts, env: {}, trace: (e) => traced.push(e), asked: { value: false }, searchSpend: { usd: 0 } });
const byName = new Map(tools.map((t) => [t.name, t as unknown as { invoke: (i: unknown) => Promise<unknown> }]));

// 1. Every tool has a policy rule: none reaches decide()'s default refusal.
for (const name of byName.keys()) {
  if (name === "AskUserQuestion") continue;
  const d = decide(ctx, name, { file_path: "research/acme/a.md", path: "research/acme/a.md", command: "ls", url: "https://example.com", skill: "content-radar" });
  check(`policy has a rule for ${name}`, !(d.kind === "deny" && /has no rule/.test(d.reason)), JSON.stringify(d));
}
for (const want of ["Read", "Write", "Edit", "Bash", "Grep", "Glob", "WebFetch", "WebSearch", "Skill", "AskUserQuestion", "mcp__team__request_external", "mcp__team__publish_document", "mcp__team__show_file", "mcp__team__report", "mcp__team__save_changes", "mcp__team__hand_off"]) {
  check(`registers ${want}`, byName.has(want));
}

// 1b. AskUserQuestion posts every question in one call, with multiSelect and descriptions kept.
{
  const out = String(
    await byName.get("AskUserQuestion")!.invoke({
      questions: [
        { question: "Which buyers?", header: "Buyers", multiSelect: true, options: [{ label: "CFO", description: "Owns the budget" }, { label: "CTO" }] },
        { question: "Which tone?", options: [{ label: "Plain" }, { label: "Bold" }] },
      ],
    }),
  );
  const got = asks[0] as { questions: { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] }[] } | undefined;
  check("ask: one call for every question", asks.length === 1 && got?.questions.length === 2, JSON.stringify(asks));
  check("ask: multiSelect and descriptions kept", got?.questions[0].multiSelect === true && got?.questions[0].options[0].description === "Owns the budget" && got?.questions[1].multiSelect === undefined, JSON.stringify(got));
  check("ask: the model is told answers arrive together", /one line per question/.test(out), out);
}

// 2. The secret file is refused by the policy for every path-taking tool, as it is for Claude Code.
for (const name of ["Read", "Write", "Edit", "Grep", "Glob"]) {
  check(`${name} on .env is refused`, decide(ctx, name, { file_path: ".env", path: ".env" }).kind === "deny");
}

// 3. File tools resolve against the worktree, the same as the policy.
const run = async (name: string, input: unknown): Promise<{ ok: boolean; out: string }> => {
  try {
    return { ok: true, out: String(await byName.get(name)!.invoke(input)) };
  } catch (e) {
    return { ok: false, out: (e as Error).message };
  }
};
const w0 = await run("Write", { file_path: "research/acme/a.md", content: "x" });
check("Write refuses an unread existing file", !w0.ok, w0.out);
const r1 = await run("Read", { file_path: "research/acme/a.md" });
check("Read numbers lines", r1.ok && /^\s+1\talpha/.test(r1.out), r1.out);
const e1 = await run("Edit", { file_path: "research/acme/a.md", old_string: "alpha", new_string: "gamma" });
check("Edit refuses an ambiguous match", !e1.ok && /occurs 2 times/.test(e1.out), e1.out);
const e2 = await run("Edit", { file_path: "research/acme/a.md", old_string: "beta", new_string: "delta" });
check("Edit replaces a unique match", e2.ok && fs.readFileSync(path.join(wt, "research/acme/a.md"), "utf8") === "alpha\ndelta\nalpha\n", e2.out);
const w1 = await run("Write", { file_path: "research/acme/new/b.md", content: "new" });
check("Write creates a file under the worktree", w1.ok && fs.existsSync(path.join(wt, "research/acme/new/b.md")), w1.out);
const g1 = await run("Grep", { pattern: "SECRET", output_mode: "content" });
check("Grep never reads .env", g1.ok && !/SECRET=1/.test(g1.out), g1.out);
const g2 = await run("Grep", { pattern: "delta" });
check("Grep lists matching files relative to the worktree", g2.ok && g2.out.trim() === "research/acme/a.md", g2.out);
const gl = await run("Glob", { pattern: "**/*" });
check("Glob hides .env", gl.ok && !/\.env/.test(gl.out) && /research\/acme\/a\.md/.test(gl.out), gl.out);
const sk = await run("Skill", { skill: "content-radar" });
check("Skill loads an allowed SKILL.md", sk.ok && /# Content radar/.test(sk.out), sk.out);
const sk2 = await run("Skill", { skill: "strategy" });
check("Skill refuses one outside the allow-list", !sk2.ok);
check("skill catalog folds a multi-line description", skillCatalog(wt, ["content-radar"])[0]?.description === "Finds what buyers are talking about.", JSON.stringify(skillCatalog(wt, ["content-radar"])));

// A tool that prints nothing still answers: OpenAI's chat format ends the run on an empty tool message.
const silent = (r: unknown) => tool({ name: "s", description: "s", inputSchema: z.object({}), callback: () => r as string });
for (const [what, r] of [["an empty string", ""], ["whitespace", "\n "], ["undefined", undefined], ["an empty promise", Promise.resolve("")]] as const) {
  const out = String(await silent(r).invoke({}));
  check(`a tool returning ${what} answers ${NO_OUTPUT}`, out === NO_OUTPUT, out);
}
check("a tool's real output passes through", String(await silent("ok").invoke({})) === "ok");

// 4. Bash's rules are sandboxFor()'s: the worktree writable, .env unreadable, the paid hosts blocked.
const rules = runtimeRules(opts.wt) as { filesystem: { allowWrite: string[]; denyRead: string[] }; network: { deniedDomains: string[] } };
check("sandbox writes to the worktree", rules.filesystem.allowWrite.includes(wt));
check("sandbox hides the worktree .env", rules.filesystem.denyRead.includes(path.join(wt, ".env")));
check("sandbox blocks every paid host", deniedHosts().every((h) => rules.network.deniedDomains.includes(h)));
const ro = runtimeRules(opts.wt, true) as { filesystem: { allowWrite: string[] } };
check("a review run cannot write the worktree", !ro.filesystem.allowWrite.includes(wt));
const env = commandEnv({ OPENROUTER_API_KEY: "k", SERPER_API_KEY: "s", ANTHROPIC_BASE_URL: "u", COMPANY_SLUG: "acme" });
check("commands never see the model key", env.OPENROUTER_API_KEY === undefined && env.ANTHROPIC_BASE_URL === undefined);
check("commands never see a vendor key", env.SERPER_API_KEY === undefined);
check("commands keep settings", env.COMPANY_SLUG === "acme" && typeof env.UV_CACHE_DIR === "string");

// 5. The meter reads cost and tokens from both response shapes.
const messagesStream = [
  'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":12,"cache_read_input_tokens":900,"cache_creation_input_tokens":40,"output_tokens":1}}}',
  'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":55,"cost":0.0123}}',
].join("\n\n");
const um = usageFrom(sseEvents(messagesStream));
check("Messages stream: cost", um.cost === 0.0123, JSON.stringify(um));
check("Messages stream: tokens", um.input === 12 && um.cacheRead === 900 && um.cacheWrite === 40 && um.output === 55, JSON.stringify(um));
const chatStream = 'data: {"choices":[{"delta":{"content":"hi"}}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":1000,"completion_tokens":20,"prompt_tokens_details":{"cached_tokens":800},"cost":0.0004}}\n\ndata: [DONE]\n';
const uc = usageFrom(sseEvents(chatStream));
check("Chat stream: cost and cached tokens", uc.cost === 0.0004 && uc.input === 200 && uc.cacheRead === 800 && uc.output === 20, JSON.stringify(uc));

let total = 0;
const fake = (async () => new Response(messagesStream, { headers: { "content-type": "text/event-stream" } })) as unknown as typeof fetch;
const m = meteredFetch((u) => (total += u.cost), fake);
const resp = await m.fetch("https://openrouter.ai/api/v1/messages");
const body = await resp.text();
await m.settled();
check("meter passes the body through untouched", body === messagesStream);
check("meter counts the response's cost", total === 0.0123, String(total));

// 6. The cap stops a run one call early, not one call over.
check("cap: room for another call", !wouldCross(1.0, 0.2, 2.5));
check("cap: the next call could cross", wouldCross(2.35, 0.2, 2.5));
check("cap: no cap, no stop", !wouldCross(99, 1, undefined));

// 7. The harness is chosen by setting, and the prompt is hashed for the trial record.
check("claude-code is the default harness", harnessName({}) === "claude-code" && harnessName({ TEAM_HARNESS: "strands" }) === "strands");
check("the harness prompt has a stable hash", /^[0-9a-f]{12}$/.test(HARNESS_PROMPT_HASH));

fs.rmSync(wt, { recursive: true, force: true });
// A model that is not Claude goes through the OpenAI client, which throws without a top-level key.
{
  const saved = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  let err = "";
  try {
    modelFor("deepseek/deepseek-v4.1-flash-1017", "sk-or-test", "medium", fetch);
  } catch (e) {
    err = (e as Error).message;
  }
  if (saved !== undefined) process.env.OPENAI_API_KEY = saved;
  check("a non-Claude model builds on the OpenRouter key alone", err === "", err);
}

if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("strands harness: all checks passed");
