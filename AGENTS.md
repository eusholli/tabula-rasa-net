# AGENTS.md, the entry point for agents.md-convention tools

A pointer, not a rule set. This file carries no instructions of its own. Everything you need lives
under `.clinerules/` and `.cline/`, which is where Cline reads it natively and where `CLAUDE.md`
sends Claude Code. All three read the identical files.

## Rules

**Read three before working.** This convention does not expand imports, so nothing below pulls
them in for you:

- `.clinerules/01-project.md`
- `.clinerules/03-writing.md`
- `.clinerules/05-custom-instructions.md`

The two remaining rule files are scoped. Read `.clinerules/02-website.md` before touching
`website/`, and `.clinerules/04-control-panel.md` before touching `control-panel/`. They are
not listed above on purpose: the website rules bind only site work, the control-panel rules
only that app, and paying their context cost in every session buys nothing.

## Where everything lives

| Path | What is there |
|---|---|
| `.clinerules/*.md` | the five rule files — three listed above, two scoped to their directories — and the source of truth for all of them |
| `.cline/skills/<name>/SKILL.md` | the skills, one directory each, each its own phase-by-phase orchestrator |
| `.cline/skills/README.md` | the roster: what each of the fourteen skills owns and where its output lands |
| `.cline/shared/references/*.md` | reference documents the skills load on demand, including `design-floor.md` and `site-architecture.md`, which every website session carries |
| `.cline/shared/scripts/gtm.py` | the shared CLI, twenty-two subcommands, invoked with `uv run`; four skills also ship a script of their own |
| `.cline/shared/vendor/` | pinned third-party rules, tracked for drift by the `update-check` skill |
| `.agents/skills/` | symlinks into `.cline/skills/`, so agents.md clients see the same skill files |
| `.claude/skills/` | the same symlinks again, for Claude Code |
| `model-selection.md` | which model and effort level each skill wants |
| `README.md` | the user-facing lifecycle: clone, set up a company, send improvements upstream |
| `control-panel/` | status dashboard over the artifacts, plus the console's agent process; rules in `.clinerules/04-control-panel.md` |
| `.env.example` | every key and environment variable the engine reads, with what each one degrades to |

Add a skill by creating it under `.cline/skills/` and symlinking it into both registries.

Two paths the table deliberately omits, both because they exist in a company clone and not in
the template, so neither is a row the standing check can resolve.

`website/` is the company's public marketing site. It is the master over every specification that
describes it, and the rule that says so is `.clinerules/02-website.md`.

`memory/` is project memory: one fact per file behind `MEMORY.md`, which is read at the start of
every session per the loading rule in `.clinerules/05-custom-instructions.md`. The contract for
writing one is `.cline/shared/references/memory-contract.md` and `gtm.py memory-check` gates it.
Claude Code and Cline both reach the loading rule; Codex reads only this file, which names the rule
file without loading it, so Codex sees no instruction to read memory until the always-on rules are
folded in here. The retired Cline memory bank is frozen in `memory-archive/`, unread.

## Maintaining this file

Two rules, and they pull in opposite directions.

**No rule ever goes in here.** Rules live in `.clinerules/`. A rule that lands in one entry point
is a rule the clients reading the other one never see.

**The map above is not optional, and a stale map is the same failure as a missing rule.** An agent
that cannot find `.cline/shared/references/` does not load it. So whenever a change to the
instructions or the skills moves, renames, adds or removes something the map names, `CLAUDE.md`
and `AGENTS.md` are both updated in the same commit, and a commit that changes a rule or a skill
without them is incomplete. The two files stay identical apart from the loading paragraph and the
order of the two registry rows. `.clinerules/01-project.md`, "Keeping the entry points in step",
holds the full rule and the two commands that check it.

Both files are tracked in the template repo, ignored by nothing, and reach every clone through
`git fetch upstream && git merge upstream/main`. An improvement to either is an engine
improvement: send it back upstream by cherry-pick, never by merging an instance branch.
