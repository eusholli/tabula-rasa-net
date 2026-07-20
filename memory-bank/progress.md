# Progress — mkt-agents (template)

## What works

- All six skills (`company-spec`, `strategy`, `content-radar`, `geo-audit`, `brand-kit`,
  `website-builder`) with the shared `gtm.py` engine — migrated to `.cline/` and path references
  updated. The sixth, `strategy` (+ `.cline/shared/references/category-design.md`), was built in
  the ng-voice instance and ported back by cherry-pick on 2026-07-20; template-mode `.gitignore`
  now ignores `strategy.{md,pdf}`.
- `gtm.py` commands: `init`, `validate`, `discover`, `harvest`, `voices`, `verify`, `diff`.
- Cline rules: `.clinerules/01-project.md` (always-on) + `02-website.md` (conditional).
- Template/instance lifecycle: documented in root `README.md`, dress-rehearsed end-to-end in
  /tmp, and now executed for real: the ng-voice instance split off cleanly on 2026-07-20.

## Current status

- Template verified clean: 25 tracked files, `git status` empty, ignored set exactly as designed,
  history contains zero company-data paths, no company-name strings in tracked files.
- No git remote (deliberate — see activeContext). First real instance: `/Users/eusholli/dev/ng-voice`.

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

- Give the template a remote when one exists.
- Roadmap items live in the skill docs themselves (e.g. geo-audit dashboarding, brand-kit JS-render
  ceiling, Git LFS for website media if the library grows).
