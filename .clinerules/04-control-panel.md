---
paths:
  - "control-panel/**"
---

# Control panel work (Next.js) — read before editing `control-panel/`

Same Next.js warning as `website/`: the pinned Next 16 has breaking changes versus training data.
Read `control-panel/node_modules/next/dist/docs/` (or `website/node_modules/next/dist/docs/`, same
version) before writing Next code. Heed deprecation notices.

The control panel is a **read-only status dashboard**. All interaction, analysis and execution
happen in Cline sessions; the `/cmo` skill is the advisory layer. Do not reintroduce a chat, an
agent loop, a run queue or an approval flow here without an explicit user decision.

Architecture invariants (do not undo):

1. **Artifacts are the source of truth; the DB is a rebuildable projection.** `metrics` and
   `targets` derive from `research/<slug>/` and `research/<slug>/kpi-targets.json`. Deleting
   `data/control.db` and re-running migrate + seed + sync must reproduce the whole dashboard.
   Never write anything to the DB that cannot be recomputed from the repo.
2. **The sync is the only writer.** `server/skills/import.ts` (artifact → metrics) runs
   idempotently via a file-signature gate, from `POST /api/sync` and from the dashboard GET.
   No other code path writes state.
3. **Shared definitions live in `research/<slug>/kpi-targets.json`.** The dashboard (seed,
   `flagFor`, freshness bands) and the cmo skill read the same file, so displayed flags and
   advised flags are identical by construction. Never hardcode targets or bands in app code
   (the fallbacks in `server/state/targetsFile.ts` and the seed exist only to keep a fresh
   template bootable).
4. **No LLM calls, no secrets.** The panel needs no API keys. Do not add a dependency on the
   repo-root `.env` or on any provider SDK.

Runtime state (`data/`) is gitignored. Verify changes with `npm run build && npm run lint`,
then a live smoke: dev server, `GET /api/dashboard`, `POST /api/sync`, and a Playwright pass
over the overview page. The Playwright pass needs the verified browser lane (README.md,
"Verify the agent browser (every client)"): built in under Cline, the Playwright MCP server
under Claude Code/Cursor/other clients. The build, lint and `curl` checks need no browser; if
no browser lane is available on the machine, record the skipped visual pass in the change
summary rather than treating the smoke as complete.
