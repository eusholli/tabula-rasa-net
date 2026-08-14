---
name: content-review
description: "Explain the uncommitted changes to the company intelligence and research content in plain language a non-developer can understand, get approval, and optionally commit them. Covers company_specification.md, strategy.md and everything under research/<slug>/ (findings, wiki knowledge base, brand-kit, geo-audit reports, content pieces): it groups the pending edits by area, explains each simply and why it happened, flags anything to double-check (including gtm.py verify status), then asks the user to approve or go back and change something before offering to commit. Use when the user asks to review, double-check, or approve the pending spec/strategy/research/content changes before committing them. DO NOT USE FOR: website changes (website-review), writing content (content-writer, content-radar), or deciding what to do next (cmo)."
compatibility: "Requires git and a company instance working tree with uncommitted changes to the company content; no API keys."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Content review

Explains the uncommitted changes to the company intelligence and research content in plain language
a non-developer can understand, gets approval, and commits them only on request. It is the final
check before you commit updates a session made with the writing skills (`company-spec`, `strategy`,
`content-radar`, `content-writer`, `wiki`, `brand-kit`, `geo-audit`): it reports what each area
changed, why, and any flags, so you can approve the work or send it back.

## Phase 0 — Scope

Review only the uncommitted (staged and unstaged) tracked changes to the company's content:

- `company_specification.md` (the strategic twin)
- `strategy.md` (the committed market strategy)
- `research/<slug>/**` (findings, the wiki vault, brand-kit, geo-audit reports, content pieces)

Everything else is out of scope: `website/` belongs to `website-review`, and the engine files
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

## Phase 2 — Explain each area in plain language

For each area, say, without jargon:

- What changed, in plain terms: a new fact recorded, a claim softened because evidence was missing, a
  new source added, a page ingested, a finding filed.
- Why it changed, tied to the skill session that produced it.
- Flags worth a second look: does `gtm.py verify` pass on the gated documents, is there a proof gap
  where a claim has nothing behind it, did a new citation resolve against the spec's Source Ledger,
  any style slip.

Write in `writing-style.md` prose. Do not lead with file names; lead with what the knowledge changed.

Check the gate on the documents that carry it:

```bash
uv run $G verify --file company_specification.md
uv run $G verify --file strategy.md
```

A failing gate is a flag, not a hard stop: report it plainly and let the user decide.

## Phase 3 — Approve or change

Present the review and ask plainly: approve these changes, or go back and change something? If the
user wants changes, pause the review, let them revise, refresh the digest, and re-review.

## Phase 4 — Commit only on request

On approval, ask: do you want me to commit these content changes? Only commit if the answer is yes.
Stage exactly the reviewed content paths, never `git add -A`:

```bash
git add company_specification.md strategy.md research
git commit -m "<a clear, one-line message describing the content change>"
```

Gitignored intermediates such as `research/.cache/` and `research/*/work/` are not staged by `git add
research`, so only the tracked content you reviewed is committed. Show the commit message before
committing, then report the hash.

## Reporting back

Summarize which areas changed, the most material change, the flags (including verify status), and
whether the changes were committed (with the message). If nothing was committed, say why.
