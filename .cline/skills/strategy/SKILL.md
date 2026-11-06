---
name: strategy
description: "Develop or revisit the company's committed market strategy, held in strategy.md as nine decision sections built on the Play Bigger category framework: the disease, the false cures, the category, the cure, positioning, messaging, the stakes, the buyers and validation. Use when the user asks to work on strategy, category design, positioning, messaging, message house, buyers or personas, or to \"challenge my assumptions\" or explore options without deciding. Bootstrap walks the framework once; every later run is a conversation over a short ranked agenda, one issue per turn, and every decision not on the agenda stands. DO NOT USE FOR: evidence gathering or company_specification.md maintenance (company-spec), status or next-actions briefings (cmo), finding content gaps (content-radar), writing a specific content piece from a topic (content-writer), page copy, page structure or which page argues what (website-builder)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; no network or API keys needed."
metadata:
  author: eusholli
  version: "4.0.0"
---

# Strategy: the committed market strategy

Builds `strategy.md` at the repo root. The document is nine sections following the Play Bigger
category framework, and it holds **decisions and nothing else**: no rationale paragraphs, no
falsifiers, no decision log, no dates inside a section. The argument behind a decision lives in the
dated interview archive, git, and `company_specification.md`; the reasons a decision changed are
there too. What stays here is what everyone else executes against.

Two consequences, and the second is what changed on 2026-09-15.

**Re-opening is the exception, not the loop.** A bootstrap interview walks the framework. An
existing decision is taken as correct until the user says otherwise.

**A revisit is a conversation, not a report.** The session is a peer arguing with the user about the
few things that are actually live, one at a time, in the order that matters. It is not an analysis
emitted in one turn and it is not a menu of all nine sections. That shape produced output the user
called unhelpful, and it made repetition structural: when a single turn has to carry the analysis,
the recommendations and the menu, every finding gets restated once per frame. The fix is the shape,
not a rule about prose.

## The evidence/decision split: read before anything else

| | `company_specification.md` | `strategy.md` |
|---|---|---|
| Role | Evidence twin: what is *true* | Decision document: what we *say and do* |
| Owner skill | `company-spec` | `strategy` (this skill) |
| Consumed by | this skill, all others | `cmo`, `website-builder`, `content-radar`, `content-writer`, `geo-audit` |

1. **No new facts here.** Every factual claim cites the spec's Source Ledger. This document carries
   no ledger of its own, and `verify` resolves its citations against the spec's. A fact discovered
   mid-interview is added to the **spec's** ledger by this session, then cited:
   `uv run .cline/shared/scripts/gtm.py ledger-add <wiki source page | url>` prints the `S#`.
   The ledgers are shared registers (`data-flow.md`), so a missing row is never a reason to park
   evidence for a `company-spec` session.
2. **A decision states itself.** One sentence, plus the constraint it puts on someone else's work,
   tagged per `evidence-rules.md` where it rests on evidence. No falsifier, no rationale paragraph,
   no "superseded on `<date>`". Nothing in this document points backwards.
3. **Claims are tracked here and nowhere else.** Which claims the company makes, where, and how well
   each is proven live in this document, read from `gtm.py site-read` rather than copied from the
   site. Proof status cites the spec's `[A#]` or `[S#]` row instead of restating the evidence, so the
   spec stays the single record of whether a claim is true and this document stays the single list
   of what we claim.
4. **This document governs, and nothing it decides is copied upstream.** The spec holds evidence
   and no decisions, so a decision changed here owes the spec nothing. Where the spec has drifted
   anyway, this session closes the mechanical part itself in Phase H's spec sync: a restated
   decision cut to a pointer, a broken pointer fixed, a figure swapped for the one a source this
   session ledgered reports. What remains is the analysis, a spec argument the new evidence
   changes: raise it in one line and, on the user's go, make it in this session under
   `company-spec`'s rules. `.cline/shared/references/data-flow.md` says why the arrow
   runs one way and why the sync does not reverse it.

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
| 6 | Messaging | the one story every channel executes: roof, bridge, spine, pillars with proof artifact and proof gap, terms we own | Play Bigger messaging |
| 7 | The Stakes | the economics, what it replaces, the four ICP layers, triggers, anti-ICP, the value ladder | phase 5 |
| 8 | Buyers | one profile per buying role we target, and the queries we must win | messaging matrix, four forces |
| 9 | Validation & Measurement | every test on one line with owner and kill criterion, plus the review cadence | measurement loop |
| 10 | Strategies | the plays: for each, the goal, the buyer, the competitors in that play, how we win, where we concede, the objective it moves and its stop rule | added 2026-11-03 |

**Section 10, Strategies.** Sections 1 to 9 are the one story. Section 10 lists the two to five
plays that execute it, because the user asked to see the strategies one by one with the
competitors each is fought against. A play is not a second story: its claims, pillars, terms and
buyers come from sections 5 to 8 and it adds none. It is appended last so the nine sections keep
their numbers and every cross-document reference stays true. A document without it still passes
`verify`, with a warning. It is filled only in a conversation with the user, one play per turn, the
same as any other section; a scheduled or unattended run that finds it missing raises it on the
agenda and writes nothing. A campaign plan names the play it carries (`cmo`, "A launch or
campaign plan").

Dunford's positioning half feeds sections 5 and 7 and is not repeated: the alternatives in 2 are the
Dunford step 1 answer, the attributes in 4 are step 2, the value ladder in 7 is step 3, the ICP
layers in 7 are step 4, the frame in 5 is step 5.

Frameworks are loaded, never re-derived by memory: `category-design.md` for phases 1 to 5,
`positioning.md` for 5 and 7, `desire-mechanism.md` for the desire ladder, mechanism block and
grunt test used in 4 and 6, `icp-and-channels.md` for 7 and 8, `buyer-questions.md` for 8,
`evidence-rules.md` always, `writing-style.md` always because it governs every line of prose here.

## Phase 0: preconditions, inputs, and the agenda

1. Hard-require `company_specification.md` at the repo root. Missing means stop and point at
   `company-spec`; there is no mock fallback, because a strategy invented without evidence is the
   failure this repo exists to prevent. **Retire check:**

   ```bash
   uv run .cline/shared/scripts/gtm.py verify --file company_specification.md
   ```

   A retention failure (stale `last_reviewed`, an overdue `[A#]`, a stale-and-cited `[S#]`, the word
   budget) means the evidence this session would decide from is out of date. Fix it here, before
   deciding anything: load `company-spec`'s `SKILL.md` and run its Retire pass over the evidence
   this session needs, in this session. Tell the user in one line that you are doing so and what
   it covers; if they would rather defer it, proceed only on their explicit sign-off that the
   specific evidence still holds.
2. **Read the spec in full**, then the shared references the session's scope needs (list above). If
   `research/<slug>/wiki/signal-report.md` exists, read it first and in full: it is the vault's one
   output, it says what the market is saying, and its `## What this means for us` proposes changes
   the session either adopts or declines on the record. Then `research/<slug>/wiki/index.md`, and
   drill into the pages the scope touches. A fact cited from the wiki enters this document through
   rule 1: `ledger-add` the wiki's source page, then cite the `S#` it prints.
3. **Read the decision records, then the archive.** `uv run .cline/shared/scripts/gtm.py
   records --doc strategy` prints each section's words against its cap and its record counts. When
   an agenda item opens on a section, `records --doc strategy --section N` loads that section's
   active records and the record each one replaced. That is where the rationale and the concessions live
   now, so a session that skips it re-argues settled decisions. The interview archive under
   `research/<slug>/strategy/interviews/` is the cold tier: read the newest file and everything
   since the last commit to `strategy.md`, and go deeper only when a record points there.
4. **Ingest console interviews.** Every file under `research/<slug>/strategy/interviews/console/`
   whose frontmatter says `status: pending-ingest`. Colleagues talked to the read-only strategy
   console, retired on 2026-11-06; the server wrote each transcript, and the console had no write
   tool, so nothing in that directory has touched a company file. No new ones arrive (colleagues now
   talk to the team on the panel's Team page), so once the last are ingested this step finds none. Summarize each into this session's archive entry: who said it, in what role,
   which section it implicates, and which points are genuinely new against the spec rather than
   restatements of it. Take nothing on trust: internal opinion is `[Assumption]` until sourced,
   whoever said it. Offer each `## References offered` URL to
   `uv run .cline/shared/scripts/gtm.py wiki-inbox --urls <url> ...`, `ledger-add` anything that becomes
   cited evidence, set each file to `status: ingested` with the date, and carry
   the list into the handoff.
5. **Read what the site says.** The shipped pages in `website/` are what this company says in
   public, and on what is said they win over every document (`.clinerules/02-website.md`). Read them
   before building the agenda, against the decisions this document holds:

   ```bash
   uv run .cline/shared/scripts/gtm.py site-read --site website      # what the site says, ~3KB
   uv run .cline/shared/scripts/gtm.py seo-check --site website      # what the site publishes
   ```

   `site-read` walks the live routes and prints the headings, the copy and the calls to action as
   one readable block. It is the site's own words, not a document describing them, which is the
   whole reason it is the input here.

   This document holds the story and the buyers, not the site, so **a page that words things
   differently corrects nothing here.** Wording, emotion, order and which page argues what belong to
   `website-builder`, and they are meant to vary by buyer and by occasion. The site raises a strategy
   question only when a page leaves the guardrails: it makes a claim, leads on a pillar or uses a term
   this document has not decided, or speaks to a buyer section 8 does not hold. That is one agenda
   line, "strategy change, or page choice?", and the user decides. A strategy session reads the site
   and writes this document; it never edits the site and never records a page decision.

   Anything the site raises that is not this session's to settle (a claim drifting on a page, a
   link into a 404, a page whose argument no longer lands) is a concern: one line in the report,
   beside the work, and the user decides. Concerns never become gates, and nothing in this step
   blocks the session.
6. **Read the open questions.** `research/<slug>/strategy/open-questions.md`, if it exists. It is
   what the last session stopped in the middle of, and every item on it is a candidate for this
   session's agenda. A session that skips it re-derives what the user already argued once.
7. **Branch, and this is the whole shape of the run.**
   - **No `strategy.md`: bootstrap.** Walk sections 1 to 10 in order, interviewing as you go.
   - **`strategy.md` exists: revisit.** Build the agenda, settle the mode, then open the first
     item.

### The agenda

**Not a list of the nine sections.** Two to five live issues, ranked by what it costs to be wrong
about them, drawn from what this session's inputs actually raise: the user's own framing, the open
questions carried forward, a contradiction between the site and the document, a competitor move, a
test whose result landed. A section nothing has disturbed does not appear, because putting it on
the agenda invites work that has no reason to happen.

One plain-language line each, no section numbers, then the mode question. Not the whole agenda
argued in one turn:

```
Here is what I think is live, most expensive to be wrong about first:

1. <the issue, in a sentence a stranger would follow>
2. <...>
3. <...>

Do you want to explore these or decide them? I'll start with the first unless you want a
different order.
```

Then stop. The user may reorder, add, or delete, and their answer sets the mode (below). If their
own framing already set it ("let's think through", "we need to settle"), name the mode in the
agenda's first line instead of asking, and open item 1 in the same turn.

**If nothing is live, say so and close.** A session with an empty agenda runs the gate, reports, and
ends. Finding work to justify the session is the failure this rule exists to prevent.

### Two modes: explore and decide

A revisit runs in one of two modes, and the user picks it. There is no default, because the cost
of the wrong one is high either way: a decide session forces a choice the company is not ready to
make, and an explore session leaves open what the user came to close.

- **Decide.** Each item closes on a recommendation and one question, and the user's answer is a
  decision.
- **Explore.** Each item opens up. Lay out the options, more than two where they exist, the
  trade-off of each, and which way you lean and why. Argue the counter-case as a consideration to
  weigh, never as a verdict. End on an open question, never a forced choice. An idea the user
  relays from a colleague is one more option to develop beside the others, not a proposal to rule
  on. Nothing is settled until the user says it is.

The mode holds for the session. The user switches it with one word ("explore", "decide") at any
turn, and the next turn takes the new shape. The bootstrap is not moded: it walks the framework to
a first set of decisions, and a section the user wants left open goes to `open-questions.md`.

### How each turn runs

One issue per turn. The turn has four parts and then it stops:

1. **What is at stake**, in a sentence: what breaks or costs money if we get this wrong.
2. **What we decided**, stated in full. Never by address. "We decided the category is named for the
   buyer's problem and not our mechanism, so the mechanism never leads" — never "§5
   says the mechanism is not the lead". Section numbers are machine vocabulary for `verify` and for
   the other skills; in conversation they make the point unreadable. Likewise never print `[S#]`
   or `[A#]` to the user: name the source and link it (`gtm.py render-refs [file] --refs S3 S7`).
3. **The strongest case against it**, argued properly, with the challenge patterns below. This is
   the whole value of the session. A turn that agrees with the current decision and stops has
   wasted the user's time; if the decision genuinely still holds, say what would have to change for
   it not to.
4. **The close the mode asks for.** Decide: a recommendation and one question. Explore: the
   options with their trade-offs, a leaning, and an open question. Then wait.

**No turn opens a second issue.** Each finding belongs to exactly one agenda item and is argued in
that item's turn, which is what makes restating it impossible rather than discouraged. Where a
later item genuinely depends on an earlier one, name the dependency in a clause and move on.

**The session ends when the user says it ends**, not when the agenda is exhausted. Anything still
open goes to `open-questions.md` per Phase H.

## The interview archive: archive first

`research/<slug>/strategy/interviews/YYYY-MM-DD.md` (topic suffix for a second session the same
day). With no decision log in the document, this archive is the **only** record of why a decision
changed, which makes the discipline load-bearing rather than tidy:

- **Append before you reply, and keep it short.** The user's verbatim input, then a few lines:
  which agenda item it belongs to, what it changed, which challenge pattern you applied and how they
  answered. At each substantive input rather than at the end, so a dead session loses nothing.
- **An append, never an essay.** One agenda item's exchange is a handful of lines. The archive
  records what was said and settled; it does not restate the argument the conversation just had, and
  a finding argued in the session appears here once.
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
   it over. In explore mode, state both readings and what each would mean, and leave the weighing
   to the user rather than asking for a reconciliation.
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

## Bootstrap: sections 1 to 10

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
7. **Section 6, Messaging.** The one story, which every channel executes and the home page renders
   for everyone: the roof, the bridge that disqualifies each alternative, the spine, three pillars
   each with its proof artifact and its proof gap, and the terms we own. `desire-mechanism.md`
   supplies the ladder, the mechanism block and the grunt test.

   **The spine** is the order of the argument, as the beliefs a stranger has to come to hold, one
   line each: the shift, the problem it opens, why the fixes on offer fall short, what we do, what
   changes. It is never a script. A spokesperson, a page and a film each say it in their own words.

   **Claims and constraints, never strings.** No H1, no subheadline, no button label, no route, no
   navigation item, no fold rule and no per-persona line belongs in this document or any other
   section of it. Those are executions, and they live in the channel that renders them: the site is
   the statement of record for what it says, and the only place a page string is decided. A string
   written here would sit above the page that renders it, so every later wording change would become
   a positioning question by construction. What section 6 commits is the claim and the order of the
   argument, which survive any rewrite. How a fold or a page puts them for a buyer is
   `website-builder`'s, recorded in `research/<slug>/website/decisions/`.

   **Terms we own** is a table of term, meaning and the near-synonyms that stand in for it, because
   that third column is what `brand-kit.json`'s `voice.lexicon` reads and what `verify` warns on. It
   carries no pointer to a section or a date inside itself. **It is the master of every claim's
   wording.** When a figure changes, the old one moves into the third column, bare as well as in
   its phrases (`40%`, `40% faster`), and `gtm.py claims-sweep` then finds every live copy of it
   in the spec, `research/` and the site. Terms we refuse are not decided here:
   `brand-contract.md` §2.3 owns the refused list, which keeps this document to what we are saying.
   Nor does a session push one there because a rival uses a word: a term the whole market uses is
   part of the landscape.
8. **Section 7, The Stakes.** Why the economic buyer cares now: the money frame, what the product
   replaces, the value ladder run three "so what" steps deep until it touches a P&L line, the four
   ICP layers, the trigger events, the anti-ICP with the answer to give an inbound one, and what the
   chosen frame costs us.
9. **Section 8, Buyers.** The people the company sells to, one profile per buying role it
   targets. Section 7 says which companies; this section says which people inside them, and what has
   to happen for each to want us. Every execution in every channel declares the buyer it serves
   (`serves: <buyer-id>`), or `serves: company` when it renders the one story to everyone, as the home
   page does. Start with one buyer when the evidence supports one: a buyer added to fill out a matrix
   is a demographic, not a decision.

   Each buyer is a `### <Buyer>` heading, whose slug (lower case, hyphenated) is the id `serves:`
   names, then a two-column table with these five rows. `buyer-questions.md` holds the four forces.

   | Field | What it holds |
   | --- | --- |
   | Who | the role, and their job in the deal: decides, signs, champions or blocks |
   | The moment | the struggling moment that starts the search, and the triggers that bring it on |
   | Forces | the push of today, the pull of the new, the anxiety about switching, the habit that holds |
   | What they must believe | the pillar that leads for them, the proof they need, and its proof gap |
   | How we work with them | what we offer this buyer, and the one thing we ask them to do |

   Then **one table of the queries we must win**: the query as the buyer types it, who it `serves`
   (a buyer id, or `company` for a category query), and the argument that answers it. That table is
   the GEO/SEO target list `geo-audit` measures; name beside it any query never to optimise for
   alone, such as a brand name another referent owns. It names arguments, never pages, so a later
   slug or title change obliges no edit here.

   No page, route, section order, fold or button belongs in this section. Which page carries which
   argument for which buyer is `website-builder`'s call, and a page that says it better than this
   section describes owes this section nothing.
10. **Section 9, Validation & Measurement.** One line per test: what it tests, the owner, and the
    kill criterion. Minimum set is the five-customer-calls test, the sales-call transcript test, and
    the measurement loop. Then the cadence: how often this document is reviewed, and which event
    overrides the calendar.
11. **Section 10, Strategies.** One play per turn, two to five in all, in the template's block. Name
    the competitors this buyer weighs us against in the play from section 2's alternatives and the
    harvest, and concede where one of them is better. Each play's stop rule also goes into section 9.

A `strategy.md` written before section 10 existed gets it as an agenda item in its next revisit,
ranked like any other; nothing writes it outside that conversation.

## Revisit: the agenda, one item at a time

1. Build the agenda, settle the mode, and open item 1 (Phase 0 step 7).
2. Run each item as its own turn, in the shape "How each turn runs" sets out, pulling that item's
   framework questions from the bootstrap list above and arguing the strongest case against the
   standing decision. In decide mode, the user then decides. In explore mode, the item stays open
   unless the user announces a decision.
3. Anything not on the agenda is not opened, not read aloud and not edited.
4. Archive each exchange as it happens.
5. Continue until the user stops the session. Then Phase W and the handoff below.

A decision the user reaffirms is a good outcome and costs one turn. Record it as reaffirmed in the
archive and move to the next item, rather than treating the turn as wasted and looking for a change
to justify it.

## Phase W: write, and run the gate

**Records first, then a fresh render.** The memory is the decision records, one file per
decision under `research/<slug>/strategy/decisions/<id>.md`, and `strategy.md` is what the active
records render to. Size follows the number of live decisions, not the number of sessions.

1. **Write or supersede a record for every decision the session settled.** A decision is settled
   when the user states it as theirs; a leaning they did not object to is not one, and an explore
   session that settled nothing writes no record. Frontmatter: `id`,
   `section` (the `##` number), `status` (`active`, `background` or `superseded`), `supersedes`
   (the old id, when it replaces one), `date`, and `anchor`, a short verbatim phrase the rendered
   decision must contain. Body: the decision as a paragraph `strategy.md` can use nearly verbatim,
   then `## Rationale`, `## Concessions` and `## What it replaced`. A record is never edited after
   the session that wrote it. A changed decision is a new record, and the old one flips to
   `superseded`. Where the new record keeps the old block ("kept as the table", "kept verbatim"),
   re-anchor the superseded record to the phrase that changed and is now gone, never the heading the
   two share: an anchor both records contain makes the gate warn for good.
2. **Render `strategy.md` fresh from the active records, section by section.** Write each section
   as the decisions it holds and nothing else: no rationale, no price, no concession, no history.
   Those sit in the record. The document has no room for its own argument, so an argument never
   goes into the render.
3. **Stay inside the section caps, and check the render before demoting anything.** A section is
   usually over cap because prose no active record still owns survived a supersession: step 2 forbids
   rationale, concessions and history in the render, and those are what a superseded record leaves
   behind. Trace each paragraph to the active record that owns it and drop what nothing owns. The
   anchor check will not find this: it tests one phrase per record, so a superseded record's other
   prose stays with no warning. Only if the section is still over is it a choice about what matters:
   `records --doc strategy --demote <id>` moves the least load-bearing decision to `background`,
   which drops it from the render and keeps it on disk, and `--promote <id>` is the inverse. Say
   aloud which one and why. Never shave words to fit. A reworded sentence that says the same thing
   is the failure this design retires. `records --new <id> --section <key> --anchor "<phrase>"`
   writes the record itself, body on stdin, and flips the `--supersedes` target in the same call.
4. **A decision the user reaffirms** writes no new record. A one-line note in the archive entry
   is enough.

Rendering is a required final phase. A session that wrote records and left `strategy.md`
unrendered has not finished, and `verify` warns on every active record whose anchor is missing
and every superseded one still present.

Run the gate:

```bash
uv run .cline/shared/scripts/gtm.py verify --file strategy.md
```

What it checks here: every statistic tagged, every `[S#]` resolving against the spec's ledger (this
document carries none of its own), no slop vocabulary, no style violations, contiguous numbered
sections with no dangling self-reference, and the **advisory** retention gates: the 4,150-word
prose budget, a cap on each section, and the anchor check between records and render. They warn and
do not fail, by design, because a gate that blocks a commit over readability pushes a session into
shaving prose to hide it. Decide aloud which record is demoted instead.

`--links` is deliberately not run here. Link liveness is checked on the spec's own verify run, since
the shared ledger lives there.

Two gotchas that apply directly (`AGENTS.md`): keep every number and its tag on the
**same physical line**, because the untagged-statistic check is per line rather than per sentence,
and avoid bare `---` rules in section bodies because they fragment which heading a failure is
attributed to.

The document's frontmatter, preamble and heading tree are in `references/strategy-template.md`.
Load it at bootstrap and whenever a render has to rebuild the skeleton.

## Phase H: settle and hand off

1. **Spec sync, before the pins.** A session that changed a decision or ledgered a source can
   leave the spec saying something the conversation already settled. Close that here rather than
   parking it for a `company-spec` session that would only copy it across. Three edits, and only
   these:

   | Drift in `company_specification.md` | Edit | Spec `version` |
   |---|---|---|
   | A strategy decision restated (a date, a bar, a term) | cut it to a one-line pointer to the `strategy.md` section that holds it | unchanged |
   | A pointer to a strategy section that moved or was renamed | fix the pointer | unchanged |
   | A figure or fact a source ledgered this session supersedes | swap the figure and its `[S#]`, nothing around it | bump |

   Grep the spec for the decisions and figures this session changed to find them. Move
   `last_reviewed`, append one row to `research/<slug>/spec/review-history.md` with "strategy
   sync" in the Investigated column, and run `verify --file company_specification.md`. The test is
   whether the edit is "replace X with Y" with both already on record. When the new figure changes
   the argument around it (a verdict, a competitor's tier, a ranking), the swap is still made here
   and the argument is raised with the user in one line; on their go, load `company-spec`'s
   `SKILL.md` and make it in this session. Ledger hygiene and the Retire pass follow
   `company-spec`'s rules wherever they run.
2. **Version and pins.** Bump `version` if this session changed a decision; a reword or a
   trim moves `last_reviewed` only. `verify` compares every `strategy_ref` and `derived_from`
   pin on a downstream document against that version, so a bump is how the brand documents and
   the operating plan learn the strategy moved, and a reword stales none of them. Re-pin
   `derived_from` to the spec's current version, which now includes the sync, so this document
   never leaves the session pinned behind its own edit. A bump stales the brand contract's
   `strategy_ref` and the operating plan's `derived_from`; this session knows it, so it offers to
   reconcile each now (step 4 says how) rather than leaving the warning for whoever runs `verify`
   next. Nothing is blocked.

   **If this session retired a figure,** run `uv run .cline/shared/scripts/gtm.py claims-sweep`
   (`verify` on `strategy.md` prints the first dozen hits too). A hit in the spec is fixed by the
   sync above. Fix the rest here too, each under the rules of the skill that owns its file (the
   brand contract's lexicon under `brand-kit`, a plan under `cmo`, a page under
   `.clinerules/02-website.md`). Where a fix is more than "replace X with Y", show the user the
   hits grouped by file and let them say which to make now and which to defer.
3. **Console report.** For every transcript ingested at Phase 0 step 4: what happened to it, which
   points were adopted, deferred or declined and why, which URLs went to the wiki or the spec's
   ledger, and the participant's name. Someone who spent twenty minutes arguing with the console
   should read one paragraph and see where their argument landed, including when the answer is no.
4. **Handoff note.** Which skills consume what: `website-builder` reads Positioning, Messaging and
   the buyer each page serves; `content-radar` and `content-writer` read The Disease, The False
   Cures, Messaging and Buyers; `geo-audit` measures the queries we must win in Buyers; `cmo` plans
   against all of it and reports any buyer no execution serves. A session that changed a decision left the operating plan's `derived_from` pin stale, which
   is an amendment trigger. Whenever one changed, offer to run the amendment now, loading `cmo`'s
   `SKILL.md` in Plan mode, and the brand contract's re-pin under `brand-kit`'s divergence check.
   Name either as a next session only if the user chooses to defer it.
   Name the two review gates: `content-review` gates the `strategy.md` and `research/` changes before
   any commit, and `website-review` gates site output later. Repeat any stale-spec flag from Phase 0.
5. **Carry the open questions forward.** Write `research/<slug>/strategy/open-questions.md`: every
   agenda item the session opened and did not settle, every item it never reached, and anything the
   conversation raised that needs evidence before it can be argued. An item explored rather than
   decided carries its options and the leaning, so the next session starts from them. Drift the
   spec sync closed never lands here. One or two lines each, in the
   same plain language the conversation used, with the date it was raised and what would settle it.
   Delete what this session closed. Phase 0 step 6 reads this file first, which is what makes
   stopping early safe rather than lossy.

## Reporting back

Short, and mostly already said. The conversation carried the analysis, so the close does not repeat
it: name what was settled, what stands, and what went to `open-questions.md`, each once. Add only
the things the conversation had no turn for: whether `verify` passed and whether the advisory word
budget was exceeded, what the spec sync changed (one line, as done, not as a handoff), any
analysis or divergence the user chose to defer (and to which skill), what became of each console transcript,
and which review gate runs next (`content-review` before committing, `website-review` once
`website-builder` has changed the site).

Never report a decision as settled that the user has not agreed to, and never re-argue in the close
a point the conversation already settled.
