# Control panel

The console for the marketing agent team: status pages, the document library and the Team page. Sibling to `website/` (the public
marketing site); completely separate trust boundary, local-first, no public deploy. Company
name, slug and website are read from `company.md` frontmatter at runtime
(env overrides: `COMPANY_SLUG`, `COMPANY_WEBSITE`, `MKT_AGENTS_ROOT`).

**The Next.js app only displays status and makes no LLM calls.** Analysis and execution
happen in skill sessions and the team runtime; the `performance` skill reads the same targets
shown here and posts the weekly summary.

`/team` is the one conversation surface, and it is the agent team's, the same as Slack `#hq`. A
person writes, the team runtime (`team/`, a sibling service and the only thing here that holds a
key) routes it to an agent, and the answer comes back on the page with any question buttons,
document offers and shared files. The Next.js app only drops each message in
`data/team/web/inbox/` and reads the conversation the runtime writes. A decision is a card in Slack
`#approvals`; an approver who opens the conversation here can decide it beside the thread too, and
whoever decides first decides it. Each person is the email
they log in with (Caddy on a server, `PANEL_USER_EMAIL` in `.env.local` on the Mac). See
`docs/console-guide.md` for how to use it, `docs/team-guide.md` for the team and
`docs/deployment.md` for production.

- **Home**: the performance brief at the top (the newest `research/<slug>/reports/<date>-brief.md`),
  what waits on you, the live campaigns, recent conversations and new documents, with a side column
  for spend and the daily digest.
- **Performance**: the objectives in `company.md`'s What we are testing now, the site's last seven
  days (web-measure's Operate mode: the Plausible and Search Console pulls), the share of AI answers
  that cite the site (web-measure's Answers mode, through the metrics projection) and each
  campaign's posts (social-ops' Buffer pull).
- **Campaigns**: each bundle under `research/<slug>/campaigns/<id>/campaign.md` in the plan's
  words. `/campaigns/<id>` is one campaign's page: its theme, pieces, dates, target, stop rule,
  results and posts, with "Review against its stop rule" for an approver. `/campaigns/outbound` is
  the outbound loop from signal to deal.
- **Documents** and **Team**: the library, the conversations, and one page per area of the team
  at `/team/area/<slug>`.
- **Admin** (`/ops`): spend, daily budgets, the agent harness switch and "Sync now", which forces
  the idempotent import the Performance page runs on every read. `/scorecard` redirects to
  `/performance` for old bookmarks.

## Stack

Next.js 16 (App Router, Turbopack) + React 19 + Tailwind 4 · SQLite via Drizzle +
better-sqlite3 (`data/control.db`, gitignored) · SWR polling. npm, Node ≥ 20.

The DB holds only a **rebuildable projection** of the repo artifacts: `metrics` (append-only
time series written solely by the artifact sync) and `targets` (seeded from
`research/<slug>/kpi-targets.json`). `rm data/control.db` plus migrate + seed + sync
reproduces every status page.

## Run it

```bash
npm install
npx drizzle-kit generate   # only after schema changes
npm run dev                # http://localhost:3100
```

`npm run dev` and `npm run start` first run `db:setup`, which is `db:migrate` then `db:seed`
(targets from `research/<slug>/kpi-targets.json`). Both are idempotent, so a fresh clone, a
deleted `data/control.db` and a schema change pulled from upstream all come up without a manual
step. The first Performance read runs the artifact sync; `npm run import:artifacts` runs it by hand.

Set `CONTROL_PANEL_TOKEN` to require `Authorization: Bearer <token>` on the one mutating
route (`POST /api/sync`) for non-localhost hosts. Leave it unset behind a reverse proxy that forwards the public
`Host` header, as Caddy does on the hosted deploy: Admin's own "Sync now" button sends no
token and would be refused. There, basic auth guards every route instead.

`/team` needs the team runtime running as well (`cd team && npm start`, set up in
`docs/team-guide.md`), and on the Mac a `control-panel/.env.local` (gitignored) naming you:

```bash
PANEL_USER_EMAIL=you@example.com   # the same address as your Slack account
```

Without it the Team page is read-only and no approve buttons show. The status pages work without
either.

## How it fits together

```
app/            home, /performance, /campaigns, /campaigns/[id] and /campaigns/outbound,
                /documents, /team, /team/[id] and /team/area/[slug], /ops (Admin)
app/api/        sync, spend, documents (read and upload), and under team/: messages,
                threads, threads/[id]/decide, held/[token], me, budget, budget/me,
                people-spend, digest, harness
server/state/   read services: metrics, scorecard (plan, campaigns, site week),
                social, outbound, targetsFile, team (status store), documents
                (library), web (Team page conversations and inbox)
server/identity.ts  who is asking: the proven Caddy login, or PANEL_USER_EMAIL on the Mac
server/skills/  artifacts.ts (geo-audit and pipeline -> metrics) + import.ts (the sync)
server/db/      Drizzle schema, client (WAL), migrate + seed scripts
components/     StatusBadge, InlineMd, Trend, PostTable, DailyDigest, BudgetChip,
                BudgetSettings, SpendBadge, HarnessSwitch, ModelPicker, AutoRefresh,
                outbound/*, team/*
team/           the agent team runtime: Slack, the web surface, runs, cards. The
                only process with a key. Never imported by the Next.js app.
```

All drill-downs are read-only and derived from the artifacts on each request. The sync is the only
writer of the DB; the panel's other writes are the inboxes the runtime reads (messages, decisions, budgets and
the harness switch) and uploaded documents.

Invariants live in `../.clinerules/04-control-panel.md`.
