---
name: strategy
description: "Develop or revisit the company's committed market strategy, held in strategy.md as nine decision sections built on the Play Bigger category framework: the disease, the false cures, the category, the cure, positioning, messaging, the stakes, website direction and validation. Use when the user asks to work on strategy, category design, positioning, messaging, message house, website strategy or direction, or to \"challenge my assumptions\". Bootstrap walks the framework once; every later run is a re-open list where only the decisions the user names are debated and every other decision stands. DO NOT USE FOR: evidence gathering or company_specification.md maintenance (company-spec), status or next-actions briefings (cmo), finding content gaps (content-radar), writing a specific content piece from a topic (content-writer)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; no network or API keys needed."
metadata:
  author: eusholli
  version: "2.0.0"
---

# Strategy: the committed market strategy

Builds `strategy.md` at the repo root. The document is nine sections following the Play Bigger
category framework, and it holds **decisions and nothing else**: no rationale paragraphs, no
falsifiers, no decision log, no dates inside a section. The argument behind a decision lives in the
dated interview archive, git, and `company_specification.md`; the reasons a decision changed are
there too. What stays here is what everyone else executes against.

The consequence worth stating plainly, because it is what changed on 2026-09-14: **re-opening is
the exception, not the loop.** A bootstrap interview walks the framework. Every later session asks
what the user wants to re-open and debates only that. An existing decision is taken as correct
until the user says otherwise.

## The evidence/decision split: read before anything else

| | `company_specification.md` | `strategy.md` |
|---|---|---|
| Role | Evidence twin: what is *true* | Decision document: what we *say and do* |
| Owner skill | `company-spec` | `strategy` (this skill) |
| Consumed by | this skill, all others | `cmo`, `website-builder`, `content-radar`, `content-writer`, `geo-audit` |

1. **No new facts here.** Every factual claim cites the spec's Source Ledger. This document carries
   no ledger of its own, and `verify` resolves its citations against the spec's. A fact discovered
   mid-interview is appended to the **spec's** ledger first, then cited.
2. **A decision states itself.** One sentence, plus the constraint it puts on someone else's work,
   tagged per `evidence-rules.md` where it rests on evidence. No falsifier, no rationale paragraph,
   no "superseded on `<date>`". Nothing in this document points backwards.
3. **This document governs execution.** Where it and the spec's §6 or §8 diverge, the strategy wins
   for execution, and the spec edit is proposed to the user in the handoff rather than made here.

**Never regenerate a section the user has not asked to re-open.** Every line exists because it was
debated, either in this session or in the one that committed it.

## The nine sections

Headings are the framework's own vocabulary, numbered so `verify`'s contiguous-numbering check
works and so a cross-document reference can name either the number or the section.

| § | Heading | Holds | Framework work |
|---|---|---|---|
| 1 | The Disease | the named enemy, the first-principles arithmetic, the second-order effect, the contrarian POV | Play Bigger phase 1 |
| 2 | The False Cures | the ranked alternatives and why each architecture is incapable rather than worse | phase 2 |
| 3 | The Category | the name, the create-or-win verdict with its price, the blueprint is / is not / rules, the lightning strike | phase 3 |
| 4 | The Cure | what it is, the mechanism, unique attributes with true?/durable? verdicts | phase 4 |
| 5 | Positioning | the positioning statement, the one-liner, the market frame and what it costs | Dunford 5 |
| 6 | Messaging | roof, bridge, pillars with proof artifact and proof gap, persona renders, terms we own, the fold constraints, the elevator pitch | Play Bigger messaging |
| 7 | The Stakes | the economics, what it replaces, the four ICP layers, triggers, anti-ICP, the value ladder | phase 5 |
| 8 | Website Direction | the arguments and when each publishes, the buyer-query map, GEO/SEO targets, conversion decisions, the fix-first list | handoff contract |
| 9 | Validation & Measurement | every test on one line with owner and kill criterion, plus the review cadence | measurement loop |

Dunford's positioning half feeds sections 5 and 7 and is not repeated: the alternatives in 2 are the
Dunford step 1 answer, the attributes in 4 are step 2, the value ladder in 7 is step 3, the ICP
layers in 7 are step 4, the frame in 5 is step 5.

Frameworks are loaded, never re-derived by memory: `category-design.md` for phases 1 to 5,
`positioning.md` for 5 and 7, `desire-mechanism.md` for the desire ladder, mechanism block and
grunt test used in 4 and 6, `icp-and-channels.md` for 7 and 8, `buyer-questions.md` for 8,
`evidence-rules.md` always, `writing-style.md` always because it governs every line of prose here.

## Phase 0: preconditions, inputs, and the re-open list

1. Hard-require `company_specification.md` at the repo root. Missing means stop and point at
   `company-spec`; there is no mock fallback, because a strategy invented without evidence is the
   failure this repo exists to prevent. **Retire check:**

   ```bash
   uv run .cline/shared/scripts/gtm.py verify --file company_specification.md
   ```

   A retention failure (stale `last_reviewed`, an overdue `[A#]`, a stale-and-cited `[S#]`, the word
   budget) means the evidence this session would decide from is out of date. Do not fix it here.
   Route to a `company-spec` Retire pass first, or proceed only on the user's explicit sign-off that
   the specific evidence this session needs still holds.
2. **Read the spec in full**, then the shared references the session's scope needs (list above). If
   `research/<slug>/wiki/signal-report.md` exists, read it first and in full: it is the vault's one
   output, it says what the market is saying, and its `## What this means for us` proposes changes
   the session either adopts or declines on the record. Then `research/<slug>/wiki/index.md`, and
   drill into the pages the scope touches. A fact cited from the wiki enters this document through
   rule 1: cite the original source, appended to the spec's ledger first.
3. **Read the session archive.** Everything under `research/<slug>/strategy/interviews/`, at
   minimum the newest file and everything since the last commit to `strategy.md`. This is where the
   reasoning lives now that the document holds none, so a revisit that skips it is arguing from
   memory.
4. **Ingest console interviews.** Every file under `research/<slug>/strategy/interviews/console/`
   whose frontmatter says `status: pending-ingest`. Colleagues talked to the console; the server
   wrote the transcript, and the console has no write tool, so nothing in that directory has touched
   a company file. Summarize each into this session's archive entry: who said it, in what role,
   which section it implicates, and which points are genuinely new against the spec rather than
   restatements of it. Take nothing on trust: internal opinion is `[Assumption]` until sourced,
   whoever said it. Offer each `## References offered` URL to
   `uv run .cline/shared/scripts/gtm.py wiki-inbox --urls <url> ...`, append anything that becomes
   cited evidence to the spec's ledger, set each file to `status: ingested` with the date, and carry
   the list into the handoff.
5. **Read what the site says, because the site is the source of truth.** The shipped pages in
   `website/` are what this company says in public, and they win over every document that describes
   them (`.clinerules/02-website.md`). Read them before the re-open list, against the decisions this
   document holds:

   ```bash
   uv run .cline/shared/scripts/gtm.py site-read --site website      # what the site says, ~3KB
   uv run .cline/shared/scripts/gtm.py seo-check --site website      # what the site publishes
   ```

   `site-read` walks the live routes and prints the headings, the copy and the calls to action as
   one readable block. It is the site's own words, not a document describing them, which is the
   whole reason it is the input here.

   Where the site and `strategy.md` diverge, **`strategy.md` is what gets corrected**, in this
   session, without an approval cycle. That is rule 2 of `.clinerules/02-website.md`, and it is the
   reverse of how this document used to be treated. Where the site says something this document has
   never decided, that is a decision to record rather than a page to change. A strategy session reads
   the site and writes documents; it does not edit the site.

   Anything the site raises that is not this session's to settle (a claim drifting on a page, a
   link into a 404, a page whose argument no longer lands) is a concern: one line in the report,
   beside the work, and the user decides. Concerns never become gates, and nothing in this step
   blocks the session.
6. **Branch, and this is the whole shape of the run.**
   - **No `strategy.md`: bootstrap.** Walk sections 1 to 9 in order, interviewing as you go.
   - **`strategy.md` exists: revisit.** Print the re-open list and stop. Nothing is debated until
     the user names it.

### The re-open list

One line per section, the section number, and the current answer in a sentence so the user can see
what the document says before choosing:

```
1. The Disease: <the named enemy and the arithmetic, one line>
2. The False Cures: <the ranked alternatives, one line>
...
9. Validation & Measurement: <the tests and cadence, one line>

Which of these do you want to re-open? Anything you do not name stands as it is.
```

If the user names a section, run only that section's framework questions from the table above,
plus the challenge patterns below. If they name nothing, the session is verification only: run the
gate, report, and close. Say so plainly rather than finding work.

## The interview archive: archive first

`research/<slug>/strategy/interviews/YYYY-MM-DD.md` (topic suffix for a second session the same
day). With no decision log in the document, this archive is the **only** record of why a decision
changed, which makes the discipline load-bearing rather than tidy:

- **Write the entry before you reply.** Append the user's verbatim input, then a short agent note:
  which section it touches, what it changed, and which challenge pattern you applied and how they
  answered. Not at the end of the session, at each substantive input, so a dead session loses
  nothing.
- **No decision lands without its entry.** A session that cannot write the archive does not change
  `strategy.md`. A session that decides nothing still writes one line saying so, which is what stops
  an empty session looking like a lost one.
- The archive is not `verify`-gated: verbatim input cannot be held to tag discipline, the same
  reasoning as `geo-audit`'s `citation-report.json`. `strategy.md` is the gated artifact.
- Company data, so it lives under `research/<slug>/`, never inside `.cline/`.

## The challenge patterns: apply in every stage

This is what makes it an interview rather than a questionnaire.

1. **The contradiction check.** Test every answer against the spec's evidence and say the collision
   out loud: "You want to lead with X; the spec's win evidence says Y [S#]. Reconcile." Never smooth
   it over.
2. **The devil's-advocate pass.** Once per section, argue the strongest opposing case: the closest
   competitor's pitch, the DIY build, and doing nothing.
3. **The concede-first rule.** Every pillar and every frame choice names where the alternative
   genuinely wins. A strategy that concedes nothing convinces no one.
4. **The proof-gap audit.** For every claim: what artifact backs it? Gaps are written down as gaps,
   and shipping a claim without its artifact is the user's decision with eyes open.
5. **The kill criterion.** Anything that goes into section 9 states the result that would stop it.

A decision's *falsifier* is no longer recorded in the document. Where the user needs to say what
would change their mind, it goes in the archive entry, and the thing they will come back with is
the evidence, not the row.

## Bootstrap: sections 1 to 9

Work in order. The order is not optional: category decision, then positioning, then messaging. A
message house built before positioning is locked produces generic copy, and positioning set before
the category decision means competing on price inside someone else's frame.

1. **Evidence briefing.** One screen: what the spec's evidence supports, the proof gaps that
   constrain what may be claimed, and the open questions whose answers would change the document.
   The user corrects this before anything is drafted on top of it.
2. **Section 1, The Disease.** Name the enemy, then the arithmetic under it in first principles
   (`first-principles.md`), then the second-order effect that decides what the customer's position
   costs in three years. Apply `category-design.md`'s POV tests: it names a problem the incumbent
   cannot say out loud, and a competitor can publicly disagree with it. A platitude fails both.
3. **Section 2, The False Cures.** The alternatives ranked by what actually happens if we do not
   exist, including status quo and DIY, then the architectural reason each one cannot solve the
   disease. Architecture, not score: "worse" is a feature argument and loses to a feature.
4. **Section 3, The Category.** The create-or-win test first, every time, re-litigated rather than
   rubber-stamped: a genuinely new problem, years of runway, market power to make others adopt the
   language. Record the verdict and its price. Then the blueprint (is / is not / the rules, each
   rule with what it disqualifies) and the lightning strike, or its reasoned rejection, with the
   date and what the checkpoint decides.
5. **Section 4, The Cure.** What it is, the mechanism, and the attributes through the true? and
   durable? filter. Anything true and durable is the position; true and copyable is a campaign;
   neither is a lie, and lies are cut.
6. **Section 5, Positioning.** The statement in `positioning.md`'s shape, the one-liner, and the
   frame decision with the rivals it puts us against and what it costs.
7. **Section 6, Messaging.** The roof, the bridge that disqualifies each alternative, three pillars
   each with its proof artifact and its proof gap, the persona renders, the terms we own, and the
   constraints any fold has to satisfy. `desire-mechanism.md` supplies the ladder, the mechanism
   block and the grunt test.

   **Claims and constraints, never strings.** No H1, no subheadline, no button label, no route, no
   navigation item belongs in this document or any other section of it. Those live in the site, which
   is the statement of record and the only place a string is decided. A string written here would sit
   above the page that renders it, so every later wording change would become a positioning question
   by construction. What section 6 commits is the constraint the rendering has to satisfy, which
   survives a rewrite.

   **Terms we own** is a table of term, meaning and the near-synonyms that stand in for it, because
   that third column is what `brand-kit.json`'s `voice.lexicon` reads and what `verify` warns on. It
   carries no pointer to a section or a date inside itself. Terms we refuse are not decided here:
   `brand-contract.md` §2.3 owns the refused list, which keeps this document to what we are saying.
8. **Section 7, The Stakes.** Why the economic buyer cares now: the money frame, what the product
   replaces, the value ladder run three "so what" steps deep until it touches a P&L line, the four
   ICP layers, the trigger events, the anti-ICP with the answer to give an inbound one, and what the
   chosen frame costs us.
9. **Section 8, Website Direction.** A recommendation, and it says so. The site is the statement of
   record, so this section holds no strings, no routes and no section orders. It says which arguments
   we think have earned a public surface, what evidence would support each, the query map naming the
   argument that answers each query, and the GEO/SEO targets `geo-audit` measures. The site is free to
   disagree with all of it, and when it does, §8 is what gets corrected.

   **Read the site first.** `uv run .cline/shared/scripts/gtm.py site-read --site website` prints what
   the pages say. Compare the recommendation against it. An argument the site already makes, in better
   words than this section describes, is the site winning: §8 adopts the shipped version. An argument
   the site contradicts is a recommendation to re-argue with the user. An argument nowhere on the site
   is a recommendation still standing, and it stays here as one.

   **Never ask the site to hedge.** An argument whose artifact is not ready yet is still an argument
   this company holds, so it either holds the floor at a page that makes it or it waits as a `wip`
   route no reader reaches. `.clinerules/02-website.md` holds that doctrine: a claim published before
   its artifact exists is published at full strength, and gets stronger when the artifact lands.
10. **Section 9, Validation & Measurement.** One line per test: what it tests, the owner, and the
    kill criterion. Minimum set is the five-customer-calls test, the sales-call transcript test, and
    the measurement loop. Then the cadence: how often this document is reviewed, and which event
    overrides the calendar.

## Revisit: the named sections only

1. Print the re-open list and wait (Phase 0 step 5).
2. For each section the user names, run its bootstrap questions from the list above, with the
   challenge patterns. Present the current answer, the case for changing it, and the case for
   leaving it, then let the user decide. An unchanged decision costs one exchange and is worth
   having, because the alternative is a document nobody has read since it was written.
3. Sections the user did not name are not opened, not read aloud, and not edited.
4. Archive every exchange as it happens. A decision that changes is one line in the document and a
   full entry in the archive.
5. Then Phase W and the handoff below.

## Phase W: write, and run the gate

**Edit in place, and only where the session decided.** Bootstrap scaffolds from the template below;
revisit makes precision edits to the named sections.

**Before writing, delete rather than accumulate.** This document has no room for its own history,
so: no sentence explaining what a decision replaced, no `[Inferred]` scaffolding left from an
earlier draft, no parenthetical aside about a version. If an argument is worth keeping and does not
belong in a decision sentence, it goes in the session's archive entry, and the write is a
replacement rather than an append. `gtm.py validate` prints the prose count and the advisory budget
where an overage costs readability and the fix is a cut, not a shave.

Run the gate:

```bash
uv run .cline/shared/scripts/gtm.py verify --file strategy.md
```

What it checks here: every statistic tagged, every `[S#]` resolving against the spec's ledger (this
document carries none of its own), no slop vocabulary, no style violations, contiguous numbered
sections with no dangling self-reference, and one **advisory** retention gate. The advisory is the
4,000-word prose budget: it warns and does not fail, by design, because a gate that blocks a commit
over readability pushes a session into shaving prose to hide it. Decide aloud what leaves instead.

`--links` is deliberately not run here. Link liveness is checked on the spec's own verify run, since
the shared ledger lives there.

Two gotchas that apply directly (`.clinerules/01-project.md`): keep every number and its tag on the
**same physical line**, because the untagged-statistic check is per line rather than per sentence,
and avoid bare `---` rules in section bodies because they fragment which heading a failure is
attributed to.

### The strategy.md template

```markdown
---
company: <name>
slug: <slug>
status: draft        # draft | committed
version: 1
derived_from: company_specification.md @ <spec last_reviewed>
last_reviewed: <date>
---

# <company>: Market Strategy

> Decision document. It states the latest agreed decisions and nothing else: no history, no
> argument. Evidence lives in `company_specification.md`, and citations here resolve against its
> Source Ledger. The reasoning behind a decision, including what it replaced, is in
> `research/<slug>/strategy/interviews/`.

## 1. The Disease
## 2. The False Cures
## 3. The Category
### The blueprint: is / is not / rules
### The lightning strike
## 4. The Cure
## 5. Positioning
## 6. Messaging
### The roof
### The bridge
### Pillars: proof artifact and proof gap each
### Per-persona renders
### Terms we own
### What the fold must satisfy
## 7. The Stakes
## 8. Website Direction
## 9. Validation & Measurement
```

## Phase H: settle and hand off

1. **Divergence check.** Diff the decisions this session touched against the spec's §6 and §8.
   Where they moved, propose the spec edit to the user; the spec is the evidence of record and its
   analysis should not contradict a committed decision, but it changes only with the user's assent,
   in a `company-spec` session.

   **A divergence the user does not settle here is a concern, not a gate**: one line in the report
   naming the document that owes the edit and what the edit is, and the user decides whether to open
   that session. Nothing is queued and nothing is blocked. Bump `derived_from` if the spec moved during the session: `verify` compares it against the spec's
   `last_reviewed` and warns when the two disagree, and the same warning fires on the brand
   documents' `strategy_ref` pins, which is how a brand document learns the strategy moved.
2. **Console report.** For every transcript ingested at Phase 0 step 4: what happened to it, which
   points were adopted, deferred or declined and why, which URLs went to the wiki or the spec's
   ledger, and the participant's name. Someone who spent twenty minutes arguing with the console
   should read one paragraph and see where their argument landed, including when the answer is no.
3. **Handoff note.** Which skills consume what: `website-builder` reads Positioning, Messaging and
   Website Direction; `content-radar` and `content-writer` read The Disease, The False Cures and
   Messaging; `geo-audit` measures the GEO/SEO targets in Website Direction; `cmo` plans against all
   of it. A session that changed a decision left the operating plan's `derived_from` pin stale, which
   is an amendment trigger, so name a `cmo` Plan-mode session as the next step whenever one changed.
   Name the two review gates: `content-review` gates the `strategy.md` and `research/` changes before
   any commit, and `website-review` gates site output later. Repeat any stale-spec flag from Phase 0.
4. Summarize what changed, then end every session with this question, verbatim:

> "Are you happy to finalize this version, or would you like to continue the interview and research
> loop to refine it further?"

## Reporting back

Tell the user concretely: whether this was a bootstrap or a revisit; which sections were named and
which stood; the decisions committed, with the evidence tags behind them; which contradictions with
spec or site surfaced and how they were resolved; which console transcripts were ingested and what became of each; whether `verify` passed
and whether the advisory budget was exceeded; which review gate runs next (`content-review` before
committing, `website-review` once `website-builder` has changed the site); and what a next session
might want to re-open. Never report a section as decided that the user has not agreed to.
