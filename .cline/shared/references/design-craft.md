# Design craft — read this before composing or building a page

This file governs how a page is composed: what the reader is there to do, which arrangement
carries the argument, how evidence is shaped, and which defaults get refused. It is
company-agnostic and permanent. It decides **craft**, never **values**.

`brand-kit.md` and `site-design.md` decide the values: the palette, the type scale, the spacing
scale, the copy, the sitemap. `design-system.md` holds the token contract and the primitive API
those values reach the build through. This file decides what a good arrangement of them looks
like, and what a bad one looks like even when every token is correct.

Loaded by `brand-kit` (which has to ask the questions that fill it) and by `website-builder`
(which has to build against it).

## Precedence

`v0-method.md` §1 already sets three layers for the build. This file slots into them as a floor:

1. **`brand-kit.md` and `site-design.md` win on every value.** A stated hex, size, string,
   section list or ban is the decision. This file never overrides one.
2. **This file is a floor on craft, and a brief does not waive it.** A brief can say "no charts on
   this page". It cannot say "put the header alignment on the numeric column somewhere other than
   over its own numbers". The first is a value, the second is a defect.
3. **v0 defaults fill what neither speaks to**, as they already do.

Where this file and `v0-method.md` §6 appear to disagree, this file wins: §6 is a pointer here.

## Why this exists

Left alone, a generative model produces a page that is competent, symmetrical, and says nothing.
It reaches for the layout its training data associates with the page's category, fills every
region, gives each idea a card, and centres the result. Nothing in that page is wrong. Nothing in
it is a decision either, and a reader who is deciding whether to trust a company can feel the
difference in about four seconds.

Two things fix it, and only two. Naming the reflexes explicitly, so they can be recognised and
refused (§8). And moving the mechanics into components and checks, so the model spends its
judgment on the argument rather than on re-deriving a container width (`design-system.md`).

---

# 1. Frame the reader's job

Before any composition, answer four questions for the page. One paragraph, written into
`site-design.md` beside the page's section list, where a later audit can read it.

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
4. **The caveat that would change the answer.** What this page does not claim, and who should stop
   reading. A page that qualifies nothing is read as a page that knows nothing.

The four answers decide the composition. A page whose evidence is one strong number wants a
different arrangement from a page whose evidence is a comparison across six vendors, and the
arrangement is chosen after the evidence is known, never before.

**Every claim rendered on the page needs an artifact behind it.** That rule already lives in
`site-design.md`'s proof table and in `research/<slug>/website/proof-points.md`. It belongs here
too, because the composition pass is where an unbacked claim gets designed a home before anyone
notices it has no basis.

---

# 2. Two reading speeds

Every page is read twice by different people, and often twice by the same person.

**The scan path** is four seconds. It is the H1, the sentence under it, the section headings, the
decisive numbers, the captions, the calls to action. A reader on the scan path must be able to
reconstruct the argument from those alone. If the headings are labels ("Overview", "Features",
"How it works") rather than claims, the scan path carries nothing and the page fails for the
majority of the people who open it.

**The depth path** is the reader who has decided the page might be worth their afternoon. It is
the tables, the specifications, the method notes, the objection answers, the caveats. It must
exist, it must be findable from the scan path, and it must not be summarised into vagueness to
protect the scan path.

Both paths are served by the same page. The scan path is not a summary block bolted on top; it is
what the headings and the numeric anchors say when read in sequence.

This is the same idea as the GEO answer-nugget rule in `website-builder`'s verification steps,
arrived at from the reader's side rather than the retrieval engine's. A page whose scan path
reconstructs the argument is also the page a model can quote correctly, and the two requirements
have never once pulled in opposite directions.

**Test it.** Read only the H1, the headings, the numbers and the captions, in order. If that
sequence is not an argument, fix the headings before touching anything visual.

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

**Render both, and let the user pick.** Two arrangements described in prose read as two reasonable
paragraphs; a user who cannot picture either agrees with both, and an agreed-with pair was never a
comparison. `.cline/skills/website-builder/references/composition-wireframe.html` is the skeleton:
greyscale, so it renders before any token contract exists and so the choice is about shape rather
than finish. Fill it into `research/<slug>/brand-kit/compositions/<page>-<date>.html` and open it.

Then record in `site-design.md` which one was rejected and why. The record matters more than it
looks: it is what stops the next session quietly rebuilding the rejected version.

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

---

# 4. Geometry before components

Choose the shape from what the data means, then find a component that draws that shape. Choosing a
component first and pouring the data in is how a ranking becomes a pie chart.

| What the reader must see | Geometry |
|---|---|
| Magnitude, compared | Position or length on one common scale, shared baseline at zero |
| Change over time | Horizontal order, time on the x axis, no exception |
| Composition of a whole | Proportion, and only when the parts sum to something real |
| Distance from a threshold | The boundary drawn, and distance from it read directly |
| Process or dependency | Connection and sequence, direction shown once and consistently |
| Two variables related | Position in two dimensions |
| Lookup of an exact value | A table. Not a chart |

Three defaults follow.

**A table is the right answer more often than a chart.** If the reader needs the value, they need
the value. A chart that must be labelled with every number it plots was a table.

**Prose is the right answer when there is one conclusion.** A single number in a sentence beats a
chart with one bar. A "stat band" of four round numbers nobody sourced is decoration.

**A chart earns its place only when the relationship is genuinely faster seen than read.** Six
vendors on one axis, a trend across twelve months, a distribution with a tail. Those are faster
seen. Three values are not.

---

# 5. Rhythm and gap ownership

## 5.1 Every gap has exactly one owner

A gap between two elements is set by one rule, in one place. Not by a margin on the first plus a
padding on the second plus a `gap` on their parent. Compounded spacing is why a page has eleven
distinct vertical gaps that were meant to be three, and it is invisible in review because each
individual value looks reasonable.

In practice: containers own the gaps between their children through `gap`. Children own nothing
above or below themselves. `design-system.md`'s `Stack` and `Grid` exist to make this structural
rather than a thing to remember.

`design-check`'s `gap-owner` rule reads this as a shape in the tree rather than a string in a class
list: a margin on a **direct child** of a gap-owning parent, on the axis that gap controls. That
narrowness matters. A `gap` and a `margin` on the same element are two different spaces with one
owner each, which is ordinary and correct, and a checker that flags it teaches writers to ignore it.
When the rule does fire, the fix is almost always to move the space onto the parent, which usually
means splitting one `gap` into `gap-x` and `gap-y` so the two axes can differ.

## 5.2 Three bands, expressed in the company's own scale

Space is relational. What matters is the ratio between the bands, not the absolute values, so
these are stated as positions on whatever spacing scale `site-design.md` sets rather than as
pixels.

| Band | Means | Typical |
|---|---|---|
| Within a group | Elements that are one thought: a heading and its paragraph, a label and its value | The two or three smallest steps on the scale |
| Between groups | Peer items in a list or grid | Two steps up from within-group |
| A section turn | The argument moves on | The scale's large end |
| A chapter break | The page changes register entirely | The largest step, and rarely |

The bands must be visibly different. If between-group and section-turn look the same, the page has
no structure, only a rhythm.

**A heading sits close to what it introduces.** The commonest spacing defect in generated pages is
a heading floating equidistant between the section above and the paragraph below, so it appears to
belong to neither.

## 5.3 Peers look like peers

Items in one group share role, size, weight, leading and numeric treatment. None of them is
resized because its string is longer or its number is bigger. Where the content varies, the
container absorbs the variance and the type does not.

This is the rule that a card grid breaks first: one card has four lines of body copy and the rest
have two, so the grid resolves to unequal heights and someone shrinks the long one.

## 5.4 Judge the transition, not the token

Do not evaluate a spacing value in isolation. Look at what sits above and below it. A generous
value is wrong immediately after another generous value; a tight value is wrong where the argument
turns. The unit of judgment is the whole transition from one block to the next.

## 5.5 Reading measure

Continuous prose is capped at a comfortable measure. `site-design.md` sets the value; the primitive
enforces it. Wide prose is not a stylistic preference, it is a line the eye loses.

The cap applies to prose. It does not apply to tables, which take the evidence width they need
(§6.1).

---

# 6. Evidence discipline

This section is the one that generalises furthest. Most of what separates a page that reads as
authoritative from one that reads as marketing is here.

## 6.1 Tables

A table is evidence. It is not a layout device and it is not decoration.

- **Use a semantic `<table>`.** A grid of divs is not a table to a screen reader, to a model
  reading the page, or to anyone trying to copy a column. `thead`, `tbody`, `th scope="col"`,
  `th scope="row"`.
- **A table takes the full evidence width by default.** Not the prose measure. A table squeezed
  into a prose rail so it aligns with the paragraph above it is the single most common table
  defect, and it makes the evidence look like an aside.
- **Each column header's alignment matches its own cells.** A right-aligned numeric column gets a
  right-aligned header. A header centred over right-aligned numbers reads as a different column.
- **Numerals are tabular and right-aligned; text is left-aligned.** Decimal places are consistent
  down a column, including the trailing zeros.
- **Body cells align to the baseline**, so a wrapped label does not push its row's numbers down.
- **The row-label column is wide enough for ordinary labels** without wrapping. Widen it before
  widening anything else.
- **No column repeats a category.** If every row says "2026", that is a caption, not a column.
- **Reorder columns before shrinking them.** If a table does not fit, the fix is fewer columns or a
  different order, never eight columns compressed until every header wraps to three lines.
- **Every table has a caption** stating what it shows and where the numbers came from.
- **Zebra striping is a last resort.** Row separation is a spacing problem first.

## 6.2 Charts

- **Length encodings start at zero.** No exceptions, and no truncated axis with a note.
- **Peer bars share one scale.** Six bars drawn against six independent scales is not a comparison,
  it is six unrelated pictures. The scale is stated.
- **Repeated rows are one layout, not many.** A set of labelled bars has three lanes: label, plot,
  value. Those lanes are set once by the parent and every row inherits them. Sizing each row's
  columns from its own content is why bar charts come out ragged.
- **Label directly.** A legend makes the reader hold a colour in memory and look it up. Put the
  label on the thing.
- **Every chart has a caption** stating what to notice **and what the chart does not establish**.
  The second half is where the credibility is.
- **Give a chart a table alternative** where the exact values matter.
- **Colour carries meaning or it is not used.** Six categorical colours because there are six bars
  is decoration. If the bars are one series, they are one colour.

## 6.3 Statistics

A number on a page is a claim. It carries, near it and not in a footnote three sections away:
its unit, its period, the population it describes, and what it is being compared against. "40%
faster" is not a statistic; it is a shape that resembles one.

Numbers in the body of a page follow the same evidence rules as the rest of the repo:
`evidence-rules.md` decides what may be claimed, and this file only decides how it is presented.

---

# 7. Restraint

**One continuous canvas.** The page has a surface. A second surface is a decision, and it means
"this is a different kind of thing", not "this is the next section". Where a company's design
permits a contrasting region, `site-design.md` states how many are allowed per page and that
ceiling is real.

**Borders and fills are earned.** A bordered card says "this is a discrete object, and a container
of things". Prose is not a discrete object. A page where every block is boxed is a wireframe in a
better palette, and it is the failure mode a page reaches by giving each idea equal packaging
rather than by anyone deciding to add a border.

**Diagnose quantity separately from intensity.** When a page feels heavy, the reflex is to soften:
lighter type, lower contrast, more transparency. Usually the problem is that there are eleven
things where three would do. Softening eleven things produces eleven quiet things and a page that
now also reads as timid.

**Colour adds meaning, paired with a second cue.** A status is never colour alone: it carries a
label, a shape or a position too. Roles for an accent colour are enumerated in the brand kit and
counted before a new one is added.

**Stillness is the default.** Motion is a budget in `site-design.md` and the budget is small.
Something that moves without being asked is a cost paid on every visit.

---

# 8. Named reflexes to reject

The consolidated deny-list. An interview starts from this list rather than reinventing it, and
`site-design.md` §5.3 adds the company-specific entries on top.

Each of these is a default a generative build reaches for unprompted.

**Palette and surface**

1. Purple-to-blue gradient mesh, or any gradient on a primary element.
2. Glassmorphic panels: blur, translucency and a light border standing in for hierarchy.
3. Decorative blobs, gradient circles, blurred squares as filler behind a section.
4. A dark hero on an otherwise light page, used for drama rather than meaning.
5. Grey neutral ramps borrowed from the framework default instead of the brand's own.

**Layout**

6. Three-column grid of icon, title, one sentence. The universal "features" reflex.
7. Everything centred. Centred H1, centred paragraph, centred buttons, all the way down.
8. Wall of cards: four or more consecutive sections whose shape is the same card grid.
9. Symmetric two-column split where the material is not symmetric.
10. A hero that states the category, then explains the category.
11. Filling the viewport because it is there, rather than because the content reaches.

**Type**

12. A display size chosen by eye per block rather than from the scale.
13. Headings written as labels ("Overview", "How it works") instead of claims.
14. Text over an image or a gradient at a contrast nobody measured.
15. All-caps tracked eyebrows above every single section, until they stop meaning anything.

**Evidence**

16. A stat band of four round numbers with no source and no unit.
17. A chart where a sentence would do, and a pie chart of things that do not sum.
18. A comparison table where the company wins every row. A rep, or a reader, laughs at this.
19. Tables built from divs, or squeezed into the prose measure.
20. Logo strips presented as proof, where the logos are of companies that evaluated and declined.

**Ornament**

21. Emoji as icons.
22. Icons that repeat their own label ("Speed" beside a stopwatch).
23. Scroll-triggered animation on every section.
24. Testimonial carousels that auto-advance.
25. A "trusted by" band above the thing being trusted.

The counter-warning matters as much as the list. Refusing all twenty-five and adding nothing
produces a page that is clean, safe, and characterless. A sterile page is a failure of the same
size as a slop page, and it is the one this list makes easy. The brand kit exists to say what this
company puts in the space these refusals clear.

---

# 9. Inspect and revise

Rendering the page is the beginning of the design pass, not the end of it.

**The squint test.** Blur the page until the words are unreadable. What is left is the structure a
reader perceives before reading. The hierarchy should still be legible: one dominant element, clear
groups, visible section turns. If everything is an even grey field, nothing is dominant. If a
minor element is the darkest mass on the page, it is over-weighted.

**The text-mask test.** Cover the text and look at the boxes. Are the groups the ones the argument
has? Do the gaps say what the structure says? Is anything boxed that is not an object?

**The loop.** Render, find the single highest-impact **systemic** defect, fix it at its source,
render again. Systemic means it recurs: a spacing band that is wrong in nine places, a type role
applied inconsistently, a card treatment used where prose belongs. One systemic fix is worth
twenty local adjustments, and local adjustments are how a page accumulates the eleven distinct gaps
from §5.1.

**Keep the loop private.** The deliverable is the built page, not a critique of it. Do not narrate
each defect found and fixed. Report what shipped and what remains genuinely open.

---

# 10. Scope, and what comes next

Today this file serves `brand-kit` (which asks the questions that fill the values) and
`website-builder` (which composes and builds against them). Those are the two skills whose output
a buyer sees rendered.

**Next extension, once this is proven on the website: `content-writer`'s external pieces.** A piece
that declares `audience: external` is handed to a buyer, is already held to a reader's terms by
`gtm.py verify`, and is subject to every rule in §6 the moment it carries a table, a chart or a
statistic. What it does not have yet is a rendering target: those pieces are Markdown under
`research/content/<date>/`, so §1 through §5 and §7 apply to their structure while the token
contract and the primitive API have nothing to bind to. Extending this file to them means deciding
that rendering question first. Do not wire it up before the website loop has been run enough times
to know which rules earn their place.

**Partly taken, 2026-09-07, and the split is the point.** The rendering question is still open, so
the token contract and the primitive API stay on the website, where a Tailwind theme and a React
component exist to bind them to. What did carry across is the slice that needs no renderer: the
evidence-presentation rules. A document declaring `audience: external` is now checked by
`gtm.py verify` for an uncaptioned table, an image with empty alt text, and more than one top-level
heading, which are `design-check`'s `table-caption`, its `Figure` caption requirement and its
`multiple-h1` rule stated in Markdown's terms. The first two warn rather than fail, because no
external piece exists yet to calibrate against and a check that cries wolf is a check writers learn
to skip; promote them once the first `content-writer` piece has run through.

The line between the two halves is worth holding. §6's rules about how evidence is presented are
claims about a reader, and a reader is the same person whichever file format reaches them. §1's
token contract and the primitive vocabulary are claims about a rendering system. Carrying the first
across costs nothing and closes a real gap. Carrying the second across before a renderer exists
would mean inventing one, which is a decision this file has no standing to take on its own.
