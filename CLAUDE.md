# CLAUDE.md, the Claude Code entry point

One import and the reason for it. Everything lives in `AGENTS.md`, which Cline reads natively and
Codex reads as the only instruction file it reads. Three clients, one file, no second copy to drift
out of step. Claude Code expands `@` imports, so the line below loads the whole thing.

@AGENTS.md
