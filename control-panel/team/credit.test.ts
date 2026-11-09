import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The paid route's money: the key read, the route choice, the spend file. npm test */

// The spend file goes to a scratch directory, never the runtime's status store.
process.env.TEAM_STATUS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "credit-test-"));
const C = await import("./credit.ts");
const { paidProvider, runEnv, runModel } = await import("./auth.ts");

let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) {
    failed++;
    console.error(`FAIL ${name} ${detail}`);
  }
}

// A /api/v1/key body as OpenRouter returned it on 2026-11-09, trimmed.
const body = {
  data: {
    limit: 50,
    limit_reset: "weekly",
    limit_remaining: 49.5580678,
    effective_budget: { limit_usd: 50, spend_usd: 0.4419322, remaining_usd: 49.5580678, reset_interval: "weekly", resets_at: "2026-11-16T00:00:00.000Z" },
    usage: 0.4419322,
    usage_weekly: 0.4419322,
  },
};
const credit = C.parseKeyCredit(body);
check("parse: effective budget", credit?.limit === 50 && credit.remaining === 49.5580678 && credit.interval === "weekly" && credit.resetsAt === "2026-11-16T00:00:00.000Z", JSON.stringify(credit));
check("parse: spent this period", Math.abs((credit?.spent ?? 0) - 0.4419322) < 1e-9);

const flat = C.parseKeyCredit({ data: { limit: 20, limit_reset: "monthly", limit_remaining: 5, usage: 99, usage_monthly: 15 } });
check("parse: flat fields without effective_budget", flat?.limit === 20 && flat.remaining === 5 && flat.spent === 15 && flat.interval === "monthly");
const open = C.parseKeyCredit({ data: { limit: null, limit_reset: null, limit_remaining: null, usage: 3.2 } });
check("parse: a key with no limit", open?.limit === null && open.remaining === null && open.spent === 3.2 && open.interval === null);
check("parse: junk is null", C.parseKeyCredit({ error: "nope" }) === null && C.parseKeyCredit(null) === null);

const now = Date.parse("2026-11-12T15:00:00Z");
check("period start: a week before the reset", C.periodStart(credit, now) === Date.parse("2026-11-09T00:00:00Z"));
check("period start without a reset: Monday 00:00 UTC", C.periodStart(null, now) === Date.parse("2026-11-09T00:00:00Z"));
check("period end without a reset: next Monday", C.periodEnd(null, now) === Date.parse("2026-11-16T00:00:00Z"));

const base = { hasOpenRouter: true, hasAnthropic: true, credit, outUntil: null, now, backupSpent: 0, backupCap: 50 };
const low = (remaining: number) => ({ ...credit!, remaining, spent: 50 - remaining });
check("route: OpenRouter while it has credit", C.chooseRoute(base).provider === "openrouter");
check("route: OpenRouter at exactly the floor", C.chooseRoute({ ...base, credit: low(C.FLOOR_USD) }).provider === "openrouter");
const under = C.chooseRoute({ ...base, credit: low(0.99) });
check("route: backup under the floor", under.provider === "anthropic" && "backup" in under && under.backup);
check("route: backup after a refusal, whatever the read says", C.chooseRoute({ ...base, outUntil: now + 1000 }).provider === "anthropic");
check("route: a refusal ends at its time", C.chooseRoute({ ...base, outUntil: now - 1 }).provider === "openrouter");
const capped = C.chooseRoute({ ...base, credit: low(0), backupSpent: 50 });
check("route: none once the backup's cap is spent", capped.provider === null && "reason" in capped && capped.reason === "backup");
const noBackup = C.chooseRoute({ ...base, hasAnthropic: false, credit: low(0) });
check("route: none with no backup key", noBackup.provider === null && "reason" in noBackup && noBackup.reason === "period");
const direct = C.chooseRoute({ ...base, hasOpenRouter: false, backupSpent: 999 });
check("route: the Anthropic key alone is the route, not a backup, and has no backup cap", direct.provider === "anthropic" && "backup" in direct && !direct.backup);
const none = C.chooseRoute({ ...base, hasOpenRouter: false, hasAnthropic: false });
check("route: no key", none.provider === null && "reason" in none && none.reason === "nokey");

const caps = { apiPerRunUsd: 20, apiDailyUsd: 100, fallbackWeeklyUsd: 50 };
const spend = (o: Partial<Parameters<typeof C.buildSpend>[0]> = {}) =>
  C.buildSpend({ ...base, checkedAt: now, todaySpent: 0.44, caps, paidActive: 0, planBackAt: null, ...o });
const ok = spend();
check("spend: ok", ok.state === "ok" && ok.route === "openrouter" && ok.period?.limit === 50 && ok.today.cap === 100 && ok.perRunCap === 20, JSON.stringify(ok));
check("spend: low at 80% of the period", spend({ credit: low(10) }).state === "low");
check("spend: not low at 79%", spend({ credit: low(10.5) }).state === "ok");
check("spend: low at 80% of the day", spend({ todaySpent: 80 }).state === "low");
const fb = spend({ credit: low(0.5), backupSpent: 12 });
check("spend: fallback", fb.state === "fallback" && fb.route === "fallback" && fb.fallback.active && fb.fallback.spent === 12, JSON.stringify(fb));
const st = spend({ credit: low(0.5), backupSpent: 50 });
check("spend: stopped by the backup cap, resumes at the reset", st.state === "stopped" && st.stoppedReason === "backup" && st.resumesAt === "2026-11-16T00:00:00.000Z");
const day = spend({ todaySpent: 100 });
check("spend: stopped by the daily cap", day.state === "stopped" && day.stoppedReason === "daily" && day.resumesAt !== null);
check("spend: in use", spend({ paidActive: 2 }).inUse && !spend().inUse);
check("spend: plan back only while ahead", spend({ planBackAt: now + 60_000 }).planBackAt !== null && spend({ planBackAt: now - 1 }).planBackAt === null);
check("spend: no badge without a paid key", spend({ hasOpenRouter: false, hasAnthropic: false }).route === "none");
check("spend: no period without OpenRouter", spend({ hasOpenRouter: false }).period === null && spend({ hasOpenRouter: false }).route === "direct");
check("spend: holds no words", !Object.values(ok).some((v) => typeof v === "string" && / /.test(v)));

check("credit error: 402", C.isCreditError("API Error: 402 Insufficient credits"));
check("credit error: billing_error", C.isCreditError("billing_error"));
check("credit error: not a budget stop", !C.isCreditError("error_max_budget_usd") && !C.isCreditError(undefined));
check("credit error: the bare word is not enough", !C.isCreditError("tool failed: no credit card field on the form"));

// The provider flip, and a run's provider holding its environment and model names together.
const both = { CLAUDE_CODE_OAUTH_TOKEN: "oauth", ANTHROPIC_API_KEY: "sk-ant", OPENROUTER_API_KEY: "sk-or" };
C.resetCredit();
C.setCredit(credit);
check("flip: OpenRouter with credit", paidProvider(both) === "openrouter");
C.setCredit(low(0.2));
check("flip: Anthropic under the floor", paidProvider(both) === "anthropic");
const env = runEnv("api", both, "anthropic");
check("flip: backup env is the Anthropic key", env.ANTHROPIC_API_KEY === "sk-ant" && env.ANTHROPIC_BASE_URL === undefined && env.ANTHROPIC_AUTH_TOKEN === undefined);
check("flip: backup model is Anthropic's id", runModel("claude-opus-5-5", "api", both, "anthropic") === "claude-opus-5-5");
const pinned = runEnv("api", both, "openrouter");
check("flip: a run pinned to OpenRouter keeps its route", pinned.ANTHROPIC_AUTH_TOKEN === "sk-or" && runModel("claude-opus-5-5", "api", both, "openrouter") === "anthropic/claude-opus-5.5");
C.setCredit(credit);
C.markOpenRouterOut(Date.now());
check("flip: a refusal with plenty left takes the backup", paidProvider(both) === "anthropic");
const file = JSON.parse(fs.readFileSync(C.SPEND_FILE(), "utf8"));
check("spend file written by rename", file.route === "fallback" && typeof file.updatedAt === "string");
C.resetCredit();
C.setCredit(credit);
C.markOpenRouterOut(Date.now() - 2 * 3_600_000);
check("flip: a refusal with plenty left holds an hour, not to the reset", paidProvider(both) === "openrouter");
C.resetCredit();
C.setCredit({ ...low(3), resetsAt: new Date(Date.now() + 86_400_000).toISOString() });
C.markOpenRouterOut(Date.now() - 2 * 3_600_000);
check("flip: a refusal near the end holds to the reset", paidProvider(both) === "anthropic");
C.resetCredit();

fs.rmSync(process.env.TEAM_STATUS_DIR!, { recursive: true, force: true });
if (failed) {
  console.error(`${failed} credit check(s) failed`);
  process.exit(1);
}
console.log("credit: all checks passed");
