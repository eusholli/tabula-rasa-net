import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * The Strands switch: which runs it takes, what it falls back to, and who may turn it.
 *
 *   npm test
 */

process.env.TEAM_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "team-harness-"));
process.env.TEAM_STATUS_DIR = path.join(process.env.TEAM_DATA_DIR, "status");
const h = await import("./harness-setting.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const on = { harness: "strands" as const, model: "x/cheap" };
const or = { provider: "openrouter" as const, backup: false };
const base = { setting: on, hasKey: true, route: or };

check("off: Claude Code", h.chooseHarness({ ...base, setting: { ...on, harness: "claude-code" }, skill: "content-radar" }).harness === "claude-code");
const radar = h.chooseHarness({ ...base, skill: "content-radar" });
check("on, in scope: Strands on the chosen model", radar.harness === "strands" && radar.model === "x/cheap");
check("skill:mode scope", h.chooseHarness({ ...base, skill: "wiki", mode: "ingest" }).harness === "strands");
check("another mode of the same skill stays", h.chooseHarness({ ...base, skill: "wiki", mode: "lint" }).why === "out-of-scope");
check("out of scope stays on Claude Code", h.chooseHarness({ ...base, skill: "company-spec" }).why === "out-of-scope");
check("no skill stays on Claude Code", h.chooseHarness({ ...base }).harness === "claude-code");
check("no key: Claude Code", h.chooseHarness({ ...base, hasKey: false, skill: "content-radar" }).why === "nokey");
check("OpenRouter out, Anthropic backup: Claude Code", h.chooseHarness({ ...base, route: { provider: "anthropic", backup: true }, skill: "content-radar" }).why === "nocredit");
check("no paid route: Claude Code", h.chooseHarness({ ...base, route: { provider: null }, skill: "content-radar" }).why === "nocredit");
check("a run asked for the subscription stays", h.chooseHarness({ ...base, credential: "subscription", skill: "content-radar" }).why === "subscription");
check("a Claude Code conversation stays on Claude Code", h.chooseHarness({ ...base, pinned: "claude-code", skill: "content-radar" }).why === "pinned");
check("a Strands conversation stays on Strands", h.chooseHarness({ ...base, pinned: "strands", skill: "content-radar" }).harness === "strands");

check("effective", h.effective(on, true, or) === "on" && h.effective(on, false, or) === "nokey" && h.effective(on, true, { provider: "anthropic", backup: true }) === "nocredit" && h.effective({ harness: "claude-code" }, true, or) === "off");

// .env decides until the panel writes; then the panel wins.
const env = { TEAM_HARNESS: "strands", TEAM_OPENROUTER_MODEL_QUALITY: "y/env", OPENROUTER_API_KEY: "k" };
const fromEnv = h.readSetting(env);
check(".env decides with no panel file", fromEnv.source === "env" && fromEnv.harness === "strands" && fromEnv.model === "y/env");
check("default model is the quality tier's slug", h.defaultStrandsModel({}) === "anthropic/claude-opus-5.5");

// The catalogue keeps tool-capable models with a price, cheapest first.
const cat = h.toolModels([
  { id: "a/dear", name: "Dear", supported_parameters: ["tools"], pricing: { prompt: "0.000015", completion: "0.000075" }, context_length: 200000 },
  { id: "b/cheap", supported_parameters: ["tools", "reasoning"], pricing: { prompt: "0.0000003", completion: "0.0000012" } },
  { id: "c/notools", supported_parameters: ["reasoning"], pricing: { prompt: "0", completion: "0" } },
  { id: "d/noprice", supported_parameters: ["tools"] },
]);
check("toolModels: tools only, priced, cheapest first", cat.map((m) => m.id).join() === "b/cheap,a/dear", cat.map((m) => m.id).join());
check("toolModels: $/M", cat[1].inPerM === 15 && cat[1].outPerM === 75 && cat[1].context === 200000 && cat[0].name === "b/cheap");
h.setCatalogue(cat);

// Changes: approvers only, a known model, a key for Strands.
const yes = () => true;
const no = () => false;
check("a non-approver is refused", h.applyChange({ harness: "strands", model: "b/cheap" }, "x@y.z", no, env) === "not-approver");
check("an unknown model is refused", h.applyChange({ harness: "strands", model: "z/none" }, "ceo@x.com", yes, env) === "unknown-model");
check("Strands without a key is refused", h.applyChange({ harness: "strands", model: "b/cheap" }, "ceo@x.com", yes, {}) === "no-key");
check("a bad harness is refused", h.applyChange({ harness: "other" }, "ceo@x.com", yes, env) === "bad-request");
check("nothing was written by a refusal", h.readSetting(env).source === "env");
check("an approver's change is applied", h.applyChange({ harness: "strands", model: "b/cheap" }, "ceo@x.com", yes, env) === "ok");
const after = h.readSetting({ TEAM_HARNESS: "claude-code" });
check("the panel's file wins over .env", after.source === "panel" && after.harness === "strands" && after.model === "b/cheap" && after.by === "ceo@x.com");
check("off keeps the model", h.applyChange({ harness: "claude-code" }, "ceo@x.com", yes, env) === "ok" && h.readSetting(env).model === "b/cheap" && h.readSetting(env).harness === "claude-code");

// The status file.
const st = h.writeHarnessStatus({ route: or, s: { ...env } });
const disk = JSON.parse(fs.readFileSync(h.HARNESS_STATUS(), "utf8"));
check("status: setting, key, scope, last change, models", disk.setting.source === "panel" && disk.openrouterKey === true && disk.skills.includes("content-radar") && disk.lastChange?.result === "ok" && disk.models.length === 2 && st.effective === "off");
const noKey = h.writeHarnessStatus({ route: or, s: {} });
check("status: no key is said as a boolean", noKey.openrouterKey === false);
check("status file carries no key", !fs.readFileSync(h.HARNESS_STATUS(), "utf8").includes("\"k\""));

// The newest benchmark's rows.
const bench = path.join(process.env.TEAM_DATA_DIR, "bench");
fs.mkdirSync(path.join(bench, "2026-11-01"), { recursive: true });
fs.mkdirSync(path.join(bench, "2026-11-17"), { recursive: true });
fs.writeFileSync(path.join(bench, "2026-11-01", "results.json"), JSON.stringify({ rows: [{ model: "old" }] }));
fs.writeFileSync(path.join(bench, "2026-11-17", "results.json"), JSON.stringify({ rows: [{ model: "b/cheap", harness: "strands", runs: 3 }] }));
const rows = h.latestBench(bench);
check("latestBench: the newest date", rows.length === 1 && rows[0].model === "b/cheap" && rows[0].date === "2026-11-17");
check("latestBench: none is empty", h.latestBench(path.join(bench, "missing")).length === 0);

console.log(failed ? `harness-setting: ${failed} failed` : "harness-setting: all pass");
process.exit(failed ? 1 : 0);
