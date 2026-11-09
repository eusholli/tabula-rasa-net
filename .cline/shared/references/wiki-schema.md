# Wiki schema — vault layout, page conventions, templates

This is the configuration file that makes the model a disciplined wiki maintainer rather
than a generic chatbot (the "schema" layer of the Karpathy LLM-wiki pattern). The `wiki`
skill loads it before writing any page. It co-evolves with use: when a convention fights
the work, propose a change to this file and make it an engine commit of its own.

The vault lives at `research/<slug>/wiki/` in each company instance and opens directly as
an Obsidian vault. It is instance-tracked company data. `work/` inside it is gitignored
regenerable staging, with one exception: `work/lens.json` is tracked, because its `pinned`
terms and its `press` and `x` blocks are the user's curation and no command can derive them again.

## The three layers

1. **raw/** — the user's curated source drops: markdown clips, text, HTML, PDFs, images.
   Immutable. The skill reads from it and never modifies it. `raw/inbox/` is the approval
   queue: sweep candidates and any unvetted drop land here and enter the wiki only when
   moved into `raw/` proper. `raw/assets/` is Obsidian's attachment folder.
2. **The wiki pages** — everything outside `raw/` and `work/`. The skill owns this layer
   entirely: creates pages, updates them on every ingest, maintains cross-references,
   keeps the index and log current. The user reads; the skill writes.
3. **work/** — gitignored staging the scripts own: `wiki-state.json`, `pending.json`,
   `extracted/`, `sweep-candidates.json`, `signal-bundle.md`, `chatter/`,
   `wiki-accepted.json`, `wiki-scan.log`. `lens.json` lives here too and is the one tracked
   file (the instance `.gitignore` re-includes it).

   `pending.json` is the ingest queue, and an entry stays in it across scans until it is
   filed: until a `log.md` entry or `sources/` page that did not exist when it was queued names
   its `raw/` path (a page's `raw:` field does). The scan counts those mentions at queue time,
   so an older page or log line naming the same path never takes a re-clipped file off.
   Hashing a file in `wiki-state.json` is not filing it.

## The interest lens

Everything the wiki surfaces (entities, themes, watchlist ranking, sweep terms) is judged
against the focus company's interest lens, derived from `company_specification.md`
(§1 category, §4 ICP queries, §5 communities and media, §7 competitors, §8 vectors) and
`strategy.md`'s Category and Messaging sections when present. Machine form: `work/lens.json`. Human form: the
`## Interest lens` section of `overview.md`.

**The lens is stale when a source it was derived from has changed since.** `derived_from`
holds a short content hash of each: the spec's §1, §4, §5, §7 and §8, `strategy.md`'s §1, §3
and §6, what the site says in public (the `site-read` pages and posts), and the list of theme
pages in the vault. The check names the source that moved, and a spec review that touched
nothing the lens reads leaves it fresh. The spec v3 review of 2026-10-21 changed ownership
facts, flagged the lens under the old date rule, and the refresh it forced changed no term.
A lens with no `derived_from` falls back to the old rule: stale when the spec's
`last_reviewed` is newer than the lens's `spec_reviewed` (or `generated`). Voice terms are not
hashed, because they live in the lens itself.
`gtm.py wiki-sweep` refuses to run while the lens is stale, missing or undated (exit 2;
`--stale-lens` overrides, and the digest then says so), and `gtm.py wiki-signals` prints the
check into its bundle, which carries it into the report's `## Check these`. The check used
to be a printed warning only, and the 2026-10-27 expert run swept on a lens it had already
called stale, so the sweep now stops the way `verify` does. A stale lens is not cosmetic: it decides what the sweep
proposes, how `wiki-find` ranks and what expert mode auto-files, and all three fail
quietly. Refresh it before anything else in the session runs.

`pinned` is the one part of the lens a refresh never touches. A term or theme lands there
when the user put it in by hand, or argued for keeping it against a re-derivation that
wanted it gone. Everything else is re-derivable from the spec; this is not.

```json
{
  "generated": "2026-07-26",
  "spec_reviewed": "2026-07-20",
  "terms": ["category keywords for sweeps, beyond the spec-derived ones"],
  "themes": ["the 3-7 discussions this company cares about"],
  "pinned": {
    "terms": ["never dropped by a refresh, attended or expert"],
    "themes": ["same"]
  },
  "anchor": {
    "words": ["field words, one of which a post must also carry: code, agent, repo"],
    "terms": ["terms other trades use too, kept only beside a field word"],
    "press": "optional: the words a press query adds to an anchored term"
  },
  "voice": {
    "terms": ["buyer-worded phrases mined by wiki-voice and chosen with the user"],
    "chosen": "2026-10-20"
  },
  "watch": {
    "people": ["names the spec already tracks (analysts, founders, standards voices)"],
    "companies": ["competitors, partners, adjacents from §7/§5"]
  },
  "press": {
    "queries": ["optional: the trade-press searches, worded for a news index"],
    "exclude_domains": ["optional: hosts whose results are always noise"]
  },
  "x": {
    "query": "optional: the one X recent-search query wiki-sweep runs with X_SEARCH=1"
  },
  "derived_from": {"spec": "f2c8a33a3b23", "strategy": "…", "website": "…", "wiki": "…"}
}
```

`anchor` is curated like `pinned`, and a refresh never removes a term the user anchored. It
exists because some of our phrases belong to other trades as well. On 2026-10-23 "incident
response", "onboarding" and "keeping the lights on" brought in posts about infosec, hotel
sign-up and energy prices, and every one of the 195 press rows that day was off-lens. An
anchored term stays a search term and stays pinned if it was, but the gate passes it only when
the post also carries one of `anchor.words` outside the term itself (so "developer portal"
cannot confirm itself on "developer"), and its searches carry those words too. Replayed
over that day's chatter, anchoring ten terms cut the X search rows the gate passed from 146 to 62, the
recall set held at 7 of 10, and every row it turned away was off the field. A word that is
also an abbreviation in other trades ("PR") does not belong in `words`, and neither does a
word every trade now uses: in the first live run "AI" and "engineering" let through infosec,
power-grid and banking posts, and dropping them cut the anchored query's passes from 21 to 7.

`press` and `x` are curated like `pinned` and a refresh never touches them. Without
`x.query` the sweep runs two X queries, phrases only. The first ORs the terms the gate keeps
without an anchor; the second ORs the anchored terms and ANDs them with the anchor words,
`("incident response" OR ...) (code OR agent OR ...)`. Each keeps its own `since_id` in
`x-state.json`. `x.query` replaces both with one query. A query holds 512 characters, about
nineteen phrases, so order decides which terms X ever hears. Terms go in by yield, not by pin:
three proven terms, then one unproven, repeating. Proven ranks by the vault's source pages
that carry the term, then by matches in the last eight chatter files; chatter alone would
rank "software factory" (141 rows, nearly all noise) above "comprehension debt". Unproven
terms rotate by date, so each gets a turn every few sweeps. Before this, the pinned list filled the query by itself and no distinctive term ever
reached X.

Without `press.queries` the sweep's press channel searches the same terms in the same yield
order, each multi-word term quoted so the news index matches the phrase, and then each
anchored term as `"<term>" <anchor.press>`. Search and gate read one list, so nothing is
searched that the gate cannot keep.

Every chatter row records `fetched_by`, the term or query group that brought it. `gtm.py
wiki-recall --yield` reads that and the gate's matches back over the chatter files and prints,
per term, the source pages filed that carry it, chatter matches by channel, the sweeps that
searched it and what those searches fetched. Then it proposes noisy terms to anchor and dead
ones to drop, with the recall cost of the cut. A term is dead only when it was searched in
four sweeps (`LENS_DEAD_SWEEPS`) and matched nothing there or in any source page, and it is
never pinned, anchored or the only phrase keeping a recall case. Quiet is not dead: until
2026-10-23 most terms never reached a query, so their silence said nothing, and the report
lists them as not yet tried. It proposes and never writes. After a refresh, `wiki-recall --stamp`
writes `derived_from`, `generated` and `spec_reviewed` together.

`generated` is when the derivation ran; `spec_reviewed` is the spec revision it ran
against. `wiki-recall --stamp` sets both with the hashes, so no field is left behind; setting
`generated` alone by hand leaves an unhashed lens permanently stale.

### `terms` are the on-lens gate, so their wording carries weight

`terms` do two jobs. They are search terms the sweep issues, and they are the gate every
returned post has to clear before it can be proposed: `gtm.py wiki-sweep` builds a
`LensGate` from `terms` plus the spec category, and a post passes when any one term
appears in it **as a phrase**, in written order, with at most two other words between
adjacent parts. Themes never enter the gate; they are sentences describing a discussion,
not strings a post would contain.

Two consequences for anyone writing or refreshing the list:

- **A term keeps only its distinctive words.** Words in `GENERIC_TECH` (software,
  platform, data, cloud, api and the rest), anything under three characters other than a
  network generation (`2G` to `6G` are kept), and any
  parenthetical qualifier are stripped before matching, so "blast radius (software)"
  matches on "blast radius". A term left with fewer than two distinctive words matches as
  the literal phrase instead, hyphen and spacing variants only, because one ordinary
  English word standing in for a three-word term matches half the internet. So "software
  factory" and "tech debt" match as written and never on "factory" or "debt" alone. Until
  2026-10-23 such terms were dropped from the gate while the sweep still searched them,
  which billed X for posts that could never be kept; the spec's own category name was one
  of seven. A one-word term matches as that word, so it gates loosely: "brownfield" also
  matches Brownfield Ag News. Anchor such a term or reword it.
- **A term worded as the market words it gates well; a term worded as a category label
  gates badly.** "comprehension debt" and "regression test selection" are things people
  write. "software intelligence" is a label, and it buys nothing at the gate.

### `voice.terms`: the market's words beside ours

`terms` are re-derived from the spec, so they name the market the way we name it. People post
in other words. On 2026-10-20 the sweep missed a 559-point Ask HN thread, "How to deal with
shipping AI-written code you don't understand?", because no term carried its words and no
phrase in the gate matched it. `voice.terms` holds phrases taken from what people actually
wrote: `gtm.py wiki-voice` mines phrases that recur across the clips in `raw/` and are rare
in the week's chatter, and the user picks from that list. The sweep searches them and the gate
passes on them exactly as it does for `terms`. A spec refresh does not touch them, because the
spec is not where they came from. Like `pinned`, the block is the user's choice.

Adding a phrase because one post was missed fits the lens to that post and says nothing about
the next one. So a voice term is chosen from the mined list, never written from the missed
post, and it is measured first: `gtm.py wiki-recall --try "<phrase>" ...` scores the lens with
and without it on every known on-lens post (the clips found by hand, which by definition the
sweep did not bring, plus the held-out posts in `work/recall-set.json`) and prices it as the
chatter rows it would let through. A phrase earns its place when recall rises and the rows it
admits read as signal. To keep a missed post as a fair test, add it with
`wiki-recall --add <url> --note "<why>"` and mine with `wiki-voice --holdout <its id>`.
`recall-set.json` is tracked, like `lens.json`, because it is the user's judgment too.

Clips are a poor source of buyer wording: most are a vendor or analyst writing. With
`--threads`, `wiki-voice` reads HN comments instead. The foreground is every comment under the
HN threads the vault links, plus the HN discussions of the vault's sources (found by URL,
five comments or more). The background is the comments under the best-read HN threads the gate
turned away into chatter (`--bg-threads`, default 60). Threads cache under `work/threads/`. On
2026-10-20 it found 17 on-lens threads, too few for buyer phrases to recur: the top of the
list was conversation ("come back", "learn something"), and none raised recall. It improves
as the vault grows, and `wiki-recall` keeps a weak phrase out meanwhile.

The gate is deliberately strict, and the cost is real: a post that argues the category
without naming it lands in chatter rather than in candidates. That is the right trade,
because chatter is still counted by `wiki-signals`, while a candidate list full of noise
gets skimmed and then ignored. If the sweep starts proposing nothing, widen the lens
rather than the gate.

### `wiki-judge`: a model for what the gate cannot read

A phrase gate passes a post only when it carries one of our phrases. A post that makes the
lens's argument in other words fails, and no list of phrases fixes that without letting
noise in. `gtm.py wiki-judge` hands the posts a sweep term found and the gate turned away
(chatter rows with reason `below-bar` or `off-lens`, newest file by default) to a model, in
batches of 40, with the lens's themes as the brief. It keeps the ones on a theme and says
which. Without `--go` it prints the request count and a price and spends nothing; a session
offers that price to the user and runs only on a yes. `--cases` runs the same judge on the
recall set, which is how the judge is measured. On 2026-10-20 it kept 6 of 8 known on-lens
posts, both held-out threads among them, for two cents. A full pass over one sweep's 839
turned-away posts priced at about $0.76 on `claude-opus-5-5` (`WIKI_JUDGE_MODEL` overrides
it). Kept posts are written to `work/judged-<date>.json` and reach the vault only through
`wiki-inbox --urls`. The judge reads only what a search term returned, so a post no term
finds stays missed: on 2026-10-20 neither held-out thread was returned by a sweep term.

## Layout

```
research/<slug>/wiki/
  .obsidian/app.json     # minimal committed config: attachment folder = raw/assets
  index.md               # catalog of every page, by category; generated by `gtm.py wiki-index`
  log.md                 # append-only chronology: ingests, queries, lints, sweeps, reports
  overview.md            # the evolving synthesis + the interest lens, human form
  signal-report.md       # THE current signal report: a copy of the newest signals/ page
  watchlist.md           # people and companies to follow, ranked, with why and where
  sources/               # one page per ingested source
  people/                # one page per person who matters to the lens
  companies/             # one page per company/org (competitors, partners, adjacents)
  themes/                # one page per ongoing discussion the lens tracks
  concepts/              # one page per recurring idea/term worth its own page
  analyses/              # filed answers: comparisons, syntheses worth keeping
  questions/             # one page per open question the reading has surfaced
  signals/               # dated signal reports: what the market said, and what moved
  raw/                   # user drops (immutable); raw/inbox/ approval queue; raw/assets/
  work/                  # gitignored staging (scripts own this); lens.json is tracked
```

## Naming and frontmatter

- Page filenames: lowercase-hyphen slug. Source pages are date-prefixed when the source
  date is known: `sources/2026-05-12-mavenir-mvno-launch.md`.
- Every page carries YAML frontmatter so Obsidian's Dataview plugin can query it:

```yaml
---
type: source | person | company | theme | concept | analysis | question | signal-report
created: 2026-07-26
updated: 2026-07-26
tags: [category-relevant, lowercase]
---
```

- Source pages add `url:`, `retrieved:`, `tier:` (A/B/C/D per `evidence-rules.md`).
- Any page a run filed without a human approving it individually adds `ingested_by: auto`.
  Absent the key, a human approved the page. This is what makes an expert run auditable
  after the fact: `grep -l 'ingested_by: auto' sources/*.md` names everything the machine
  waved through.
- **Chatter aggregates**: the sweep keeps every below-the-bar post in
  `work/chatter/<date>.jsonl` and `gtm.py wiki-signals` counts them. When a run's chatter
  is worth a page of its own, it files as one source page per channel per sweep,
  `sources/<date>-chatter-<channel>.md`, with `kind: aggregate` and `tier: C` (a count of
  what people said is an estimate of sentiment, never a fact). Its body carries the term
  table and the exemplar posts with their URLs, so a citation resolves to a specific post.
- **X-list bundles**: an approved sweep candidate from an X List becomes ONE source page
  per list per day, never one page per post. Filename `sources/<date>-x-<list-slug>.md`;
  its Summary covers the day's approved posts and their linked articles. Frontmatter adds
  nothing new beyond `tier:`, but the body records each contributing tweet as
  `- @<handle>, <date>: https://x.com/<handle>/status/<id> — one-line gist`, so citations
  from gated documents resolve to a specific post, and an author's position can be
  followed across days through their people/ page.
- Entity pages (person/company) add `status: watch | active | dormant` and
  `relevance:` (one line: why the lens cares).
- Theme pages add `momentum: rising | steady | cooling` and `last_activity:`.
- Question pages add `status: open | resolved` and, when resolved, `resolved_by:` (a
  wikilink to the source or analysis page that closed it).
- Signal reports add `period: <start>..<end>` (ISO dates covering the window) and the
  `signals:` block below.

## Citation style — the wiki is NOT verify-gated, but it is honest

- Claims on entity, theme, concept and analysis pages cite their source page with an
  inline wikilink: `Mavenir claims 40% lower TCO [[2026-05-12-mavenir-mvno-launch]]`.
- The origin URL and evidence tier live on the source page, once, not scattered across
  every citing page.
- **Gated documents never cite the wiki.** When a wiki-derived claim enters the spec,
  strategy, a draft or a briefing: `gtm.py ledger-add <source page>` adds the original URL to
  the spec's ledger (or prints the row already there), then cite that `[S#]`. Same coupling rule as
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
raw: raw/<file in raw/ this page was filed from>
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
write this sentence honestly; say so in the log instead of filing a page. Say where the
source can be used; never add a bar to citing it beyond `evidence-rules.md`.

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
Facts only: whether a company is a rival, a benchmark or adjacent to us is a placement against
the strategy, and lives in `research/<slug>/strategy/market-map.md`, which `strategy` re-places
when the company or the strategy moves. Name the fact that would matter ("ships change history"),
not the verdict it would earn.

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

### signals/<date>.md — the signal report

The one output the whole vault exists to produce, and the only page a reader outside the
vault is expected to open. The dated file under `signals/` is the archive; `gtm.py
wiki-signals --promote` copies the newest one to `signal-report.md` at the vault root,
which is what `cmo`, `strategy` and `company-spec` read.

Both flows end here: the manual one and the expert one write the same page to the same
template. Build it from the `gtm.py wiki-signals` bundle, never from memory.

**This page is `verify`-gated**, unlike every other page in the vault. It carries its own
`## Source Ledger`, and the last step of either flow is
`uv run $G verify --file research/<slug>/wiki/signal-report.md`. That gate is what lets a
claim lift straight into `strategy.md` or the spec without being re-sourced: the report is
the bridge between the ungated vault and the gated documents.

```markdown
---
type: signal-report
created: 2026-08-26
period: 2026-08-19..2026-08-26
signals:
  - id: verification-as-the-bottleneck
    label: Verification is the constraint, not authoring
    direction: rising          # rising | steady | weakening | reversed | new | dropped
    confidence: high           # high | medium | low
    evidence: 14               # source pages + chatter posts inside the window
    since_last: strengthened   # new | strengthened | unchanged | weakened | reversed | dropped
tags: []
---

# Signal report: 2026-08-19..2026-08-26

## What changed
The delta against the previous report, in one paragraph, and it leads because it is the
only part of this page that cannot be reconstructed from the vault. Name the signals that
moved and say which way. If this is the first report, say that instead and make no
comparison. If nothing moved, say that: a week where the market said the same thing it
said last week is a finding, and dressing it as movement destroys the value of every
report after it.

## Signals
Three to six, no more. Each one: what the market is saying, the evidence inside this
window, its direction against the last report, and the named people and companies driving
it, [[wikilinked]]. A signal needs two independent sources, or N chatter posts from M
distinct authors with N and M both stated. Below that bar it is a candidate, and it goes
in `## Check these` instead.

## Movers
People and companies that rose, fell or appeared for the first time, [[wikilinked]] to
their pages. One line each: what they did and why it matters to the lens.

## Chatter aggregate
What the wide end said: the top terms with their author counts, what is new against the
prior window, and two or three exemplar posts with URLs. A channel that was quiet gets one
line saying so. Never pad a quiet channel, and never claim a direction from a window whose
prior baseline the bundle marked as not comparable.

## Contradictions and open questions
From the vault side: contradictions recorded in the window, questions opened, questions
closed. Surface them. Neither flow resolves a contradiction.

## Check these
Judgment calls this run made that a human should look at: auto-accepted sources that were
marginal, a theme whose momentum moved on a single source, a signal that missed the
evidence bar. An expert run always writes this section, even if the answer is "nothing".
A manual run writes it when something was borderline.

## What this means for us
Implications for `strategy.md`'s Category and Messaging sections and the spec's Assumption Ledger,
phrased as proposed
changes with the ledger IDs they touch. A company that moved is named as "<company> changed: <the
fact>", never as a placement ("move X to direct"): the `strategy` skill's re-test pass re-places it
on the market map. This report proposes. `strategy` and
`company-spec` dispose, under their own rules, argued with the user, in the session that reads
the report if the user says go. Nothing under the wiki's rules edits either document.

## Source Ledger

| ID | Source | URL | Retrieved |
| --- | --- | --- | --- |
| S1 | Vendor engineering blog (tier A) | https://… | 2026-08-24 |
```

Original URLs, never wiki pages. Take them from the source pages the claims came from.
Four columns in that order, because that is the row shape `verify` parses: a ledger with a
tier column between Source and URL parses as empty, the document silently falls back to the
spec's ledger, and every `[S#]` in it then resolves to a different source with the same
name. Put the tier inside the Source cell. Number from S1 within the report; these IDs are
local to it and unrelated to the spec's.

### index.md — the catalog, read first on every query

**Generated, not hand-written** (day-1000 plan step 2): `uv run $G wiki-index` rebuilds
it from every page's frontmatter and its first prose line, deterministically, at zero
model-token cost. Run it at the end of an ingest batch, a signal report, or any session
that filed pages — never edit `index.md` by hand. `wiki-index --check` exits 1 if it has
drifted from what the pages currently say, for a lint-time staleness check.

```markdown
# Wiki index

## Sources
- [[2026-05-12-mavenir-mvno-launch]]: one-line summary (tier B, retrieved 2026-07-26)

## People
- [[jane-doe]]: one-line relevance (from frontmatter `relevance:`)

## Companies
- [[mavenir]]: one-line relevance (from frontmatter `relevance:`)

## Themes
- [[voip-fraud]]: one-line state (rising)

## Concepts
- [[stir-shaken]]: one-line definition

## Analyses
- [[mvno-pricing-comparison]]: the page's H1 title, phrased as the question answered

## Questions
- [[mvno-interconnect-pricing-trend]]: open since 2026-07-30; the page's H1 title

## Digests
- [[2026-08-08]]: window 2026-08-01..2026-08-08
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
lint, sweep, bootstrap, lens-refresh, signal-report. Never edit old entries.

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
   log.md. No exceptions. `index.md` does not need a matching manual edit — it is
   generated (`gtm.py wiki-index`); run that once at the end of the batch instead.
3. Every page edit refreshes its `updated:` frontmatter date. A malformed frontmatter
   block (e.g. a value that starts with a quote but isn't fully quoted) parses as if the
   page had no frontmatter at all — `wiki-index` reports these to stderr; fix them
   promptly, since every frontmatter-derived field (tags, relevance, status, dates)
   silently vanishes from the index and from `wiki-find` scoring until it's fixed.
4. A claim that contradicts an existing page never silently overwrites it: edit the page
   AND record the disagreement on both the old and new source pages' Corrections sections.
5. Skip bad sources honestly: if a source has no lens relevance, do not file a page. Note
   the skip in the log (`## [date] ingest | SKIPPED: <name> (raw/<file>) | reason`) and move
   on. The raw path in the line is what takes the file off the ingest queue.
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
- **Report coverage**: significant ingests since the newest signal report that the report
  did not surface. If the user is discovering buried material days later, the report is
  failing its job: propose a Phase 6 run and tighten what it ranks as significant.
- **Report freshness**: `signal-report.md` older than 14 days, or older than the newest
  page in `signals/` (someone wrote a report and never promoted it).
- **Question drift**: open questions untouched for 90+ days get re-ranked, a named closing
  source, or an honest close. Resolved questions must name a `resolved_by` page.


