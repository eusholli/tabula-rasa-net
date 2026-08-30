# Tech Context — mkt-agents

## Engine & scripts

- **Python 3.12**, run via **`uv run`** with PEP 723 inline dependency metadata — no venv, no
  `pip install`, no `requirements.txt`.
- `gtm.py` deps: `httpx` + `trafilatura` (fetch/extract), `selectolax`, `pyyaml`, `pypdf`
  (wiki-scan PDF extraction), plus optional search/Reddit APIs.
- `gtm.py` wiki commands: `wiki-scan` (hash + extract `research/<slug>/wiki/raw/` into
  `wiki/work/` queue; `--notify` for the 0700 launchd job), `wiki-sweep` (HN/Reddit/competitor
  candidates, lens-ranked, manual only), `wiki-inbox` (approved candidates → `raw/inbox/`),
  `wiki-index` (regenerate `index.md` from page frontmatter; `--check` for lint),
  `wiki-find` (lens-ranked full-text search across pages).
- `gtm.py spec` (2026-08-17): print exact `##` sections by number or name fragment; the skills'
  bounded-read mechanism for the spec.
- `gtm.py migrate` (2026-08-17): idempotent, `policy_version`-stamped housekeeping for specs
  that predate the day-1000 retention model (archives Review History overflow past 12 rows,
  scaffolds/tops up `kpi-targets.json`, lists bare-`[Assumption]` promotion candidates from git
  blame, reports repo-wide dangling citations, grants a 30-day retention grace only if the spec
  would otherwise fail the new gate). Dry-run by default; `--apply` writes.
- `brand-kit/extract_brand.py`: CSS/HTML parsing + Pillow pixel-sampling; no LLM calls.
- `geo-audit/run_audit.py`: provider API dispatch (Anthropic/OpenAI/Google/Perplexity), each
  independently optional by key; bounded digest to stdout, raw payloads stay in script files.
- `gtm.py changes` (2026-08-14): bounded digest of uncommitted tracked changes with optional
  `--path` filters; feeds the `content-review` and `website-review` skills.
- Console agent (2026-08-18): `control-panel/agent/` is its own npm package running the Claude
  Agent SDK (`@anthropic-ai/claude-agent-sdk`) via `tsx` from the app's root `node_modules`
  (`../node_modules/.bin/tsx`); loopback-only on `AGENT_PORT` (8787). The Next.js app proxies
  `/api/agent/*` to it (`server/agentOrigin.ts`); it is the only process holding a key and reads
  the repo-root `.env` at startup. Env vars (all optional, defaulted — `.env.example`):
  `AGENT_PORT`, `AGENT_ORIGIN`, `CONSOLE_MODEL`, `CONSOLE_EFFORT`, `CONSOLE_GIT_REMOTE`,
  `CONSOLE_CHAT_BRANCH`, `CONSOLE_CHAT_QUIET_SECONDS`, `MKT_AGENTS_ROOT`. `npm test` in `agent/`
- `X_API_BEARER_TOKEN` + `X_LIST_IDS` → wiki-sweep's X Lists channel (Developer API v2, Basic tier
  or up); either missing skips just that channel. Current contract: `post.fields`,
  `pagination_token`, no `start_time` (3-day window filtered client-side).

  runs the permissions policy cases (40); `npm run collect` runs the hourly transcript
  collector. `console-mode.md` (`.cline/shared/references/`) is appended to the chat's system
  prompt.

## Website (`website/`, only in company clones / local working copies)

- **Next.js 16.3** (App Router; latest stable line as of 2026-08, the same line control-panel
  pins) + **Keystatic** (git-native CMS, no database; GitHub mode in prod,
  local `storage.kind` in dev) + **Tailwind CSS**.
- **pnpm**, **Node ≥ 20**. Verify with `pnpm --dir website build`, dev server on `:3000`,
  admin UI at `/keystatic`.
- Conditional rule `.clinerules/02-website.md` + `website/AGENTS.md`: read
  `website/node_modules/next/dist/docs/` before writing Next.js code — do not trust training data.

## Keys (all optional, all degrade gracefully — see `.env.example`)

- `EXA_API_KEY` / `BRAVE_API_KEY` / `SERPER_API_KEY` (free tier) → `discover`; without one, run the
  printed query pack via a web search tool and hand-write `work/discover.json` (never `harvest
  --urls`).
- `REDDIT_CLIENT_ID`/`_SECRET` → higher Reddit rate limit; HN needs no key.
- `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GOOGLE_API_KEY` / `PERPLEXITY_API_KEY` → geo-audit
  engines; a missing key skips just that engine. Microsoft Copilot: no public API, manual check only.

## Constraints & conventions

- No build, test suite, or linter outside `website/` — `gtm.py verify` is the only "test".
- Agent: **Cline** (migrated from Claude Code 2026-07-19; tag `final-claude-code`). Rules in
  `.clinerules/`, skills in `.cline/skills/`, engine in `.cline/shared/`.
- `.env` and all company data are gitignored; `.cline/` is versioned (no runtime state written there).
