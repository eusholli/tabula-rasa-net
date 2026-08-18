# Progress — mkt-agents (template)

## What works

- All six skills (`company-spec`, `strategy`, `content-radar`, `geo-audit`, `brand-kit`,
  `website-builder`) with the shared `gtm.py` engine — migrated to `.cline/` and path references
  updated. The sixth, `strategy` (+ `.cline/shared/references/category-design.md`), was built in
  the ng-voice instance and ported back by cherry-pick on 2026-07-20; template-mode `.gitignore`
  now ignores `strategy.{md,pdf}`.
- `gtm.py` commands: `init`, `validate`, `discover`, `harvest`, `voices`, `verify`, `diff`,
  `wiki-scan`, `wiki-sweep`, `wiki-inbox`, `wiki-digest`.
- Cline rules: `.clinerules/01-project.md` (always-on) + `02-website.md` (conditional).
- Writing system (2026-08-09; extended 2026-08-13): eleven rules in
  `.cline/shared/references/writing-style.md` (Orwell base, em-dash ban, AI-pattern ban,
  vendored no-ai-slop, rule 10 name-the-actor, rule 11 CTA payoff) plus a
  first-principles foundation, a signs-of-human-writing keep-list and a two-pass edit
  audit; `first-principles.md` holds the thinking method; gated subset in `gtm.py` STYLE
  stays deliberately conservative (29 hard patterns). The 2026-08-13 audit of an external
  "nine AI tells" list added one rule-9 pattern (comparisons that never name the shared
  property) and sharpened two examples; the rest of the list was already covered,
  contradicted the evidence rules, or was rejected (ASD-STE100).
- Ninth skill **`wiki`** (2026-07-26): Obsidian research vault at `research/<slug>/wiki/`
  (Karpathy LLM-wiki pattern), schema at `.cline/shared/references/wiki-schema.md`, launchd
  installer for the 0700 `wiki-scan` job. Vault is lint-checked, not verify-gated; other skills
  read it index-first from their Phase 1. 2026-08-08: added first-class `questions/` pages and
  the Phase 6 weekly digest (deterministic `wiki-digest` collector over log.md + frontmatter;
  interactive synthesis filed under `digests/`; a scheduled headless digest was considered and
  rejected).
- Tenth skill **`content-writer`** (2026-08-09): writes one publication-ready, `verify`-gated content
  piece from a topic the user chooses, in brand voice against the spec's evidence, filed under
  `research/content/<date>/`. Composes with `content-radar`: radar sweeps and names the gap,
  content-writer writes the piece. No engine changes; reuses `verify --file`, the content cache
  and the wiki.
- Eleventh and twelfth skills (2026-08-14): **`website-review`** and **`content-review`** review
  the uncommitted changes to `website/` and to the spec/strategy/research content respectively in
  plain, non-developer language, get approval, and commit only the reviewed paths on request. Both
  read a new `gtm.py changes` subcommand, a bounded digest of uncommitted tracked changes with
  optional `--path` filters. They are the pre-commit greenlight for the writing and site skills.
- Thirteenth skill **`client-update`** (arrived via upstream merge 2026-08-17): writes the
  client-facing executive summary of assumption status in Axios Smart Brevity, a verify-gated
  `.md` record plus a paste-ready `.txt` rendered from it deterministically. Tracks state by
  embedding the full Assumption Ledger as a snapshot table in each report. Internal to the
  engine: never promoted on the managed company's public website.
- Day-1000 context-rot plan (arrived via upstream merge 2026-08-17): `verify` retention gate on
  the living spec (word budget, `last_reviewed` staleness, stale cited sources, overdue
  assumptions), spec Assumption Ledger with `[A#]` citations, windowed Review History with a
  Decision Log split out, `validate` writes a `spec-health.json` sidecar the control panel
  imports as `spec.*` KPIs, generated wiki index (`gtm.py wiki-index`), and the human-run rot
  canary process. `gtm.py migrate` is the idempotent, policy_version-stamped upgrader for
  pre-day-1000 specs. This instance migrated the same day (`13e3179`).
- Template/instance lifecycle: documented in root `README.md`, dress-rehearsed end-to-end in
  /tmp, and now executed for real: the ng-voice instance split off cleanly on 2026-07-20.

## Current status

- This working copy is the **Tabula Rasa company instance** since 2026-08-10 (see
  activeContext). Spec bootstrapped, `verify --links` green, first harvest cached. Strategy
  bootstrapped the same day: `strategy.md` (draft, verify green) + interview archive; awaiting
  user finalize. Spec, strategy and research content are committed (latest: `ed30a4b`, the
  2026-08-15 twelve-role roster update, via content-review); the `website/` roster changes are
  committed too (`f9331de`, via website-review, after the proof-ledger and brand-kit sync `bb32e27`).
- Merged `upstream/main` on 2026-08-17 (9 commits, `7cc3dbb`→`ffeaa2b`, merge `3055e8e`):
  day-1000 retention plan, `client-update` skill, `.agents/` + `AGENTS.md`, control-panel
  fixes. Conflict-free thanks to the new `.gitattributes` merge=ours hardening (`e44bfe8`).
  Spec migrated to the retention model the same day (`13e3179`): policy_version 2,
  `kpi-targets.json` scaffolded, Assumption Ledger A1-A15, empty Decision Log;
  `verify --links` green; control panel rebuilt and smoke-tested.
- The template's own clean clone continues at `/Users/eusholli/dev/tabula-rasa`; the ng-voice
  instance at `/Users/eusholli/dev/ng-voice`.

## Known issues / gotchas (from project rules — they've cost time before)

1. `verify`'s untagged-statistic check is **per physical line** — keep each number and its tag on
   the same line.
2. No search key? Never `harvest --urls` — hand-write `work/discover.json` instead.
3. Incumbents block scrapers (403/redirect/apex-vs-www) — source their dossiers from trade press
   and say so in the document.
4. The harvest digest can surface false signals — check the cache before repeating a number.
5. YAML frontmatter / bare `---` lines split `verify`'s per-section labelling — avoid bare `---`
   rules in section bodies.

## What's left to build

- Wiki Tier-2: headless LLM ingest at 0700 (key-gated agent script loading wiki-schema.md).
  Revisit after ~10 supervised ingests, once the schema has settled. Also on the wiki roadmap:
  skill write-back into `analyses/`, real search (qmd) past several hundred pages. (Scheduled
  digest generation was rejected 2026-08-08; not a roadmap item.)
- Roadmap items live in the skill docs themselves (e.g. geo-audit dashboarding, brand-kit JS-render
  ceiling, Git LFS for website media if the library grows).
