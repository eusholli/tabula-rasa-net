# Design composition — read when a page is new or being restructured

Loaded on demand, not on every session. It holds the two passes that only matter when the shape of
a page is in question: framing the reader's job, and choosing the arrangement. The standing craft
rules are its sibling, `.cline/shared/references/design-floor.md`, which is carried on every
website session and whose numbering this file continues.

---

# 1. Frame the reader's job

Before any composition, answer four questions for the page. One paragraph, said out loud in
the session and distilled into the route's one-sentence `purpose` in `website/src/lib/routes.ts`.

1. **Who opens this, in what moment, to decide what.** Not a persona label. A moment: "a network
   architect, midway through a vendor shortlist, deciding whether to spend an hour on a demo."
   `company_specification.md` §3 and `strategy.md`'s The Stakes and Website Direction sections
   already carry the ICP and the buying
   committee, so this costs the session nothing beyond reading them.
2. **The strongest answer the evidence supports.** One sentence, in the company's own words. If it
   cannot be written in one sentence, the page has more than one job and should be more than one
   page.
3. **The evidence that earns it.** Named artifacts, not adjectives. A benchmark, a customer
   sentence, a screenshot of the thing running, a number with a method behind it.
4. **The expectation this page has to pre-empt.** Who arrives believing something else, and which
   sentence meets them. A page that qualifies nothing is read as a page that knows nothing, and a
   page that confesses its own testing status is read as a company that has not shipped. The
   difference is whose belief the sentence is about: theirs, or ours.

The four answers decide the composition. A page whose evidence is one strong number wants a
different arrangement from a page whose evidence is a comparison across six vendors, and the
arrangement is chosen after the evidence is known, never before.

**The company decides what a page claims, and the page says it at full strength.** This file decides
arrangement, never values, so it does not adjudicate which claim is true. What it does decide is that
a page which hedges its own claim into a status report has failed at composition: the reader came for
the argument, and a paragraph about the state of our evidence is not part of it. What a claim rests
on is answered by the dated site audit when one is asked for, and the composition pass
spends its judgment on finding the claim a home rather than on qualifying it.

---

---

# 3. Choose the composition

## 3.1 Name the obvious layout, then reject it unless it is earned

Every page category has a layout its training data reaches for. A product page becomes a hero, a
three-column feature grid, a logo strip, a testimonial, a call to action. A comparison page becomes
a table with the company's column shaded. A pricing page becomes three cards with the middle one
scaled up.

Write down the obvious one. Then use it only if you can say what about **this** material makes it
right. Sometimes it is right: a genuine three-way choice really does want three columns. Most of
the time it is a shape the material is being cut to fit.

## 3.2 Compare two hypotheses before building one

Sketch two arrangements that differ in **topology, density and evidence placement**. Not in
palette, not in corner radius, not in which of two headline strings is better. The difference has
to be structural or the comparison is theatre.

Useful axes to differ on:

- **Where the evidence sits.** Leading the page, or supporting a claim that leads it.
- **One column or two.** A single column reads as a document. Two read as an interface.
- **Density.** Everything on one page at speed, or spread across generous vertical rhythm.
- **What the first viewport contains.** A claim, a comparison, an artifact, or a tool.

Put both in front of the user as a section-by-section outline, cheaply, and let them pick. Two
arrangements described in flowing prose read as two reasonable paragraphs, and a user who cannot
picture either agrees with both. Name the one that was rejected and why in the same message: saying
it out loud is what stops the next session quietly rebuilding it.

## 3.3 Match the opening to the job

The first viewport is the argument, not a masthead followed by throat-clearing.

| The reader's job | Opening that fits |
|---|---|
| Decide whether this category applies to them | **Claim-led.** The claim, the qualifier, and one number |
| Choose between named alternatives | **Comparison-led.** The comparison itself, above the fold, not teased |
| Judge whether the thing is real | **Evidence-led.** The artifact, running, with a caption |
| Work out what it would cost or do for them | **Tool-led.** The input, already interactive |

A hero that states the category and then explains what the category is has spent the reader's four
seconds on setup.

## 3.4 Section count is a decision, not an accumulation

Every section answers to the page's stated goal. A section that does not is cut, not shrunk. Six
sections that each move the reader beat eleven that fill a scroll, and a page assembled from every
section type the category permits is the accumulation failure rather than a composition.
