---
name: content-writer
description: "Write a single publication-ready content piece from a topic or brief the user supplies: blog post, thought-leadership article, answer to a buyer or AEO question, comparison piece. The piece speaks from strategy.md's message house, evidences every claim against company_specification.md's Source Ledger, reads in the brand voice, and passes gtm.py verify before being filed. Use when the user asks to write an article, post, essay or piece about a specific topic, to turn a buyer question or a content-radar gap into a finished draft, or to revise a content draft. DO NOT USE FOR: finding what to write or sweeping earned media (content-radar), website page copy (website-builder), positioning or messaging decisions (strategy)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; no API keys, no new engine commands."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Content writer

Writes one publication-ready content piece from a topic the user picked. `content-radar` answers
"what should we publish" by sweeping earned media, press and community for gaps; this skill answers
"here is the piece" for a topic you already chose. The two compose: a radar sweep names the gap,
you pick one, and this skill writes the full piece against the committed message house, with every
claim evidence-tagged and gated by `gtm.py verify`, exactly like every other document this repo
produces.

Run everything with `uv run` (deps auto-install; no venv, no setup):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## Phase 0 — Preconditions and routing

1. Hard-require `company_specification.md` at repo root. Missing → stop and point at `company-spec`.
   No MOCK fallback: a piece written without an evidence base is the exact failure mode this repo
   exists to prevent.
2. Require a topic from the user. If the request is "what should we publish" or a media sweep,
   route to `content-radar`. If it is website page copy, route to `website-builder`.
3. Grep `research/content/` for existing pieces first. Never draft a duplicate; if the topic is
   already covered, say so and propose the sharper follow-on instead.

## Phase 1 — Load context

Read `strategy.md` first: §2 positioning and §3 message house decide what the piece says, and §4
decides which buyer queries the piece should be findable for. Then, instead of reading
`company_specification.md` whole, print its evidence sections plus the ledger (day-1000 retention
policy — a bounded read of the same evidence base, not a narrower one):

```bash
uv run .cline/shared/scripts/gtm.py spec --sections 3 4 6 7 8 9 "source ledger"
```

A piece's topic is not known in advance, so this excludes only what carries no evidentiary
value for a draft regardless of topic: §1/§2 (company overview and purpose, already covered by
`strategy.md`'s §1/§2), Open Questions, Quarantine and Review History (append-only logs, not
claims to cite). If a topic genuinely needs company-overview facts, pull them explicitly:
`gtm.py spec --sections 1 2`. This is the evidence base and the citation target either way — the
change is in how it reaches context, not what it contains. If a brand-kit exists at
`research/<slug>/brand-kit/brand-kit.json`, load `voice.descriptors`; that decides how the piece
sounds (the company voice layer in `writing-style.md`). Load the shared references
`.cline/shared/references/writing-style.md` and `.cline/shared/references/evidence-rules.md`.

If a research wiki exists at `research/<slug>/wiki/index.md`, read the index and drill into the
theme pages relevant to the topic: they hold the current state of the discussion. Claims drawn from
the wiki cite the original source its source page records, appended to the spec's Source Ledger
first, never the wiki page. If `research/content/latest/` exists, read its findings digest so the
piece complements what is already drafted.

## Phase 2 — Frame the piece

Resolve the topic against the message house before drafting, and present the frame with an outline
to the user for approval:

- Which pillar does the piece serve, and which persona hears it?
- Which buyer query does it answer (spec §4, or `strategy.md` §4 GEO/SEO targets)?
- What is the one claim or decision the piece moves the reader toward?
- Can the evidence honestly support the piece at all? Never force a piece the evidence cannot back;
  if the topic is not supportable, say so and propose a narrower or adjacent one instead of writing
  filler.

Approval here is this skill's version of `company-spec`'s never-silently-regenerate rule: the user
approves what the piece will say before it exists.

## Phase 3 — Evidence pass

Walk the outline claim by claim. Grep `research/.cache/pages/` first: never re-fetch what the cache
already holds. Consult the wiki's source pages. Use web search or fetch tools only for what the
scripts cannot reach (video or audio transcripts, a paywalled analyst note, corroboration of a
material event). Grade every source per `evidence-rules.md`; Tier D SEO mills are never citable.

Any source not already in `company_specification.md`'s Source Ledger is appended there **before** it
is cited. The piece carries no ledger of its own; citations resolve against the spec's, the same
coupling rule as `content-radar` drafts and `strategy.md`.

Deliver a claims-and-proof table: claim, tag (`[S#]`, `[Inferred]` or `[Assumption]`), source,
status. A claim with nothing behind it gets cut, gets marked `[Assumption]` with a cheap validation
path, or gets named honestly as a proof gap in the piece. Where a competitor is genuinely stronger
on a point the piece touches, concede it; a piece that wins on every axis gets laughed out of the
room.

## Phase 4 — Draft

Draft in the company voice per `writing-style.md`: `strategy.md` §3 decides what we say,
`brand-kit.json`'s voice descriptors decide how it sounds, the ten craft rules decide how clean the
prose is. Tags stay inline in the draft, exactly as `content-radar` drafts carry them, so the piece
itself passes the gate.

Apply the cut rules first, then protect the signs of human writing: odd specific detail, mixed
feelings, sentence-length variety, genuine asides. Run the two-pass edit audit before the gate:
edit, name up to three remaining tells, revise once, then score on directness, rhythm, trust,
authenticity and density.

## Phase 5 — Gate

Write the piece to `research/content/<date>/<slug>.md`, archive the claims-and-proof table as
`<slug>.proof.md` beside it when the user wants a durable review record, and update the `latest`
symlink. Then run, per piece:

```bash
uv run $G verify --file research/content/<date>/<slug>.md --links
```

Fix what it reports before presenting anything; do not route around it. Two gotchas apply
(`.clinerules/01-project.md`): keep every number and its tag on the same physical line, and use no
bare `---` rules in the body (frontmatter is fine). Tables are exempt from the tagging check, so
the claims-and-proof table keeps its numbers untagged.

### Piece template

```markdown
---
title: <working title>
date: <today>
status: draft          # draft | review | shipped
pillar: <message-house pillar it serves>
persona: <ICP segment>
target_query: <buyer query from §4 or strategy.md §4>
derived_from: company_specification.md @ <spec last_reviewed>
---

# <Title>

...prose with inline [S#] / [Inferred] / [Assumption] tags per claim...
```

## Phase 6 — Handoff

Summarize the piece, its claims-and-proof table, its proof gaps, and whether it passed verify. Name
where it ships: the company blog, a website pillar page via `website-builder`, LinkedIn, or a
channel the spec's §5 arms. Flag anything the user should review before publishing.

The tags are the internal evidence record; the published copy strips them, and the proof table stays
on file. If the piece becomes a marketing site page, hand its tracked claims to `website-builder`'s
`research/<slug>/website/proof-points.md` ledger on the next site run.

---

## Reporting back

Report the claims-and-proof table compactly, what was cut or softened for lack of evidence, whether
`verify` passed, the file path, and the owning skill for the next step. Never report a piece as
publish-ready that has not passed the gate.