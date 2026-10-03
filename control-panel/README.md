# CMO Status Dashboard

Read-only status dashboard for the marketing skill team. Sibling to `website/` (the public
marketing site); completely separate trust boundary, local-first, no public deploy. Company
name, slug and website are read from `company_specification.md` frontmatter at runtime
(env overrides: `COMPANY_SLUG`, `COMPANY_WEBSITE`, `MKT_AGENTS_ROOT`).

**The dashboard itself only displays status and makes no LLM calls.** Analysis and execution
happen in Cline sessions; the `/cmo` skill advises on next steps from the same artifacts and
targets shown here, and the other skills do the work.

`/chat` is the one conversation this app hosts, and it is narrow on purpose: the strategy, read
only. It reaches the `strategy` skill and no other, and it cannot change a file. What it does
produce is one transcript per conversation, written by the server rather than the model, which the
next `/strategy` run reads and argues through. It talks to a sibling process, `agent/`, the only
thing here that holds an API key; the Next.js app you're reading about below never does. See
`docs/console-guide.md` for how to use it and `docs/deployment-hetzner.md` for production.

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

`/chat` needs the agent process as well, in its own terminal:

```bash
cd agent
npm install                # its own node_modules; not a workspace of the app
npm run dev                # http://127.0.0.1:8787, loopback only
```

It reads `ANTHROPIC_API_KEY` from the repo-root `.env` at startup. The dashboard pages work
without it; only `/chat` does not.

The third piece is a scheduled job, not a process. Once an hour it collapses the finished
conversations into one commit and pushes it to the remote's `new-chat` branch, where the operator
merges it before the next `/strategy` run:

```bash
cd agent
npm run collect -- --dry-run   # list what would be published
npm run collect                # collapse and push
```

It needs no API key and makes no model calls.

## How it fits together

```
app/            overview page, /cmo briefing viewer, /artifacts/[id] and /kpis/[key]
                drill-downs, /chat page, API routes (dashboard, sync, agent proxy)
server/state/   read services: kpis, metrics, artifactStatus, artifactDetails,
                briefing (cmo briefing parser), targetsFile
server/skills/  artifacts.ts (geo-audit -> metrics parser) + import.ts (the sync)
server/db/      Drizzle schema, client (WAL), migrate + seed scripts
server/agentOrigin.ts   where the sibling agent process is reachable (loopback only)
components/     StatusBadge, KpiCard, ArtifactCard, BriefingView, InlineMd, chat/*
agent/          standalone service: runs the Claude Agent SDK, the only process
                with an API key. Never imported by the Next.js app.
  permissions.ts  the PreToolUse hook: what the chat may and may not do
  transcript.ts   writes the one file the chat produces
  git.ts          commits it with plumbing only, never moving the working tree
  collect-chats.ts  the hourly collector (no API key, no model calls)
```

All drill-downs are read-only and derived from the artifacts on each request; no schema change
was needed and the sync stays the only writer.

Invariants live in `../.clinerules/04-control-panel.md`.
