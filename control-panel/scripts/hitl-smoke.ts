// HITL smoke test helper: proposes two approval requests exactly as the policy
// gate would, so the approve/reject flow can be exercised through the real API
// without an LLM call. Run: npx tsx scripts/hitl-smoke.ts
import { proposeAction } from "../server/state/actions";

const approveMe = proposeAction({
  source: "agent",
  toolName: "run_harvest",
  toolArgs: {
    pages: 1,
    competitors: 1,
    rationale: "HITL smoke test: one page, one competitor, cache-only side effects.",
  },
  title: "Harvest competitor pages (1 page, 1 competitor)",
  rationale: "HITL smoke test: one page, one competitor, cache-only side effects.",
  riskTier: "act_high",
});

const rejectMe = proposeAction({
  source: "agent",
  toolName: "run_geo_audit_live",
  toolArgs: {
    maxCalls: 40,
    rationale: "HITL smoke test: this one is meant to be rejected, no spend happens.",
  },
  title: "Run live GEO audit sweep (40 paid calls)",
  rationale: "HITL smoke test: this one is meant to be rejected, no spend happens.",
  riskTier: "act_high",
});

console.log(JSON.stringify({ approveId: approveMe.id, rejectId: rejectMe.id }));
