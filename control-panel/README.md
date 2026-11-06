# CMO Status Dashboard

Status dashboard, document library and Team page for the marketing skill team. Sibling to `website/` (the public
marketing site); completely separate trust boundary, local-first, no public deploy. Company
name, slug and website are read from `company_specification.md` frontmatter at runtime
(env overrides: `COMPANY_SLUG`, `COMPANY_WEBSITE`, `MKT_AGENTS_ROOT`).

**The dashboard itself only displays status and makes no LLM calls.** Analysis and execution
happen in Cline sessions; the `/cmo` skill advises on next steps from the same artifacts and
targets shown here, and the other skills do the work.

`/team` is the one conversation surface, and it is the agent team's, the same as Slack `#hq`. A
person writes, the team runtime (`team/`, a sibling service and the only thing here that holds a
key) routes it to an agent, and the answer comes back on the page with any question buttons,
document offers and shared files. The Next.js app only drops each message in
`data/team/web/inbox/` and reads the conversation the runtime writes. Every decision is made in
Slack `#approvals`; the page says one is waiting and shows it once made. Each person is the email
they log in with (Caddy on a server, `PANEL_USER_EMAIL` in `.env.local` on the Mac). See
`docs/console-guide.md` for how to use it, `docs/team-guide.md` for the team and
`docs/deployment.md` for production.

- **Latest CMO briefing**: an executive summary of the newest briefing the cmo skill wrote
  (flag counts, the status table, the top recommended actions), parsed deterministically
  from `research/<slug>/cmo/<date>.md`, never LLM-generated; the panel makes no LLM calls.
  The full report lives at `/cmo`, with past briefings via `?date=YYYY-MM-DD`.
- **Key performance flags**: GEO citation rates per engine and overall, brand mention rate,
  spec/strategy freshness. Flag language: 🟢 on track / 🟡 watch / 🔴 alert / 🔵 target met.
  Each card drills down to `/kpis/<key>` (current value, target, flag rule, history).
- **Artifact status**: per-area freshness and key facts (GEO audit, brand kit, content sweeps,
  website audits, CMO briefings), computed straight from the files on every poll. Each
  card drills down to `/artifacts/<id>` (per-engine rates and metric history, palette/voice,
  sweep contents, proof-ledger metadata).
- **Sync**: the dashboard re-imports artifacts into the metrics projection on every read
  (idempotent file-signature gate); the "Sync now" button forces the same import on demand.

## Stack

Next.js 16.3.0 (App Router, Turbopack) + React 19 + Tailwind 4 · SQLite via Drizzle +
better-sqlite3 (`data/control.db`, gitignored) · SWR polling. npm, Node ≥ 20.

The DB holds only a **rebuildable projection** of the repo artifacts: `metrics` (append-only
time series written solely by the artifact sync) and `targets` (seeded from
`research/<slug>/kpi-targets.json`). `rm data/control.db` plus migrate + seed + sync
reproduces the whole dashboard.

## Run it

```bash
npm install
npx drizzle-kit generate   # only after schema changes
npm run dev                # http://localhost:3100
```

`npm run dev` and `npm run start` first run `db:setup`, which is `db:migrate` then `db:seed`
(targets from `research/<slug>/kpi-targets.json`). Both are idempotent, so a fresh clone, a
deleted `data/control.db` and a schema change pulled from upstream all come up without a manual
step. The first dashboard poll runs the artifact sync; `npm run import:artifacts` runs it by hand.

Set `CONTROL_PANEL_TOKEN` to require `Authorization: Bearer <token>` on the one mutating
route (`POST /api/sync`) for non-localhost hosts. Leave it unset behind a reverse proxy that forwards the public
`Host` header, as Caddy does on the hosted deploy: the dashboard's own "Sync now" button sends no
token and would be refused. There, basic auth guards every route instead.

`/team` needs the team runtime running as well (`cd team && npm start`, set up in
`docs/team-guide.md`), and on the Mac a `control-panel/.env.local` (gitignored) naming you:

```bash
PANEL_USER_EMAIL=you@example.com   # the same address as your Slack account
```

Without it the Team page is read-only. The dashboard pages work without either.

## How it fits together

```
app/            overview page, /cmo briefing viewer, /artifacts/[id] and /kpis/[key]
                drill-downs, /team and /team/[id], API routes (dashboard, sync,
                documents, team messages, threads and held files)
server/state/   read services: kpis, metrics, artifactStatus, artifactDetails,
                briefing (cmo briefing parser), targetsFile, team (status store),
                documents (library), web (Team page conversations and inbox)
server/identity.ts  who is asking: the proven Caddy login, or PANEL_USER_EMAIL on the Mac
server/skills/  artifacts.ts (geo-audit -> metrics parser) + import.ts (the sync)
server/db/      Drizzle schema, client (WAL), migrate + seed scripts
components/     StatusBadge, KpiCard, ArtifactCard, BriefingView, InlineMd, team/*
team/           the agent team runtime: Slack, the web surface, runs, cards. The
                only process with a key. Never imported by the Next.js app.
```

All drill-downs are read-only and derived from the artifacts on each request. The sync is the only
writer of the DB; the panel's other writes are the two inboxes the runtime reads.

Invariants live in `../.clinerules/04-control-panel.md`.
