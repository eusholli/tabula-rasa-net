# CMO Status Dashboard

Read-only status dashboard for the marketing skill team. Sibling to `website/` (the public
marketing site); completely separate trust boundary, local-first, no public deploy. Company
name, slug and website are read from `company_specification.md` frontmatter at runtime
(env overrides: `COMPANY_SLUG`, `COMPANY_WEBSITE`, `MKT_AGENTS_ROOT`).

**The dashboard only displays status. All interaction, analysis and execution happen in Cline
sessions** — the `/cmo` skill advises on next steps from the same artifacts and targets shown
here, and the other skills do the work. There is no chat, no agent, no run queue and no
approval flow in this app, and it makes no LLM calls.

- **Latest CMO briefing**: an executive summary of the newest briefing the cmo skill wrote
  (flag counts, the status table, the top recommended actions), parsed deterministically
  from `research/<slug>/cmo/<date>.md`, never LLM-generated; the panel makes no LLM calls.
  The full report lives at `/cmo`, with past briefings via `?date=YYYY-MM-DD`.
- **Key performance flags**: GEO citation rates per engine and overall, brand mention rate,
  spec/strategy freshness. Flag language: 🟢 on track / 🟡 watch / 🔴 alert / 🔵 target met.
  Each card drills down to `/kpis/<key>` (current value, target, flag rule, history).
- **Artifact status**: per-area freshness and key facts (GEO audit, brand kit, content sweeps,
  website proof ledger, CMO briefings), computed straight from the files on every poll. Each
  card drills down to `/artifacts/<id>` (per-engine rates and metric history, palette/voice,
  sweep contents, proof-ledger metadata).
- **Sync**: the dashboard re-imports artifacts into the metrics projection on every read
  (idempotent file-signature gate); the "Sync now" button forces the same import on demand.

## Stack

Next.js 16.2.10 (App Router, Turbopack) + React 19 + Tailwind 4 · SQLite via Drizzle +
better-sqlite3 (`data/control.db`, gitignored) · SWR polling. npm, Node ≥ 20.

The DB holds only a **rebuildable projection** of the repo artifacts: `metrics` (append-only
time series written solely by the artifact sync) and `targets` (seeded from
`research/<slug>/kpi-targets.json`). `rm data/control.db` plus migrate + seed + sync
reproduces the whole dashboard.

## Run it

```bash
npm install
npx drizzle-kit generate   # only after schema changes
npm run db:migrate
npm run db:seed            # targets from research/<slug>/kpi-targets.json (idempotent)
npm run import:artifacts   # the same sync the dashboard runs on every poll

npm run dev                # http://localhost:3100
```

Set `CONTROL_PANEL_TOKEN` to require `Authorization: Bearer <token>` on the one mutating
route (`POST /api/sync`) for non-localhost hosts.

## How it fits together

```
app/            overview page, /cmo briefing viewer, /artifacts/[id] and /kpis/[key]
                drill-downs, API routes (dashboard, sync)
server/state/   read services: kpis, metrics, artifactStatus, artifactDetails,
                briefing (cmo briefing parser), targetsFile
server/skills/  artifacts.ts (geo-audit -> metrics parser) + import.ts (the sync)
server/db/      Drizzle schema, client (WAL), migrate + seed scripts
components/     StatusBadge, KpiCard, ArtifactCard, BriefingView, InlineMd
```

All drill-downs are read-only and derived from the artifacts on each request; no schema change
was needed and the sync stays the only writer.

Invariants live in `../.clinerules/04-control-panel.md`.
