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
     goes stale. -->

**Not building, and why:** <the pages a company like this usually has and this one is refusing.
Name them. A blog nobody will write is worse than no blog.>

## 1.1 Navigation

**Header:** <items, left to right, with the CTA last>
**Footer:** <groups and items>
**Mobile:** <what collapses, what stays visible>

---

# 2. Home (`/`)

## 2.1 Section list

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
back, or a change to argue. Write them as they will ship, not as a description of them.>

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

<!-- Repeat §2's shape for every P0 and P1 page: section list, wireframe, fold discipline, copy,
     proof. P2 and P3 pages can carry a section list alone until they are promoted. -->

---

# 4. Remaining pages

| Route | Sections | Notes |
|---|---|---|

---

# 5. Motion and component mapping

**Budget: <2-4> animated components across the whole site.** Over-animation reads as amateur to
the audience this site is for, and every animated component is a maintenance cost and a
performance cost.

| Component | Where | Effect | Why it belongs there |
|---|---|---|---|

## 5.1 Standard motion

| Interaction | Duration | Easing |
|---|---|---|

## 5.2 Reduced motion

<What each animated component does under `prefers-reduced-motion: reduce`. Not "disabled": say what
the still state is, because the still state is what a screenshot shows.>

## 5.3 Banned

<!-- Name the defaults being refused, specifically, so the builder has something to check against.
     The list v0 will reach for unprompted: purple-to-blue gradient hero, glassmorphic cards,
     floating blobs, emoji as icons, three-column feature grid of icon-title-sentence, a stat band
     of round numbers nobody sourced. -->

- <banned thing> — <what to do instead>

## 5.4 Planned, not built

<!-- Where an import's intent markers land. One row per marker that names a component nobody has
     built yet. A marker whose decision was later reversed does not belong here: it is an audit log
     finding, because leaving it here reads it back in as a requirement. -->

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

| Setting | Value |
|---|---|
| Corner radius | <scale> |
| Spacing scale | Tailwind default, <exceptions> |
| Container width | <px> |
| Section padding | <desktop / mobile> |
| Breakpoints | <list> |
| Colour mode | <dark-first / light-first / both> |
| Icons | <library, and the stroke width> |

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

---

# 9. Audit log

<!-- Written by website-builder's reconciliation pass, not by hand. The site wins over this
     document: an entry records what the site did and what this document then said about it. -->

| Date | Priority | Finding | Resolution |
|---|---|---|---|

## Change log

### v0.1 (<date>)

<What this version decided.>
