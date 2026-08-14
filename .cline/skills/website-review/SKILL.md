---
name: website-review
description: "Explain the uncommitted changes in the website/ directory in plain language a non-developer can understand, get approval, and optionally commit them. Groups the site's pending edits (new or changed pages, layout and styling, site copy and content) into visitor-visible themes, explains each simply and why it happened, flags anything to double-check, then asks the user to approve or go back and change something before offering to commit. Use when the user asks to review, double-check, or approve the pending website changes before committing them. DO NOT USE FOR: building or iterating the site (website-builder), or reviewing the spec/strategy/research content (content-review)."
compatibility: "Requires git and a company instance working tree with uncommitted changes under website/; no API keys."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Website review

Explains the pending changes to the marketing website in plain language a non-developer can
understand, gets approval, and commits them only on request. It is the sister to `website-builder`,
the skill that builds and iterates the site. After a session changes the site, run this skill before
committing: it tells you, in everyday terms, what a visitor would now see and do differently, why
each change happened, and anything worth a second look.

Run the engine command with `uv run` (deps auto-install):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G changes --path website
```

## Phase 0 — Scope

Review only the uncommitted (staged and unstaged) tracked changes under `website/`, plus any new
untracked files there. Everything else is out of scope: the engine files (`.cline/`, `.clinerules/`,
`control-panel/`, `.env`, `.gitignore`) and the content documents (`company_specification.md`,
`strategy.md`, `research/`, which belong to `content-review`). If there are no uncommitted site
changes, say so and stop.

Pull the bounded digest:

```bash
uv run $G changes --path website
```

The digest lists each changed file and whether it is new, modified, or staged, with a rough size.
Read the digest first, then pull the actual diff hunks only for the files that matter. Never paste a
full diff into the review.

## Phase 1 — Group the changes into themes

Turn the file list into a handful of things a person would notice, not a list of files: a new page, a
changed page's copy, a layout or styling change, a pricing or navigation change, a content-schema
addition. Name each theme, then list which files and which part of the site it concerns.

## Phase 2 — Explain each theme in plain language

For each theme, say, without jargon:

- What a site visitor would now see, read, or do differently.
- Why the change happened, tied to the `website-builder` session or strategy decision behind it.
- Anything to double-check: a claim that needs evidence, a page that still references the old copy,
  a proof point that must stay tracked in `research/<slug>/website/proof-points.md`.

Write in `writing-style.md` prose: short sentences, concrete detail, no em dashes, no marketing
filler. Do not report file names or component names as the point; the point is what changed for the
person on the site.

## Phase 3 — Approve or change

Present the review and ask plainly: approve these changes, or go back and change something? If the
user wants changes, pause the review, let them edit, refresh the digest, and re-review. Repeat until
the user approves or abandons.

## Phase 4 — Commit only on request

On approval, ask: do you want me to commit these website changes? Only commit if the answer is yes.
Stage exactly the reviewed paths under `website/`, never `git add -A` and never the engine files:

```bash
git add website
git commit -m "<a clear, one-line message describing the visitor-facing change>"
```

Propose a commit message in your own words and show it before committing, then report the commit
hash.

## Reporting back

Summarize how many themes changed, the one or two most visible, whether anything needed a second
look, and whether the changes were committed (with the message). If nothing was committed, say why.
