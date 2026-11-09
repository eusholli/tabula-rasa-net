import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { query, type EffortLevel, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { available, paidProvider, runEnv, runModel, type Credential } from "./auth.ts";
import { DATA_DIR, settings } from "./config.ts";
import { modelFor, type Tier } from "./tiers.ts";

/**
 * Does the paid route (OpenRouter, served by whichever provider the account's
 * policy allows, Bedrock under ZDR) still do what a team run needs, the same
 * way the subscription (Anthropic itself) does? Run it by hand:
 *
 *   npm run parity              (both routes; about 3 cents on OpenRouter plus a little subscription usage)
 *   npm run parity -- --paid    (OpenRouter only, when no subscription token is set)
 *
 * Run it after any change that moves the Agent SDK version in package-lock.json,
 * before that commit ships, and after any change to the OpenRouter account or key.
 * The SDK carries its own copy of Claude Code, so the SDK version is what decides
 * which API features a run sends.
 *
 * It checks capability, not wording: two runs of one model never answer with the
 * same words. Each check runs on both routes with the models and effort levels
 * tiers.ts gives a real run. A check that fails on OpenRouter alone is a provider
 * gap; one that fails on both is not about the provider. The last result is kept
 * in DATA_DIR/parity.json with the SDK version it ran on.
 */

const PRICE_TOLERANCE = 0.05;
const USAGE_WAIT_MS = 180_000;
const CALL_TIMEOUT_MS = 300_000;

const sdkPkg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "node_modules/@anthropic-ai/claude-agent-sdk/package.json"), "utf8")) as { version: string; claudeCodeVersion?: string };

interface Call {
  ok: boolean;
  text: string;
  error?: string;
  ids: string[];
  costUsd: number;
  cacheRead: number;
  usedTool: boolean;
}

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "team-parity-"));
const word = `parity${Math.random().toString(36).slice(2, 8)}`;
fs.writeFileSync(path.join(scratch, "word.txt"), `${word}\n`);

async function call(credential: Credential, tier: Tier, prompt: string, withTool = false): Promise<Call> {
  const choice = modelFor(tier);
  const out: Call = { ok: false, text: "", ids: [], costUsd: 0, cacheRead: 0, usedTool: false };
  // Claude Code retries even a rejected key ten times over about four minutes. A
  // rejection will not change on retry, so the first one ends the call.
  const ac = new AbortController();
  const timer = setTimeout(() => {
    out.error ??= `no answer in ${CALL_TIMEOUT_MS / 1000}s`;
    ac.abort();
  }, CALL_TIMEOUT_MS);
  const q = query({
    prompt,
    options: {
      abortController: ac,
      model: runModel(choice.model, credential),
      effort: choice.effort as EffortLevel,
      maxTurns: withTool ? 4 : 1,
      tools: withTool ? ["Read"] : [],
      allowedTools: withTool ? ["Read"] : [],
      permissionMode: "default",
      settingSources: [],
      persistSession: false,
      systemPrompt: { type: "preset", preset: "claude_code" },
      cwd: scratch,
      env: runEnv(credential),
    },
  });
  try {
    for await (const m of q as AsyncIterable<SDKMessage>) {
      if (m.type === "system" && m.subtype === "api_retry" && m.error_status !== null && m.error_status >= 400 && m.error_status < 429) {
        out.error ??= `HTTP ${m.error_status} ${m.error}, which a retry will not fix`;
        ac.abort();
        break;
      }
      if (m.type === "assistant") {
        out.ids.push((m.message as { id?: string }).id ?? "");
        if (m.error) out.error ??= m.error;
        for (const b of m.message.content) {
          if (b.type === "tool_use") out.usedTool = true;
          // An API refusal can arrive as assistant text inside a "successful" result.
          if (b.type === "text" && /^API Error/.test(b.text)) out.error ??= b.text.slice(0, 300);
        }
      }
      if (m.type === "result") {
        out.costUsd = m.total_cost_usd ?? 0;
        const usage = Object.entries(m.modelUsage ?? {}).find(([k]) => k.includes(choice.model.replace(/-(\d+)-(\d+)$/, "")) || k.includes(runModel(choice.model, credential)));
        out.cacheRead = usage ? usage[1].cacheReadInputTokens : 0;
        out.text = m.subtype === "success" ? m.result : "";
        out.ok = m.subtype === "success" && !out.error;
        if (m.subtype !== "success") out.error ??= m.subtype;
      }
    }
  } catch (err) {
    out.error ??= (err as Error).message.slice(0, 300);
  } finally {
    clearTimeout(timer);
  }
  return out;
}

type Outcome = { pass: boolean; note: string };

async function route(credential: Credential): Promise<{ checks: Map<string, Outcome>; calls: Call[] }> {
  const checks = new Map<string, Outcome>();
  const calls: Call[] = [];
  const run = async (c: Promise<Call>) => {
    const r = await c;
    calls.push(r);
    return r;
  };
  const q = modelFor("quality");
  const m = modelFor("mechanical");

  const a = await run(call(credential, "quality", "Reply with the single word ready."));
  checks.set(`quality tier replies (${q.model}, effort ${q.effort})`, { pass: a.ok && /ready/i.test(a.text), note: a.error ?? a.text.slice(0, 60) });
  if (!a.ok && !a.text) {
    // The route did not answer at all: the other calls would fail the same way, slowly.
    checks.set("the remaining checks", { pass: false, note: "skipped: the route did not answer the first call" });
    return { checks, calls };
  }

  const b = await run(call(credential, "quality", "Reply with the single word ready."));
  checks.set("prompt cache is read on a repeat call", { pass: b.ok && b.cacheRead > 0, note: b.error ?? `${b.cacheRead} cached tokens read` });

  const c = await run(call(credential, "mechanical", "Reply with the single word ready."));
  checks.set(`mechanical tier replies (${m.model}, effort ${m.effort})`, { pass: c.ok && /ready/i.test(c.text), note: c.error ?? c.text.slice(0, 60) });

  const d = await run(call(credential, "quality", "Use the Read tool to read word.txt in the current directory, then reply with only the word it contains.", true));
  checks.set("a tool call completes and its result is used", { pass: d.ok && d.usedTool && d.text.includes(word), note: d.error ?? (d.usedTool ? d.text.slice(0, 60) : "no tool call made") });

  const errs = calls.filter((x) => x.error).map((x) => x.error);
  checks.set("no API error hidden in a successful result", { pass: errs.length === 0, note: errs[0] ?? "" });
  return { checks, calls };
}

function providerOf(id: string): string {
  if (id.startsWith("msg_bdrk_")) return "Amazon Bedrock";
  if (id.startsWith("msg_vrtx_")) return "Google Vertex";
  if (/^msg_01/.test(id)) return "Anthropic";
  return `unknown (${id.slice(0, 12)}…)`;
}

async function keyUsage(key: string): Promise<number | undefined> {
  try {
    const r = await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${key}` } });
    return ((await r.json()) as { data?: { usage?: number } }).data?.usage;
  } catch {
    return undefined;
  }
}

async function main(): Promise<void> {
  const s = settings();
  const have = available();
  const paidOnly = process.argv.includes("--paid");
  if (!have.api || paidProvider(s) !== "openrouter") {
    console.error("OPENROUTER_API_KEY is not set in .env, so there is no OpenRouter route to check.");
    process.exit(2);
  }
  const reference = have.subscription && !paidOnly;
  console.log(`Agent SDK ${sdkPkg.version}, bundled Claude Code ${sdkPkg.claudeCodeVersion ?? "?"}`);
  console.log(reference ? "Comparing OpenRouter with the subscription (Anthropic).\n" : "OpenRouter only: no subscription token to compare with.\n");

  const before = await keyUsage(s.OPENROUTER_API_KEY);
  const paid = await route("api");
  const ref = reference ? await route("subscription") : undefined;

  // Cost: the runtime's caps trust the SDK's figure, so it must match what OpenRouter bills.
  const sdkCost = paid.calls.reduce((t, c) => t + c.costUsd, 0);
  let cost: Outcome = { pass: false, note: before === undefined ? "could not read the key's usage" : "no call reported a cost" };
  if (before !== undefined && sdkCost > 0) {
    const until = Date.now() + USAGE_WAIT_MS;
    let delta = 0;
    process.stdout.write("Waiting for OpenRouter's usage counter to settle");
    for (;;) {
      const now = await keyUsage(s.OPENROUTER_API_KEY);
      if (now !== undefined) delta = now - before;
      if (sdkCost > 0 && Math.abs(delta - sdkCost) <= sdkCost * PRICE_TOLERANCE) break;
      if (Date.now() > until) break;
      process.stdout.write(".");
      await new Promise((r) => setTimeout(r, 15_000));
    }
    console.log("\n");
    const off = sdkCost > 0 ? Math.abs(delta - sdkCost) / sdkCost : 1;
    cost = { pass: sdkCost > 0 && off <= PRICE_TOLERANCE, note: `runtime $${sdkCost.toFixed(5)}, OpenRouter billed $${delta.toFixed(5)}` };
  }

  const providers = [...new Set(paid.calls.flatMap((c) => c.ids).filter(Boolean).map(providerOf))];
  let failed = 0;
  for (const [name, o] of paid.checks) {
    const r = ref?.checks.get(name);
    const both = r && !r.pass;
    if (!o.pass) failed++;
    const tag = o.pass ? "PASS" : both ? "FAIL (fails on Anthropic too, so not a provider gap)" : "FAIL";
    console.log(`${tag} ${name}${o.pass ? "" : `\n     OpenRouter: ${o.note}`}${r && !r.pass ? `\n     Anthropic:  ${r.note}` : ""}`);
  }
  if (!cost.pass) failed++;
  console.log(`${cost.pass ? "PASS" : "FAIL"} the runtime's cost matches OpenRouter's bill within ${PRICE_TOLERANCE * 100}%  (${cost.note})`);
  console.log(`INFO served by: ${providers.join(", ") || "no reply"}`);
  if (ref && [...ref.checks.values()].some((o) => !o.pass)) console.log("INFO a check failed on the subscription as well; see the lines above.");

  const result = { at: new Date().toISOString(), sdk: sdkPkg.version, claudeCode: sdkPkg.claudeCodeVersion, passed: failed === 0, providers, cost: cost.note, compared: reference };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(path.join(DATA_DIR, "parity.json"), `${JSON.stringify(result, null, 2)}\n`);
  fs.rmSync(scratch, { recursive: true, force: true });
  console.log(`\n${failed === 0 ? "OpenRouter matches." : `${failed} check(s) failed on OpenRouter.`} Recorded in ${path.join(DATA_DIR, "parity.json")}`);
  process.exit(failed === 0 ? 0 : 1);
}

await main();
