# Project rules — mkt-agents

These rules guide every agent working in this repository, whichever client it runs in. Cline reads
`.clinerules/` natively; Claude Code arrives through `CLAUDE.md`, and agents.md-convention tools
through `AGENTS.md`. Both entry points are pointers only, so this directory is the source of truth.
The pre-migration Claude Code state is preserved at git tag `final-claude-code`.

## What this repo is

`mkt-agents` is not an application — it is a **host for fourteen skills that share one
engine**, built permanently around a single focus company:

- **`company-spec`** (`.cline/skills/company-spec/`) maintains `company_specification.md` — a
  living strategic digital twin of the company, revisited and debated with the user session over
  session (weekly early on, quarterly once the category settles), never regenerated from scratch.
- **`strategy`** (`.cline/skills/strategy/`) turns the spec's evidence into `strategy.md` at the
  repo root — the committed market strategy (category decision, positioning, message house, website
  direction), built through an iterative interview that challenges the user against the spec's
  evidence. It is the guiding document `website-builder`, `content-radar`,
  `content-writer` and `geo-audit` execute
  against: the spec stays the evidence twin, `strategy.md` is the decision of record.
- **`content-radar`** (`.cline/skills/content-radar/`) reads that specification as the single
  source of company truth and sweeps earned media, press, community discussion and competitor/own
  activity to find content gaps and draft category-owning content.
- **`content-writer`** (`.cline/skills/content-writer/`) writes one publication-ready content piece
  from a topic the user chooses: it speaks from `strategy.md`'s message house, evidences every
  claim against the spec's Source Ledger, reads in the brand voice, and lands in
  `research/content/<date>/` verify-gated. `content-radar` answers "what should we publish"; this
  skill answers "here is the piece".
- **`content-review`** (`.cline/skills/content-review/`) explains the uncommitted changes to the
  company intelligence and research content — `company_specification.md`, `strategy.md`, and
  `research/<slug>/**` — in plain language a non-developer can understand, gets approval, and
  commits them only on request. It groups the pending edits by area (spec, strategy,
  research/knowledge base, content pieces), reads `gtm.py changes` as a bounded digest, flags verify
  status and proof gaps, and runs an approve-or-change loop before offering to commit. It is the
  pre-commit gate for the writing skills (`company-spec`, `strategy`, `content-radar`,
  `content-writer`, `wiki`, `brand-kit`, `geo-audit`).
- **`geo-audit`** (`.cline/skills/geo-audit/`) automates §4's manual "ten-minute monthly check":
  it generates a matrix of buyer queries from the spec's ICP personas, funnel stages and target
  regions, runs them directly against native web-search-enabled provider APIs (Anthropic, OpenAI,
  Google Gemini, Perplexity Sonar — each independently optional by API key; Microsoft Copilot has no
  public API and stays a manual check), checks whether the company's own domain gets cited, and logs
  results to a dashboard-ready `research/<slug>/geo-audit/citation-report.json`. Each row also
  scores brand/competitor mentions in the answer text (framing excerpts included; full payloads
  stay in a gitignored `raw/` sidecar). Optional layers: multi-turn belief probes
  (`belief-report.json`) that show which vendor a model routes a constrained buyer to, a key-gated
  Plausible AI-referral pull (`ai-referral-report.json`; lower bound only, no crawler
  visibility), and a `--summarize` trend reader. Trend claims come only from the frozen verbatim
  query spine across runs; single-run shifts are sampling noise. An occasional **calibration**
  mode measures how far the provider APIs sit from what a person is shown in the chat UIs:
  `--calibrate-sheet` writes a paste-in capture sheet over the same frozen spine, a human asks
  the four UIs by hand (that is where the terms-of-service and account risk live), and
  `--calibrate-score <date>` scores the filled sheet against the newest API rows with the same
  functions the sweep uses. It lands in `research/<slug>/geo-audit/calibration/<date>/`, never
  enters the trend spine, and never writes into `citation-report.json`.
- **`brand-kit`** (`.cline/skills/brand-kit/`) owns the two documents a website gets built from:
  `research/<slug>/brand-kit/brand-kit.md` (positioning and messaging, voice, colour, type, visual
  direction, component styles, logo directions) and `site-design.md` (sitemap, per-page section
  lists, wireframes, fold discipline, exact copy, motion budget, build notes). Three modes.
  `extract` scrapes the live site for logo, palette, typography, voice and, with `--structure`, the
  full route and heading outline, as evidence rather than decision. `init` runs a deliberately
  adversarial interview against `company_specification.md` and `strategy.md` and writes both
  documents; the user has the final say and every argued decision lands in a decision log. `import`
  does the same starting from what exists, taking either a git URL (the repo becomes `website/`,
  behind a clean-tree hard stop and an explicit delete confirmation) or a website URL (read-only,
  specs only). Colour work is not eyeballed: `contrast.py` computes every WCAG ratio, and the
  interview argues from its output. `init` and `import` are long interviews that need Opus at high
  effort, and the skill says so before starting. `brand-kit.json` survives as a projection of the
  finished spec for machine readers.
- **`website-builder`** (`.cline/skills/website-builder/`) builds and iterates on the company's
  actual marketing website in `website/`: Next.js App Router, Tailwind 4 CSS-first, shadcn/ui, built
  the way Vercel v0 builds (`references/v0-method.md` records how, with sources). On a new site it
  follows the two specifications and refuses to build without them. On an existing site **the site
  wins**: `gtm.py site-audit` reads the drift mechanically and sorts it into material, editorial and
  cosmetic, so a typo fixed directly in a page costs nothing and a genuine rewrite gets argued;
  reconciliation updates the specs to match what shipped, then a change interview drives the run and
  approved changes are written back into the specs with a version bump. Content is git-native and
  plain TSX by default; Keystatic is an opt-in CMS layer added once a non-developer needs to edit
  copy. GEO/SEO ships on every page with or without a CMS, and every claim's proof points are
  recorded in `research/<slug>/website/proof-points.md` (verify-gated, never rendered). Supersedes
  the smaller "website updates" satellite this file once roadmapped as copy-change-proposals-only;
  this skill builds and runs the real site instead.
- **`website-review`** (`.cline/skills/website-review/`) explains the uncommitted changes under
  `website/` in plain language a non-developer can understand, gets approval, and commits them only
  on request. It groups the site's pending edits (new or changed pages, layout and styling, site
  copy and content) into visitor-visible themes, explains what a visitor would now see and why,
  flags anything to double-check, then runs an approve-or-change loop before offering to commit.
  It is the sister to `website-builder`: build and iterate there, review and greenlight here.
- **`update-check`** (`.cline/skills/update-check/`) checks every external dependency for
  upstream drift against `.cline/shared/dependencies.json` — the vendored no-ai-slop writing
  rules (pinned GitHub commit under `.cline/shared/vendor/`), npm packages, Python PEP 723
  floors, the template upstream remote — and reports a digest with proposals, never
  auto-upgrading.
- **`cmo`** (`.cline/skills/cmo/`) advises the CMO on what to do next from the current status
  across all skills: GEO metrics vs targets, spec/strategy freshness, content and brand
  artifacts, competitor cache changes, and the committed strategy. It reads repo artifacts
  only (never the control-panel database), mirrors the dashboard's flags from the shared
  `research/<slug>/kpi-targets.json`, debates priorities with the user, and writes a dated,
  verify-gated briefing to `research/<slug>/cmo/`. Each briefing opens with a state-of-belief
  read assembled from the spec's Assumption Ledger, both decision logs and the newest research
  verdicts: what we believe is true, what is still open grouped by what would close it, and the
  standing concerns, which no file in the repo keeps and which this skill therefore derives every
  run. Its sharpest check is for a ledger row that is fresh by date and wrong by evidence, where
  newer research reached a verdict and applying it was deferred to a `company-spec` session that
  has not run.
- **`client-update`** (`.cline/skills/client-update/`) writes the client-facing executive summary
  of where the engagement's assumptions stand and what changed since the last one, in Axios Smart
  Brevity form. The spec's `## Assumption Ledger` is the spine (new, renewed, status-changed,
  overdue per ID against the previous report's embedded snapshot table); `## Decision Log` rows
  dated since then supply what actually got settled; visitor-visible `website/` commits and
  `proof-points.md` supply what shipped and which claims still have no artifact behind them; and
  `strategy.md`'s untracked `[Assumption]` lines land in a trim-before-sending appendix. Each row
  is also checked against the wiki signal report's verdicts: a belief the market has already
  contradicted, where applying the verdict was deferred to a `company-spec` session that has not
  run, is reported as **contested** rather than renewed, so the stale side never goes outward to
  the one reader who cannot check it. Writes a
  verify-gated `research/<slug>/client-update/<date>.md` plus a paste-ready `<date>.txt` rendered
  deterministically by `render_email.py`, so the sent copy provably matches the gated record. Takes
  free-text instructions for a single run. It is the outward-facing sibling of `cmo`: that skill
  decides what to do next, this one reports what we know. **Internal to the engine — never promoted
  on a managed company's public website.**
- **`wiki`** (`.cline/skills/wiki/`) maintains the research knowledge base: an Obsidian vault
  at `research/<slug>/wiki/` implementing the Karpathy LLM-wiki pattern. The user curates
  sources into `raw/` (clips, PDFs, images); the skill ingests them into interlinked source,
  people, company, theme and concept pages — all ranked against an interest lens derived from
  the spec, whose staleness `wiki-sweep` and `wiki-signals` both compute and print (the lens
  decides what gets proposed, ranked and auto-filed, so a lens derived from a superseded spec
  degrades all three silently; a `pinned` block in `lens.json` is the part no refresh may drop)
  — and keeps `watchlist.md` (who to follow) and the theme pages (latest
  discussions) current. `gtm.py wiki-scan`/`wiki-sweep`/`wiki-inbox` do the bulk I/O; the
  sweep also pulls the user's curated X Lists through the X Developer API (posts from the
  last 3 days plus the articles they link), gated on `X_API_BEARER_TOKEN`/`X_LIST_IDS`,
  either missing meaning that channel alone is skipped with a notice. The
  vault is lint-checked, not `verify`-gated, and gated documents cite the original sources
  its source pages record, never the wiki page. Open questions live as first-class pages in
  `questions/`. Everything a sweep sees but does not propose is kept as **chatter** in
  `work/chatter/*.jsonl` rather than counted and thrown away: several hundred short posts a
  run, which a deterministic `wiki-signals` collector aggregates (ranked on distinct
  authors, never post volume) alongside the vault's own activity and the previous report's
  signal table. That bundle feeds the skill's one output, the **signal report** at
  `research/<slug>/wiki/signal-report.md`: what the market is saying, whether that is a
  change of direction from last time, and what it implies for `strategy.md` and the spec.
  It is the one page in the vault that is `verify`-gated, carrying its own Source Ledger so
  a claim lifts into a gated document without being re-sourced, and it is what `cmo`,
  `strategy` and `company-spec` read. An **expert mode** (`/wiki expert`) runs the whole
  loop unattended in-session: sweep, mechanical auto-accept, batch ingest, lint, report,
  with the judgment calls it made listed in the report's `## Check these` section. It
  writes nothing outside the vault, never touches `strategy.md` or the spec, and never
  commits.
- **`deep-research`** (`.cline/skills/deep-research/`) commissions one research brief from an
  external deep-research agent — Manus today, key-gated on `MANUS_API_KEY` — and then verifies
  everything it returns. The agent proposes claims, each carrying a URL and a verbatim quote;
  `gtm.py deep-research` drops the Tier D mills before spending a fetch, fetches every remaining
  URL through the same `fetch_one` path as `harvest`, and checks each quote against the text we
  extracted ourselves. A finding whose page fetches and whose quote is really there is evidence,
  and it cites the underlying publisher; everything else is a lead and may not be cited. **No
  prose the agent writes is copied into a document, and the agent is never a Source Ledger row.**
  Two gates sit in front of the money, because a run costs hundreds of credits and 15-90 minutes:
  no key means the command prints the cheaper fallback and exits 0, and without `--go` it prints
  the assembled prompt with a credit estimate and spends nothing. Nothing else in the engine
  dispatches it — no skill calls it, and it never fires on key presence. `--expect N` catches the
  agent's signature failure, a short return with an empty `not_found`, which otherwise reads
  exactly like a complete answer. Output lands verify-checkable in
  `research/<slug>/deep-research/<date>/findings.{json,md}` with the raw payload in a gitignored
  `raw/` sidecar, and `--to-wiki` can hand corroborated findings to the wiki candidate queue,
  where `wiki-inbox --pick` still refetches each one. The evidence behind all of this, and the
  list of things it is deliberately not used for, is
  `.cline/shared/references/deep-research.md`.

All fourteen are **manually invoked** — there is no cron automation, because review cadence is a
judgment call that shifts as the company and category mature, and a scripted run can't hold the
"we debate, we update" conversation `company-spec` depends on. Two scheduled jobs exist, and
neither is a skill run:

- `wiki`'s `install-wiki-scan.sh` sets a per-instance launchd job firing
  `gtm.py wiki-scan --notify` at 07:00 local. That command is deterministic preprocessing (hash
  + extract into the ingest queue; zero API calls, zero page writes) — the wiki synthesis itself
  still happens interactively in a `wiki` session.
- the console's transcript collector (`control-panel/agent/collect-chats.ts`) runs hourly on the
  host serving `/chat`. It collapses the per-conversation git refs the console writes into one
  commit and pushes it to a `new-chat` branch only it writes. It qualifies on the same grounds:
  deterministic, zero API calls, zero model calls, no judgment. The reading of those transcripts
  happens interactively, in `strategy` Phase 0. See `.clinerules/04-control-panel.md`.

There is no build, no test suite and no linter — except inside `website/` and `control-panel/`,
the two Next.js/TypeScript codebases this repo hosts (see `website-builder`'s `SKILL.md` and
`.clinerules/04-control-panel.md` for their build/verification steps). Everywhere else the shared
`.cline/shared/scripts/gtm.py` does nearly all the work, and four skills ship a script of their own
beside it: `geo-audit/run_audit.py`, `brand-kit/extract_brand.py`, `brand-kit/contrast.py` and
`client-update/render_email.py`. The only "test" that matters is `gtm.py verify`, which gates every
document a skill produces.

## Commands

Everything runs through one CLI, shared across the skills. `uv` auto-installs deps from PEP 723
inline metadata — no venv, no `pip install`, no `requirements.txt`.

```bash
G=".cline/shared/scripts/gtm.py"

uv run $G validate                            # parse company_specification.md -> work/facts.json, list gaps
uv run $G spec --sections 4 7                 # print exact spec sections instead of reading the whole file
uv run $G discover --limit 20                 # rank competitor domains (needs a search key)
uv run $G harvest --pages 10 --competitors 8  # fetch + extract + cache; prints the digest
uv run $G voices                              # mine HN (no key) + Reddit for buyer language
uv run $G verify --links                      # THE GATE. exits 1 on failure. --links checks every URL
uv run $G migrate                             # idempotent housekeeping for a pre-day-1000 spec (dry-run; --apply writes)
uv run $G diff                                # which cached pages changed since the last harvest
uv run $G blocked                             # URLs no fetch could complete, grouped by host
uv run $G changes --path website              # bounded digest of uncommitted changes (review skills)
uv run $G site-audit --site website           # website-builder: what moved, as material/editorial/cosmetic
uv run $G site-audit --site website --write   # record the baseline once the specs match the site
uv run $G deep-research "<brief>" --expect 6  # deep-research: PLAN ONLY. prints the prompt, spends nothing
uv run $G deep-research "<brief>" --go        # deep-research: dispatch, poll, corroborate every URL it returns
uv run $G init                                 # scaffold company_specification.md (company-spec bootstrap only)
uv run $G wiki-scan                            # wiki: hash + extract raw/ into the ingest queue
uv run $G wiki-sweep                           # wiki: propose source candidates (manual; external traffic)
uv run $G wiki-inbox --pick 2 5                # wiki: materialize approved candidates into raw/inbox/
uv run $G wiki-signals                         # wiki: aggregate 7 days of chatter + vault activity (deterministic; Phase 6 input)
uv run $G wiki-signals --promote               # wiki: publish the newest signals/<date>.md as signal-report.md
uv run $G wiki-index                           # wiki: regenerate index.md from page frontmatter (--check exits 1 if stale)
uv run $G wiki-find "verification gate"        # wiki: lens-ranked search across every page
```

That is all nineteen subcommands. `spec` and `wiki-find` exist so a skill can pull the one section
or page it needs instead of reading a whole document into context, which is invariant 1 applied to
the repo's own files rather than to the web.

`verify` defaults to checking `company_specification.md`; `verify --file <path>` checks a specific
document instead — e.g. a `content-radar` draft or `content-writer` piece under
`research/content/<date>/`.

## Setting up a new company clone

This repo is the generic template — cloned once per managed company. Its own `.gitignore` keeps
`company_specification.{md,pdf}` and `research/` out of *this* repo's history entirely, so the
template stays clean and generic forever.

1. `git clone <this-repo-url> <company-slug> && cd <company-slug>`
2. `git remote rename origin upstream` — this repo is now the upstream source of engine
   improvements, not the company's own origin.
3. `git remote add origin <new-per-company-remote>` (if/when a dedicated remote exists for this
   company).
4. `cp .gitignore.company .gitignore` (cp, NOT mv — the file stays tracked, so upstream
   ignore-rule improvements keep merging into it) — switches this clone from "template mode"
   (ignore all company data) to "instance mode": tracks `company_specification.{md,pdf}` and
   dated `research/` output, while still ignoring `gtm.py`'s regenerable `research/.cache/` and
   `research/*/work/` intermediates.
5. `uv run .cline/shared/scripts/gtm.py init`, fill in the spec, then
   `git add .gitignore company_specification.md && git commit`.

To pull later engine improvements into an existing company clone: `git fetch upstream && git merge
upstream/main`. Upstream's history never touches `company_specification.md`/`research/`, so this
merges cleanly; the two places it can conflict are `.gitignore` (if upstream ever changes the
universal-junk lines — resolve by keeping the instance-mode ignore list with any new universal
lines merged in) and `memory-bank/` (both sides update it — keep the instance's version, port any
template notes by hand).

The entry points (`CLAUDE.md`, `AGENTS.md`) and both symlink registries (`.claude/skills/`,
`.agents/skills/`) arrive through that same merge, because all four are tracked in the template.
`CLAUDE.md` and `AGENTS.md` are ignored by nothing. The registries sit under a template
`.gitignore` rule that ignores `.agents/` and `.claude/` wholesale, and are force-added past it on
purpose: a tracked file beats the ignore rule. Never untrack any of them to tidy up, and never add
an ignore rule that would catch them — a clone would silently lose every skill, or land with no
entry point for two of its three clients.

### Keeping the entry points in step

`CLAUDE.md` and `AGENTS.md` are pointers. They hold no rules, and no rule is ever added to them:
a rule that lands in one entry point is a rule the clients reading the other one never see. What
they do hold is a map of where everything lives, and **a stale map is the same failure as a
missing rule** — an agent that cannot find `.cline/shared/references/` does not load it.

So any change to the *shape* of the instructions or the skills updates both entry points in the
same commit:

| When you | Update in both entry points |
|---|---|
| add, remove or rename a file in `.clinerules/` | the imported/listed five, in both files |
| add or remove a skill | nothing, if `.cline/skills/<name>/` and both symlinks follow the existing pattern; the map points at the directory, not at each skill |
| move or rename anything the map names | the affected row |
| add a top-level directory or document an agent needs | a new row |

Two standing checks on that map: every path it names must exist, and the two files must stay
identical apart from their loading paragraph (Claude Code expands `@` imports; the agents.md
convention does not, so `AGENTS.md` tells the reader to open all five itself) and the order of the
two registry rows. Both are one command each:

```bash
# every path the map names resolves
grep -o '^| `[^`]*`' CLAUDE.md | tr -d '|` ' | sed 's|[*<].*||' \
  | while read -r p; do [ -e "$p" ] || echo "MISSING: $p"; done
# both maps cover the same paths
diff <(grep -o '^| `[^`]*`' CLAUDE.md | sort) <(grep -o '^| `[^`]*`' AGENTS.md | sort)
```

Both files are tracked in the template and are engine files, not instance files: an improvement to
either is a candidate to send back upstream by the cherry-pick route below, and a commit that
changes a rule or a skill without updating them is an incomplete commit.

To send a generic improvement made in a clone back to the template: cherry-pick or format-patch
the specific commits — NEVER merge or push an instance branch into the template (its history
contains company data). The full user-facing lifecycle (setup, both improvement flows, conflict
resolution, guardrails) is documented in `README.md`.

## Architecture — the two invariants

Both exist for a reason. Undoing either quietly destroys the point of the tool.

### 1. Bulk I/O lives in `gtm.py`, never in the model's context

Fetching dozens of competitor pages with a web fetch tool costs 200K+ tokens *and* runs a
summarisation model pass per page. `gtm.py` fetches with `httpx` + `trafilatura`, content-hashes,
and caches to `research/.cache/pages/<hash>.json` at **zero model-token cost**, then prints a
bounded digest. This cache is shared across all skills and across every future run — it is keyed by
content hash, not by which skill triggered the fetch.

**Read the digest. Do not re-fetch what is already cached** — `grep` the cache when a section needs
a specific detail. Measured on the first harvest run: 76 pages, ~61.7K raw tokens on disk, ~2.6K
into context (23.7x). Content-hashing is what makes a refresh nearly free: `diff` names the pages
that actually changed, and only those need re-analysis.

Reach for web search/fetch tools (`fetch_web_content`, browser) only for what the scripts genuinely
cannot reach — corroborating an acquisition, a paywalled analyst note, a trade-press account of a
customer win, or (for `content-radar` specifically) video/audio content, since harvest has no
transcript ingestion.

### 2. `verify` is a hard gate, not a lint

It exits non-zero and must not be routed around. Prompting a model to "be rigorous" does not produce
rigour; a failing check does. It fails the build on:

- an **untagged statistic** — a number with no `[S#]`, `[A#]`, `[Inferred]` or `[Assumption]` on
  the line
- a **dangling citation** — `[S#]` that resolves to no Source Ledger row, or `[A#]` that resolves
  to no Assumption Ledger row
- an Execution Plan with **no kill criteria** (structural check; `company_specification.md` has no
  such heading, so this can't fire against it — it still applies to anything that does have one)
- a Risks section left at its `_(not generated)_` scaffold placeholder. Note the narrow shape: the
  check catches a section nobody filled in, not a section filled in thinly
- **slop vocabulary**, in two tiers. Nine unambiguous marketing phrases fail the build
  ("leverage synergies", "best-in-class", "game-changing", "paradigm shift", "seamlessly
  integrate", "world-class", "revolutionize", "cutting-edge", "in today's fast-paced"). Three more
  warn rather than fail — unlock, harness, elevate — because each has a real technical sense in a
  software document (a feature flag unlocks, a test harness is a harness, a severity or a z-index
  is elevated), and a check that cries wolf is a check writers learn to skip
- **style violations**: an em dash or gated AI-tell vocabulary (delve, "look no further",
  "not just … but", "experts agree", "marks a pivotal moment", …) in prose lines. The full
  system is `.cline/shared/references/writing-style.md`; its rule 9 is vendored from
  petergyang/no-ai-slop under `.cline/shared/vendor/no-ai-slop/` (pinned; `update-check`
  watches for upstream drift)
- with `--links`, a **dead source URL** — meaning an HTTP status of 400 or above, after retrying a
  refused `HEAD` as a `GET`. A connection error or timeout warns instead of failing, since the
  network is not the document's fault

Both slop tiers and the style gate read **prose only**. Table rows, blockquotes, fenced code, any
line containing a URL, a leading list marker, double-quoted spans and `*emphasized*` spans are all
stripped before matching, because quoting or naming a banned phrase is not using it: a brand kit
has to be able to write down the words it bans.

Four further gates fire **only against `company_specification.md` itself**, the living document
they exist to protect (a one-off draft under `research/content/` has no Review History and no
budget to enforce): the spec is over its 6,000-word retention budget; `last_reviewed` is more than
120 days old; a live assumption has gone more than 180 days without renewal; or a still-cited
source was retrieved more than 365 days ago. All four are downgraded from failures to warnings
while a `retention_grace_until` date in the frontmatter is in the future, which is what
`gtm.py migrate` sets so a pre-day-1000 spec can be brought up to the conventions in stages
rather than in one blocking session.

## The data flow, and the coupling that will bite you

```
company_specification.md     ← the living digital twin — permanent, root-level, hand-debated
        │  slug: <slug> ────────────────────────► routes every command's output
        ▼
strategy.md                  ← strategy skill: committed category/positioning/messaging/website
        │                      direction — the decision of record for the execution skills below
        ▼
research/<slug>/work/        ← intermediates (gitignored)
        facts.json           ← from `validate`
        discover.json        ← from `discover`
        harvest-index.json   ← content hashes; `diff` reads this
        blocked.jsonl        ← every fetch that could not complete; `blocked` reads this
        spec-health.json     ← from `verify`: word count vs budget, review and assumption
                               staleness. Read by client-update and by the control panel
research/content/<date>/     ← content-radar's findings digest + drafts
research/content/latest      ← symlink to the newest dated dir
research/<slug>/brand-kit/brand-kit.md          ← from `brand-kit`: the brand specification
research/<slug>/brand-kit/site-design.md        ← from `brand-kit`: the site specification
research/<slug>/brand-kit/brand-kit.json        ← projection of brand-kit.md for machine readers
research/<slug>/website/site-manifest.json      ← `gtm.py site-audit` baseline: "the specs describe this site"
research/<slug>/geo-audit/citation-report.json  ← from `geo-audit` (optional input below)
research/<slug>/geo-audit/calibration/<date>/   ← from `geo-audit --calibrate-*`: the manual
                                                  capture sheet and its scoring. Occasional,
                                                  outside the trend spine, never merged back
research/<slug>/website/proof-points.md         ← from `website-builder` (internal — recorded, never rendered)
research/<slug>/deep-research/<date>/findings.{json,md}  ← from `deep-research`: an external agent's
                                                  claims, each one re-fetched and quote-checked
                                                  by us. Manual, key-gated, never auto-dispatched
research/<slug>/kpi-targets.json                ← shared targets: control-panel seed + `cmo` flags
research/<slug>/cmo/<date>.md                   ← from `cmo` (dated, verify-gated briefings)
research/<slug>/client-update/<date>.{md,txt}   ← from `client-update`: gated record + the
                                                  paste-ready client copy rendered from it
research/<slug>/wiki/signal-report.md           ← from `wiki`: THE output. what the market is
                                                  saying and whether it changed direction;
                                                  verify-gated; read by cmo/strategy/company-spec
research/<slug>/wiki/                           ← from `wiki`: Obsidian research vault (raw/
                                                  sources + maintained pages; wiki/work/ ignored)
research/<slug>/strategy/interviews/console/    ← written by the control panel's chat, one file per
                                                  conversation; read by `strategy` Phase 0
        │
        ▼
website/                     ← website-builder: Next.js App Router + Tailwind 4 + shadcn/ui,
                               git-native content, no DB (Keystatic optional)
control-panel/               ← status dashboard over the artifacts (Next.js, rebuildable SQLite
                               projection) plus one read-only strategy chat, whose agent process is
                               the only thing here that calls a model. See 04-control-panel.md
```

There is no `work/sections/*.md` + assemble step and no dated `gtm-strategy.md`/
`competitive-snapshot.md`/`battlecards.md` output — that pattern belonged to the retired one-shot
report pipeline. `company-spec` edits `company_specification.md` **in place**; `strategy` edits
`strategy.md` **in place** the same way, every section debated with the user first; `content-radar`
writes dated findings/drafts and `content-writer` writes finished, verify-gated pieces to
`research/content/<date>/`, all citing back into the spec's ledger.

**The coupling:** every document's citations resolve against a Source Ledger.
`company_specification.md` carries its own embedded `## Source Ledger` table — `verify` reads it
directly from the file being checked. A `content-radar` draft, a `content-writer` piece, or `strategy.md` normally has no
embedded ledger of its own, so its citations fall back to resolving against
`company_specification.md`'s ledger. Either
way: **when you discover a new source mid-session, append it to the relevant Source Ledger before
citing it anywhere else** — an `[S#]` with no ledger row is a dangling citation and `verify` fails
the whole document.

## Writing sections — the four things that get skipped

Each skill's `SKILL.md` is the phase-by-phase orchestrator; `.cline/shared/references/*.md` are
loaded on demand (`evidence-rules.md` and `writing-style.md` apply to everything). The rest is detail, but these four are
what separate the work from expensive slop, and an eager writer will skip all of them:

- **Concede.** Name where each competitor is genuinely better. A battlecard or comparison page that
  wins on every axis gets the rep — or the reader — laughed out of the room.
- **Proof gaps.** For every claim the company makes, what artifact backs it? The ones with nothing
  behind them are usually the most valuable finding in the document.
- **Anti-ICP.** Who to *refuse*, and what to say when they arrive inbound.
- **Kill criteria.** Every experiment states the result that would make you stop.

## Evidence rules (non-negotiable)

Three tags: `[S#]` sourced · `[Inferred]` reasoned from sourced facts · `[Assumption]` unvalidated,
with a stated way to validate it cheaply.

Source tiers: **A** primary/vendor · **B** reputable trade press · **C** aggregators (Tracxn,
getlatka, PitchBook — *estimates*, never fact) · **D** SEO market-research mills (wiseguyreports,
marketresearchfuture, giiresearch, "Top 10 X in 2026" listicles) — **never cite these; they
fabricate "recent developments" and market sizes.** If a fact appears only in Tier D, it is not a
fact.

Grade customer evidence: customer-confirmed > independent trade press > vendor first-party > a logo
on a wall. No top-down TAM — build bottom-up with every input labelled and the arithmetic visible.

**An external research agent proposes; `gtm.py` verifies.** The `deep-research` skill sends a brief
to a hosted research agent, which returns claims each carrying a URL and a verbatim quote. The
script then fetches every URL itself, through the same path every other command uses, and checks
the quote against the text we extracted. Only a finding whose page fetched and whose quote matched
can become a Source Ledger row, and that row cites the publisher, never the agent. Everything else
is a lead rather than evidence, and no prose the agent writes is copied into a document. The reason
is measured rather than assumed: it is accurate about the world and unreliable about its own work,
so it is used for judgment and never for transport. The evidence is in
`.cline/shared/references/deep-research.md`.

**When a channel turns up nothing, report the emptiness as a finding.** If `voices` says the
community signal is empty, say so, tag buyer-language claims `[Assumption]`, and route the effort to
customer interviews. Never synthesise sentiment from adjacent noise.

## Gotchas that have already cost time

1. **`verify`'s untagged-statistic check is per _physical line_, not per sentence.** A wrapped
   paragraph whose number lands on one line and whose `[S#]` lands on the next **fails**. Keep each
   number and its tag on the same line. Lines starting with `|`, `>`, `#` or ``` ``` ``` are skipped.
2. **No search API key? Do not use `harvest --urls`** — it lumps every page under a single
   `(explicit)` entity and you lose the per-competitor digest. Instead run the queries `discover`
   prints via a web search tool, then hand-write `research/<slug>/work/discover.json`:
   `{"candidates":[{"domain":"…","brand":"…","n":1,"queries":[],"titles":[]}]}`. `harvest
   --competitors N` reads it and keeps entities separate.
3. **The incumbents block scrapers.** Some vendors return HTTP 403, others 301-redirect, and apex
   domains may not resolve where `www.` does. Expect zero first-party harvest from the giants,
   source their dossiers from trade press, and **say so in the document** rather than papering over
   it. Every such fetch is now recorded rather than absorbed silently: `fetch_one` appends it to
   `research/<slug>/work/blocked.jsonl` and `uv run $G blocked` prints the queue grouped by host.
   `.cline/shared/references/blocked-surfaces.md` holds the per-surface detail and the reasons the
   browser-automation route was tried and abandoned.
4. **The harvest digest can surface false signals.** It once reported a competitor's "pricing" that
   was actually a customer's legacy maintenance cost quoted in a case study. Check the cache before
   repeating a number from the digest.
5. **A YAML-frontmatter document splits `verify`'s per-section labelling at the frontmatter
   boundary, and again at any bare `---` line in the body.** Harmless for the tagging check itself
   (a mislabelled section still gets scanned), but avoid bare `---` horizontal rules in section
   bodies — they fragment which `##` heading a problem gets attributed to in `verify`'s output,
   making failures harder to locate.

## Keys

Every key lives in the repo-root `.env`, and both Python entry points load it themselves:
`gtm.py` in `main()`, `run_audit.py` in `main()`, each with `override=False` so a variable
exported in the shell beats the file. Nothing needs sourcing before `uv run`, and the 07:00
launchd job inherits the same keys without a secret being written into its plist. A script
that grows a new `os.environ` read needs no further wiring; a *new* script does, and copies
the five-line loader rather than importing one (these are standalone PEP 723 files).

All optional, all degrade gracefully (see `.env.example`). `EXA_API_KEY` / `BRAVE_API_KEY` /
`SERPER_API_KEY` (free-tier) enable `discover`; `X_API_BEARER_TOKEN` + `X_LIST_IDS` (X Developer
API, Basic tier or up) enable the wiki sweep's X Lists channel — either missing means that channel
alone is skipped with a one-line notice. Hacker News never needs a key.

`REDDIT_CLIENT_ID`/`_SECRET` (free) are worth setting up before the first sweep. They read as a
rate-limit nicety, and the consequence of skipping them is larger than that. Unauthenticated,
`voices` falls back to Reddit's public JSON endpoint and stops the whole channel on the first
429; `wiki-sweep` falls back further, to regex-parsing the `old.reddit.com` HTML search page,
because Reddit now 403s the logged-out JSON endpoints outright. Both fallbacks can return nothing
for a whole run. That makes an empty Reddit result ambiguous in a way an empty HN result is not:
it may be a real absence of buyer discussion, or it may be the fallback being blocked, and those
two readings lead to opposite conclusions about where buyers talk. Set the credentials, or treat
an empty Reddit sweep as unknown rather than as evidence.

`geo-audit`'s four LLM-provider keys — `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GOOGLE_API_KEY` /
`PERPLEXITY_API_KEY` — are paid, unlike the free-tier keys above, but each is independently
optional: a missing key skips just that engine (a one-line stderr notice), never the whole audit.
Microsoft Copilot has no public API for the consumer product and is never automated — it stays a
manual check. `PLAUSIBLE_API_KEY` (optional) enables geo-audit's AI-referral pull; the Plausible
site entry and goal must exist first.

`MANUS_API_KEY` (paid) enables the `deep-research` skill and nothing else. It is the one key here
whose presence changes no behaviour on its own: no command fires on it, no skill dispatches on it,
and `gtm.py deep-research` still spends nothing without `--go`. A run costs hundreds of credits and
fifteen to ninety minutes, which is why both gates exist. Missing, the command names the cheaper
fallback and exits 0. Two commented companions travel with it: `MANUS_AGENT_PROFILE` picks the
agent profile (`manus-1.6-max` costs four to eight times the default) and `MANUS_TIMEOUT` sets how
long the poll waits before handing back a task id to collect later.

Two more non-secret environment variables change behaviour and belong in the same `.env`.
`GEO_AUDIT_TARGET_DOMAIN` is the domain `geo-audit` scores citations against; set it wrong and
every run silently measures the wrong company, with no error, so it is checked before a baseline
is trusted. `CONTROL_DB_PATH` relocates the control panel's rebuildable SQLite projection.
