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

<!-- Distilled from strategy.md §3, never invented here. If you find yourself writing a position
     the strategy does not hold, stop: either the strategy is wrong and gets argued in a strategy
     session, or this section is. -->

## 1.1 Positioning statement

<For [buyer], where [situation], [Company] is the [category] that [does what]. Unlike
[alternative], [Company] [difference].>

**Internal one-liner (hiring, decks, investor updates):**

> <one sentence>

**Strategic opposition to own:** <the argument this brand is on one side of>.

Named competitors: <list>.

## 1.2 Homepage headline

<!-- Three candidates, then the pick. The test each must survive: could a competitor put their logo
     on this headline and have it still be true? If yes it is a category description. -->

**[SELECT ONE]**

1. <headline> — <what it claims, and who it excludes>
2. <headline> — <same>
3. <headline> — <same>

Subheadline for the pick: <one or two sentences>.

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

| Step | Size / line height | Weight | Tracking | Used for |
|---|---|---|---|---|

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

## 6.3 Inputs

## 6.4 Tables and data

## 6.5 Status chips

## 6.6 Code and identifiers

## 6.7 Charts and telemetry

## 6.8 Section rhythm

<Vertical padding per surface type, and how two adjacent sections avoid doubling it.>

## 6.9 Credibility band

<The row directly beneath the hero. What goes in it, and the rule that it carries only claims that
are true and cleared.>

---

# 7. Logo directions

<!-- Descriptions only. Four to six directions: wordmark, symbol plus wordmark, monogram. -->

## <Direction name> (<type>)

<Description detailed enough for a designer to draw from.>

**Not final assets.** Anything generated needs human design work and a trademark search before
public use.

---

# 8. Decision log

<!-- One row per argued decision, including the ones where the recommendation lost. A log with no
     losses means the interview was too soft. -->

| Date | Decision | Recommended | Chosen | Reason |
|---|---|---|---|---|

## Open decisions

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

# 10. Change log

## v0.1 (<date>)

<What this version decided.>

### What did not change

<On later versions, the list that matters most: it tells a reader which parts of the build are
still valid.>
