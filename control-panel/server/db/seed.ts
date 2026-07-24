import { db, schema } from "./client";

// The seven repo skills. adapter "none" means the skill is conversational (no script):
// the control panel tracks it, but only scripted skills get executable runs.
const skillRows: (typeof schema.skills.$inferInsert)[] = [
  {
    id: "geo-audit",
    name: "GEO Audit",
    adapter: "geo-audit",
    description:
      "Buyer-query matrix against web-search-enabled LLM APIs; citation and belief tracking.",
  },
  {
    id: "gtm",
    name: "GTM Engine",
    adapter: "gtm",
    description: "Shared engine: validate / discover / harvest / voices / verify / diff.",
  },
  {
    id: "brand-kit",
    name: "Brand Kit",
    adapter: "brand-kit",
    description: "Visual identity and tone-of-voice extraction from the live site.",
  },
  {
    id: "content-radar",
    name: "Content Radar",
    adapter: "none",
    description: "Earned-media sweep, content gaps, category-owning drafts (conversational).",
  },
  {
    id: "company-spec",
    name: "Company Spec",
    adapter: "none",
    description: "Living strategic digital twin, debated and revised in place.",
  },
  {
    id: "strategy",
    name: "Strategy",
    adapter: "none",
    description: "strategy.md interview loop; the decision of record for execution skills.",
  },
  {
    id: "website-builder",
    name: "Website Builder",
    adapter: "none",
    description: "Next.js marketing site scaffold and iteration.",
  },
  {
    id: "update-check",
    name: "Update Check",
    adapter: "none",
    description: "External dependency drift digest; never auto-upgrades.",
  },
];

const targetRows: { key: string; target: number; direction: "gte" | "lte" }[] = [
  { key: "geo.citation_rate.overall", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.openai", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.anthropic", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.google", target: 0.5, direction: "gte" },
  { key: "geo.citation_rate.perplexity", target: 0.5, direction: "gte" },
  { key: "geo.brand_mention_rate.overall", target: 0.5, direction: "gte" },
];

for (const s of skillRows) {
  db.insert(schema.skills)
    .values(s)
    .onConflictDoUpdate({ target: schema.skills.id, set: s })
    .run();
}
for (const t of targetRows) {
  db.insert(schema.targets)
    .values({ ...t, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: schema.targets.key,
      set: { target: t.target, direction: t.direction, updatedAt: new Date() },
    })
    .run();
}

console.log(`[db] seeded ${skillRows.length} skills, ${targetRows.length} targets`);
