# Active Context — mkt-agents

## Current work focus

**Template/instance lifecycle documented, hardened, and dress-rehearsed (2026-07-20).**

- Root `README.md` created: the full user-facing management guide — the two repo modes, instance
  setup, commit discipline, pulling template improvements into a clone, contributing generic
  improvements back (cherry-pick/format-patch only; NEVER merge an instance branch into the
  template), guardrail audit commands, optional `.gitattributes`/pre-commit hardening.
- Setup instruction fixed everywhere: `cp .gitignore.company .gitignore` (not `mv`) so the file
  stays tracked in clones and upstream ignore-rule improvements keep merging into it.
- `.gitignore` + `.gitignore.company`: added `.venv/`, `.python-version`; the company file also
  covers `website/.env.local` / `website/.env.*.local` (but never `website/.env.example` — it
  documents the Keystatic keys).
- Company-name examples genericized to `acme.com` in `run_audit.py` help text and geo-audit
  `SKILL.md` (historical commits still contain the old name — accepted trace, no history rewrite).
- Stale `website/CLAUDE.md` (pre-migration working-copy leftover, gitignored) deleted.
- The whole lifecycle was dress-rehearsed in /tmp against a bare copy of the real template before
  committing: instance setup, clean upstream merges, the expected `.gitignore` conflict +
  documented resolution, cherry-pick and format-patch back-flows, and the final guardrail audit
  (zero company paths in template history). All phases passed.

## Recent changes

Two commits on `main`: `c7d8598` (README + ignore/rule hardening) and the memory-bank update for
this work. Prior: Claude Code → Cline migration (2026-07-19, tag `final-claude-code` = `c56b1b3`).

## Next steps

- Give the template a remote when one exists (README §"One-time"), then create the first real
  company clone per README §"Create a company instance".
- Use the skills from Cline: auto-matched by description, or `/company-spec`, `/content-radar`,
  `/geo-audit`, `/brand-kit`, `/website-builder`.
- Keep this memory bank current (per the user's global Cline instructions) after significant work.

## Important notes

- This working copy holds **a company instance's gitignored data** (`company_specification.md`,
  `research/<slug>/`, `website/`) — the repo itself stays the generic template.
- `website/AGENTS.md` remains and is read natively by Cline when a `website/` tree exists.
