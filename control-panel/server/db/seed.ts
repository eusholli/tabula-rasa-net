import { db, schema } from "./client";
import { readTargetsFile } from "../state/targetsFile";

// Mirrors gtm.py's day-1000 retention-gate constants (SPEC_WORD_BUDGET,
// STRATEGY_WORD_BUDGET, STRATEGY_DECISION_LOG_WINDOW, LAST_REVIEWED_STALE_DAYS,
// REVIEW_HISTORY_WINDOW) so a fresh template's seeded targets match the
// thresholds the gate itself enforces. kpi-targets.json overrides these once
// one exists. Word budgets count prose only (tables, URLs, citation tags
// excluded), matching gtm.py's prose_words.
const SPEC_WORD_BUDGET = 6000;
const STRATEGY_WORD_BUDGET = 6000;
const STRATEGY_DECISION_LOG_WINDOW = 24;
const LAST_REVIEWED_STALE_DAYS = 120;
const REVIEW_HISTORY_WINDOW = 12;

// Targets come from the shared research/<slug>/kpi-targets.json so the dashboard
// and the cmo skill evaluate status against the same definition. The fallback
// keeps a fresh template (no research/ tree) seedable.
const FALLBACK_TARGETS: { key: string; label: string; target: number; direction: "gte" | "lte" }[] = [
  { key: "geo.citation_rate.overall", label: "GEO citation rate", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.openai", label: "Citation rate: OpenAI", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.anthropic", label: "Citation rate: Anthropic", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.google", label: "Citation rate: Gemini", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.perplexity", label: "Citation rate: Perplexity", target: 0.5, direction: "gte" },
  { key: "geo.brand_mention_rate.overall", label: "Brand mention rate", target: 0.5, direction: "gte" },
  { key: "spec.word_count", label: "Spec prose word count", target: SPEC_WORD_BUDGET, direction: "lte" },
  { key: "spec.dangling_citations", label: "Spec dangling citations", target: 0, direction: "lte" },
  { key: "spec.stale_ledger_rows", label: "Spec stale cited sources", target: 0, direction: "lte" },
  { key: "spec.assumptions_due_renewal", label: "Assumptions due renewal", target: 0, direction: "lte" },
  { key: "strategy.word_count", label: "Strategy prose word count", target: STRATEGY_WORD_BUDGET, direction: "lte" },
  { key: "strategy.decision_log_rows", label: "Strategy Decision Log rows", target: STRATEGY_DECISION_LOG_WINDOW, direction: "lte" },
  {
    key: "spec.review_history_rows",
    label: "Review History rows",
    target: REVIEW_HISTORY_WINDOW,
    direction: "lte",
  },
  {
    key: "spec.last_reviewed_days",
    label: "Days since spec last reviewed",
    target: LAST_REVIEWED_STALE_DAYS,
    direction: "lte",
  },
];

const fromFile = readTargetsFile().targets;
const rows = (fromFile.length > 0 ? fromFile : FALLBACK_TARGETS).map((t) => ({
  key: t.key,
  label: t.label ?? null,
  target: t.target,
  direction: t.direction,
}));

for (const t of rows) {
  db.insert(schema.targets)
    .values({ ...t, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.targets.key,
      set: { label: t.label, target: t.target, direction: t.direction, updatedAt: new Date() },
    })
    .run();
}

console.log(
  `[db] seeded ${rows.length} targets (${fromFile.length > 0 ? "from kpi-targets.json" : "fallback defaults"})`,
);
