# Progress — mkt-agents

## What works

- All five skills (`company-spec`, `content-radar`, `geo-audit`, `brand-kit`, `website-builder`)
  with the shared `gtm.py` engine — migrated to `.cline/` and path references updated.
- `gtm.py` commands: `init`, `validate`, `discover`, `harvest`, `voices`, `verify`, `diff`.
- Cline rules: `.clinerules/01-project.md` (always-on) + `02-website.md` (conditional).
- Local instance (gitignored): ng-voice spec, research tree, Next.js website with Keystatic.

## Current status

- Migration complete and verified: zero stale `.claude`/`CLAUDE.md`/`WebSearch`/`WebFetch`
  references in tracked files; skill frontmatter valid; `gtm.py validate` runs clean from its new
  path. Tag `final-claude-code` marks the last Claude Code commit (`c56b1b3`).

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

- Nothing pending from the migration.
- Roadmap items live in the skill docs themselves (e.g. geo-audit dashboarding, brand-kit JS-render
  ceiling, Git LFS for website media if the library grows).
