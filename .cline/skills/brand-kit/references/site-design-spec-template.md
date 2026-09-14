<!--
TEMPLATE. Copy to research/<slug>/brand-kit/site-design.md and fill it in.

Same three conventions as brand-kit.md:

  [SELECT ONE]     alternatives. Pick one, delete the rest.
  [OPEN DECISION]  unresolved, with a recommendation and the cost of each option.
  <!-- ... -->     guidance. DELETE IT as you complete the section. A comment left behind marks an
                   unfinished section.

This document is the build brief. website-builder reads it and follows it. Anything vague here
becomes a v0 default there, and a v0 default is how a site ends up looking like every other site.
-->
---
document: site-design
company: <Company Name>
slug: <slug>
version: 0.1
last_reviewed: <YYYY-MM-DD>
brand_kit_ref: brand-kit.md v<x.y>
strategy_ref: strategy.md <YYYY-MM-DD>
source_mode: <init | import-git | import-url | extract>
---

# <Company> Site Design Specification

Companion to `brand-kit.md` v<x.y>. That document decides how it looks and sounds. This one decides
what exists, where it sits, and what gets built.

**Primary goal of this site right now:** <one sentence. "Convert inbound <buyer> into <action>",
"survive a Series A diligence read", "get named by a model when a buyer asks <question>". Every
section below answers to it, and a section that does not answer to it gets cut.>

**Success looks like:** <a measurable, so a later audit can say whether this worked>.

---

## Wireframe notation

<!-- Keep this table. The wireframes below are read by a model and by a person, and both need the
     same key. -->

| Symbol | Means |
|---|---|
| `┌─┐ │ └─┘` | a section or card boundary |
| `[ Label ]` | a button. Primary if filled in the note, secondary if outlined |
| `▓▓▓` | an image, chart or visual element |
| `···` | repeated items of the same kind |
| `▸` | a link with a chevron |
| `※` | an animated component. Must appear in the motion budget below |
| `⟨fold⟩` | the bottom of the first screen at 1440×900 |

---

# 1. Sitemap

| Route | Page | Purpose | Priority | Status |
|---|---|---|---|---|
| `/` | Home | <one line> | P0 | <planned / built> |

<!-- Priority means build order, not importance. P0 ships first and alone. Resist listing ten
     pages: an excellent home page beats six mediocre ones, and every page added is a page that
     goes stale.

     This table is the only place a route or a slug is written down. strategy.md's Website Direction decides
     which arguments earn a public surface and what evidence gates each one; it names arguments, not
     routes, so renaming a slug here never obliges an edit there. If a route appears in strategy.md,
     that is drift to remove in a strategy session. Every row should trace to an argument the Website
     Direction section admitted, and a row that traces to nothing is a page nobody decided to build. -->

**Not building, and why:** <the pages a company like this usually has and this one is refusing.
Name them. A blog nobody will write is worse than no blog.>

## 1.1 Navigation

<!-- Also the only place header, footer and mobile items are written down. strategy.md holds no
     navigation list. -->

**Header:** <items, left to right, with the CTA last>
**Footer:** <groups and items>
**Mobile:** <what collapses, what stays visible>

---

# 2. Home (`/`)

## 2.0 Reader's job and composition

<!-- Written before the section list, because the section list is an answer and this is the
     question. design-craft.md 1 and 3 have the method; four lines are enough. -->

**Who opens this, in what moment, to decide what:** <one sentence, from the spec's §3 and
`strategy.md`'s Website Direction.>
**The strongest answer we can support:** <one sentence.>
**The evidence that earns it:** <the artifact, not the adjective.>
**The caveat that changes it:** <who should conclude something else, and why.>

**Composition chosen:** <the topology, in a phrase: claim-led, comparison-led, evidence-led,
tool-led.>
**Obvious composition rejected:** <the layout this page category suggests by default, and the
reason the material does not earn it.>

## 2.1 Section list

<!-- Section count is a decision, not an accumulation. A section that survives is one the reader's
     job needs; one that is here because pages usually have it comes out. -->

| # | Section | Purpose | Above fold? | Animated? |
|---|---|---|---|---|
| 1 | Hero | <one line> | yes | <component name, or no> |

## 2.2 Wireframe

```
┌──────────────────────────────────────────────────────────────┐
│  <nav>                                            [ CTA ]    │
├──────────────────────────────────────────────────────────────┤
│                                                              │
│   <headline>                                                 │
│   <subheadline>                                              │
│                                                              │
│   [ Primary CTA ]   ▸ Secondary                              │
│                                                              │
│ ⟨fold⟩                                                       │
└──────────────────────────────────────────────────────────────┘
```

## 2.3 Fold discipline

<!-- The single most broken rule in this document. Name exactly what must be legible at 1440×900
     before any scroll, and what is allowed to sit below it. -->

Above the fold: <list>.
Below and no higher: <list>.

## 2.4 Copy

<Exact strings for every heading, subhead, button label and eyebrow in this page. The audit reads
these verbatim: a string here that no longer matches the built site is either a typo fix to patch
back, or a change to argue. Write them as they will ship, not as a description of them.

On the home page, the first rows are gated rather than trusted. `gtm.py site-audit` follows the `/`
route into the component that renders its `<h1>` and compares the headline (by line), the
subheadline (by type role) and each call to action against this table, so label those rows in that
vocabulary: `H1` or `H1, line 1`/`H1, line 2`, `Subheadline`, `Primary CTA`, `Quiet CTA`. Rows
labelled for a numbered section, or for a figure, are left to a human reader. Below the fold and on
every other page nothing is gated, which is the reason this table is written with that much care.

This table is the string of record. Nothing else in the repo holds these strings: brand-kit.md
section 1.2 argues the headline and points here, and strategy.md holds no copy. What strategy.md's
Messaging section does hold is what the fold must do: the category named, the grunt test passed, the
concession made, no unsourced figure. Every string below is free to change so long as it still
satisfies that. A rewrite that breaks one of those constraints is the one case that goes back to a
strategy session, and it goes back as a reconcile row rather than an edit made here.>

| Element | String |
|---|---|
| H1 | <exact> |

## 2.5 Proof

| Claim on this page | Artifact behind it |
|---|---|

<!-- Any claim with no artifact goes to research/<slug>/website/proof-points.md and does not get
     rendered. This table is where that gets caught, before it is built. -->

---

# 3. <Page> (`<next route>`)

<!-- Repeat §2's shape for every P0 and P1 page: reader's job and composition, section list,
     wireframe, fold discipline, copy, proof. P2 and P3 pages can carry a reader's job and a
     section list alone until they are promoted. -->

---

# 4. Remaining pages

| Route | Sections | Notes |
|---|---|---|

---

# 5. Motion and component mapping

**Budget: <2-4> animated components across the whole site.** Over-animation reads as amateur to
the audience this site is for, and every animated component is a maintenance cost and a
performance cost.

A component is animated when it moves, which is wider than carrying a motion class. A React site
moves three ways and all three belong in the table: a motion utility, a frame loop
(`requestAnimationFrame`), and a state change that a timer or a CSS transition renders.
`gtm.py design-check` reads this table and warns about any file it finds moving that no row names,
so a row left out becomes a warning rather than a silence. Name the file by its repository path,
because that is what the check matches on.

| Component | Where | Effect | Why it belongs there |
|---|---|---|---|

## 5.1 Standard motion

| Interaction | Duration | Easing |
|---|---|---|

## 5.2 Reduced motion

<What each animated component does under `prefers-reduced-motion: reduce`. Not "disabled": say what
the still state is, because the still state is what a screenshot shows.>

## 5.3 Banned

**The default deny-list is `.cline/shared/references/design-craft.md` §8**, twenty-five named
reflexes across palette, layout, type, evidence and ornament. It applies to this site without being
copied here, so this section is not the place to retype it.

What goes here is the delta, and only the delta:

- **Additions.** A reflex this company refuses that the shared list does not name, usually one a
  competitor's site is built from.
- **Waivers.** A shared ban this company overrides, with the reason, because the material earns it.
  A waiver with no reason is a preference, and it does not survive the next review.

| Banned or waived | Which | What to do instead, or why it is earned |
|---|---|---|
| <thing> | addition / waiver | <one line> |

## 5.4 Planned, not built

<!-- Where an import's intent markers land. One row per marker that names a component nobody has
     built yet. A marker whose decision was later reversed does not belong here: it is a finding for
     `research/<slug>/reconcile.md`, because leaving it here reads it back in as a requirement. -->

| Component | Marker location | Decision |
|---|---|---|

---

# 6. Registry and build notes

**Stack:** as `v0-method.md` §3. Next.js App Router, React, Tailwind 4 CSS-first (`@theme` in
`app/globals.css`, no `tailwind.config.js`), shadcn/ui as the component base.

**Registries in use:**

| Registry | Namespace | What from it |
|---|---|---|

<!-- shadcn/ui is native. Anything else is a deliberate addition, declared in components.json's
     registries map and named here. No registry is a prerequisite: reach for one when a component
     is genuinely worth not writing. -->

**Content model:** [SELECT ONE]

1. Plain TSX. Copy lives in components. Fewest moving parts, and the right default.
2. Keystatic on top, added after the site is approved. Only when someone other than the builder
   will edit copy.

**CMS-free GEO note:** <if no CMS, say where structured metadata, sitemap and per-page metadata
live instead, because that work still has to happen>.

---

# 7. Design system notes

<!-- Every row that has a token name carries it, because a value with no name gets re-derived by
     hand in each file that needs it. That is the failure this column exists to close. The full
     contract is .cline/shared/references/design-system.md 1; brand-kit.md 6.10 holds the colour
     half of the same map. -->

| Setting | Token | Value |
|---|---|---|
| Content width | `--container-page` | |
| Reading measure | `--container-reading` | |
| Focused column | `--container-narrow` | |
| Page gutter | `--spacing-gutter` | |
| Section padding, dense | `--spacing-section-compact` | |
| Section padding, default | `--spacing-section-standard` | |
| Section padding, opening | `--spacing-section-hero` | |
| Gap inside one thought | `--spacing-within` | |
| Gap between peers | `--spacing-between` | |
| Gap at a section turn | `--spacing-turn` | |
| Radius: cards and panels | `--radius-panel` | |
| Radius: buttons and inputs | `--radius-control` | |
| Radius: chips and inline code | `--radius-chip` | |
| Radius: tables and full-bleed | `--radius-flush` | |
| Elevation: panel | `--shadow-panel` | |
| Elevation: hero | `--shadow-hero` | |
| Breakpoints | — | <list> |
| Colour mode | — | <dark-first / light-first / both> |
| Icons | — | <library, and the stroke width> |

Section padding is usually one `clamp()` covering desktop and mobile, which removes a breakpoint
from the build. Never stack one section's bottom padding against the next section's top: `Section`
owns the gap, and it owns it on one side.

## 7.1 The rules that get broken first

<!-- Four to six. Written as checkable statements, in the order they get violated. -->

1. <rule>

---

# 8. Build checklist

<!-- What website-builder walks before calling a page done. Keep it short enough to actually run. -->

- [ ] Every string in the copy tables matches the built page verbatim
- [ ] Fold discipline holds at 1440×900 and at 390×844
- [ ] Animated components are within budget and all are in the motion table
- [ ] Every rendered claim has an artifact; the rest are in `proof-points.md`
- [ ] Contrast checked against `brand-kit.md` §3, no pairing below its stated level
- [ ] `prefers-reduced-motion` path checked
- [ ] Keyboard path through nav, CTAs and any form
- [ ] Per-page metadata, sitemap, structured data
- [ ] `npm run build` and `npm run lint` clean
- [ ] `gtm.py site-audit --check` clean against this document
- [ ] `gtm.py design-check` exits 0: every token in the contract resolves, and the
      build reaches past the vocabulary nowhere
- [ ] Squint test and text-mask test, `design-craft.md` §9

---

# 9. Open decisions

<!-- Written by hand, never by a build. This document holds decisions and open decisions and nothing
     else. What a build finds has two live destinations, and neither is a log section: a
     contradiction with a committed claim is a row in research/<slug>/reconcile.md, and drift between
     this document and the shipped site is reconciled here in the build session that found it. Every
     resolved audit finding and the whole version-by-version history live in site-design-archive.md
     beside this file, frozen and unmaintained. -->

| ID | Question | Recommendation | Cost of each option | Blocking? |
|---|---|---|---|---|

## Owed upstream

<!-- Work these specifications need from the engine rather than from the company: a defect in a
     primitive, a check with a known false positive, anything that needs a session in the template
     repository. Open work, which is why it stays in the document. One home for two documents: an
     item both specifications owe sits in one of them, and the other points at it. -->

| Raised | The template defect | Proposed fix |
|---|---|---|
