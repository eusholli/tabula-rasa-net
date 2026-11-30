import { modelFor, modelForRun, tierFor } from "./tiers.ts";

/** The model policy: quality by default, mechanical only where listed, rows only raise. npm test */

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

const env = {};
check("quality is Opus 5.5 at medium", modelFor("quality", env).model === "claude-opus-5-5" && modelFor("quality", env).effort === "medium");
check("mechanical is Haiku 5.5 at low", modelFor("mechanical", env).model === "claude-haiku-5-5" && modelFor("mechanical", env).effort === "low");
check(".env moves a tier", modelFor("quality", { TEAM_MODEL_QUALITY: "x", TEAM_EFFORT_QUALITY: "high" }).model === "x");

for (const s of ["strategy", "company-spec", "brand-kit", "cmo", "content-radar", "content-writer", "content-interviewer", "comms", "site-ops", "site-audit", "geo-audit", "wiki", "deep-research", "website-builder", "social-ops"]) {
  check(`${s} runs on quality`, tierFor(s, undefined) === "quality");
}
check("no skill means quality", tierFor(undefined, undefined) === "quality");
check("an unknown skill means quality", tierFor("something-new", undefined) === "quality");
check("cmo Week mode stays quality", tierFor("cmo", "Week") === "quality");
check("update-check is mechanical", tierFor("update-check", undefined) === "mechanical");
check("wiki lint is mechanical", tierFor("wiki", "lint") === "mechanical");
check("wiki ingest stays quality", tierFor("wiki", "ingest") === "quality");
check("wiki expert stays quality", tierFor("wiki", "expert") === "quality");
check("a row asking for haiku cannot lower strategy", tierFor("strategy", undefined, "haiku") === "quality");
check("a row asking for sonnet cannot lower content", tierFor("content-writer", undefined, "sonnet") === "quality");
check("a row asking for opus raises update-check", tierFor("update-check", undefined, "opus") === "quality");
check("a row asking for high effort raises", tierFor("update-check", undefined, "high") === "quality");
check("modelForRun carries the model", modelForRun("strategy", undefined, undefined, env).model === "claude-opus-5-5");

if (failed) {
  console.error(`${failed} tier check(s) failed`);
  process.exit(1);
}
console.log("tiers: ok");
