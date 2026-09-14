<!--
TEMPLATE. Copy to research/<slug>/brand-kit/brand-kit.md and fill it in.

Three conventions hold throughout:

  [SELECT ONE]     alternatives listed one after another. Pick one, delete the rest.
  [OPEN DECISION]  unresolved, with a recommendation attached and the cost of each option stated.
  <!-- ... -->     guidance for whoever is filling the section in. DELETE IT as you complete the
                   section. A comment left behind means an unfinished section, which is the only
                   completeness check this document has.

Every contrast ratio in §3 comes from contrast.py. Never write one from memory.
-->
---
document: brand-kit
company: <Company Name>
slug: <slug>
version: 0.1
last_reviewed: <YYYY-MM-DD>
source_mode: <init | import-git | import-url | extract>
strategy_ref: strategy.md <YYYY-MM-DD>
spec_ref: company_specification.md <YYYY-MM-DD>
---

# <Company> Brand Kit

Working reference. Draft, v0.1.

**<Company>** — <one sentence, from company_specification.md>.
Beachhead: <who, from the ICP section>.
Personality: <three to five words that a competitor would genuinely reject>.

**What changed in this version:** <one paragraph. On v0.1, say what this document decided for the
first time and what it deliberately left open.>

---

## How to use this document

Sections marked **[SELECT ONE]** contain alternatives listed one after another. Pick the one you
want and delete the rest. Everything not marked is a settled recommendation.

Sections marked **[OPEN DECISION]** are unresolved choices with a recommendation attached and a
stated cost either way.

This document decides colour, type, voice, and messaging. Its companion `site-design.md` decides
structure, layout and build. Where they disagree, this document wins. Where this document disagrees
with `strategy.md`, `strategy.md` wins and this one gets corrected.

---

# 1. Positioning and messaging

<!-- Distilled from strategy.md's Messaging section, never invented here. If you find yourself writing a position
     the strategy does not hold, stop: either the strategy is wrong and gets argued in a strategy
     session, or this section is. -->

## 1.1 Positioning statement

<For [buyer], where [situation], [Company] is the [category] that [does what]. Unlike
[alternative], [Company] [difference].>

**Internal one-liner (hiring, decks, investor updates):**

> <one sentence>

**Strategic opposition to own:** <the argument this brand is on one side of>.

Named competitors: <list>.

## 1.2 Homepage headline: the argument, not the string of record

<!-- Three candidates, then the pick. The test each must survive: could a competitor put their logo
     on this headline and have it still be true? If yes it is a category description.

     Where the string itself lives: site-design.md section 2.4, and only there. This section holds
     why this headline won and what the rejected ones claimed, which is what a reader six months out
     needs and a copy table cannot carry. Restating the shipped string here makes a second copy that
     drifts, and the audit reads 2.4. Once the page ships, 2.4 is the string of record and this
     section is the reasoning behind it. -->

**[SELECT ONE]**

1. <headline> — <what it claims, and who it excludes>
2. <headline> — <same>
3. <headline> — <same>

**The pick and why it beat the other two:** <one or two sentences. Then the constraints it has to
keep satisfying, taken from strategy.md's Messaging section: the category named, the grunt test passed, the
concession made, no unsourced figure. A later rewrite is free to change the words and is held to
these.>

**String of record:** `site-design.md` section 2.4.

## 1.3 Messaging pillars

| # | Pillar | What it claims | Evidence behind it | Page |
|---|---|---|---|---|
| 1 | <name> | <claim> | <artifact, or "none — proof gap"> | <route> |

<!-- A pillar with no artifact behind it is a proof gap, not a pillar. Record it in
     research/<slug>/website/proof-points.md and say so here rather than quietly dropping it. -->

## 1.4 Launch mechanics

<What has to be true before this messaging goes public: a customer quote cleared, a certification
awarded, a number that survives a technical buyer reading it closely.>

---

# 2. Voice

<Two or three sentences on how this company sounds, written so someone could tell a violation from
a compliant sentence.>

The prose rules in `.clinerules/03-writing.md` apply to every word of public copy and are not
optional. This section adds what is specific to this company.

## 2.1 Do

- <specific, checkable instruction>

## 2.2 Don't

<!-- Draw these from real competitor copy in the harvest cache, so each ban points at something
     that exists rather than at an abstraction. -->

- <banned move> — <a real example of someone doing it>

## 2.3 Lexicon

<!-- 2.1 and 2.2 decide how this company sounds. This decides which words it uses, and it is the
     one part of the voice section a script can check. Colour has a token contract and type has
     eight named roles; before this table, language was the only axis with nothing behind the
     prose. -->

**The owned terms are carried down from `strategy.md`'s Messaging section "Terms we own", never invented here.** A
term is a positioning decision, argued against evidence in a `strategy` session and recorded there.
If a term seems to be missing, the fix is a strategy session, not a row added here. Copy the term,
the meaning and the variants verbatim; this section adds only the last column, which is about copy
rather than position.

| Term | What it means | Never say instead | Where it does the most work |
|---|---|---|---|
| <the canonical string, exactly as it should appear> | <one sentence> | <the near-synonyms that must not stand in for it> | <the page, the section, the first-viewport claim> |

**Refused terms are decided here.** Until 2026-09-14 they were carried down from the strategy's
"What we stopped saying" table; the strategy now records only what we say, so the retired vocabulary
belongs to this document, filtered to the rows that are terms rather than claims:

| Refused | Why | Say instead | Scope | Exempt |
|---|---|---|---|---|
| <the string> | <a competitor holds it / it is unproven / it argues for them> | <what replaces it, or "nothing, cut the sentence"> | <`all`, or `external` where the term is legitimate internally> | <a competitor's product name that contains the string, matched case-sensitively; usually empty> |

<!-- Scope `external` exists for material that is honest in a battlecard or an investor
     conversation and wrong on a public page. Marking such a row `all` bans it from the documents
     that are supposed to hold it, and the register stops being trusted.

     Exempt exists for one recurring case: a frame we refuse is often also somebody's registered
     product name, and naming a competitor's product is not adopting their frame. The list is
     matched case-sensitively, which is what separates the two uses. Keep it to proper nouns.
     Anything else belongs in a quote, and quoted spans are already exempt everywhere. -->

## 2.4 The reader's nouns

<!-- 2.3 is our vocabulary. This is theirs, and it is the half that gets skipped, because it is the
     half that costs the company something: it means writing the buyer's word for a thing rather
     than the word invented in the positioning session. -->

The words the buyer already uses for the problem, taken from real evidence rather than from what we
imagine they say: `gtm.py voices` output, the harvest cache, sales calls, support threads, the
research wiki. Each row states where it was heard, because a noun nobody has been recorded saying
is a guess and belongs in the interview instead.

| Their noun | Our equivalent | Heard where | Which one goes in public copy |
|---|---|---|---|
| <the buyer's word> | <the internal word, if there is one> | <the source> | <usually theirs; name the exception and why> |

An empty table here means the company is writing to itself. That is worth saying out loud in the
closing report rather than leaving as a blank.

---

# 3. Colour system

<!-- Every number in this section is output from:
       uv run .cline/skills/brand-kit/contrast.py --palette palette.json --strict
     Keep palette.json beside this document. It is the input, this section is the report. -->

## 3.1 Organizing logic

| Layer | Question it answers | Colours |
|---|---|---|
| Surface | What am I standing on? | <list> |
| Ink | What am I reading? | <list> |
| Action | What can I click? | <one colour> |
| <Semantic/measurement> | What state is this in? | <list, or "none — the product has no states worth colouring"> |

<One paragraph on why the palette is organised this way, and what it refuses to do. State the hue
count against the five-hue cap in v0-method.md §6: if it is over, every extra hue names the role
it owns that no other hue owns.>

## 3.2 Surfaces

| Token | Hex | Use |
|---|---|---|

## 3.3 Ink

| Token | Hex | on <surface> | on <surface> | on <dark surface> |
|---|---|---|---|---|

<!-- Paste the contrast.py table. Then write the trap paragraph: the ink token that lands between
     3.0 and 4.5 on the main canvas, what it is legal for, and what to substitute for body copy.
     Every palette has one and it is always the colour that makes a page feel calm. -->

## 3.4 The action layer: <Action colour>

| Token | Hex | on <surface> | white on it | on <dark surface> |
|---|---|---|---|---|

**Roles this colour owns:** <numbered list>. Count them. Adding a role means removing one.

## 3.5 Semantic and measurement colours

| State | Hex | on <dark surface> | Light-mode variant | on <light surface> |
|---|---|---|---|---|

<!-- Colours that fail 3:1 on a light canvas are dark-surface only. Say that as a rule rather than
     minting muddy light variants that lose the signal. -->

## 3.6 Colour-blind safety

<No state distinguished by hue alone. For each state, name the second cue: a shape, a label, a
position, a mark.>

## 3.7 Usage notes

<Borders, focus rings, charts, disabled states. Any border that is the sole indicator of a control
needs 3:1 and most hairline tokens fail that.>

## 3.8 Hard rules

<!-- Numbered, checkable against a build. These are what a reviewer reads with the site open. -->

1. <rule>

---

# 4. Type system

## 4.1 Family

| Role | Family | Source | Weights |
|---|---|---|---|
| Display | <name> | <next/font or self-hosted> | <list> |
| Body | <name> | <same> | <list> |
| Mono | <name, or "none"> | <same> | <list> |

Licensing: <checked, and what the licence permits>.

### Ruled out

<What was considered and rejected, and why. A type section with no rejected option was not a
decision.>

## 4.2 Scale

Eight roles, and the build uses no size outside them. The token column is the contract name from
`.cline/shared/references/design-system.md` §1.8; it is the same in every company and the values
beside it are not. A ninth row is a decision, not a convenience: record it in §8.

| Role | Token | Size / line height | Weight | Tracking | Used for |
|---|---|---|---|---|---|
| Display | `--text-display` | | | | The page's one H1 |
| Title | `--text-title` | | | | Section openers |
| Heading | `--text-heading` | | | | Card titles, subsections |
| Lede | `--text-lede` | | | | The sentence under a display or title |
| Body | `--text-body` | | | | Default prose |
| Caption | `--text-caption` | | | | Footnotes, metadata, source lines, table captions |
| Eyebrow | `--text-eyebrow` | | | | Section labels and kickers |
| Metric | `--text-metric` | | | | Displayed numbers |

<Mobile overrides, if the scale changes. Body never scales down.>

## 4.3 Rules

<Minimum sizes, what is never set in the display face, measure limits, body line height between
1.4 and 1.6.>

## 4.4 Implementation

```css
/* The variables site-design.md and the build both reference. Tailwind 4 keeps these in
   app/globals.css under @theme; there is no config file. */
```

---

# 5. Visual direction

## 5.1 Governing idea

<One sentence. Every visual decision below answers to it.>

## 5.2 Aesthetic

<Stated as a position between two opposites, so it excludes something. "Instrument-grade, not
austere" excludes; "clean and modern" does not.>

## 5.3 Depth and geometry

<Radius scale, elevation values or the decision to have none, border treatment.>

## 5.4 Photography and illustration

<What is allowed and what is banned.>

**The rule that does not bend:** no invented product output. No fabricated screenshot, no
dashboard that does not exist, no customer logo without written permission, no synthesised
evidence of a result. A section that depends on one of those does not get built until the real
artifact exists. See `v0-method.md` §8.

## 5.5 The signature

<The one thing on this site nobody else has. Describe it precisely enough to build: what it shows,
what it does, how long it runs, when it stops, and what it does with reduced motion.>

## 5.6 Motion

<Philosophy in two sentences, then the budget.>

**Budget: <2-4> animated components on the whole site.**

| Component | Section | Why it belongs there |
|---|---|---|

Everything else uses the standard motion in `site-design.md`.

## 5.7 Mood boards

<Two or three descriptions, as prose a designer could work from.>

---

# 6. Component styles

<!-- The section the build reads most often. Exact values, both surfaces, no adjectives. -->

## 6.1 Buttons

| Variant | Fill [dark] | Text [dark] | Border [dark] | Height | Radius |
|---|---|---|---|---|---|

## 6.2 Cards and panels

<!-- Include the empty case. A panel that only has a full state gets one invented at build time,
     and an invented empty state is where filler copy enters a site that bans it. -->

| State | What it shows |
|---|---|
| Populated | <fill, border, radius, padding, shadow> |
| Empty | <what stands in for content, and the one sentence it says. Not "No data yet."> |

## 6.3 Inputs

<!-- Every state, or the build picks. Focus is the one that gets dropped, and dropping it is an
     accessibility failure rather than a visual one: a keyboard user has no other way to know
     where they are. --color-border-focus is a required contract token. -->

| State | Border | Fill | Text | Notes |
|---|---|---|---|---|
| Default | | | | |
| Hover | | | | |
| Focus | `--color-border-focus` | | | ring width, offset, and whether it replaces or joins the border |
| Disabled | | | | never the only cue; pair with the cursor and the label |
| Error | | | | never hue alone, per 3.6 |

**Focus ring.** <Width, offset, colour token, and the shape it follows. It applies to every
interactive element, not only inputs: links, buttons, cards that are links, and anything with a
tabindex. Never removed without a replacement that is at least as visible.>

## 6.4 Tables and data

<!-- Where the brand is most itself, and the first place a data-serious company is judged. The
     craft rules are design-craft.md 6.1 and are not repeated here; what this section decides is
     this company's values for them. -->

| Decision | Value |
|---|---|
| Row height, and the padding that produces it | |
| Header treatment: size, weight, case, rule beneath | |
| Row separation: hairline, zebra, or space alone | |
| Numeric cells: face, alignment, tabular figures | |
| Row-label column: face, weight, minimum width | |
| Caption: position, size, colour | |
| Full-width or inset, and against which container | |
| Radius: usually flush, because a table is not a card | |

**Every table is a semantic `<table>` with a `<caption>`**, built through the `EvidenceTable`
primitive, so a numeric column's header can never disagree with its own cells. Where this company
has a house exception (a comparison matrix, a pricing grid), state it here with its own values.


## 6.5 Status chips

## 6.6 Code and identifiers

## 6.7 Charts and telemetry

<!-- Craft rules: design-craft.md 6.2. This section decides the values and the palette order. -->

| Decision | Value |
|---|---|
| Series colours, in the order a chart uses them (`--color-data-1` …) | |
| Which surface each series colour is legible on | |
| Grid lines: present, colour, or absent | |
| Axis type: face, size, colour | |
| Direct labels or a legend, and where | |
| Bar thickness and the gap between bars | |
| Caption: required, and what it must state | |

**Length encodings start at zero, and every peer bar shares one documented scale.** A chart that
cannot state what it does not establish does not ship; the caption carries that sentence. Where a
number is a single conclusion rather than a comparison, it is prose or a `Stat`, not a chart.


## 6.8 Section rhythm

<Vertical padding per surface type, and how two adjacent sections avoid doubling it.>

## 6.9 Credibility band

<The row directly beneath the hero. What goes in it, and the rule that it carries only claims that
are true and cleared.>

## 6.10 Token contract

<!-- The build-facing output of this whole document, and the last subsection written, because every
     value it aliases is decided above. Contract names are fixed across every company; the right
     column is this company's own vocabulary. website-builder transcribes this table into
     app/globals.css without interpretation. The full contract, with what each name means and its
     contrast floors, is .cline/shared/references/design-system.md 1. -->

Keep this company's own colour names. The contract is an alias layer over them, not a replacement.

| Contract token | This company's value |
|---|---|
| `--color-surface-canvas` | |
| `--color-surface-raised` | |
| `--color-surface-sunken` | |
| `--color-surface-contrast` | |
| `--color-ink-primary` | |
| `--color-ink-body` | |
| `--color-ink-muted` | |
| `--color-ink-on-contrast` | |
| `--color-ink-on-contrast-muted` | |
| `--color-border-subtle` | |
| `--color-border-strong` | |
| `--color-border-on-contrast` | |
| `--color-border-focus` | |
| `--color-action-primary` | |
| `--color-action-primary-hover` | |
| `--color-action-primary-ink` | |
| `--container-page` | |
| `--container-reading` | |
| `--container-narrow` | |
| `--spacing-within` | |
| `--spacing-between` | |
| `--spacing-turn` | |
| `--spacing-gutter` | |
| `--spacing-section-compact` | |
| `--spacing-section-standard` | |
| `--spacing-section-hero` | |
| `--radius-panel` | |
| `--radius-control` | |
| `--radius-chip` | |
| `--font-eyebrow` | |
| `--font-metric` | |

The type roles are already a contract in §4.2 and are not repeated here. The two role-family tokens
are, because a family is not derivable from a size: every brand states which family renders its
eyebrow and its metric, and `var(--font-sans)` or `var(--font-display)` is the normal answer rather
than an evasion. Before these existed the primitives decided both, so a brand whose eyebrow is its
display face had no way to say so.

**Advised, and each one either filled or explicitly declined:** `--color-surface-contrast-raised`,
`--color-action-secondary-ink`, `--color-action-on-contrast`, `--color-data-1` and siblings,
`--color-status-ok` / `-warn` / `-risk`, `--spacing-chapter`, `--radius-flush`, `--shadow-panel`.
"This brand has no shadows" is a decision worth writing down; a blank row is not.

`uv run .cline/shared/scripts/gtm.py design-check --site website` fails on any contract token that
reaches the build undefined, so a hole here is found before a page is built rather than during it.

---

# 7. Logo directions

<!-- Descriptions only. Four to six directions: wordmark, symbol plus wordmark, monogram. -->

## <Direction name> (<type>)

<Description detailed enough for a designer to draw from.>

**Not final assets.** Anything generated needs human design work and a trademark search before
public use.

---

# 8. Open decisions

<!-- What is still undecided, with the cost of each option. This document holds decisions and open
     decisions and nothing else: the values are in the sections above, and the argument that produced
     them is in research/<slug>/brand-kit/interviews/<date>.md, one file per session, written as the
     interview runs. A decision already taken is never repeated here: it lives in the section that
     carries its value. -->

| ID | Question | Recommendation | Cost of each option | Blocking? |
|---|---|---|---|---|

---

# 9. Evidence appendix

<!-- What was extracted mechanically rather than decided: the output of extract_brand.py and, for
     an import, what the source site or repo actually contained. Kept because it is provenance:
     it says which values were observed and which were chosen. -->

**Extracted <YYYY-MM-DD> from <URL or repo>, method: <extract_brand.py | site-audit | both>.**

## Observed palette

| Hex | Where it appeared | Frequency |
|---|---|---|

## Observed typography

## Logo assets

<Paths under research/<slug>/brand-kit/assets/, with source URLs.>

## What could not be extracted

<Report the emptiness as a finding. A channel that returned nothing is data, not a gap to fill
with an invention.>

---

# 10. Owed upstream

<!-- Work these specifications need from the engine rather than from the company: a defect in a
     template or a primitive, a check with a known false positive, anything that needs a session in
     the template repository. Open work, which is why it stays in the document. Resolved history does
     not belong here and does not belong in this document at all. One home for two documents: an item
     both specifications owe sits in one of them, and the other points at it. -->

Nothing is owed from this document. The engine defects these two specifications raised are in
`site-design.md` §9, with their proposed fixes.
