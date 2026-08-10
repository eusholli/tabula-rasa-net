# CLAUDE.md — Claude Code entry point

This repo is client-agnostic. The agent rules live in `.clinerules/` and are imported
below, so Claude Code and Cline follow the identical rule set. Edit the files under
`.clinerules/`, never this file. Project skills live in `.cline/skills/` and are exposed
to Claude Code as symlinks under `.claude/skills/`.

@.clinerules/01-project.md
@.clinerules/02-website.md
@.clinerules/03-writing.md
@.clinerules/04-control-panel.md
@.clinerules/05-custom-instructions.md
