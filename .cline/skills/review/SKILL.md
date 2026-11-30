---
name: review
description: "Explain the pending changes in plain language a non-developer can understand, then commit them on request. Two scopes, one method. Site: website/ with the decision records website-builder wrote for them, grouped into what a visitor would notice. Content: company.md and everything under research/ outside research/<slug>/website/ (findings, the wiki, brand-kit, measurement reports, campaigns, content pieces), grouped by area, with gtm.py verify status. Flags anything worth a second look and offers to commit; it reports and never approves. Use when the user asks to review, summarise or commit pending changes. DO NOT USE FOR: building the site (website-builder), writing content (content), or deciding what to do next (the user decides)."
compatibility: "Requires git and a company instance working tree with uncommitted changes; no API keys."
metadata:
  author: eusholli
  version: "3.0.0"
---

# Review

Explains the pending changes in plain language a non-developer can understand, then commits them on
request. It reports; it does not gate. `.clinerules/02-website.md` rule 1 holds for both scopes: a
request from the user is the approval, and a session names what it would question rather than
stopping on it. `content-review` and `website-review` merged into this skill on 2026-11-22.

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G changes --path website research/<slug>/website     # the site scope
uv run $G changes --path company.md research                  # the content scope
```

## Phase 0 — Scope

Pick the scope from what the user asked and what `git status` shows; when both have pending changes
and the user named neither, review both and commit them as two commits, site first.

- **Site:** the uncommitted (staged and unstaged) tracked changes under `website/` and
  `research/<slug>/website/`, plus new untracked files in either. The second path holds the decision
  records and briefs `website-builder` writes in the same session as the page change; a record
  exists only to give the reason for that change, so it commits with it. When `company.md` declares
  `site_repo`, the site is reviewed in its own repository (`.cline/shared/references/site-repo.md`):
  say so and skip this scope.
- **Content:** `company.md` and `research/**` outside `research/<slug>/website/`: findings, the wiki
  vault, brand-kit, the measurement reports, campaigns, content pieces, `authors/` profiles and
  interviews (whose `answers.jsonl` is the author's verbatim archive and is only ever appended to),
  `video/` productions (renders in `out/` stay ignored), and `gtm-os/`. Before committing anything
  under `gtm-os/`, confirm `git status` shows nothing under `gtm-os/raw/` and that `icp-contract
  --check` passes; a file there naming a person is a stop, not a flag.

The engine files (`.cline/`, `.clinerules/`, `control-panel/`, `.env`, `.gitignore`) are never
reviewed or committed here. Some sessions write across the two scopes on purpose: a ledger row added
with `ledger-add`, a brand contract behind a `globals.css` token change, the gated source behind a
blog post. Each file commits in its own scope's commit.

Read the digest first, then pull the diff hunks only for the files that matter. Never paste a full
diff into the review. If nothing is pending, say so and stop.

## Phase 1 — Group the changes

Turn the file list into the handful of things a person would notice, not a list of files.

- Site: a new page, a changed page's copy, a layout or styling change, a pricing or navigation
  change, a content-schema addition.
- Content: the areas a stakeholder thinks in: the company document, intelligence (findings, the
  wiki, competitors), brand, measurement, campaigns and content pieces.

Name each group, then list which files and which part of the site or the knowledge it concerns.

## Phase 2 — Say what changed, and what is worth a look

For each group, say, without jargon:

- What changed: what a visitor would now see, read or do differently; or the fact recorded, the
  source added, the page ingested, the finding filed, the decision committed.
- Which request or session it came from. A decision record in the change set answers this; quote
  its reason rather than restating it.
- What is worth a second look, one line each: a claim contradicting `company.md`, a page still
  carrying old copy, a link into a route that does not exist, two routes saying the same thing,
  `gtm.py verify` failing on a gated document, a citation that does not resolve, a style slip, two
  documents that now disagree. For a `voice: author` piece, its interview's `gates.json` failing,
  and any `answers.jsonl` line changed rather than appended.

Run the gate so the report names its state rather than guessing it:

```bash
uv run $G verify --file company.md      # and --file <doc> for each gated document changed
```

A flag is a flag: name it in one line and move on. It does not stop the review and does not hold
the commit. Write in `writing-style.md` prose and lead with what changed for the reader, not with
file names.

## Phase 3 — Commit on request

Ask plainly whether to commit. Stage exactly the reviewed paths, never `git add -A`:

```bash
git add website research/<slug>/website                                   # site
git add company.md research ':(exclude)research/*/website/*'               # content
git commit -m "<a clear, one-line message describing the change>"
```

Gitignored intermediates such as `research/.cache/` and `research/*/work/` are not staged by `git
add research`. Show the commit message before committing, then report the hash.

## Reporting back

How many groups changed, the one or two that matter most, the flags including verify status, and
whether the changes were committed, with each message. If nothing was committed, say why.
