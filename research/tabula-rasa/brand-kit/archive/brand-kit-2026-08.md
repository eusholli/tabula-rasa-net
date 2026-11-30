# Tabula Rasa — Brand Kit

Generated 2026-08-10. **Source mode: designed from scratch, not extracted.**

No live site exists yet. `tabula-rasa.net` does not resolve (confirmed by DNS lookup this
session), and `company_specification.md` §1 and `strategy.md`'s fix-first list both already flag
this: "the domain resolves to nothing." brand-kit's normal Phase 1-2 scripted scrape
(`extract_brand.py` against a live URL) has nothing to scrape, so it was skipped entirely on the
user's explicit instruction rather than run against a placeholder or an unrelated site. Everything
in this document is an original design decision made with the user this session, not a
measurement. Re-running brand-kit once the site is live will corroborate or correct every choice
below and overwrite this file in place.

## Logo

**Type: typographic wordmark. No icon or symbol mark in this pass** — confirmed with the user;
there is no existing logo asset to extract or adapt.

- Text: **TABULA RASA**, set uppercase.
- Typeface: Space Grotesk, weight 500.
- Tracking: wide, 0.08em — reads like an instrument-panel label rather than a display logotype.
- Optional companion lockup: a small monospace tag reading **M-FDE** (JetBrains Mono, all-caps,
  0.12em tracking) may sit under or beside the wordmark on the Manifesto and Home pages only,
  where the M-FDE coinage is being defined. It is a companion tag, never a substitute for the
  wordmark.

No `assets/` directory or image files were produced this run.

## Color Palette

One primary accent, one rare secondary accent, used with scarcity — never both in the same
component, per website-builder's accent-scarcity rule.

| Role | Hex | Name | Use |
|---|---|---|---|
| Background | `#FFFFFF` | Panel White | Page ground. Bright, generous whitespace. |
| Ink | `#0B0E14` | Deep Graphite | Body text, headings. Near-black, softer than pure black on white. |
| Primary accent | `#2F5CFF` | Telemetry Blue | Links, active states, primary CTAs, stat call-outs. |
| Secondary accent | `#FF5A1F` | Ignition Amber | The one conversion ask per page; a live/status marker. Rare. |
| Neutral 100 | `#F5F6F8` | Panel Gray | Alternating section backgrounds. |
| Neutral 300 | `#E4E7EC` | Instrument Line | Hairlines, table rules, card dividers. |
| Neutral 600 | `#5B6472` | Readout Gray | Secondary text, captions, metadata labels. |

No color here was sampled from a logo, a stylesheet, or a `theme-color` tag. Telemetry Blue and
Ignition Amber were chosen to read as instrument-panel signal colors (a data readout, a countdown
marker) rather than a generic SaaS brand blue, directly against the brief: precision,
instrumentation, data, science, control, with a Swedish-design / Apple / SpaceX reference point.

## Typography

| Role | Family | Fallback | Why |
|---|---|---|---|
| Display / headings | Space Grotesk | `system-ui, sans-serif` | Geometric grotesk, slightly engineered character. Also the wordmark's typeface. |
| Body / UI | Inter | `system-ui, sans-serif` | High legibility at small sizes, plain and workhorse — keeps body copy "very easy and clear to read" as briefed. |
| Data / telemetry | JetBrains Mono | `ui-monospace, SFMono-Regular, monospace` | Stat call-outs, dates, source tags, the M-FDE companion tag, structured figures (pricing anchors, GEO/SEO target strings). |

All three are open-source and self-hostable — no third-party font-CDN dependency required.

### Type scale (added 2026-08-11)

Established during a whitespace/layout/typography overhaul of `website/`, after the original
2026-08-10 designed-from-scratch session — a design decision made directly against the
implemented CSS, not extracted from a live site. Implemented in `website/src/app/globals.css`'s
`@theme inline` block as paired `--text-<role>`/`--text-<role>--line-height` custom properties.

| Role | Size | Line height | Weight |
|---|---|---|---|
| Display | 3.5rem | 1.05 | 500 |
| H1 | 2.25rem | 1.15 | 500 |
| H2 | 1.75rem | 1.2 | 500 |
| H3 | 1.375rem | 1.3 | 500 |
| H4 | 1.125rem | 1.4 | 500 |
| Body lg | 1.125rem | 1.6 | 400 |
| Body | 1rem | 1.65 | 400 |
| Small | 0.875rem | 1.55 | 400 |
| Micro | 0.75rem | 1.4 | 400 |

## Layout (added 2026-08-11)

Established in the same overhaul pass as the type scale above. Implemented in
`website/src/app/globals.css`'s `@theme inline` block and consumed via
`website/src/components/Container.tsx` and `Section.tsx`.

| Token | Value | Use |
|---|---|---|
| Container max | 72rem | Canonical page container width. |
| Container max (narrow) | 48rem | Text-heavy blocks (CTA, testimonial, FAQ, tech spec, stats). |
| Container max (prose) | 65ch | Reading-measure cap on body paragraphs/lists/blockquotes. |
| Gutter | 1.5rem | Horizontal padding at every container edge. |
| Section rhythm — sm | 3rem | Compact blocks (stat highlight, answer snippet). |
| Section rhythm — md | 5rem | Standard blocks (pillars, feature grid, comparison table, CTA, testimonial, FAQ, tech spec). |
| Section rhythm — lg | 6rem | Hero only. |

## Brand Voice

**Source: `strategy.md` §3, Message House** — not a harvest cache of on-site copy, since no site
has ever been published. brand-kit's normal Phase 3 mines `gtm.py harvest`'s cache of the
company's own live site for verbatim quotes; none exists here. Substituted on explicit user
instruction: the Message House is the company's own authored, already-committed language, and is
a stronger voice source for a pre-launch company than placeholder web copy would be.

- **Declarative and short-sentenced. States the claim, then stops.**
  > "One accountable human. A forward-deployed workforce of twelve named marketing roles. One shared
  > memory." — strategy.md §3, Roof

- **Names the actor doing the work, never an abstract subject** (matches this repo's house
  writing rule 10).
  > "The AI labs hire humans to forward-deploy their models; we forward-deploy the marketers, and
  > the marketers are software." — strategy.md §1, Category POV

- **Concedes competitor strength by name before restating the claim, never a strawman.**
  > "Concede: on any single task a specialist wins today; Jasper sells self-serve content at
  > $59-69 per month, and 11x brings a 400M+ contact database to outbound. We do not win
  > task-for-task. We win the org chart." — strategy.md §3, Pillar 1

- **Draws a hard operating boundary in one clause, no hedging.**
  > "nothing runs unattended, ever" — strategy.md §3, Pillar 2

- **Rejects buyers it will not serve, explicitly.**
  > "a buyer who wants zero involvement should hire an agency. We refuse them." — strategy.md §3,
  > Pillar 2

- **Bans specific phrases outright rather than describing a tone to avoid.**
  > "Never 'autonomous marketing' or 'set and forget' (nothing runs unattended). Never 'replaces
  > your marketing team' ... Never the word 'tool' for ourselves." — strategy.md §3, What we
  > stopped saying

## Verbal Identity (pointer, not copy)

See `company_specification.md` §2 (Core Purpose & Differentiation) and §6 (Positioning &
Messaging), and `strategy.md` §1-§3 (Market Category, Positioning, Message House) for the full,
current text — **do not copy this section elsewhere.**

Positioning excerpt (attribution only): *"We compete inside the settling 'AI marketing agents'
category on the axis none of the eight harvested competitors occupies: the whole marketing
function, for a company of one."* — strategy.md §1.

Pillar names only:
1. The whole department, not another tool.
2. Your judgment, our workforce.
3. The playbook compounds, and it is auditable.

## Warnings / Known Gaps

- Entire visual identity (logo, colors, typography) is designed from scratch this session, not
  extracted. No brand-kit run has ever scraped a live Tabula Rasa site because none exists.
- Voice descriptors come from `strategy.md`'s Message House, not a harvest cache of on-site copy.
- No `assets/` directory or downloaded image files exist for this run.
- This is a refreshable snapshot at a fixed path (`research/tabula-rasa/brand-kit/`) — re-running
  brand-kit overwrites it in place, unlike geo-audit's append-only log. Re-run once the real site
  is live to corroborate or correct these choices against the deployed brand.
- **2026-08-11:** the type scale and layout tokens above were added during a whitespace/layout/
  typography overhaul of `website/` (fixed a `.prose-content` padding bug, introduced `Container`/
  `Section` components and `--spacing-*`/`--text-*` design tokens). Both are design decisions made
  directly against the implemented CSS, not extracted from a live site, consistent with this
  document's overall designed-from-scratch status.
- **2026-08-11, validated:** `website/content/siteSettings.yaml`'s `brand` block (primaryColor
  `#2F5CFF`, secondaryColor `#FF5A1F`, inkColor `#0B0E14`, wordmark "TABULA RASA") matches this
  document's Color Palette and Logo sections exactly. The "re-run once live" gap above is closed
  for color and wordmark; a full brand-kit re-run (logo asset extraction, live voice harvest) is
  still open since the site is git-native content, not a scraped external property.
