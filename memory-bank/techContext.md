# Tech Context — mkt-agents

## Engine & scripts

- **Python 3.12**, run via **`uv run`** with PEP 723 inline dependency metadata — no venv, no
  `pip install`, no `requirements.txt`.
- `gtm.py` deps: `httpx` + `trafilatura` (fetch/extract), `selectolax`, `pyyaml`, `pypdf`
  (wiki-scan PDF extraction), plus optional search/Reddit APIs.
- `gtm.py` has nineteen subcommands: `init`, `validate`, `spec`, `discover`, `harvest`, `voices`,
  `verify`, `migrate`, `diff`, `blocked`, `changes`, `site-audit`, `deep-research`, `wiki-scan`, `wiki-sweep`,
  `wiki-inbox`, `wiki-signals`, `wiki-index`, `wiki-find`. The wiki set: `wiki-scan` (hash +
  extract `research/<slug>/wiki/raw/` into the `wiki/work/` queue; `--notify` for the 0700
  launchd job), `wiki-sweep` (HN/Reddit/X/competitor candidates, lens-ranked, manual only),
  `wiki-inbox` (approved candidates → `raw/inbox/`), `wiki-signals` (deterministic chatter +
  vault aggregation; `--promote` publishes the signal report), `wiki-index` (regenerate
  `index.md` from frontmatter), `wiki-find` (lens-ranked search). `spec` and `wiki-find` exist
  so a skill can pull one section or page instead of a whole document.
- `gtm.py deep-research` (2026-08-31): dispatches one brief to Manus, then re-fetches every URL
  it returns and matches the quote against our own extraction. `--go` is required to spend;
  `--collect <task_id>` re-scores a payload already on disk with no API call, which is how the
  gate is tested for free. Carries `http_retry`, the file's first backoff helper (429 and 5xx,
  exponential with jitter).
- `brand-kit/extract_brand.py`: CSS/HTML parsing + Pillow pixel-sampling; no LLM calls.
- `geo-audit/run_audit.py`: provider API dispatch (Anthropic/OpenAI/Google/Perplexity), each
  independently optional by key; bounded digest to stdout, raw payloads stay in script files.
- `gtm.py changes` (2026-08-14): bounded digest of uncommitted tracked changes with optional
  `--path` filters; feeds the `content-review` and `website-review` skills.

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
- `X_API_BEARER_TOKEN` + `X_LIST_IDS` → wiki-sweep's X Lists channel (Developer API v2, Basic tier
  or up); either missing skips just that channel. Current contract: `post.fields`,
  `pagination_token`, no `start_time` (3-day window filtered client-side).
- `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GOOGLE_API_KEY` / `PERPLEXITY_API_KEY` → geo-audit
  engines; a missing key skips just that engine. Microsoft Copilot: no public API, manual check only.
- `MANUS_API_KEY` (paid, enterprise/team or paid plan) → the `deep-research` skill and nothing
  else. Its presence changes no behaviour on its own: no command fires on it, and
  `gtm.py deep-research` still needs `--go` to spend. Optional companions:
  `MANUS_AGENT_PROFILE` (`manus-1.6-lite` | `manus-1.6` | `manus-1.6-max`, the last at four
  to eight times the cost) and `MANUS_TIMEOUT` (poll seconds before handing back a task id
  for `--collect`). API v2 at `api.manus.ai`, header `x-manus-api-key`; `task.detail` nests
  its record under `task` and `listMessages` returns `{messages, has_more}` and takes
  `order=asc`, both measured live rather than read from the docs.

## Constraints & conventions

- No build, test suite, or linter outside `website/` — `gtm.py verify` is the only "test".
- Agent: **Cline** (migrated from Claude Code 2026-07-19; tag `final-claude-code`). Rules in
  `.clinerules/`, skills in `.cline/skills/`, engine in `.cline/shared/`.
- `.env` and all company data are gitignored; `.cline/` is versioned (no runtime state written there).
