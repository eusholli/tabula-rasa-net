---
name: strategy
description: "Develop or revisit the company's committed market strategy — market category definition, positioning, messaging and website direction — through an iterative interview that challenges the user's assumptions against company_specification.md's market and competitive evidence, producing strategy.md, the guiding document the website-builder, content-radar and geo-audit skills execute against. Use when the user asks to work on strategy, category design, positioning, messaging, message house, website strategy/direction, or to \"challenge my assumptions\". DO NOT USE FOR: evidence gathering or company_specification.md maintenance (company-spec), status or next-actions briefings (cmo), finding content gaps (content-radar), writing a specific content piece from a topic (content-writer)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; no network or API keys needed."
metadata:
  author: eusholli
  version: "1.1.0"
---

# Strategy — category, positioning, messaging, website direction

Builds `strategy.md` at the repo root: the **committed market strategy** — the category we play in
(or create), the positioning we ship, the message house everyone speaks from, and the website
direction the execution skills realize. Not an analysis document: the analysis already lives in
`company_specification.md`. This skill turns that evidence into *decisions*, through an iterative
interview that challenges the user at every step. Manually invoked, never unattended — the
interview IS the skill.

## The evidence/decision split — read before anything else

| | `company_specification.md` | `strategy.md` |
|---|---|---|
| Role | Evidence twin — what is *true* | Decision document — what we *say and do* |
| Owner skill | `company-spec` | `strategy` (this skill) |
| Consumed by | this skill, all others | `cmo` (plans against it), `website-builder`, `content-radar`, `content-writer`, `geo-audit` |

Three rules keep the two from drifting:

1. **No new facts in `strategy.md`.** Every factual claim cites the spec's Source Ledger (the doc
   carries no ledger of its own — `verify` falls back to the spec's, same as content-radar
   findings and cmo briefings). A fact discovered mid-interview gets appended to the *spec's*
   ledger first, then cited.
2. **`strategy.md` is the decision of record.** Where it and the spec's §6/§8 diverge, the
   strategy wins for execution — and Phase 8 proposes the spec edit to the user, never silently.
3. **Decisions carry falsifiers.** Evidence is tagged `[S#]`/`[Inferred]`/`[Assumption]` per
   `evidence-rules.md`; a *decision* is tagged with its rationale and the evidence that would
   overturn it ("what would change our mind").

**The one rule that matters** (same as company-spec): never silently regenerate a section. Every
line of `strategy.md` exists because you and the user debated it *this session*.

## Phase 0 — Preconditions, load, branch

1. Hard-require `company_specification.md` at repo root. Missing → stop, point at `company-spec`.
   No MOCK fallback: strategy invented without evidence is the exact failure mode this repo exists
   to prevent. **Retire check** (day-1000 plan step 6): `uv run .cline/shared/scripts/gtm.py verify
   --file company_specification.md` — if it fails on the retention gate (stale `last_reviewed`, an
   overdue `[A#]`, a stale-and-cited `[S#]`, or the word budget), the evidence this session would
   derive decisions from is out of date. Don't fix it here; tell the user and route to a
   `company-spec` Retire pass first, or proceed only with their explicit sign-off that the specific
   evidence this session needs is still sound.
2. Read the spec **in full**. Load references: `.cline/shared/references/evidence-rules.md`
   (always), `.cline/shared/references/writing-style.md` (always: governs every line of
   `strategy.md`'s prose), `positioning.md` (Phase 3), `category-design.md` (Phases 2 & 4),
   `desire-mechanism.md` (Phases 2 to 4: ladder, mechanism, scaffold, grunt test),
   `buyer-questions.md` (Phases 4–5), `icp-and-channels.md` (Phases 3 & 5: the four ICP layers
   and the where-to-find-them test). If a research wiki exists, read
   `research/<slug>/wiki/signal-report.md` first and in full: it is the vault's one output,
   it states what the market is saying and whether that changed direction, and its
   `## What this means for us` proposes changes to §1/§3 that this session either adopts or
   declines on the record. The report proposes; this skill disposes, argued with the user
   like any other input. Then read `research/<slug>/wiki/index.md` and drill into pages
   relevant to the session's scope; it is the pre-digested research layer. Pay particular attention to
   recent X-derived sources (posts from the user's curated X Lists, ingested via the wiki
   sweep): when tracked experts are converging or splitting against this strategy's bets,
   that is exactly what a Phase 0 scan exists to catch. Facts cited from it still enter
   `strategy.md` via rule 1 of the evidence/decision split: cite the original source the
   wiki's source page records (appended to the spec's ledger first), never the wiki page.
3. Branch:
   - **Bootstrap** — no `strategy.md` yet: run Phases 1–7 in order.
   - **Revisit** — `strategy.md` exists: read it in full, plus the interview archive (at
     minimum the most recent file and everything since the last `strategy.md` commit), then **ask
     the user what's being re-litigated this session** (a pillar underperforming, a competitor move, a new proof point, a
     quarterly refresh). Scope the work to that; never re-open everything by default. Then run only
     the implicated phases, and re-run Phase 7's gate at the end.
4. **Open the interview archive** (below) — every session writes one.
5. **Ingest console interviews.** Read every file under
   `research/<slug>/strategy/interviews/console/` whose frontmatter says `status: pending-ingest`.
   These are conversations colleagues had with the client console: verbatim, written by the server,
   and structurally incapable of having changed any company file (the console has no write tool).
   For each one, summarize into *this* session's archive entry: who said it and in what role, which
   phase each point implicates, and which points are genuinely new against the spec's evidence
   rather than restatements of it. Take nothing on trust — internal opinion is `[Assumption]` until
   it is sourced, whoever said it. Offer each transcript's `## References offered` URLs to
   `uv run .cline/shared/scripts/gtm.py wiki-inbox --urls <url> …` for the research vault, and
   append any that become cited evidence to the **spec's** Source Ledger before citing them (rule 1
   of the evidence/decision split). Then set each file's frontmatter to `status: ingested` with the
   date, and carry the list into Phase 8's handoff. If a point is worth re-litigating, it becomes
   part of the session's scope in step 3 above.
6. **Read the reconcile queue.** `research/<slug>/reconcile.md`, if it exists, holds the
   cross-document edits earlier sessions deferred to this one: a row naming `strategy.md` in
   its "owing" column is an edit this document owes because the spec or a brand document
   moved. Read the open rows before the interview starts, carry the ones this session's scope
   covers into that scope, and mark each one `cleared <date>` or `declined <date>` in Phase 8.
   A row outside this session's scope stays open rather than being quietly dropped. Doctrine
   and the table shape: `.cline/shared/references/reconcile-queue.md`.

## Interview archive — the session record

Every session keeps a dated archive at `research/<slug>/strategy/interviews/YYYY-MM-DD.md` (add a
topic suffix for a second session the same day). It exists so both the user and a future agent
session can reconstruct not just what was decided, but *why* — the user's own words, not a
paraphrase.

- **Append after every substantive user input, before moving on** — not at the end of the
  session. If the session dies mid-phase, nothing is lost.
- **User input is archived verbatim** (formatting cleanup only, no editorializing). Each entry gets
  a short agent note: which phase it affects, what it changed, which challenge pattern was applied
  and how the user responded.
- **Decisions and falsifiers** are recorded in the entry when committed, and mirrored into
  `strategy.md`'s Decision Log at Phase 7.
- The archive is company data: it lives under `research/<slug>/` (tracked in instance mode, like
  every other per-company artifact) — never inside `.cline/`.
- The archive is **not `verify`-gated** — verbatim input cannot be held to tag discipline (same
  reasoning as geo-audit's `citation-report.json`); `strategy.md` is the gated artifact.
- **Revisit sessions read the archive before Phase 1**, so a re-litigation starts from what was
  actually said, not from a summary of a summary.

### Console interviews — the same archive, written by the server

`research/<slug>/strategy/interviews/console/<date>-<time>-<session>.md` holds conversations
colleagues had with the client console (`control-panel/`), one file per conversation, named for the
session id that produced it so two people talking at once can never collide. The console writes
them itself, turn by turn, and commits each one on its own git branch; an hourly collector
collapses those onto the remote `new-chat` branch, which the operator merges before running this
skill. Same doctrine as the archive above: verbatim, not `verify`-gated, company data under
`research/<slug>/`.

Two differences worth holding on to. The participant is usually not the operator, so the
frontmatter records their name and role and Phase 0 step 5 weighs the point accordingly. And the
console cannot write anything, so a transcript is a proposal, never a change: nothing in that
directory has touched `strategy.md` or the spec, and every point in it still has to earn its place
through this interview.

## Phase 1 — Evidence briefing (the challenge baseline)

Present a tight digest, no more than a screen: what the spec's evidence actually supports; the
current §6 derivation in one paragraph; the proof gaps that constrain what we may claim; the open
questions that would change the strategy if answered. This is the ground the interview stands on —
the user corrects the digest before anything gets drafted on top of it.

## Phase 2 — Category interview (Play Bigger)

Load `category-design.md`. First question, always, re-litigated rather than rubber-stamped even if
the spec already answered it: **create a new category, or win the existing one on a different
axis?** Apply the three-part test (genuinely new problem / years of runway / market power to make
others adopt your language). Record the verdict and its rationale in `strategy.md` §1 — including
a creation verdict's cost, or a winning verdict's axis.

Then, per the verdict, work: the contrarian **POV** (must name a problem the incumbent cannot say
out loud; must be publicly disagreeable), the **blueprint** (is / isn't / rules / economics), and
**lightning strikes** — or their explicit, reasoned rejection.

Run the challenge patterns (category-design.md) here and in every later phase: contradiction check
against the spec, devil's-advocate pass, concede-first, falsifier per decision.

## Phase 3 — Positioning interview (Dunford, in order)

Load `positioning.md` and `icp-and-channels.md`. Dunford's step 4 asks who cares
disproportionately about the value only we provide, and `icp-and-channels.md` is the test that
answer has to pass: all four layers (firmographic, trigger, buying-committee, disqualifier), or it
is a demographic rather than an ICP. Load `desire-mechanism.md` for the desire ladder: run the
purchase-to-desire rungs on each surviving value before the statement is written, and record the
rungs in the archive. It also holds the anti-ICP work — who to refuse, and what to
say when they arrive inbound — which is one of the four things an eager writer skips.

Load `positioning.md`. Work the five components **in sequence** — skipping to the statement is how
you get a slogan nobody believes:

1. Competitive alternatives — including the status quo and DIY, or the position aims at the wrong
   enemy. Test against the spec's §7 dossiers.
2. Unique attributes — each through the **true? / durable?** filter, with the artifact named.
3. Value — "so what?" three deep, until the answer touches the buyer's P&L.
4. Who cares a lot — cross-check against the spec's §3 scored segments and anti-ICP.
5. Market frame — pick A/B/C explicitly, name the rivals it puts us against, state what it costs.

Output: the positioning statement in Dunford's shape, plus a one-sentence seller version. Both go
through the contradiction check against the spec before they're written down.

## Phase 4 — Message house

Per `category-design.md`: the roof (one umbrella claim), exactly three pillars, and per pillar the
proof artifact *and the stated proof gap*. Per `desire-mechanism.md`: the mechanism block per
pillar (why past approaches failed, what is different, why the difference produces the result,
what the customer must do), the five-sentence scaffold before the roof is written, and the grunt
test on the roof and each pillar headline. Then render per persona — economic buyer, technical
buyer, and the justifying champion alone in the room (`buyer-questions.md`) — and write the
**"what we stopped saying"** list, cross-checked against the spec's `## Quarantine` register and
anything still live on the site.

Then write **"terms we own"**, which is the same discipline pointed the other way. The stop-saying
list names what we retired; this names what we intend to be repeated in rooms we are not in, and
gives each term a definition so two writers cannot mean different things by it.

| Term | What it means | Decided in | Never say instead |
|---|---|---|---|

A term earns a row only if it is doing positioning work: the category label, the roof's distinctive
noun, a pillar name, a qualifier the position depends on. Ordinary product nouns do not belong here
and a register padded with them stops being read.

**The last column is the one that matters and the one that gets skipped.** A term does not usually
die by being contradicted; it dies by being paraphrased, a little differently in each piece, until
no reader and no model can tell the four phrasings were meant to be one thing. Naming the
near-synonyms is what makes the decision checkable rather than aspirational: `gtm.py verify` reads
this register through `brand-kit.json` and warns when a variant stands in for the canonical term.
Fill the column from real drift — what the deck says, what the site says, what the last content
piece said — rather than from imagination.

Both tables are decisions, so both are argued here and logged in Section 6 like any other. `brand-kit`
distils them for copy; it never adds a term of its own. Any cost-of-inaction claim committed here
follows `desire-mechanism.md`: tagged per `evidence-rules.md`, falsifier recorded, concede-first
applied, voice and lexicon winning over the frame.

**The message house states claims and constraints. It never states strings.** No H1, no subheadline,
no button label, no route and no navigation list belongs in §3, or anywhere else in this document.
Those are renderings, and they live in `site-design.md` §2.4, which `brand-kit` owns and
`website-builder` builds from. The distinction is not stylistic. A string written here sits at the
top of the precedence chain, so every later wording change becomes a positioning question by
construction, and a build session that finds a better line at a real browser width has no legal way
to record it. What §3 may commit about a rendering is the **constraint** it has to satisfy: the
category named in the largest type, the grunt test passed, the concession made, no unsourced figure
above the fold, the separation the fold has to carry. A constraint is checkable against whatever
string eventually ships, and it survives a rewrite. Write the constraint and let the page find the
words.

## Phase 5 — Website direction

The handoff contract to `website-builder`, `content-radar` and `geo-audit`. This phase decides what
the public surface has to **do**, and what evidence entitles it to. It does not write the site.
Routes, slugs, page titles, header and footer items and per-page composition belong to
`site-design.md`, and naming them here is what produced a reconcile queue full of renamed slugs and
disagreeing header counts.

- **What the public surface must carry** — which arguments earn a public page at all, adjusted to
  what the evidence honestly supports, and the gate on each: the proof artifact or the assumption
  that has to land before that page may be built. Never force a page the spec can't back. Name the
  argument, not the route.
- **Priority pages ↔ buyer query map** — take the spec's §4 AI-search query map; per question:
  which argument answers it, owner, exists?. The "no" rows are the build list, in priority order.
  The asset column names the **argument**, so a later slug rename never obliges an edit here.
- **GEO/SEO targets** — the queries to win and which argument answers each. This is the list
  `geo-audit` measures against.
- **Conversion paths** — per segment, what the site asks the visitor to do, written as the decision
  rather than the button: whether the ask is a conversation or a self-serve trial, which asks are
  refused, and why. Check it matches the sales motion the spec's §8 describes. The label on the
  button is `site-design.md`'s.
- **Fix-first list** — anything currently live that actively damages trust, named by what it claims
  rather than by the string it happens to use.

`icp-and-channels.md`'s channel section is the check on this phase: a page map and a query map say
where the buyer lands, not how they got there. Where the segment already is — which communities,
which searches, whose recommendation — decides which of these pages is worth building first, and a
channel nobody in the ICP actually uses is a page that will never be read.

**The site is the master** (`.clinerules/02-website.md`). Where a site already ships, this phase
describes what ships, not what §4 previously wished for: run `gtm.py site-audit --site website`
first and reconcile §4 to the drift it reports. Changing the site instead is a separate decision
that needs explicit per-item approval and routes through `website-review`.

**And the converse, which is what stops this phase being re-run for nothing.** A shipped page that
contradicts a **claim** this document committed is a strategy question, and it belongs in a session
like this one. A shipped page that kept the claim and found better words for it is not. That is the
render doing the one thing a render can do that a document cannot, and the only document owing an
edit is `site-design.md`. `website-builder` is told the same rule from its own side, so neither
skill sends the user to the other over a wording change.

## Phase 6 — Validation & measurement

Ship nothing without a validation plan (`positioning.md`): cheapest tests first, each with an
owner, a cost, and a **kill criterion**. Minimum set: the five-customer-calls test, the sales-call
transcript test, and a measurement loop — `geo-audit` against Phase 5's query targets, run on the
cadence the user commits to. Every strategic bet in the document gets a falsifier here.

## Phase 7 — Write strategy.md and run the gate

Bootstrap: scaffold from the template below. Revisit: precision edits confined to the sections
actually debated. Write in the company register per `writing-style.md` rule 10 and run the
two-pass edit audit (edit, name up to three remaining tells, revise once) before the gate.

**Retire first, every session, before the gate.** `strategy.md` appends by design and nothing
auto-removes, so without this step the decision document fills with its own archaeology.
Closed Open Questions leave the open list; the log row that closed them already holds the
reasoning. Superseded prose (struck claims, "corrected/amended" scaffolding narrating an old
position, frames marked held-open that a later row resolved) folds into the deciding log row's
Rationale or this session's interview archive, not the section body. If a prose section lands
over budget, the trim is a decision, not a shave: name aloud what leaves for
`research/<slug>/wiki/` or the archive, and say what left and why in the session summary.
The Decision Log itself is never trimmed by hand. Past 24 rows `gtm.py migrate --apply`
archives the oldest to `research/<slug>/strategy/decision-log-archive.md`, because a
superseded row is the record of what evidence moved a decision.

Then:

```bash
uv run .cline/shared/scripts/gtm.py verify --file strategy.md
```

The gate: every statistic tagged, every `[S#]` resolving against the spec's ledger (`strategy.md`
carries none of its own), no slop vocabulary, no style violations (em dash, gated AI-tell
vocabulary per `writing-style.md`). Three retention checks also fire on this file: prose over
6,000 words (tables, URLs and citation tags excluded), a Decision Log past 24 rows, and a
warning when `derived_from` disagrees with the spec's `last_reviewed`, which means the evidence
moved and new decisions should not be derived until a session reconciles. That last one is the
general cross-document freshness check, which reads `derived_from`, `spec_ref`, `strategy_ref`
and `brand_kit_ref` on any document carrying them, so a stale pin surfaces wherever it sits
rather than only here. `--links` is deliberately
not repeated here — link
liveness is checked on the spec's own verify run, since the shared ledger lives there;
re-checking the same URLs from every downstream document buys nothing. Fix what it reports; do
not route around it.

Two gotchas apply directly (`.clinerules/01-project.md`): keep every number and its tag on the
**same physical line** (verify checks per line, not per sentence), and no bare `---` rules in
section bodies.

### strategy.md template

```markdown
---
company: <name>
slug: <slug>
status: draft        # draft | committed
version: 1
derived_from: company_specification.md @ <spec last_reviewed>
last_reviewed: <date>
---

# <company> — Market Strategy

> Decision document, debated and committed via the `strategy` skill. Evidence lives in
> `company_specification.md`; citations here resolve against its Source Ledger. Every decision
> records its rationale and its falsifier ("what would change our mind").

## 1. Market Category
### The decision — create or win
### Category POV
### Blueprint — is / isn't / rules / economics
### Lightning strikes (or explicit rejection, with reasons)

## 2. Positioning
### Competitive alternatives (incl. status quo & DIY)
### Unique attributes — true?/durable? verdicts
### Value
### Who cares a lot
### Market frame — choice, rivals, cost
### Positioning statement
### One-liner

## 3. Message House
<!-- Claims and constraints only. No H1, no subhead, no button label, no route: site-design.md §2.4. -->
### Roof
### The bridge (the axis that disqualifies each alternative)
### Pillars — proof artifact + proof gap each
### Per-persona renders
### What the fold must do (constraints the hero has to satisfy, never the strings)
### Terms we own
### What we stopped saying
### The elevator pitch

## 4. Website Direction
<!-- Arguments, evidence gates, queries and conversion decisions. Routes, slugs, page titles and
     navigation items live in site-design.md §1 and §1.1. -->
### What the public surface must carry (argument, gate, wave)
### Priority pages ↔ buyer query map
### GEO/SEO targets
### Conversion paths
### Fix-first list

## 5. Validation & Measurement
### Tests — owner, cost, kill criterion each
### Measurement loop & cadence

## 6. Decision Log & Open Questions
```

The Decision Log keeps the newest 24 rows in the file; `gtm.py migrate --apply` archives the
overflow to `research/<slug>/strategy/decision-log-archive.md` with a pointer row left in the
table. Archive, never delete.

## Phase 8 — Reconcile & handoff

1. **Divergence check, and the row it writes.** Diff the committed decisions against the spec's
   §6/§8. Where they moved, propose the spec edits to the user — the spec stays the evidence of
   record and its analysis should not contradict the committed decision, but edits to it happen
   with the user's explicit assent (company-spec's rule), typically in the next `company-spec`
   session or immediately if the user asks.

   **A divergence the user does not settle here becomes a row in
   `research/<slug>/reconcile.md`**, written now rather than left in this session's summary.
   Logged date, what changed and where, the document owing the edit, what the edit is, status
   `open`. Deferring the edit is correct; deferring it into a chat log that ends with the session
   is what left the spec carrying a retired category label for three days with every gate green.
   Close out the queue rows Phase 0 step 6 opened at the same time, marking each `cleared <date>`
   or `declined <date>` with the reason. Also bump this document's `derived_from` if the spec
   moved during the session: `gtm.py verify` compares it against the spec's `last_reviewed` and
   warns when the two disagree.
2. **Console report.** For every transcript ingested at Phase 0 step 5, say what happened to it:
   which points were adopted into a decision, which were deferred and what evidence would settle
   them, which were declined and why, and which URLs went to the wiki or the spec's ledger. Name
   the participant. Someone who spent twenty minutes arguing with the console should be able to
   read one paragraph and see where their argument landed, including when the answer is no.
3. **Handoff note.** State plainly which skills consume what: `website-builder` takes §2–§4;
   `content-radar` and `content-writer` take §1–§3; `geo-audit` measures §4's targets; `cmo`
   plans against all of it. A session that changed a decision leaves the operating plan's
   `derived_from` pin stale, which is one of the plan's amendment triggers, so name a `cmo`
   Plan-mode session as the next step whenever that happened. Note the
   two review gates that close the loop on this session's output: `content-review` gates the
   `strategy.md` and `research/` changes before any commit (plain-language approve-then-commit,
   with `verify` status as a flag), and `website-review` gates the `website/` output that
   `website-builder` realizes from §2–§4. If Phase 0's Retire check flagged the spec as stale,
   repeat that flag here so it isn't lost between sessions.
4. Summarize what changed and end every session, verbatim:

> "Are you happy to finalize this version, or would you like to continue the interview and research
> loop to refine it further?"

---

## Reporting back

Tell the user concretely: which framework stage was worked, which decisions were committed vs.
left open (with their falsifiers), which contradictions with the spec surfaced and how they were
resolved (naming the reconcile-queue rows opened, cleared and declined), which console
transcripts were ingested and what became of each, whether `verify`
passed, which review gate runs next (`content-review` before
committing the strategy and research output, `website-review` once `website-builder` has changed
the site), and what the next session should re-litigate. Never report a
section as "done" that the user hasn't actually debated.
