---
paths:
  - "control-panel/**"
---

# Control panel work (Next.js) — read before editing `control-panel/`

Same Next.js warning as `website/`: the pinned Next 16 has breaking changes versus training data.
Read `control-panel/node_modules/next/dist/docs/` (or `website/node_modules/next/dist/docs/`, same
version) before writing Next code, and check `node_modules/ai/` docs before touching the agent loop.

Architecture invariants (do not undo):

1. **The dashboard reads DB state, never agent chat.** All deterministic state (runs, run_events,
   metrics, targets, action_items, investigations) is written only through `server/state/*`
   service functions. `agent_threads`/`agent_messages` are UI memory; widgets must not read them.
2. **Two status axes stay separate.** Execution state (`runs.status`: queued / running /
   awaiting_approval / blocked / completed / failed) and performance flags (`on_track` / `watch` /
   `alert` / `target_met`, derived by `flagFor` from metrics vs targets) are different enums.
   Do not merge them.
3. **Execution lives in the worker, not in requests.** `npm run worker` (tsx, separate process)
   dequeues runs and spawns `uv run` child processes. Next.js API routes only enqueue and read.
   SSE (`/api/events`) polls the DB across processes; there is no in-process bus dependency.
4. **The policy gate is the only HITL bypass point.** High-impact tools (`act_high`) never execute
   inside the agent loop: `server/agent/policy.ts` parks them as `action_items` and they run only
   via `/api/approvals/[id]` with `preApproved`. Do not add a code path that executes `act_high`
   tools without a recorded approval.
5. **Tool outputs must be JSON values.** DB `Date` objects fail AI SDK output validation;
   `dispatchTool` JSON-round-trips every result. Keep it.

Runtime state (`data/`, `.env*`) is gitignored. LLM keys load from the repo-root `.env` via
`server/env.ts` (real environment wins). Verify changes with `npm run build && npm run lint`,
then a live smoke: dev server + worker + a plan-only geo-audit run.
