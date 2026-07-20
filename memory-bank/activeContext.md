# Active Context — mkt-agents (template)

## Current work focus

**ng-voice instance split off (2026-07-20).** The former working copy (which held ng-voice's
gitignored data) is now `/Users/eusholli/dev/ng-voice` — the first real company instance. THIS
repo is a clean re-clone at the original path: the generic template again, no company data in its
working tree.

- Remotes: **none** (the clone's `origin` → instance was removed deliberately — never fetch from
  an instance into the template except transiently for cherry-pick, per README §"Contribute
  improvements back"). Add a real template remote when one exists.
- The ng-voice instance has `upstream` → this repo (local path).
- Pre-split safety backup of the old working copy (incl. all company data):
  `/Users/eusholli/dev/mkt-agents.safety-backup` — user deletes it when confident.
- The old website-dev repo ("ng-voice.com clone" project) was moved aside by the user to
  `~/Downloads/ng-voice`; an errant clone of it sits in `/tmp/mkt-agents-ERRANT-website-clone`.

## Recent changes

- **First inbound port from the instance (2026-07-20):** the `strategy` skill (built in ng-voice)
  arrived via cherry-pick (`ec17e11`→`1e20733`, `07c5d66`→`8fa4588`) — six skills now. Also ported
  with it: `category-design.md` shared reference and the strategy.md-aware Phase-1 updates to
  company-spec/content-radar/geo-audit/website-builder. Template `.gitignore` gained
  `strategy.{md,pdf}` (company decision docs never enter template history).
- Split executed and verified: template = 25 tracked generic files, zero company paths in
  history; instance = initial company commit (86 files: spec, research tree, website).
- Prior: README template/instance lifecycle guide + ignore hardening (`c7d8598`), memory-bank
  bootstrap, Claude Code → Cline migration (tag `final-claude-code`).

## Next steps

- Receive generic improvements from the ng-voice instance via cherry-pick/format-patch (README).
- When a template remote exists: `git remote add origin <url> && git push -u origin main --tags`,
  and tell the ng-voice instance to `git remote set-url upstream <url>`.
- Keep this memory bank current after significant work.

## Important notes

- This working copy contains NO company data — `gtm.py init` would scaffold a fresh placeholder
  spec here; do that only if testing template behavior, never commit the result.
- `website/` no longer exists here; website work happens in the instance clones.
