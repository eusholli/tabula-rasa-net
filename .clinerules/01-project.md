# Project rules — mkt-agents

These rules guide Cline when working in this repository. Migrated from Claude Code (`CLAUDE.md` and
`.claude/`) — the pre-migration state is preserved at git tag `final-claude-code`.

## What this repo is

`mkt-agents` is not an application — it is a **host for thirteen Cline skills that share one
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
  query spine across runs; single-run shifts are sampling noise.
- **`brand-kit`** (`.cline/skills/brand-kit/`) extracts the company's visual identity (logo, color
  palette, typography) and tone-of-voice writing style from its live website, cross-referenced
  against §2 Core Purpose & Differentiation and §6 Positioning & Messaging, and writes a reusable
  `brand-kit.json`/`brand-kit.md` snapshot to `research/<slug>/brand-kit/` for downstream
  design/content/website work.
- **`website-builder`** (`.cline/skills/website-builder/`) generates or iterates on the company's
  actual marketing website — a Next.js 16.3 + Keystatic (git-native CMS, no database) app in
  `website/` — from `company_specification.md`'s positioning and `brand-kit.json`'s look and feel,
  with GEO/SEO built into every page, every claim's proof points recorded in
  `research/<slug>/website/proof-points.md` (verify-gated, never rendered), and a live local dev
  server for continuous iteration with the user. Supersedes the smaller "website updates" satellite this file once roadmapped as
  copy-change-proposals-only; this skill builds and runs the real site instead.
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
  `strategy.md`'s untracked `[Assumption]` lines land in a trim-before-sending appendix. Writes a
  verify-gated `research/<slug>/client-update/<date>.md` plus a paste-ready `<date>.txt` rendered
  deterministically by `render_email.py`, so the sent copy provably matches the gated record. Takes
  free-text instructions for a single run. It is the outward-facing sibling of `cmo`: that skill
  decides what to do next, this one reports what we know. **Internal to the engine — never promoted
  on a managed company's public website.**
- **`wiki`** (`.cline/skills/wiki/`) maintains the research knowledge base: an Obsidian vault
  at `research/<slug>/wiki/` implementing the Karpathy LLM-wiki pattern. The user curates
  sources into `raw/` (clips, PDFs, images); the skill ingests them into interlinked source,
  people, company, theme and concept pages — all ranked against an interest lens derived from
  the spec — and keeps `watchlist.md` (who to follow) and the theme pages (latest
  discussions) current. `gtm.py wiki-scan`/`wiki-sweep`/`wiki-inbox` do the bulk I/O; the
  vault is lint-checked, not `verify`-gated, and gated documents cite the original sources
  its source pages record, never the wiki page. Open questions live as first-class pages in
  `questions/`; a deterministic `wiki-digest` collector assembles the last N days of vault
  activity (log + frontmatter, never `raw/`) for the skill's interactive weekly digest
  phase, filed under `digests/`.

All thirteen are **manually invoked** — there is no cron automation, because review cadence is a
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
`.clinerules/04-control-panel.md` for their build/verification steps). Everywhere else, the only
executable is the shared `.cline/shared/scripts/gtm.py`, and the
only "test" that matters is `gtm.py verify`, which gates every document a skill produces.

## Commands

Everything runs through one CLI, shared across the skills. `uv` auto-installs deps from PEP 723
inline metadata — no venv, no `pip install`, no `requirements.txt`.

```bash
G=".cline/shared/scripts/gtm.py"

uv run $G validate                            # parse company_specification.md -> work/facts.json, list gaps
uv run $G discover --limit 20                 # rank competitor domains (needs a search key)
uv run $G harvest --pages 10 --competitors 8  # fetch + extract + cache; prints the digest
uv run $G voices                              # mine HN (no key) + Reddit for buyer language
uv run $G verify --links                      # THE GATE. exits 1 on failure. --links checks every URL
uv run $G diff                                # which cached pages changed since the last harvest
uv run $G changes --path website              # bounded digest of uncommitted changes (review skills)
uv run $G init                                 # scaffold company_specification.md (company-spec bootstrap only)
uv run $G wiki-scan                            # wiki: hash + extract raw/ into the ingest queue
uv run $G wiki-sweep                           # wiki: propose source candidates (manual; external traffic)
uv run $G wiki-inbox --pick 2 5                # wiki: materialize approved candidates into raw/inbox/
uv run $G wiki-digest                          # wiki: assemble the last 7 days of vault activity (deterministic; Phase 6 input)
```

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
`.agents/skills/`) arrive through that same merge. They sit under a `.gitignore` rule that ignores
`.agents/` and `.claude/` wholesale, and are force-added past it on purpose: a tracked file beats
the ignore rule. Never untrack them to tidy up — the clone would silently lose every skill.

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

- an **untagged statistic** — a number with no `[S#]`, `[Inferred]` or `[Assumption]` on the line
- a **dangling citation** — `[S#]` that resolves to no Source Ledger row
- an Execution Plan with **no kill criteria** (structural check; `company_specification.md` has no
  such heading, so this can't fire against it — it still applies to anything that does have one)
- an empty Risks section (same caveat as above)
- **slop vocabulary** ("leverage synergies", "best-in-class", "game-changing", …)
- **style violations**: an em dash or gated AI-tell vocabulary (delve, "look no further",
  "not just … but", "experts agree", "marks a pivotal moment", …) in prose lines. The full
  system is `.cline/shared/references/writing-style.md`; its rule 9 is vendored from
  petergyang/no-ai-slop under `.cline/shared/vendor/no-ai-slop/` (pinned; `update-check`
  watches for upstream drift)
- with `--links`, any **dead source URL**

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
research/content/<date>/     ← content-radar's findings digest + drafts
research/content/latest      ← symlink to the newest dated dir
research/<slug>/brand-kit/brand-kit.json        ← from `brand-kit`
research/<slug>/geo-audit/citation-report.json  ← from `geo-audit` (optional input below)
research/<slug>/website/proof-points.md         ← from `website-builder` (internal — recorded, never rendered)
research/<slug>/kpi-targets.json                ← shared targets: control-panel seed + `cmo` flags
research/<slug>/cmo/<date>.md                   ← from `cmo` (dated, verify-gated briefings)
research/<slug>/client-update/<date>.{md,txt}   ← from `client-update`: gated record + the
                                                  paste-ready client copy rendered from it
research/<slug>/wiki/                           ← from `wiki`: Obsidian research vault (raw/
                                                  sources + maintained pages; wiki/work/ ignored)
research/<slug>/strategy/interviews/console/    ← written by the control panel's chat, one file per
                                                  conversation; read by `strategy` Phase 0
        │
        ▼
website/                     ← website-builder: Next.js 16.3 + Keystatic, git-native content, no DB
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
   it.
4. **The harvest digest can surface false signals.** It once reported a competitor's "pricing" that
   was actually a customer's legacy maintenance cost quoted in a case study. Check the cache before
   repeating a number from the digest.
5. **A YAML-frontmatter document splits `verify`'s per-section labelling at the frontmatter
   boundary, and again at any bare `---` line in the body.** Harmless for the tagging check itself
   (a mislabelled section still gets scanned), but avoid bare `---` horizontal rules in section
   bodies — they fragment which `##` heading a problem gets attributed to in `verify`'s output,
   making failures harder to locate.

## Keys

All optional, all degrade gracefully (see `.env.example`). `EXA_API_KEY` / `BRAVE_API_KEY` /
`SERPER_API_KEY` (free-tier) enable `discover`; `REDDIT_CLIENT_ID`/`_SECRET` (free) raise the Reddit
rate limit. Hacker News never needs a key. `geo-audit`'s four LLM-provider keys —
`ANTHROPIC_API_KEY` / `OPENAI_API_KEY` / `GOOGLE_API_KEY` / `PERPLEXITY_API_KEY` — are paid, unlike
the free-tier keys above, but each is independently optional: a missing key skips just that engine
(a one-line stderr notice), never the whole audit. Microsoft Copilot has no public API for the
consumer product and is never automated — it stays a manual check. `PLAUSIBLE_API_KEY` (optional)
enables geo-audit's AI-referral pull; the Plausible site entry and goal must exist first.
