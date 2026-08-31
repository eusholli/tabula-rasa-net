# Progress — mkt-agents (template)

## What works

- **`deep-research`** (2026-08-31): `gtm.py deep-research` with its skill, reference document and
  wiki hand-off. Every branch of the corroboration gate was exercised before it landed: a matching
  quote (including smart-quote normalisation), a real page whose quote is absent, a dead host, a
  Tier D domain rejected before any fetch, and the short-return warning that fires when findings
  fall short of `--expect` with an empty `not_found`. `--collect` re-scores a payload already on
  disk, so all of that costs nothing.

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
- Thirteenth skill **`client-update`** (2026-08-16): writes the client-facing executive summary of
  assumption status and what changed since the last report, in Axios Smart Brevity, plus a
  paste-ready `.txt` rendered deterministically from the gated `.md` by `render_email.py`. It
  carries the repo's only writing-rule carve-out (bolded Smart Brevity signposts, recorded in
  `.clinerules/03-writing.md`), and tracks state by embedding the full Assumption Ledger as a
  snapshot table in each report rather than adding a state file or a `gtm.py` subcommand. Takes
  free-text run instructions at invocation. Internal: never promoted on a managed company's
  public website.
- Template/instance lifecycle: documented in root `README.md`, dress-rehearsed end-to-end in
  /tmp, and now executed for real: the ng-voice instance split off cleanly on 2026-07-20.

## Current status

- Template verified clean: 123 tracked files (2026-08-16, after `.agents/skills/` joined the
  tracked set and `client-update` landed), `git status` empty, ignored set exactly as designed,
  history contains zero company-data paths, no company-name strings in tracked files.
- Remotes: `origin` → https://github.com/eusholli/tabula-rasa.git — live and pushed (the five
  upstream commits of 2026-08-13 arrived from it). The ng-voice instance's `upstream` points at
  the same URL. First real instance: `/Users/eusholli/dev/ng-voice`.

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
