---
name: strategy
description: "Develop or change the company's committed market strategy, held in strategy.md as nine decision sections built on the Play Bigger category framework (the disease, the false cures, the category, the cure, positioning, messaging, the stakes, the buyers, validation) plus the plays, and keep the market map that places every company the wiki follows against that strategy: rival, benchmark, adjacent or ignore. Use when the user asks to work on strategy, category design, positioning, messaging, buyers or personas, to place or re-place a competitor, to re-test the position after a market move, or to \"challenge my assumptions\" or explore without deciding. strategy.md is the current state: a session edits it in place and git is its history. DO NOT USE FOR: evidence gathering or company_specification.md maintenance (company-spec), facts about a company (wiki, intel), status or next-actions briefings (cmo), finding content gaps (content-radar), writing a content piece (content-writer), page copy, page structure or which page argues what (website-builder)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; no network or API keys needed."
metadata:
  author: eusholli
  version: "5.0.0"
---

# Strategy: the committed market strategy and the market map

Two files, both current state and neither a log.

- **`strategy.md`** at the repo root: nine sections following the Play Bigger category framework,
  plus the plays. It holds the decisions everyone else executes against, as they stand today.
- **`research/<slug>/strategy/market-map.md`**: one row per company the wiki follows, placed against
  the strategy. Where a company sits depends on what we claim and on what the company does now, so
  the map is derived from the two and re-placed whenever either moves.

**Git is the history.** There are no decision records, no rendered sections, no per-session
interview files and no decision log. Every change is a commit whose message carries the user's
words, so `git log -p strategy.md` answers "why did this change", and `git log -S "<phrase>"`
finds when a line arrived. What changed on 2026-11-09, and why: 111 records, 35 interview files and
a dated open-questions log had grown to thirteen times the size of the strategy itself. Sessions
took every old decision as correct, re-analysed nothing, and kept re-arguing positions the user
had settled. Competitors sat in three places, sorted by how they attack rather than by what we
claim. The records and interviews are frozen under `research/<slug>/strategy/archive/`, unread
unless the user points at them.

## The user decides

A request is the decision. When the user states a direction ("record Northwind as a benchmark",
"tokens go last", "drop the third play"), make the change, run the gate and commit. If you see a
problem, say it in one line beside the work: a contradiction with the spec's evidence, a proof gap,
a claim another company now makes too. Then carry on. Never restate the proposal, never argue the
counter-case unasked, never send the user to another agent or another session to get the edit made.

Agreed wording goes in verbatim (`memory/agreed-words-are-verbatim.md`). A line the user wrote or
agreed is not reworded to pass a rule; flag the problem and let them change it.

**Explore only when asked.** When the user says "explore", "think through", "challenge my
assumptions" or asks for options, lay out the options (more than two where they exist), the
trade-off of each and which way you lean, argue the strongest case against the standing decision,
and end on an open question. Nothing is settled until the user says it is, and an explore session
writes nothing to `strategy.md`. An idea relayed from a colleague is one more option to develop.

## The evidence/decision split

| | `company_specification.md` | `strategy.md` and the market map |
|---|---|---|
| Role | Evidence twin: what is *true* | Decision documents: what we *say and do*, and where each company stands against it |
| Owner skill | `company-spec` | `strategy` (this skill) |
| Consumed by | this skill, all others | `cmo`, `website-builder`, `content-radar`, `content-writer`, `geo-audit`, `enablement` |

1. **No new facts here.** Every factual claim cites the spec's Source Ledger, and `verify` resolves
   this document's citations against it. A fact found mid-session is added to the spec's ledger by
   this session, then cited: `uv run .cline/shared/scripts/gtm.py ledger-add <wiki source page | url>`
   prints the `S#`. Facts about a company (what it sells, what it launched, what it claims) live on
   its wiki page, which `intel` keeps; the map links the page and adds only the placement.
2. **A decision states itself.** One sentence, plus the constraint it puts on someone else's work,
   tagged per `evidence-rules.md` where it rests on evidence. No rationale paragraph, no dates, no
   "superseded on". The reason is in the commit message.
3. **Claims are tracked here and nowhere else.** Which claims the company makes, where, and how well
   each is proven, read from `gtm.py site-read` rather than copied from the site. Proof status cites
   the spec's `[A#]` or `[S#]` row instead of restating the evidence.
4. **This document governs, and nothing it decides is copied upstream.** The spec holds evidence and
   no decisions. Where the spec has drifted anyway, Phase H closes the mechanical part.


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
same as any other section; a scheduled or unattended run that finds it missing raises it in one
line and writes nothing. A campaign plan names the play it carries (`cmo`, "A launch or
campaign plan").

Dunford's positioning half feeds sections 5 and 7 and is not repeated: the alternatives in 2 are the
Dunford step 1 answer, the attributes in 4 are step 2, the value ladder in 7 is step 3, the ICP
layers in 7 are step 4, the frame in 5 is step 5.

Frameworks are loaded, never re-derived by memory: `category-design.md` for phases 1 to 5,
`positioning.md` for 5 and 7, `desire-mechanism.md` for the desire ladder, mechanism block and
grunt test used in 4 and 6, `icp-and-channels.md` for 7 and 8, `buyer-questions.md` for 8,
`evidence-rules.md` always, `writing-style.md` always because it governs every line of prose here.

## The market map

`research/<slug>/strategy/market-map.md` places every company the wiki follows. Frontmatter
`strategy_version`, the `strategy.md` version it was placed against, and `last_reviewed`. Then one
table:

| Column | What it holds |
| --- | --- |
| Company | `[Name](../wiki/companies/<slug>.md)`, the link that ties the row to its wiki page |
| What they sell | one line of fact from the wiki page, tagged where it carries a figure |
| Claim it touches | the claim of ours it meets: `Pillar N`, `§N` and a few words, or `-` for an ignore row |
| Relation | `rival`, `benchmark`, `adjacent` or `ignore` |
| Why | one sentence naming what decides the relation |
| Benchmark | for a benchmark, its own published figures and the bar we measure against; otherwise `-` |

The four relations, and what each lets the rest of the team do:

- **rival**: the buyer weighs us against it for the same budget, and it makes the claim we make. It
  gets a battlecard (`research/<slug>/battlecards/<slug>.md`), and copy may answer it.
- **benchmark**: it overlaps a claim of ours, and we measure ourselves against its numbers, but we
  never message or position against it. Public copy does not name it. A benchmark row may carry the
  user's own sentence about it, verbatim, in Why.
- **adjacent**: it sells near us and could move. Watch it; say what move would change its row.
- **ignore**: it shares words with us, not buyers.

`uv run .cline/shared/scripts/gtm.py market-map` prints the map by relation, and `market-map --check`
gates it; `verify --file strategy.md` runs the same check. It fails on a relation outside the four,
on a duplicate row, and on a row naming a pillar or section `strategy.md` does not hold. It warns on
a company the wiki follows that the map does not place, on a rival with no battlecard, and on a
benchmark company named in the website's source, content or `llms.txt`. An ignored company may be
cited as evidence, since citing a survey is not messaging against its publisher.

The spec's §7 carries evidence about competitors, not their placement; it points at this map. A
company's wiki page carries facts and none of our judgment about it.

## The re-test pass

Run it when the user changes a claim, position, pillar or play, when the signal report or `intel`
says a company changed, and on request ("re-test the position"). It is how a placement stays
derived rather than remembered.

1. For each Position attribute in §4 and each pillar in §6 the change touches: is it still true,
   still durable, and who on the map now claims it too? Read the map rows and, for any company that
   moved, its wiki page.
2. Re-place every company whose row the answer changes: relation, claim, why, benchmark figures.
3. Show the user one diff: the claims whose verdict moved, and the rows that moved, one line each.
   A pillar's agreed wording is flagged, never changed.
4. Apply what the user states, in both files, and commit as Phase W says.

A re-test that moves nothing says so in one line and writes nothing.

## Phase 0: what to read

Read only these by default:

1. `strategy.md`, in full.
2. `research/<slug>/strategy/market-map.md`, if it exists.
3. `research/<slug>/wiki/signal-report.md`, if it exists: what the market is saying now, and its
   `## What this means for us`, which names companies that changed.
4. `research/<slug>/strategy/open-questions.md`, if it exists: the live questions, by topic.

Pull the rest only when the work needs it: a spec section with `gtm.py spec --sections N`, a wiki
page for a company being placed, `gtm.py site-read --site website` when a claim's public wording is
in question, `gtm.py recall <terms>` for a past position, and the framework references above for the section in
hand.

Hard-require `company_specification.md`; missing means stop and point at `company-spec`. A spec whose
`verify` fails on retention (stale `last_reviewed`, an overdue `[A#]`, a stale-and-cited `[S#]`) is
named in one line, and the session goes on unless the user wants it fixed first.

**What the site raises.** This document holds the story and the buyers, not the site, so a page that
words things differently corrects nothing here. The site raises a strategy question only when a page
leaves the guardrails: a claim, pillar or term this document has not decided, or a buyer section 8
does not hold. Name it in one line, "strategy change, or page choice?", and the user decides. This
session never edits the site.

Then do what the user asked. With no `strategy.md`, bootstrap. With one and no request beyond "let's
work on strategy", say in a few lines what the signal report and the open questions raise, most
expensive first, and ask which to take.

## Bootstrap: sections 1 to 10

Interview as you go, one section per turn. The order is not optional: category decision, then
positioning, then messaging. A message house built before positioning is locked produces generic
copy, and positioning set before the category decision means competing on price inside someone
else's frame. Apply the challenge patterns here, because a first draft is where an unexamined claim
gets in: test each answer against the spec's evidence and say the collision out loud; argue the
strongest opposing case once per section (the closest competitor, the DIY build, doing nothing);
name where each alternative genuinely wins; write every proof gap down as a gap; give every test
in section 9 its kill criterion.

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
    the measurement loop. Every claim the document makes about a world that does not exist yet is
    a bet: it goes in this section's bets table with its signal, its date and what changes if it
    never appears, and is cited `[B#]` (`evidence-rules.md`, "A bet is judged by a signal"). Then the
    cadence: how often this document is reviewed, and which event overrides the calendar.
11. **Section 10, Strategies.** One play per turn, two to five in all, in the template's block. Name
    the competitors this buyer weighs us against in the play from the market map's rivals, and
    concede where one of them is better. Name no benchmark or ignored company. Each play's stop rule also goes into section 9.

Then build the market map from the wiki's company pages and the spec's §7, one row each, and run
`gtm.py market-map --check`.

## Phase W: edit, gate, commit

1. **Edit `strategy.md` in place**, section by section, writing each decision as it now stands. Take
   out what the change made untrue: a superseded line goes, and nothing points back at it. Re-run
   the re-test pass when the change touches a claim, and edit the map in the same change.
2. **Run the gate:**

   ```bash
   uv run .cline/shared/scripts/gtm.py verify --file strategy.md
   ```

   It checks every statistic tagged, every `[S#]` resolving against the spec's ledger, slop and style,
   contiguous numbered sections, the market map, and the advisory 4,150-word prose budget. Over the
   budget, decide aloud what leaves; never shave a sentence to say the same thing in fewer words.
   Keep each number and its tag on the same physical line, and no bare `---` in a section body.
3. **Commit** `strategy.md`, the map and anything Phase H touched, in one commit. The message's
   body quotes the user's words that decided it, verbatim, and names what moved. That message is the
   record, so write it for someone reading `git log` in six months.

The frontmatter, preamble and heading tree are in `references/strategy-template.md`. Load it at
bootstrap and whenever the skeleton needs rebuilding.

## Phase H: settle

1. **Spec sync.** Where the spec restates a decision this session changed, cut it to a pointer; fix a
   pointer to a section that moved; swap a figure a source ledgered this session supersedes, with its
   `[S#]`. Move `last_reviewed` and run `verify --file company_specification.md`. When the new
   figure changes an argument in the spec, raise it in one line and, on the user's go, make it under
   `company-spec`'s rules.
2. **Version and pins.** Bump `version` when a decision changed; a reword moves `last_reviewed` only.
   A bump stales the brand contract's `strategy_ref` and the operating plan's `derived_from`; offer
   to reconcile each now under `brand-kit` and `cmo`. If a figure was retired, run
   `gtm.py claims-sweep` and fix each live copy under the owning skill's rules.
3. **Open questions.** `research/<slug>/strategy/open-questions.md` is a short live list keyed by
   topic, at most twelve items: the question, what would settle it, and the date it was raised. Add
   what the session raised and could not settle; delete what it settled. Git keeps the trail, so
   nothing answered stays.

## Reporting back

What changed, in a line or two, whether `verify` passed, what the spec sync touched, which rows of the
map moved, and the commit. Never report as settled what the user has not stated, and never re-argue
in the close a point the user already decided.
