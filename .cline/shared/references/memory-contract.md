# The memory contract

Loaded when a session is about to write, change or delete a memory. Not always-on: the format only
matters at the moment something is being stored. `uv run .cline/shared/scripts/gtm.py memory-check`
enforces everything here and exits non-zero, so this file states the rule and the gate holds it.

Memory lives in `memory/` at the repo root, one fact per file, with `MEMORY.md` as the index. Every
client gets the loading rule from the same place, `AGENTS.md`: Cline and Codex read that file
directly, Claude Code through `CLAUDE.md`'s import of it. Claude Code also writes there, once
`.claude/settings.local.json` points `autoMemoryDirectory` at the directory's absolute path. Cline
and Codex write only what a session is told to write, so they need no setting.

## What this replaced, and why

The Cline memory bank stood here until 2026-09-27, frozen in `memory-archive/`. Six separate size
fixes each dropped its byte count once and it regrew, so the diagnosis was wrong: the bank was not
too large, it was incorrect, and nothing checked it. Two files disagreed with each other and with
git about how far ahead the branch was and which upstream PR had landed, and one entry appeared twice
verbatim. Most of what had rotted was derivable at zero cost from a command.

That is the whole lesson: **memory stores what no command can produce.** Everything else is a second
copy of something that moves, which is the mistake `site-read` already fixed for the website.

## The admission test

Three questions before writing a memory. Any yes means it is not a memory.

1. **Can a command produce it?** Then it is not memory. Name the command instead. A commit count is
   `git rev-list --count origin/main..main`; open PRs are `gh pr list`; a file size is `wc -c`; what
   the site says is `gtm.py site-read`; what is uncommitted is `gtm.py changes`; a stale cross-
   document pin is `gtm.py verify`.
2. **Does an artifact already own it?** `company.md`, a strategy
   decision record, a battlecard, the wiki, a dated file under `research/`. Then it goes there, and
   the artifact is the record.
3. **Did it change a rule or a skill?** Then the lesson belongs in that file, which is also what
   travels upstream to every other clone. A memory is per-machine and per-repo; a rule is the engine.

If the answer to all three is no and the fact is non-obvious, it is a memory. Question 3 catches
the commonest mistake: a lesson about how a skill's session should run belongs in that skill's
`SKILL.md`, where every clone gets it, and keeping it in memory as well is the duplication failure
in miniature. When a feedback memory turns out to be that kind of lesson, move it into the skill
and delete the memory in the same change.

Company state is never a memory. A company session's continuity lives in its artifacts, which is
where the precedence order and the gates already reach. **What the company knows is not in
`memory/` and never was**: it is `company.md`, the ledgers and `company/decision-log.md`, the decision records, the brand contract,
the campaign plan, the wiki and the battlecards, and `uv run .cline/shared/scripts/gtm.py recall
<terms>` is how a session finds which of them already says something, returning a path, a line and
a heading to read rather than a paragraph to quote (`.cline/shared/references/recall.md`). That
distinction is the one this directory exists to hold: `memory/` is how to work with the user, and
it stays small because everything about the company has somewhere better to live.

## The file format

```markdown
---
name: <short-kebab-case-slug>          # must equal the filename without .md
description: <one line, used to decide relevance during recall>
metadata:
  type: user | feedback | project | reference
---

<the fact; for feedback and project, follow with **Why:** and **How to apply:** lines>
```

`user` is who the user is: role, expertise, standing preferences. `feedback` is guidance on how to
work, both corrections and confirmed approaches, and always carries the why. `project` is ongoing
work, goals or constraints that the code and git history do not record, with relative dates converted
to absolute. `reference` is a pointer to something external: a URL, a dashboard, a ticket.

Link related memories with `[[name]]`, matching another file's `name:`. A link to a memory that does
not exist yet is allowed and warns rather than fails: it marks something worth writing.

## Adding one

Write the file, then add exactly one line to `MEMORY.md`:

```markdown
- [Title](file-name.md) — the hook that tells a later session whether to open it
```

`MEMORY.md` holds one line per memory and never holds content: it is the index that loads at session
start, and the files load on demand. Before adding, check whether a file already covers the fact and
update that one instead of creating a near-duplicate. Delete a memory that turns out to be wrong.

The Cline memory bank stood in this place until 2026-09-27 and is frozen in `memory-archive/`,
unread. It was retired because it was wrong rather than because it was large: two of its files
disagreed with each other and with git about the branch state and the last upstream PR, and one entry
appeared twice verbatim. Six size fixes had each dropped its byte count once and it regrew every
time. Do not start reading `memory-archive/` again: put a fact from it through the admission test
and write it forward if it still earns a place.

There are no byte budgets. One fact per file, an index that stays an index, and a test that keeps
derivable state out are what hold the size down; a budget only ever moved text around.

## What the gate checks

FAIL: the effective memory directory is not this repo's `memory/` (resolved absolutely, because
Claude Code normalises a relative value without joining a base directory, so it would follow the
session's working directory); `autoMemoryDirectory` set in the checked-in `.claude/settings.json`,
where Claude Code ignores it for security; an index line pointing at a missing file; a file with no
index line; missing or malformed frontmatter; a `name:` that does not match the filename; an empty
description; a `type` outside the four.

WARN: a body carrying a commit SHA, a commit count, a byte size, a PR number or a version string,
each reported with the command that answers it; a `[[link]]` with no matching file; no source setting
`autoMemoryDirectory` at all, which is a warning rather than a failure because only Claude Code's
writes go astray: every client still reads `memory/` where it stands.
