# CMO Control Panel

Internal control panel + CMO agent for the marketing skill team. Sibling to `website/` (the
public marketing site); completely separate trust boundary, local-first, no public deploy.
Company name, slug and website are read from `company_specification.md` frontmatter at runtime
(env overrides: `COMPANY_SLUG`, `COMPANY_WEBSITE`, `MKT_AGENTS_ROOT`).

- **Dashboard**: live skill execution status, investigation progress, KPI performance flags
  (🟢 on track / 🟡 watch or pending approval / 🔴 blocked or alert / 🔵 target met).
- **CMO agent**: expert digital-twin advisor at `/agent`. Reads the same deterministic DB state
  the dashboard shows, recommends next steps, and executes them through an internal tool
  registry. High-impact actions (paid API spend, harvests, artifact overwrites) park as
  approval requests and run only after CMO approval (HITL).

## Stack

Next.js 16.2.10 (App Router, Turbopack) + React 19 + Tailwind 4 · SQLite via Drizzle +
better-sqlite3 (`data/control.db`, gitignored) · Vercel AI SDK v7 (`ai` + `@ai-sdk/anthropic`)
with zod-typed in-process tools · SWR polling for aggregates, SSE for live run tails ·
`tsx` worker process for execution. npm, Node ≥ 20 (developed on 24).

## Run it

```bash
npm install
npx drizzle-kit generate   # only after schema changes
npm run db:migrate
npm run db:seed            # skills + KPI targets (idempotent)
npm run import:artifacts   # read existing research/**/*.json into metrics (safe to re-run)

npm run dev                # http://localhost:3100
npm run worker             # second terminal: dequeues and executes runs
```

LLM keys come from the repo-root `../.env` (same file geo-audit uses). `CMO_MODEL` overrides
the agent model (default `claude-sonnet-4-5`). Set `CONTROL_PANEL_TOKEN` to require
`Authorization: Bearer <token>` on mutating routes for non-localhost hosts.

## How it fits together

```
app/            pages (overview, runs, approvals, investigations, agent) + API routes
server/state/   the ONLY write path: runs, run_events, metrics, targets, actions, investigations
server/skills/  adapters spawning `uv run` child processes + artifact parsers -> metrics
server/agent/   CMO loop (streamText), tool registry (read / act_low / act_high), HITL policy gate
server/queue/   worker: polls `runs` for queued work, streams events, settles linked approvals
server/db/      Drizzle schema, client (WAL), migrate + seed scripts
components/     StatusBadge, KpiCard, SkillCard, RunLog (SSE), ApprovalCard, AgentChat
scripts/        hitl-smoke.ts (exercise the approval flow without an LLM call)
```

Two invariants, short version: **dashboard reads DB, never chat logs**; **execution lives in the
worker, never in a request lifecycle**. The full invariant list is in
`../.clinerules/04-control-panel.md`.

## Smoke tests (validated 2026-07-24)

- `gtm validate`, `geo-audit plan (6)` runs complete via worker with live SSE tail.
- Agent answers KPI questions from DB state (tool: `get_kpi_dashboard` / `get_citation_trends`).
- HITL: `npx tsx scripts/hitl-smoke.ts` proposes two actions; approve one via
  `/api/approvals/[id]` → worker executes → action settles `executed`; reject the other.
- Agent-called `run_geo_audit_live` parks as `pending_approval` and tells the user where to
  decide. No paid call happens without approval.
