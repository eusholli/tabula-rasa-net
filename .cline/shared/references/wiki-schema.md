# Wiki schema — vault layout, page conventions, templates

This is the configuration file that makes the model a disciplined wiki maintainer rather
than a generic chatbot (the "schema" layer of the Karpathy LLM-wiki pattern). The `wiki`
skill loads it before writing any page. It co-evolves with use: when a convention fights
the work, propose a change to this file and make it an engine commit of its own.

The vault lives at `research/<slug>/wiki/` in each company instance and opens directly as
an Obsidian vault. It is instance-tracked company data; `work/` inside it is gitignored
regenerable staging.

## The three layers

1. **raw/** — the user's curated source drops: markdown clips, text, HTML, PDFs, images.
   Immutable. The skill reads from it and never modifies it. `raw/inbox/` is the approval
   queue: sweep candidates and any unvetted drop land here and enter the wiki only when
   moved into `raw/` proper. `raw/assets/` is Obsidian's attachment folder.
2. **The wiki pages** — everything outside `raw/` and `work/`. The skill owns this layer
   entirely: creates pages, updates them on every ingest, maintains cross-references,
   keeps the index and log current. The user reads; the skill writes.
3. **work/** — gitignored staging the scripts own: `wiki-state.json`, `pending.json`,
   `extracted/`, `lens.json`, `sweep-candidates.json`, `digest-bundle.md`, `wiki-scan.log`.

## The interest lens

Everything the wiki surfaces (entities, themes, watchlist ranking, sweep terms) is judged
against the focus company's interest lens, derived from `company_specification.md`
(§1 category, §4 ICP queries, §5 communities and media, §7 competitors, §8 vectors) and
`strategy.md` §1/§3 when present. Machine form: `work/lens.json`. Human form: the
`## Interest lens` section of `overview.md`. Regenerate the lens when the spec's
`last_reviewed` is newer than the lens's `generated` date.

```json
{
  "generated": "2026-07-26",
  "spec_reviewed": "2026-07-20",
  "terms": ["category keywords for sweeps, beyond the spec-derived ones"],
  "themes": ["the 3-7 discussions this company cares about"],
  "watch": {
    "people": ["names the spec already tracks (analysts, founders, standards voices)"],
    "companies": ["competitors, partners, adjacents from §7/§5"]
  }
}
```

## Layout

```
research/<slug>/wiki/
  .obsidian/app.json     # minimal committed config: attachment folder = raw/assets
  index.md               # catalog of every page, by category; updated on every ingest
  log.md                 # append-only chronology: ingests, queries, lints, sweeps, digests
  overview.md            # the evolving synthesis + the interest lens, human form
  watchlist.md           # people and companies to follow, ranked, with why and where
  sources/               # one page per ingested source
  people/                # one page per person who matters to the lens
  companies/             # one page per company/org (competitors, partners, adjacents)
  themes/                # one page per ongoing discussion the lens tracks
  concepts/              # one page per recurring idea/term worth its own page
  analyses/              # filed answers: comparisons, syntheses worth keeping
  questions/             # one page per open question the reading has surfaced
  digests/               # dated weekly digests: the last-N-days review, filed not ephemeral
  raw/                   # user drops (immutable); raw/inbox/ approval queue; raw/assets/
  work/                  # gitignored staging (scripts own this)
```

## Naming and frontmatter

- Page filenames: lowercase-hyphen slug. Source pages are date-prefixed when the source
  date is known: `sources/2026-05-12-mavenir-mvno-launch.md`.
- Every page carries YAML frontmatter so Obsidian's Dataview plugin can query it:

```yaml
---
type: source | person | company | theme | concept | analysis | question | digest
created: 2026-07-26
updated: 2026-07-26
tags: [category-relevant, lowercase]
---
```

- Source pages add `url:`, `retrieved:`, `tier:` (A/B/C/D per `evidence-rules.md`).
- Entity pages (person/company) add `status: watch | active | dormant` and
  `relevance:` (one line: why the lens cares).
- Theme pages add `momentum: rising | steady | cooling` and `last_activity:`.
- Question pages add `status: open | resolved` and, when resolved, `resolved_by:` (a
  wikilink to the source or analysis page that closed it).
- Digest pages add `period: <start>..<end>` (ISO dates covering the reviewed window).

## Citation style — the wiki is NOT verify-gated, but it is honest

- Claims on entity, theme, concept and analysis pages cite their source page with an
  inline wikilink: `Mavenir claims 40% lower TCO [[2026-05-12-mavenir-mvno-launch]]`.
- The origin URL and evidence tier live on the source page, once, not scattered across
  every citing page.
- **Gated documents never cite the wiki.** When a wiki-derived claim enters the spec,
  strategy, a draft or a briefing: take the original URL from the source page, append it
  to the spec's Source Ledger first, then cite `[S#]` there. Same coupling rule as
  everywhere else in the repo.
- Tier D sources (SEO mills, listicles) are rejected at inbox review, not cited later.
- When a newer source supersedes an older claim, edit the citing page and note the
  supersession in the source page's `## Corrections & contradictions` section. Do not
  delete history: the log records what the wiki believed and when.

## Page prose

The craft rules (`.cline/shared/references/writing-style.md`) apply by convention, not by
gate: no em-dash splices, no AI-tell vocabulary, short words, active voice. The vault is
read by the user and quoted into gated documents, so keep it quotable.

## Templates

### sources/<date>-<slug>.md

```markdown
---
type: source
created: 2026-07-26
updated: 2026-07-26
url: https://origin.example/article
retrieved: 2026-07-26
tier: B
tags: [voice, fraud]
---

# <source title>

## Summary
Three to six sentences. What it says, in the wiki's own words. No copying beyond a
short verbatim quote where the wording itself matters.

## Key claims
- The load-bearing claims, one per line, each with its number or date where it has one.

## Why it matters to us
One short paragraph judged against the interest lens. Skip the source if you cannot
write this sentence honestly; say so in the log instead of filing a page.

## Entities
- People: [[person-slug]] (role in this source)
- Companies: [[company-slug]] (role in this source)
- Themes: [[theme-slug]]
- Concepts: [[concept-slug]]

## Corrections & contradictions
Where this source disagrees with older pages, or later sources disagree with it.
Dated entries, newest last.
```

### people/<slug>.md and companies/<slug>.md

```markdown
---
type: person            # or: company
created: 2026-07-26
updated: 2026-07-26
status: watch           # watch | active | dormant
relevance: One line on why the lens cares about this actor.
tags: []
---

# <name>

## Who they are
Two or three sentences. Role, org, why the category listens to them.

## Position and activity
What they argue for, what they shipped or published lately, with dates.
Cite claims inline: [[2026-05-12-some-source]].

## Follow-worthiness
Where they talk (blog, X, LinkedIn, conference circuit, standards body), how often,
and whether the signal justifies the attention. This section feeds watchlist.md.

## Source trail
- [[source-page]]: what this source added to the picture (one line), newest first.
```

### themes/<slug>.md

```markdown
---
type: theme
created: 2026-07-26
updated: 2026-07-26
momentum: rising        # rising | steady | cooling
last_activity: 2026-07-26
tags: []
---

# <theme name>

## State of the discussion
The current consensus and the live disagreements, each claim cited to a source page.

## Latest developments
Dated, newest first, each with its source link. Trim to the last dozen entries on
each update; the full history lives on the source pages.

## Key voices
[[person]] and [[company]] links with one line each on their position.

## Our angle
How this theme touches the focus company: positioning, proof, risk. One paragraph,
judged against the lens. This is the section other skills mine.
```

### concepts/<slug>.md

```markdown
---
type: concept
created: 2026-07-26
updated: 2026-07-26
tags: []
---

# <concept>

## What it is
Plain-words definition, built from the sources that use it, cited inline.

## Why it recurs
Where it keeps showing up ([[theme]] and [[company]] links) and what it explains
about the category.
```

### analyses/<slug>.md

```markdown
---
type: analysis
created: 2026-07-26
updated: 2026-07-26
tags: []
---

# <question or comparison>

## The question
Why it was asked (one or two lines, usually a user query worth keeping).

## The answer
The synthesis, every factual claim cited to source pages inline.
```

### questions/<slug>.md

```markdown
---
type: question
created: 2026-07-26
updated: 2026-07-26
status: open            # open | resolved
resolved_by:            # wikilink to the closing source/analysis page, when resolved
tags: []
---

# <the question, phrased as a question>

## Why it matters
Decision-impact against the interest lens: what changes when this is answered.

## What would close it
The cheapest source or check that would resolve it. Lint hunts from this line.

## Raised by
- [[source-page]]: how the question surfaced (one line), dated.

## Resolution
Dated entry when the status flips to resolved: the answer in one or two sentences and why
the resolving page settles it. Never delete a resolved question: the page is the record
of what the wiki once needed to know.
```

### digests/<date>.md

```markdown
---
type: digest
created: 2026-08-08
period: 2026-08-01..2026-08-08
tags: []
---

# Research digest: 2026-08-01..2026-08-08

The last-N-days review, built from the `wiki-digest` bundle (log.md + page frontmatter,
never raw/). Under 500 words: a pointer to the full pages, not a replacement for reading
them. If the window held no activity, say so in one line and stop.

## Significant findings
The 3-5 most significant new findings of the window, each with a [[wikilink]] to the full
note. Ranked by lens impact, not by arrival order.

## Contradictions
Contradictions recorded in the window between new material and existing pages. These
deserve the user's direct attention: surface them, never auto-resolve.

## Open questions
Questions added to questions/ in the window that remain unresolved, each linked.

## Heavy activity
One line noting any theme that received unusually heavy activity in the window: a topic
accumulating many related notes quickly is often worth deliberate attention rather than
passive accumulation.
```

### index.md — the catalog, read first on every query

```markdown
# Wiki index

## Sources
- [[2026-05-12-mavenir-mvno-launch]]: one-line summary (tier B, retrieved 2026-07-26)

## People
- [[jane-doe]]: role; one-line relevance

## Companies
- [[mavenir]]: one-line relevance

## Themes
- [[voip-fraud]]: one-line state; momentum

## Concepts
- [[stir-shaken]]: one-line definition

## Analyses
- [[mvno-pricing-comparison]]: one-line question answered

## Questions
- [[mvno-interconnect-pricing-trend]]: open since 2026-07-30; one-line question

## Digests
- [[2026-08-08]]: window 2026-08-01..2026-08-08; 5 sources, 1 contradiction, 2 open questions
```

One line per page, newest at the top of each section. The index is how the model finds
pages without embeddings: it stays complete or the pattern breaks.

### log.md — append-only chronology, machine-parseable

Every entry starts with the same prefix shape so unix tools can read it:

```markdown
## [2026-07-26] ingest | Mavenir MVNO launch analysis (tier B) | touched: 6 pages
## [2026-07-26] sweep | 9 candidates proposed, 2 approved to inbox
## [2026-07-27] lint | 3 orphans fixed, 1 contradiction flagged on [[voip-fraud]]
```

`grep "^## \[" log.md | tail -5` gives the last five events. Operations: ingest, query,
lint, sweep, bootstrap, lens-refresh, digest. Never edit old entries.

### watchlist.md — who to follow, the page the user opens first

```markdown
# Watchlist: <company> research lens
Updated on every ingest. Ranked by follow-worthiness against the interest lens.

## People
| Person | Why follow | Where they talk | Signal |
|---|---|---|---|
| [[jane-doe]] | Sets the fraud-detection agenda the ICP reads | LinkedIn, MWC keynotes | Weekly, high |

## Companies
| Company | Why follow | Where they move | Signal |
|---|---|---|---|
| [[mavenir]] | Direct challenger for the mid-tier MVNO segment | Blog, press, 3GPP SA2 | Monthly, high |

## Themes on the rise
- [[voip-fraud]]: one line on why it is heating up, with the date of the latest source.
```

Rank honestly: a name that stops producing signal drops off the table on the next lint,
and the drop is logged.

### overview.md — the synthesis, plus the interest lens in human form

```markdown
# Research overview: <company>

## Interest lens
What this wiki exists to track: the category, the ICP's questions, the competitive set,
the themes that matter. Derived from company_specification.md and strategy.md;
regenerated when the spec moves. This section is the human twin of work/lens.json.

## The picture so far
The evolving synthesis across everything ingested. Rewritten (not appended) whenever an
ingest changes the big picture; the log preserves the chronology either way.

## Open questions the wiki should answer next
The top open questions, ranked by decision-impact, each one line linking its questions/
page plus the cheapest source that would close it. questions/ is the durable record; this
section is the ranked view (the same relationship watchlist.md has to entity pages). Lint
keeps it honest.
```

### .obsidian/app.json — committed minimal config

```json
{
  "attachmentFolderPath": "raw/assets",
  "newFileLocation": "folder",
  "newFileFolderPath": "raw"
}
```

New notes created in Obsidian land in raw/ (the user's layer), and clipped attachments go
to raw/assets/. Community plugins (Dataview, Graph Analysis) are the user's choice; the
frontmatter conventions above are Dataview-ready either way.

## Ingest bookkeeping — the rules that keep the wiki coherent

1. One source may touch 10-15 pages. That is the point: cross-referencing is the product.
2. Every ingest updates: the source page, the implicated entity/theme pages, watchlist.md,
   index.md, log.md. No exceptions; an ingest without an index update breaks retrieval.
3. Every page edit refreshes its `updated:` frontmatter date.
4. A claim that contradicts an existing page never silently overwrites it: edit the page
   AND record the disagreement on both the old and new source pages' Corrections sections.
5. Skip bad sources honestly: if a source has no lens relevance, do not file a page. Note
   the skip in the log (`## [date] ingest | SKIPPED: <name> | reason`) and move on.
6. A source that raises a question the vault cannot answer from its own pages gets a
   `questions/` page (status: open), linked from the raising source's page. Never guess at
   an answer inside an entity or theme page. When a later source or a filed analysis
   resolves it, flip `status: resolved`, set `resolved_by:`, and date the resolution entry.

## Lint checklist (Phase 5 of the skill)

- **Contradictions**: two pages asserting incompatible facts. Reconcile or record the
  disagreement per rule 4.
- **Stale claims**: an older "latest" superseded by newer sources.
- **Orphans**: pages with no inbound wikilinks. Link them from index-adjacent pages or
  merge them away.
- **Missing pages**: entities named on three or more pages without their own page.
- **Watchlist drift**: names that have produced no source in 90 days drop off; log it.
- **Theme momentum**: `last_activity` and `momentum` reflect the actual newest source.
- **Gaps**: open questions in overview.md with no planned source. Propose a sweep or name
  the specific sources the user should hunt.
- **Digest coverage**: significant ingests since the newest digest that no digest
  surfaced. If the user is discovering buried material days later, the digest is failing
  its job: propose a Phase 6 run and tighten what it ranks as significant.
- **Question drift**: open questions untouched for 90+ days get re-ranked, a named closing
  source, or an honest close. Resolved questions must name a `resolved_by` page.


