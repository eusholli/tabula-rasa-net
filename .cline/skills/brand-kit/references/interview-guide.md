# The brand interview — how to run it

Loaded by `brand-kit init` and by the gap-filling phase of `brand-kit import`. It produces two
documents and nothing else: `brand-kit.md` and `site-design.md`, both under
`research/<slug>/brand-kit/`.

Adapted from a beginner's guide to brand design with v0, which assumed a founder starting from
nothing and pasting prompts into a chat window. Two things change here. The company already has a
`company_specification.md` and usually a `strategy.md`, so most answers exist in the repo and the
interview confirms or overturns them rather than asking cold. And the questioner is adversarial by
instruction: an interview that accepts every answer produces a document that describes nothing.

**Run this on Opus at high effort.** Say so before starting. The interview is long-horizon
argument, it holds a dozen decisions in tension, and a cheaper model produces agreeable output,
which is the one failure mode that makes the whole exercise worthless.

---

## The rules of the room

**The user decides. You argue first.** Every recommendation gets one real challenge before it is
accepted. Once the user has heard the argument and chosen, the choice is settled and goes in this
session's record, including when it goes against you. Write it to
`research/<slug>/brand-kit/interviews/<date>.md` as the interview runs: what was recommended, what
was chosen, and the reason given. A record full of "recommended X, chose X" means the interview was
too soft.

**Pre-fill everything you can.** Never ask a question the repo answers. Read
`company_specification.md`, `strategy.md`, the `research/<slug>/wiki/` interest lens if it exists,
and the harvest cache for competitor sites. Open each topic with a proposed answer and its source,
then ask what is wrong with it. "Your ICP section says the buyer is X, so I am assuming the site
speaks to X and not to developers. Push back if that is wrong" beats "who is your audience?" every
time.

**Bring numbers, not adjectives.** Contrast ratios come from `contrast.py`, never from judgment.
Competitor claims come from the harvest cache. When you have no number, say the sentence out loud:
this is an assumption, and here is what would settle it.

**Refuse the generic.** The default output of every generation tool is a purple-to-blue gradient,
a glassmorphic card, an abstract blob, and three feature columns with outline icons. Name that
default at the start and get an explicit departure from it. A brand that cannot say what it refuses
to look like has not made a decision.

**Force a concession.** For each of the top two competitors, the user states one thing that site
does better. A comparison the company wins on every axis is not analysis, and the exercise is what
surfaces the real differentiator.

**Cap the decisions.** Five hues, two font families, two to four animated components on the whole
site. When the user wants a sixth hue, the answer is not no, it is: which of the five does it
replace, or what role does it own that no existing hue owns. See `v0-method.md` §6 and §8.

**Every claim needs an artifact.** When the user proposes a section that asserts something (a
number, a customer outcome, a certification), ask what backs it. Claims with nothing behind them go
to `proof-points.md` as gaps, and a section built entirely on a claim with no artifact does not get
into the section list.

---

## Phase A. The brief

Pre-filled from the spec and strategy. Confirm or overturn, do not re-derive.

1. Company, one sentence, stage, and who the site is for. Pull from
   `company_specification.md` frontmatter and the ICP section.
2. The one job this site does right now. Convert inbound interest, survive diligence, get found by
   a model answering a buyer's question. Not all three. If the user says all three, ask which one
   they would keep if the other two broke.
3. Three to five personality words. **The challenge:** for each word, what would the site look like
   if the opposite were true? A word whose opposite no one would ever choose ("trustworthy",
   "innovative") is not a decision and gets cut. Keep the words that a reasonable competitor would
   genuinely reject.
4. What a buyer should feel in five seconds, stated as something visible on the page rather than an
   emotion.
5. Five to eight reference sites, competitors and aspirational. For each: what specifically is
   worth taking, and what must not be taken. **The challenge:** if two references pull in opposite
   directions, name which one loses. Read anything already in
   `research/<slug>/brand-kit/references/` before asking: `brand-kit reference` writes that
   analysis, its carry rows already name the contract token each idea lands on, and asking a user
   to re-describe a site the skill has read is how an interview loses its first half hour. Those
   rows arrive as proposals and get argued here like every other one.

## Phase B. Positioning, messaging and voice

Feeds brand kit §1 and §2.

`strategy.md` is the source of truth for what the company says. This phase distils it for the
site and never invents a second position. Where the two disagree, `strategy.md` wins and the
brand kit gets corrected, not the other way round.

One thing does travel back up, and this phase is where it surfaces: writing a headline is the
first time a committed position gets rendered at the size a stranger reads it, and that is the
first moment the position can be shown to fail. That no longer reopens anything: a brand session
has no authority over a claim. Name the contradiction before the user chooses, leave the page as
it is, write a row in `research/<slug>/reconcile.md` naming `strategy.md` as the document owing the
edit, and name a `strategy` session as the next step. Reopening from this room was retired on
2026-09-14, and a brand kit holding a position `strategy.md` contradicts is still the drift the
precedence rule exists to stop.

1. Positioning statement, in the classic form: for [buyer], where [situation], [company] is the
   [category] that [does what]. Unlike [alternative], [company] [difference].
2. Homepage headline, three candidates. **The challenge:** could a competitor put their logo on
   this headline and have it still be true? If yes, it is a category description, not a headline.
   Run the grunt test (`desire-mechanism.md`) on each candidate. The ladder output informs the
   candidates; it never overrides voice or lexicon.
3. Subheadline for each candidate, and the internal one-liner used in hiring and investor updates.
4. Three or four messaging pillars, each with the page it links to.
5. Voice: five things this company does say, five it does not. Pull the "does not" list from real
   competitor copy in the harvest cache, so the bans are concrete rather than abstract. The prose
   rules in `.clinerules/03-writing.md` apply on top and are not up for discussion.
6. Lexicon, feeding brand kit §2.3. Item 5 captures *moves*; this captures *strings*, and the two
   are not the same thing. Pre-fill the owned terms from `strategy.md`'s Messaging section "Terms we
   own" before asking anything: those are decided, and re-litigating them here is how a company ends
   up with two positions. **The refused list is decided in this interview, not carried down.** Until
   2026-09-14 it came from the strategy's "What we stopped saying" table; the strategy now records
   only what we say, so the retired vocabulary is this document's to decide and to justify against
   real competitor copy. What the interview adds to the owned table is the copy column — where each
   term does the most work — and the confirmation that the variants column names the paraphrases
   this company actually produces. If `strategy.md` has no owned-terms table, that is a strategy
   session, not a question for this one: say so and leave §2.3's owned half marked open.
7. The reader's nouns, feeding brand kit §2.4. Ask for the words a buyer used in a real call, and
   push back on every answer that turns out to be ours rather than theirs. `gtm.py voices`, the
   harvest cache and the research wiki are the evidence; a noun with no source is a guess. **This
   is the question the founder most often answers with marketing language**, so ask it as "what did
   the last customer call it", never as "what do buyers call it".

## Phase C. Colour

Feeds brand kit §3. **Every ratio in this section is produced by `contrast.py`. Never state one
from memory.**

1. Organizing logic first, hues second. What do colours mean on this site? A palette that reads as
   surface, ink, one action colour and a small set of semantic states can be argued. A palette
   that is a list of pretty hexes cannot.
2. Surfaces: the canvas, the alternating tint, the dark band if there is one.
3. Ink: heading, body, muted, hairline, plus dark-surface variants if a dark band exists.
4. The action colour. One. Everything clickable, nothing else.
5. Semantic or measurement colours, only if the product has states worth naming.
6. Run `contrast.py --palette palette.json --strict` with a `required` list built from the actual
   uses: body copy on canvas, muted on canvas, control borders, action on canvas, text on the dark
   band. **The challenge writes itself from the output.** The trap band is the argument to have:
   a colour at 3.5:1 looks fine on the user's monitor and fails for body text, and this is the
   single most common defect in a brand kit written without a script.
7. Colour-blind safety: no state distinguished by hue alone. Every state carries a shape, a label
   or a position as well.
8. Hard rules, written as a numbered list someone can check a build against.

## Phase D. Type

Feeds brand kit §4.

1. Two families, maximum: display and body, plus mono only if the product shows code or
   identifiers. **The challenge:** if the user wants three, which one carries no weight the other
   two could carry?
2. Name what was ruled out and why. A type section without a rejected option was not a decision.
3. The scale, authored against the eight roles in `design-system.md` §1.8 rather than as a free
   list: display, title, heading, lede, body, caption, eyebrow, metric. Each gets size, line
   height, weight, letter spacing and where it is used, and each carries its contract token name,
   because a scale written as prose is a scale somebody has to transcribe by hand later and does
   not. Body line height between 1.4 and 1.6. State the base size and the ratio. A ninth role is a
   decision taken in this room, not a convenience. **On an import** the extracted sizes are
   observations, not a scale: count the distinct values, and more than eight means the build
   fragmented a ramp or never had one. Map every observed value onto one of the eight roles and
   name the values that get dropped. Ratifying the observed list is not a decision.
4. Rules: minimum sizes, what is never set in the display face, measure limits.
5. Implementation: `next/font` or self-hosted `@font-face`, and the CSS variables the site design
   spec will reference. Licensing is checked here, not at build time. **The challenge:** who
   reviews this site's third-party requests? If the answer is a bank, an insurer or anyone running
   a security review, a font CDN call is a finding in that review and self-hosting is the answer.
   Decide it here and record the reason, because the built code carries the method and never the
   reason, so a later import cannot tell a deliberate choice from a default.

## Phase E. Visual direction

Feeds brand kit §5.

1. The governing idea, in one sentence. The thing every visual decision answers to.
2. The aesthetic, stated as a pair of opposites the brand sits between, so it excludes something.
3. Depth and geometry: radius scale, elevation or no elevation, border treatment.
4. Photography and illustration: what is allowed, what is banned. **The hard rule that always
   applies:** no invented product output. A screenshot of a product that does not exist, a
   fabricated dashboard, a customer logo without permission, none of these ship, and a section that
   depends on one does not get built. See `v0-method.md` §8.
5. The signature element. One thing on the site nobody else has. Describe it precisely enough to
   build: what it shows, what it does, how long it takes, when it stops.
6. Motion philosophy and the budget: two to four animated components on the whole site. Name them
   and their sections now, so the build has a ceiling rather than a preference.
7. Two or three mood board descriptions, written as prose a designer could work from.

## Phase F. Component styles

Feeds brand kit §6. Buttons, cards, inputs, tables, chips, code, charts, section rhythm, and the
credibility band. Each gets exact values: fill, text, border, height, radius, and both light and
dark variants where a dark surface exists. This is the section the build reads most often, so
vagueness here costs the most later.

## Phase F2. Evidence primitives

Feeds brand kit §6.4 and §6.7, and it is a separate phase because these two get skipped. They are
the headings a brand kit most often leaves bare, and they are where a company selling on evidence
is judged first.

1. **Does this company's site carry tables, charts or displayed statistics?** Almost always yes,
   and a company that says no is usually saying its evidence has nowhere to live. Ask what the
   buyer needs to compare, and whether the comparison is a lookup, a magnitude or one conclusion.
   A lookup is a table, a magnitude is a chart, one conclusion is a sentence.
2. **Tables, §6.4.** Fill every row of the decision table: row height, header treatment, row
   separation, numeric face and alignment, the row-label column, the caption, and whether a table
   runs full width or inset. **The challenge:** show the user a comparison their buyer actually
   makes and ask which column decides it, because the column that decides goes first and the rest
   get reordered before anything gets shrunk.
3. **Charts, §6.7.** The series colours in the order a chart uses them, which surface each is
   legible on, grid lines, axis type, direct labels or a legend, bar thickness. **The hard rule:**
   length encodings start at zero and peers share one documented scale. Ask what a chart on this
   site would be required to say it does *not* establish, because that sentence is the caption and
   a company that cannot write it does not have a chart, it has a decoration.
4. **Displayed statistics.** Every number carries its unit, period, population and comparison
   basis. Ask for one real example and check it against §2.5's proof table: a round number with no
   artifact behind it is the stat band this document bans, wearing a different label.

## Phase G. Logo

Feeds brand kit §7. Four to six directions described in words: wordmark, symbol plus wordmark,
monogram. Descriptions only. An AI-generated logo is not a final asset, it needs human design work
and a trademark check, and saying so is part of the deliverable.

## Phase H. Sitemap and sections

Feeds site design §1 and the per-page sections.

1. The sitemap, as a tree, with a one-line purpose for each route. **The challenge:** which of
   these pages could you delete and lose nothing? Ship fewer, better pages.
2. Per page, a section list as a table: number, name, surface, contents. Start with the home page
   and finish it before touching any other page.
3. **The challenge for every section:** what does this section do that its neighbours do not, and
   what evidence backs it? Two adjacent sections making the same argument in different words is
   the most common structural defect, and it is invisible until the list is written out.

## Phase I. Wireframes

**First, the composition, per page, before a box is drawn.** Feeds site design §2.0.
`design-craft.md` §1 and §3 have the method; in the room it is four questions and one rejection:
who opens this page, in what moment, to decide what; the strongest answer we can support; the
evidence that earns it; the caveat that changes it. Then name the layout this page category
suggests by default, and reject it unless the material earns it. **The challenge:** describe two
compositions that differ in topology, density and where the evidence sits, never in palette, and
say which one the reader's job selects. A page whose opening is a masthead followed by setup has
not answered the first question, whatever it looks like.

Then the wireframes. Text wireframes, drawn as boxes, with the surface, the padding
and the column span noted on each. The fold matters: state what a laptop viewport shows before any
scroll, and where the first product artifact lands in pixels. A hero that pushes the product below
the fold is a real defect and is easy to catch here and expensive to catch later.

## Phase J. Motion mapping and bans

Feeds site design's motion and banned-components sections.

1. Map each of the budgeted animations to its section, with the reason it belongs there.
2. Standard motion everywhere else: durations, easing, and the reduced-motion behaviour.
3. The banned list, which starts from `design-craft.md` §8's twenty-five named reflexes rather
   than from a blank page. That list already applies; what this phase collects is the delta.
   **Additions:** a reflex this company refuses that the shared list does not name, usually one a
   competitor's site is built from. **Waivers:** a shared ban this company overrides, with the
   reason the material earns it. A waiver with no reason is a preference and does not survive the
   next review.

## Phase K. Design system notes and the token contract

Feeds site design §7 and brand kit §6.10, and **its output is a contract, not prose.** Every value
this phase collects gets a token name from `design-system.md` §1 written beside it: radius scale,
elevation, container widths, page gutter, the four spacing bands, section rhythm. The colour half
of the same map is brand kit §6.10, filled here because it is the last thing decided and every
value it aliases is already settled above.

Contract names are identical in every company; the values are not. That is what lets one primitive
library serve every site, and it is the whole reason for the naming discipline.

1. Walk site design §7 row by row and fill both columns. A row with a value and no token is a value
   somebody re-derives by hand in every file that needs it.
2. Walk brand kit §6.10 the same way. Keep the company's own colour names: the contract is an alias
   layer over them, never a replacement.
3. Every advised token is either filled or explicitly declined. "This brand has no shadows" is a
   decision worth writing down; a blank row is not.
4. Close with "the rules that get broken first", which are the ones that creep back in through
   component-library defaults rather than through anyone deciding to add them.

`uv run .cline/shared/scripts/gtm.py design-check --site website` fails on a contract token that
reaches the build undefined, so a hole here surfaces before a page is built rather than during it.

## Phase L. Checklist and open decisions

Feeds the build checklist. What is resolved, what is open and blocking, what is open and can ship
without. Anything the user could not answer becomes an `[OPEN DECISION]` with a recommendation and
the cost of each option, never a silently invented answer.

---

## Closing the interview

1. Write both documents in full. No placeholders that a reader would mistake for decisions.
2. Delete every `<!-- guidance -->` comment from the sections you completed. A remaining comment
   means an unfinished section, which is how the templates stay self-checking.
3. Generate `brand-kit.json` from the finished brand kit spec. It is a projection, never authored
   by hand: the control panel reads it, and a hand-edited copy drifts from the document it claims
   to summarise.
4. Run `contrast.py --palette palette.json --strict` one final time and paste the output into §3.
   Then check the token contract is complete: every required row of brand kit §6.10 and site design
   §7 has a value, every advised row is filled or declined in writing, and §4.2 carries all eight
   type roles. An incomplete contract is an unfinished interview, not a build problem to discover
   later.
5. Fill `brand-kit.md` §9 from `extraction.md` and `live-site-manifest.json` if either exists.
   The appendix is provenance: it separates what was observed on a real site from what was decided
   in this room, and six months from now that distinction is the first thing a reader wants.
6. **Run the divergence check.** Three questions, in order.

   *Did anything upstream move under us?* Re-pin `brand-kit.md`'s `strategy_ref` and `spec_ref`
   and `site-design.md`'s `brand_kit_ref` to what those documents now say. `gtm.py verify` warns
   on a stale pin, so leaving one is a warning somebody else has to chase.

   *Did this room change something `strategy.md` had committed?* Name each one. That no longer
   happens from here: this document cannot change a claim, so a contradiction becomes a row in
   `research/<slug>/reconcile.md` naming `strategy.md` as the document owing the edit, and a
   `strategy` session is the next step. Precedence has not moved: when the room empties, this
   document and the strategy may not disagree about what the company claims.

   *What is still owing?* Every edit another document needs and did not get becomes a row in
   `research/<slug>/reconcile.md`: logged date, what changed and where, the document owing the
   edit, what the edit is, status `open`. Clear or decline the rows Phase 0 read in, with dates.

7. Show the user this session's interview record and the open-decisions list first, before the full
   documents. Those two are where the disagreements live, and they are what the user actually needs
   to check. Report the divergence check with them: which committed claims the room found it could
   not render, which pins were re-pinned, and which reconcile rows are open.
