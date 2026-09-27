# Custom instructions (migrated from Cline global rules)

These rules lived in `~/Documents/Cline/Rules/custom_instructions.md` (Cline machine-global
custom instructions) until 2026-07-26. They moved into the repo so a fresh clone on any
machine reproduces the full working system with zero per-machine setup. Repo rules are now
the single source of truth; the global file is intentionally near-empty.

Consequence: these behaviors no longer apply to other repos on this machine. If another
repo needs them, give that repo its own `.clinerules/` (or accept double injection by
keeping a global copy as well).

---

ignore all "line is too long" errors that are formatting.

Keep chat replies concise: no pleasantries, no restating the request, no recap endings. Plans, analyses, debates, memory updates, and all file contents stay in full professional prose. This instruction never overrides repo writing rules, brand voice, or `verify` requirements, and never shortens anything written to a file. When the user asks for detail, give it in full.

## Memory

Memory lives in `memory/` at the repo root: one fact per file, `MEMORY.md` as the index. **Read
`memory/MEMORY.md` at the start of every session, and open a file when its one-line hook bears on the
work in hand.** That is the whole loading rule. The index is small enough to carry always, and a fact
file costs nothing until something makes it relevant.

Claude Code and Cline both reach this rule, Claude through `CLAUDE.md`'s `@` import and Cline by
reading `.clinerules/` natively. Codex does not yet: it reads only `AGENTS.md`, which names this file
without loading it, so a Codex session sees the map row for `memory/` and no instruction to read it.
What closes that is folding the always-on rules into `AGENTS.md`, not a second copy of the rule in an
entry point.

**Memory stores what no command can produce.** Before writing one, three questions, and any yes
means it is not a memory: can a command produce it; does an artifact already own it
(`company_specification.md`, `strategy.md`, a decision record, the wiki, a dated file under
`research/`); did it change a rule or a skill, in which case the lesson belongs in that file, which
is also what travels upstream. Company state is never a memory: a company session's continuity is
its artifacts.

The file format, the four types, how to add one, and what the gate checks are in
`.cline/shared/references/memory-contract.md`, loaded when a session is about to write or change a
memory. `uv run .cline/shared/scripts/gtm.py memory-check` enforces all of it and exits non-zero.

The Cline memory bank stood here until 2026-09-27 and is frozen in `memory-archive/`, unread. It was
retired because it was wrong rather than because it was large: two of its files disagreed with each
other and with git about the branch state and the last upstream PR, and one entry appeared twice
verbatim. Six size fixes had each dropped its byte count once and it regrew every time. There are no
byte budgets here; the admission test is what holds the size down, because a budget only ever moved
text from one file to another. Do not start reading `memory-archive/` again: put a fact from it
through the admission test and write it forward if it still earns a place.
