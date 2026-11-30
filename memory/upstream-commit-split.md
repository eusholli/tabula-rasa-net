---
name: upstream-commit-split
description: Commit generic engine changes separately from company changes, and offer the generic ones for upstream cherry-pick.
metadata:
  type: feedback
---

When a task touches both engine files (`.cline/skills/`, `.cline/shared/`, `control-panel/`,
`AGENTS.md`) and company files (`company.md`, `research/`, `website/`, `memory/`), commit them
separately even if the user asked for one commit, then tell the user which commits are candidates
for an upstream cherry-pick or format-patch and offer to do it.

**Why:** the user confirmed this workflow on 2026-08-11. The instance history carries company
data, so a generic fix only reaches the template as a clean, separate commit.

**How to apply:** at the end of any mixed task, before committing, sort the changed paths into
the two groups. Never push or merge this branch into `upstream`.

Related: [[user-founder-and-engine-author]].
