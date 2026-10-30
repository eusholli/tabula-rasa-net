---
name: content-review
description: "Explain the pending changes to the company intelligence and research content in plain language a non-developer can understand, then commit them on request. Covers company_specification.md, strategy.md and everything under research/<slug>/ (findings, wiki, brand-kit, geo-audit reports, content pieces): it groups the edits by area, says what each one changes for the reader of those documents, flags anything worth a second look including gtm.py verify status, and offers to commit. Use when the user asks to review, summarise, or commit the pending spec/strategy/research changes. DO NOT USE FOR: website changes (website-review), writing content (content-writer, content-interviewer, content-radar), or deciding what to do next (cmo)."
compatibility: "Requires git and a company instance working tree with uncommitted changes to the company content; no API keys."
metadata:
  author: eusholli
  version: "2.1.0"
---

# Content review

Explains the pending changes to the company intelligence and research content in plain language a
non-developer can understand, then commits them on request. It reports; it does not gate. The same
doctrine as `website-review` v2.0.0 and `.clinerules/02-website.md` rule 1: a request from the user
is the approval, and a session names what it would question rather than stopping on it.

## Phase 0 — Scope

Review only the uncommitted (staged and unstaged) tracked changes to the company's content:

- `company_specification.md` (the strategic twin)
- `strategy.md` (the committed market strategy)
- `research/<slug>/**` (findings, the wiki vault, brand-kit, geo-audit reports, content pieces,
  `authors/` profiles and interviews, whose `answers.jsonl` is the author's verbatim archive and is
  never edited, only appended to,
  `video/` productions (the brief, the shot list, the captions and the film's source; renders
  in `out/` stay ignored), and `gtm-os/`: the outbound rules, compiled contract, signal registry, messaging blocks and
  pipeline counts. Before committing anything under `gtm-os/`, confirm `git status` shows nothing
  under `gtm-os/raw/` and that `icp-contract --check` passes; a file there naming a person is a
  stop, not a flag)

Everything else is out of scope: `website/` and `research/<slug>/website/` (the site's decision
records and briefs, which commit with the page change they explain) belong to `website-review`, and
the engine files
(`.cline/`, `.clinerules/`, `control-panel/`, `.env`, `.gitignore`) are never reviewed or committed
here.

Pull the bounded digest:

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G changes --path company_specification.md strategy.md research
```

Read the digest first, then pull actual diffs only for the files that matter. Never paste a full
diff into the review.

## Phase 1 — Group by area

Group the changed files into the areas a stakeholder thinks in: company intelligence (the spec),
market strategy, research and knowledge base (findings, wiki, brand-kit, geo-audit), and content
pieces. For each area, list which files changed.

## Phase 2 — Say what changed, and what is worth a look

For each area, say, without jargon:

- What changed, in plain terms: a new fact recorded, a source added, a page ingested, a finding
  filed, a decision committed.
- Which session produced it.
- What is worth a second look, in one line each: `gtm.py verify` failing on a gated document, a claim
  with nothing behind it, a citation that does not resolve against the spec's Source Ledger, any
  style slip, and any place two documents now disagree. For a `voice: author` piece, also its
  interview's `gates.json` failing, and any `answers.jsonl` line changed rather than appended.

Run the gate so the report can name its state rather than guess it:

```bash
uv run $G verify --file company_specification.md
uv run $G verify --file strategy.md
```

A failing gate is a flag under the third bullet, reported plainly and left to the user. It does not
stop the review and it does not hold the commit. Write in `writing-style.md` prose, and lead with
what the knowledge changed rather than with file names.

## Phase 3 — Commit on request

Ask plainly whether to commit. Stage exactly the reviewed content paths, never `git add -A`:

```bash
git add company_specification.md strategy.md research ':(exclude)research/*/website/*'
git commit -m "<a clear, one-line message describing the content change>"
```

Gitignored intermediates such as `research/.cache/` and `research/*/work/` are not staged by `git add
research`, so only the tracked content you reviewed is committed. Show the commit message before
committing, then report the hash.

## Reporting back

Summarize which areas changed, the most material change, the flags including verify status, and
whether the changes were committed, with the message. If nothing was committed, say why.

