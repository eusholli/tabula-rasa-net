---
name: content
description: "Write one publication-ready content piece, in two modes. Write: a company piece from a topic or brief (whitepaper, blog post, thought-leadership article, an answer to a buyer or AEO question, a comparison), written for the reader who will read it, speaking from company.md's Messaging section, citing numbered references that resolve inside the document, keeping every proof gap in a not-for-external appendix, and passing gtm.py verify before it is filed. Interview (experimental): a piece published under a person's name, built from that person's own spoken answers so it reads as theirs. Use when the user asks to write an article, post, essay, paper or piece, to turn a buyer question or a content-radar brief into a draft, to revise a draft, or to interview an author for a bylined piece. DO NOT USE FOR: finding what to write or sweeping earned media (content-radar), website page copy (website-builder), a film (video), social posts (social-ops), positioning or messaging changes (company)."
compatibility: "Requires uv (Python 3.11+) for the verify gate and the interview script; no API keys."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Content

One piece, filed under `research/content/<date>/` with its claims-and-proof table, and checked by
`gtm.py verify` before it is filed. `content-writer` and `content-interviewer` merged into this
skill on 2026-11-22; each became a mode, and each mode's full method is its reference file.

## Pick the mode

| The piece | Mode | Load |
|---|---|---|
| unsigned company copy, or a byline the author has agreed the model may draft | Write | `references/writer.md` |
| published under a person's name, and it must read as theirs | Interview | `references/interview-mode.md` (with the other files under `references/`) |

A piece that will carry a person's byline goes to Interview: a model-drafted piece reads as the
model, and the author's readers notice. Interview's script is `interview.py` beside this file.

## What both modes share

- Read the company document by section, never whole: `uv run .cline/shared/scripts/gtm.py spec
  --sections 1 2 7` gives Positioning, Messaging (what we say, the pillars, Terms we own) and
  Buyers (the queries we must win). Where a mode's reference still names `strategy.md` or
  `company_specification.md`, read `company.md` and its section by heading: those two documents
  merged into it in the 2026-11 refactor.
- The rules for a piece a reader outside the company sees are `.cline/shared/references/external-piece.md`.
- Grep `research/content/` for pieces on the subject before writing. Never duplicate one.
- A piece that belongs to a campaign carries `campaign: <id>` in its frontmatter, matching the
  directory `research/<slug>/campaigns/<id>/`; the campaign's page in the console joins posts and
  visits on it. Use the piece's row title from that campaign's Pieces and channels table as the
  document title, so the console can link the row to the document.
