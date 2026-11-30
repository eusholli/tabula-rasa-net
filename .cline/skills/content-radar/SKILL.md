---
name: content-radar
description: "Sweep press, earned media and competitor and own-site changes against company.md and the wiki's signal report to find content gaps, and write them as one ranked findings file: each gap either a brief for content or an earned-media action for campaigns to weigh. Use when the user asks for content strategy, competitive content gaps, \"what should we publish\", press/media monitoring, or an earned-media sweep. DO NOT USE FOR: writing a piece (content), community or X listening (wiki, which owns those channels), positioning or messaging decisions (company), or reviewing and committing (review)."
compatibility: "Requires uv (Python 3.11+), outbound network access, and a web search/fetch tool for press and video gap-fill."
metadata:
  author: eusholli
  version: "2.0.0"
---

# Content radar

Reads `company.md` as the single source of company truth and `company.md` as the
decision it executes, sweeps press releases, earned media and competitor and own-site changes, and
writes one findings file: what changed, and a ranked list of content gaps. It writes no content. A
gap our own page should fill becomes a brief that `content` writes from. A gap that lives on
someone else's page becomes an earned-media action that `campaigns` weighs for the plan's Open actions.

**Every invocation is a fresh sweep**, with no bootstrap/revisit branching. Skills run by hand; the
agent team's roster schedules them (`.cline/shared/references/agent-team.md`, "Cadence").
If `company.md` doesn't exist yet, stop and point the user at the `company`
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

Read `company.md`'s frontmatter and the sections the sweep turns on, never the whole file:

```bash
uv run .cline/shared/scripts/gtm.py spec --frontmatter --sections 1 2 4 7 9 --file company.md
```

Positioning, Messaging, what it replaces, Buyers and what we are testing now. Pull another section
explicitly when a finding needs it. The Source Ledger is `research/<slug>/company/source-ledger.md`:
grep it for a row rather than reading it whole. An absent section is a gap to name in the
findings, not a reason to widen the read every session.

`company.md` is the committed positioning and message house every gap is judged against. Judge
gaps against its Positioning and Messaging sections, and treat the queries we must win in its
Buyers section as the query list that matters. The Source Ledger is the evidence base for
citations and proof.

Then read what the site says, which is the company's statement of record and the only thing a
reader or an engine actually sees:

```bash
uv run .cline/shared/scripts/gtm.py site-read --site website     # ~3KB
```

A gap is a gap against the site, not against `company.md`: an argument `company.md` commits to
and the site never makes is a real hole, and an argument the site makes that no content supports
is the other kind. How the site words an argument is its
own choice. Where a page makes a claim `company.md` has not decided, that is one line in the
findings ("a company.md change, or a page choice?") rather than a change made here.

Read `company.md`'s "What we are testing now" (already in the Phase 1 read) for the objectives, and
the Execution Plan in `research/<slug>/campaigns/plan.md` when it is approved. A gap is ranked by the objective it would move, and one that moves none is still
reported, marked outside the plan. Between two gaps that move the same objective, the one whose
topic ran ahead of its channel's normal in the newest `research/<slug>/reports/<date>-week.md`
("What's working") ranks first; say so in its row. A topic scored on fewer than three posts breaks
no tie.

If a research wiki exists, read `research/<slug>/wiki/signal-report.md` in full: its `## What
changed` and `## What this means for us` are the community read this sweep builds on, and its
`## Check these` says where not to trust it. Then run `uv run $G wiki-find "<sweep topic>"` and
drill into the pages it ranks: theme pages hold the current state of each discussion, and the
people and companies pages hold the voices already tracked. The wiki is internal research. Claims
that make it into the findings cite the original source recorded on the wiki's source page,
added with `gtm.py ledger-add <wiki source page>` per the coupling rule, never the wiki page
itself. The signal
report's own `[S#]` tags resolve against its embedded ledger, not the Source Ledger: cite a claim from it
as `[Inferred]` with `research/<slug>/wiki/signal-report.md` named on the same physical line, or
`ledger-add` its source first.

Read `intel/competitors.md` (`research/<slug>/intel/competitors.md`) by section too, with
`gtm.py spec --sections "<title>" --file research/<slug>/intel/competitors.md`. What to mine:

- competitors.md's Competitive Landscape: who to watch, and where each one is genuinely strong (a
  content gap analysis that ignores a competitor's real strengths produces content that gets
  laughed at)
- competitors.md's Ecosystem & Communities: the press, analyst and event venues worth watching.
  The community forums in it are the wiki's to sweep
- competitors.md's ICP Search Behaviors: the queries content should be findable for, including
  answer-engine (AEO) queries
- `company.md`'s Positioning and Messaging: our voice, the pillars, and what to stop saying
- `company.md`'s Buyers: the queries we must win

## Phase 2: Sweep

Take the free pass first: your own web search fills `work/discover.json`, and `harvest` only
fetches pages. A paid `gtm.py discover` is offered when that pass is thin, never started on its
own (`.cline/shared/references/runtime-contract.md`, "Search: free first").

```bash
uv run $G harvest --pages 10 --competitors 8   # free: it only fetches pages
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

- the positioning pillars (`company.md`'s Positioning): is a competitor claiming ground we own, or ground we've conceded?
- the target category (`company.md`'s Positioning): is anyone else trying to define this category, and are we visible in
  the conversation?
- anticipated search queries (competitors.md's ICP Search Behaviors and `company.md`'s Buyers): is there a buyer question with no answer anywhere on the web,
  ours or a competitor's? An answer engine cannot cite a page that doesn't exist.
- where answer engines cite someone else: if a geo-audit report exists, `uv run
  .cline/skills/web-measure/run_audit.py --output research/<slug>/geo-audit/citation-report.json
  --summarize` lists under `citation_sources_where_absent` the third-party pages cited on our
  buyer queries when we were not. Each page that recurs across runs is a candidate earned-media
  action; one seen in a single run is a lead.
- the campaign plan's objectives, when one is approved: which objective would closing this gap
  move?

The output of this phase is a short list of **concrete** gaps, specific enough to act on, not a
general summary of "what's happening." Each one is one of two kinds:

- **A brief**: a gap our own page should fill. Name the target query, the reader, the pillar it
  serves, the evidence we hold for it and the proof gap we don't, what already answers the query
  (when the sweep saw it), and the plan objective or workstream it serves. Where the gap is better
  answered by a person than by the company (an opinion, an experience, a founder's argument), name
  the byline candidate: that brief goes to `content`'s interview mode rather than its write mode.
- **An earned-media action**: a gap that lives on someone else's page, such as an article, a
  roundup, an analyst note or a comparison that answers the query without us. Name the page, why
  it matters (it ranks, or answer engines cite it), and the honest route in: contributed data, a
  correction, a case put to the author. Paid placement and link exchanges are ruled out; the
  reason is in `marketing-loop.md`.

## Phase 5: Write the findings

Write `research/<slug>/intel/radar/<date>/findings.md` and update the `research/<slug>/intel/radar/latest`
symlink to point at the dated directory. (Findings lived under `research/content/` until 2026-11-22.) In this order:

1. `## What changed`: since the last sweep, from the harvest diff, the press gap-fill and the
   signal report.
2. `## Gaps`: a ranked table (rank, gap, kind, target query, serves, evidence), then one short
   block per brief carrying the fields Phase 4 named, so `content` (write mode, or interview mode
   for a brief with a byline candidate) can start from it
   without re-running the sweep. The serves cell holds the id of the campaign the gap serves,
   exactly as its directory under `research/<slug>/campaigns/` names it, or `none`, followed by
   any other words. The console's Home lists a gap whose serves cell names no campaign as a new
   opportunity, so a gap an existing campaign already carries must lead with that campaign's id.
3. `## Earned-media actions`: one bullet per action. These are proposals for `campaigns`; this skill
   never writes to `research/<slug>/campaigns/`.
4. `## Empty channels`: every channel that came back with nothing, as findings.

Any source discovered mid-sweep that isn't already in the Source Ledger,
`research/<slug>/company/source-ledger.md`, is added with `gtm.py ledger-add <url> --tier <A|B|C>` **before** it's cited, the same
coupling discipline as everywhere else in this repo. The findings file carries no embedded ledger; its citations resolve against the Source Ledger. It is
internal research with no `audience` key, so its prose follows `writing-style.md`'s craft rules
like any research document, and none of the company-voice layer applies.

## Phase 6: Gate

Every factual claim carries `[S#]`, `[Inferred]`, or `[Assumption]`. Run:

```bash
uv run $G verify --file research/<slug>/intel/radar/<date>/findings.md --links
```

Fix what it reports before presenting anything. Do not route around it.

## Phase 7: Present

Summarize: what changed since the last sweep, the sharpest gap found, the briefs and earned-media
actions, and whether the findings passed `verify`. Give the file path, and offer to hand the
top-ranked brief to `content`. Flag any verify failures that still need fixing rather than
silently omitting a gap.

---

## Reporting back

Report the measured token saving from the harvest stderr, not an estimate. Be explicit about which
findings came from the scripted sweep, which from the wiki, and which from manual gap-fill web
search/fetch: the user should be able to tell which parts are cheap and repeatable and which
required a judgment call.
