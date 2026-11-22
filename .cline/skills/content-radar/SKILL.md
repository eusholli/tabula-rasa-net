---
name: content-radar
description: "Sweep press, earned media and competitor and own-site changes against company_specification.md, strategy.md and the wiki's signal report to find content gaps, and write them as one ranked findings file: each gap either a brief for content-writer or an earned-media action for cmo to weigh. Use when the user asks for content strategy, competitive content gaps, \"what should we publish\", press/media monitoring, or an earned-media sweep. DO NOT USE FOR: writing a piece (content-writer), community or X listening (wiki, which owns those channels), positioning or messaging decisions (strategy), or reviewing and committing (content-review)."
compatibility: "Requires uv (Python 3.11+), outbound network access, and a web search/fetch tool for press and video gap-fill."
metadata:
  author: eusholli
  version: "2.0.0"
---

# Content radar

Reads `company_specification.md` as the single source of company truth and `strategy.md` as the
decision it executes, sweeps press releases, earned media and competitor and own-site changes, and
writes one findings file: what changed, and a ranked list of content gaps. It writes no content. A
gap our own page should fill becomes a brief that `content-writer` writes from. A gap that lives on
someone else's page becomes an earned-media action that `cmo` weighs for its action ledger.

**Every invocation is a fresh sweep**: manually triggered, no bootstrap/revisit branching, no cron.
If `company_specification.md` doesn't exist yet, stop and point the user at the `company-spec`
skill first; there is nothing to sweep against without it.

Community and X listening is not this skill's channel. The `wiki` owns sensing
(`.cline/shared/references/marketing-loop.md`), and this skill reads its signal report instead of
re-mining the same forums. Two sweeps of one channel produce two accounts of the market that
disagree, and nobody owns the difference.

Run everything with `uv run` (deps auto-install; no venv, no setup):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## Phase 1: Load context

Read the spec's frontmatter block (company/website/category, a few lines) directly, then print
exact sections instead of the whole file (day-1000 retention policy: a bounded read, not a
scoped-down analysis):

```bash
uv run .cline/shared/scripts/gtm.py spec --sections 4 5 6 7 8 "source ledger"
```

This excludes §1/§2/§9, Open Questions, Quarantine and Review History, none of which this phase's
own guidance below ever cites. If a sweep's findings ever seem to need one of those (a
company-overview fact, a friction point), pull it explicitly: `gtm.py spec --sections 1` (or `2`,
`9`). Never fall back to reading the whole file by default: an absent section is a gap to name in
the findings, not a reason to widen the read every session.

If `strategy.md` exists at repo root, read it first: it is the committed category POV,
positioning and message house every gap is judged against. Judge gaps against its Category and
Messaging sections, and treat the queries we must win in its Buyers section (§8) as the query list that matters.
The spec remains the evidence base for citations and proof. If it doesn't exist yet, say in the
findings that gaps were judged against the spec's uncommitted §6 derivation.

Then read what the site says, which is the company's statement of record and the only thing a
reader or an engine actually sees:

```bash
uv run .cline/shared/scripts/gtm.py site-read --site website     # ~3KB
```

A gap is a gap against the site, not against the strategy: an argument `strategy.md` commits to
and the site never makes is a real hole, and an argument the site makes that no content supports
is the other kind. How the site words an argument is its
own choice. Where a page makes a claim `strategy.md` has not decided, that is one line in the
findings ("strategy change, or page choice?") rather than a change made here.

If `research/<slug>/cmo/operating-plan.md` exists with `status: approved`, read its Objectives and
Execution Plan. A gap is ranked by the objective it would move, and one that moves none is still
reported, marked outside the plan.

If a research wiki exists, read `research/<slug>/wiki/signal-report.md` in full: its `## What
changed` and `## What this means for us` are the community read this sweep builds on, and its
`## Check these` says where not to trust it. Then run `uv run $G wiki-find "<sweep topic>"` and
drill into the pages it ranks: theme pages hold the current state of each discussion, and the
people and companies pages hold the voices already tracked. The wiki is internal research. Claims
that make it into the findings cite the original source recorded on the wiki's source page,
added with `gtm.py ledger-add <wiki source page>` per the coupling rule, never the wiki page
itself. The signal
report's own `[S#]` tags resolve against its embedded ledger, not the spec's: cite a claim from it
as `[Inferred]` with `research/<slug>/wiki/signal-report.md` named on the same physical line, or
`ledger-add` its source first.

Spec sections to mine, with particular attention to:

- **§7 Competitive Landscape**: who to watch, and where each one is genuinely strong (a content
  gap analysis that ignores a competitor's real strengths produces content that gets laughed at)
- **§5 Ecosystem & Communities**: the press, analyst and event venues worth watching. The
  community forums in it are the wiki's to sweep
- **§6 Positioning & Messaging**: our voice, the three pillars, and what to stop saying
- **§8 Strategic Growth Vectors & GTM Motion**: the category and channels we're trying to dominate
- **§4 ICP Search Behaviors**: the queries content should be findable for, including answer-engine
  (AEO) queries

## Phase 2: Sweep

```bash
uv run $G harvest --pages 10 --competitors 8
uv run $G diff
```

`harvest` refreshes competitor pages **and** the focus company's own site automatically; no
separate step needed. `diff` reports exactly which pages changed since the last sweep: competitor
pricing pages, new customer logos, a repositioned homepage. **Re-analyse only what changed.**

**No vault yet?** If `research/<slug>/wiki/index.md` does not exist, run `uv run $G voices` once
as the fallback for the community read, and report the missing vault as a finding: the action is
a `wiki` bootstrap, after which this skill stops mining community channels. If `voices` comes back
empty, say so; don't manufacture sentiment from adjacent noise.

## Phase 3: Gap-fill (targeted, not exhaustive)

`gtm.py`'s harvest is httpx+trafilatura text-page extraction: it has **no video/audio transcript
ingestion**. Press releases, conference talks, interviews and video content always need manual
web search/fetch gap-fill (whatever web fetch/search and browser tools the client provides:
Cline: `fetch_web_content`; Claude Code: `WebFetch`; other clients: their equivalent, whatever it
is named); the scripts cannot reach them.
A finding about a competitor follows `.cline/shared/references/competitive-analysis.md`
(tier it, and concede where it is better).
Grade every source per `.cline/shared/references/evidence-rules.md`: Tier D SEO mills
(wiseguyreports, marketresearchfuture, giiresearch, "Top 10 X in 2026" listicles) fabricate
"recent developments" and are never citable.

If a gap needs more digging than a few targeted fetches can do, say so and offer the user
`/deep-research`, which sends one brief to an external research agent and re-fetches everything it
returns. Offer it, never dispatch it: each run costs the user real money.

## Phase 4: Analyze

Cross-reference what's new or changed against:

- the positioning pillars (§6): is a competitor claiming ground we own, or ground we've conceded?
- the target category (§8): is anyone else trying to define this category, and are we visible in
  the conversation?
- anticipated search queries (§4): is there a buyer question with no answer anywhere on the web,
  ours or a competitor's? An answer engine cannot cite a page that doesn't exist.
- where answer engines cite someone else: if a geo-audit report exists, `uv run
  .cline/skills/geo-audit/run_audit.py --output research/<slug>/geo-audit/citation-report.json
  --summarize` lists under `citation_sources_where_absent` the third-party pages cited on our
  buyer queries when we were not. Each page that recurs across runs is a candidate earned-media
  action; one seen in a single run is a lead.
- the operating plan's objectives, when one is approved: which objective would closing this gap
  move?

The output of this phase is a short list of **concrete** gaps, specific enough to act on, not a
general summary of "what's happening." Each one is one of two kinds:

- **A brief**: a gap our own page should fill. Name the target query, the reader, the pillar it
  serves, the evidence we hold for it and the proof gap we don't, what already answers the query
  (when the sweep saw it), and the plan objective or workstream it serves. Where the gap is better
  answered by a person than by the company (an opinion, an experience, a founder's argument), name
  the byline candidate: that brief goes to `content-interviewer` rather than `content-writer`.
- **An earned-media action**: a gap that lives on someone else's page, such as an article, a
  roundup, an analyst note or a comparison that answers the query without us. Name the page, why
  it matters (it ranks, or answer engines cite it), and the honest route in: contributed data, a
  correction, a case put to the author. Paid placement and link exchanges are ruled out; the
  reason is in `marketing-loop.md`.

## Phase 5: Write the findings

Write `research/content/<date>/findings.md` and update a `latest` symlink pointing at the dated
directory. In this order:

1. `## What changed`: since the last sweep, from the harvest diff, the press gap-fill and the
   signal report.
2. `## Gaps`: a ranked table (rank, gap, kind, target query, serves, evidence), then one short
   block per brief carrying the fields Phase 4 named, so `content-writer` (or `content-interviewer`,
   for a brief with a byline candidate) can start from it
   without re-running the sweep.
3. `## Earned-media actions`: one bullet per action. These are proposals for `cmo`; this skill
   never writes to `research/<slug>/cmo/`.
4. `## Empty channels`: every channel that came back with nothing, as findings.

Any source discovered mid-sweep that isn't already in the spec's Source Ledger,
`research/<slug>/spec/source-ledger.md`, is added with `gtm.py ledger-add <url> --tier <A|B|C>` **before** it's cited, the same
coupling discipline as everywhere else in this repo. The findings file carries no embedded ledger; its citations resolve against the spec's. It is
internal research with no `audience` key, so its prose follows `writing-style.md`'s craft rules
like any research document, and none of the company-voice layer applies.

## Phase 6: Gate

Every factual claim carries `[S#]`, `[Inferred]`, or `[Assumption]`. Run:

```bash
uv run $G verify --file research/content/<date>/findings.md --links
```

Fix what it reports before presenting anything. Do not route around it.

## Phase 7: Present

Summarize: what changed since the last sweep, the sharpest gap found, the briefs and earned-media
actions, and whether the findings passed `verify`. Give the file path, and offer to hand the
top-ranked brief to `content-writer`. Flag any verify failures that still need fixing rather than
silently omitting a gap.

---

## Reporting back

Report the measured token saving from the harvest stderr, not an estimate. Be explicit about which
findings came from the scripted sweep, which from the wiki, and which from manual gap-fill web
search/fetch: the user should be able to tell which parts are cheap and repeatable and which
required a judgment call.
