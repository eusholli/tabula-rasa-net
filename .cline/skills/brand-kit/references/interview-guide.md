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
accepted. Once the user has heard the argument and chosen, the choice is settled and goes in the
decision log, including when it goes against you. Record it as: what was recommended, what was
chosen, and the reason given. A log full of "recommended X, chose X" means the interview was too
soft.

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
   directions, name which one loses.

## Phase B. Positioning, messaging and voice

Feeds brand kit §1 and §2.

`strategy.md` is the source of truth for what the company says. This phase distils it for the
site and never invents a second position. Where the two disagree, `strategy.md` wins and the
brand kit gets corrected, not the other way round.

1. Positioning statement, in the classic form: for [buyer], where [situation], [company] is the
   [category] that [does what]. Unlike [alternative], [company] [difference].
2. Homepage headline, three candidates. **The challenge:** could a competitor put their logo on
   this headline and have it still be true? If yes, it is a category description, not a headline.
3. Subheadline for each candidate, and the internal one-liner used in hiring and investor updates.
4. Three or four messaging pillars, each with the page it links to.
5. Voice: five things this company does say, five it does not. Pull the "does not" list from real
   competitor copy in the harvest cache, so the bans are concrete rather than abstract. The prose
   rules in `.clinerules/03-writing.md` apply on top and are not up for discussion.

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
3. The scale: every step with size, line height, weight, letter spacing and where it is used. Body
   line height between 1.4 and 1.6. State the base size and the ratio, not just the list. **On an
   import** the extracted sizes are observations, not a scale: count the distinct values, and more
   than eight means the build fragmented a ramp or never had one. Reconstruct a base and a ratio,
   map every observed value onto the nearest step, and name the values that get dropped. Ratifying
   the observed list is not a decision.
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

Feeds the per-page wireframe blocks. Text wireframes, drawn as boxes, with the surface, the padding
and the column span noted on each. The fold matters: state what a laptop viewport shows before any
scroll, and where the first product artifact lands in pixels. A hero that pushes the product below
the fold is a real defect and is easy to catch here and expensive to catch later.

## Phase J. Motion mapping and bans

Feeds site design's motion and banned-components sections.

1. Map each of the budgeted animations to its section, with the reason it belongs there.
2. Standard motion everywhere else: durations, easing, and the reduced-motion behaviour.
3. The banned list. Explicit, and drawn from the generic default named in the rules above.

## Phase K. Design system notes

Feeds site design's design-system section: radius scale, elevation values, button specs, card
treatment, colour deployment counts, text tokens, spacing scale, dark and light behaviour. Close it
with "the rules that get broken first", which are the ones that creep back in through component
library defaults rather than through anyone deciding to add them.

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
5. Fill `brand-kit.md` §9 from `extraction.md` and `live-site-manifest.json` if either exists.
   The appendix is provenance: it separates what was observed on a real site from what was decided
   in this room, and six months from now that distinction is the first thing a reader wants.
6. Show the user the decision log and the open-decisions list first, before the full documents.
   Those two lists are where the disagreements live, and they are what the user actually needs to
   check.
