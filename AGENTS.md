# AGENTS.md — entry point for agents.md-convention tools

This repo is client-agnostic. The agent rules live in `.clinerules/`, and every client reads the
identical set. Claude Code reaches them through `CLAUDE.md`; Cline loads `.clinerules/` natively;
you reach them through this file.

**Read all five before working**, in order. This convention does not expand imports, so nothing
below pulls them in for you:

- `.clinerules/01-project.md` — what this repo is, the two architecture invariants, the data flow,
  the evidence rules, the gotchas that have already cost time
- `.clinerules/02-website.md` — read before editing `website/`
- `.clinerules/03-writing.md` — prose rules for every deliverable this repo produces
- `.clinerules/04-control-panel.md` — read before editing `control-panel/`
- `.clinerules/05-custom-instructions.md` — memory-bank discipline and working preferences

Skills live in `.cline/skills/<name>/SKILL.md`, the single source of truth. `.agents/skills/` and
`.claude/skills/` hold only symlinks into it, so every client runs the same skill files. Add a
skill by creating it under `.cline/skills/` and symlinking it into both registries.

Edit `.clinerules/` and `.cline/skills/`, never this file or `CLAUDE.md`. The two entry points say
the same thing on purpose, and a rule that lands in only one of them is a rule half the clients
will miss.
