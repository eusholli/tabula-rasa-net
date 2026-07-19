# Active Context — mkt-agents

## Current work focus

**Claude Code → Cline migration: complete (2026-07-19).**

- Pre-migration state tagged: annotated tag `final-claude-code` on `c56b1b3` ("final claude code").
- `.claude/skills` + `.claude/shared` → `.cline/skills` + `.cline/shared` (git mv, history kept);
  all internal path references updated; Claude tool names (`WebSearch`/`WebFetch`) reworded to
  Cline's web fetch/browser tools.
- `CLAUDE.md` → `.clinerules/01-project.md` (always-on) + `.clinerules/02-website.md` (conditional
  on `website/**`, from `website/AGENTS.md`).
- `.claude/settings.local.json` not migrated: Cline has no project-level permission file
  (auto-approval lives in Cline's own settings UI), and the list was stale session-specific entries.
- Memory bank bootstrapped (this directory).

## Recent changes

Two commits on `main`: the migration commit and the memory-bank commit (see `git log`).

## Next steps

- Use the skills from Cline: auto-matched by description, or `/company-spec`, `/content-radar`,
  `/geo-audit`, `/brand-kit`, `/website-builder`.
- Keep this memory bank current (per the user's global Cline instructions) after significant work.
- Engine improvements made here flow to company clones via `git fetch upstream && git merge
  upstream/main`.

## Important notes

- This working copy holds **gitignored ng-voice instance data** (`company_specification.md`,
  `research/ng-voice/`, `website/`) — the repo itself stays the generic template.
- `website/AGENTS.md` remains and is read natively by Cline; the old `website/CLAUDE.md` pointer
  was removed.
