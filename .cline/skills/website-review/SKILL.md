---
name: website-review
description: "Explain the pending changes in website/, with the decision records website-builder wrote for them, in plain language a non-developer can understand, then commit them on request. Groups the site's pending edits (new or changed pages, layout and styling, copy) into visitor-visible themes, says what each one changes for the person on the site, flags anything worth a second look, and offers to commit. Use when the user asks to review, summarise, or commit the pending website changes. DO NOT USE FOR: building or iterating the site (website-builder), or reviewing the spec/strategy/research content (content-review)."
compatibility: "Requires git and a company instance working tree with uncommitted changes under website/ or research/<slug>/website/; no API keys."
metadata:
  author: eusholli
  version: "2.1.0"
---

# Website review

Explains the pending changes to the marketing website in plain language a non-developer can
understand, then commits them on request. It is the sister to `website-builder`, and it is a
reporting skill rather than a gate: `.clinerules/02-website.md` rule 1 says a request from the user
is the approval, so nothing here asks for approval that was already given.

Run the engine command with `uv run` (deps auto-install):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G changes --path website research/<slug>/website
```

## Phase 0 — Scope

When the spec declares `site_repo`, there is nothing here to review or commit under `website/`:
the site's changes are reviewed in its own repository (`.cline/shared/references/site-repo.md`). Say so and stop.

Review only the uncommitted (staged and unstaged) tracked changes under `website/` and
`research/<slug>/website/`, plus any new untracked files in either. The second path holds the
decision records and briefs `website-builder` writes in the same session as the page change. A
record exists only to give the reason for that change, so it commits with it rather than in a
separate content commit, which would leave the site commit without its reason.

Everything else is out of scope: the engine files (`.cline/`, `.clinerules/`, `control-panel/`,
`.env`, `.gitignore`) and the rest of the content (`company_specification.md`, `strategy.md` and
`research/` outside `research/<slug>/website/`, which belong to `content-review`). Some sessions
write across that line on purpose: a ledger row added with `ledger-add`, a brand contract behind a
`globals.css` token change, the gated source behind a blog post. If `git status` shows any of those
pending, name them in one line and point to `content-review`; never stage them here. If there are
no uncommitted site changes, say so and stop.

The digest lists each changed file and whether it is new, modified, or staged, with a rough size.
Read the digest first, then pull the actual diff hunks only for the files that matter. Never paste a
full diff into the review.

## Phase 1 — Group the changes into themes

Turn the file list into a handful of things a person would notice, not a list of files: a new page, a
changed page's copy, a layout or styling change, a pricing or navigation change, a content-schema
addition. Name each theme, then list which files and which part of the site it concerns.

## Phase 2 — Say what changed for the visitor

For each theme, say, without jargon:

- What a site visitor would now see, read, or do differently.
- Which request or session it came from. A decision record in the change set answers this; quote
  its reason rather than restating it.
- Anything worth a second look: a claim now contradicting `strategy.md`, a page that still references
  old copy, a link into a route that does not exist, two routes that now say the same thing.

That last bullet is the flag, and it is a flag. Name it in one line and move on. Do not ask the user
to settle it before the commit, and do not hold the commit on it. Write in `writing-style.md` prose:
short sentences, concrete detail, no em dashes, no marketing filler. The point is what changed for the
person on the site, not which component changed.

## Phase 3 — Commit on request

Ask plainly whether to commit. Stage exactly the reviewed paths under `website/` and
`research/<slug>/website/`, never `git add -A` and never the engine files:

```bash
git add website research/<slug>/website
git commit -m "<a clear, one-line message describing the visitor-facing change>"
```

Propose the message in your own words and show it before committing, then report the commit hash.

## Reporting back

Summarize how many themes changed, the one or two most visible, whatever needed a second look, and
whether the changes were committed, with the message. If nothing was committed, say why.

