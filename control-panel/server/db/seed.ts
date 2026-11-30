import { db, schema } from "./client";
import { readTargetsFile } from "../state/targetsFile";

// Targets come from the shared research/<slug>/kpi-targets.json so the dashboard
// and the performance skill evaluate status against the same definition. The fallback
// keeps a fresh template (no research/ tree) seedable.
const FALLBACK_TARGETS: { key: string; label: string; target: number; direction: "gte" | "lte" }[] = [
  { key: "geo.citation_rate.overall", label: "GEO citation rate", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.openai", label: "Citation rate: OpenAI", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.anthropic", label: "Citation rate: Anthropic", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.google", label: "Citation rate: Gemini", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.perplexity", label: "Citation rate: Perplexity", target: 0.5, direction: "gte" },
  { key: "geo.brand_mention_rate.overall", label: "Brand mention rate", target: 0.5, direction: "gte" },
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
