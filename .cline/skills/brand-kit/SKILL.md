---
name: brand-kit
description: Extract the company's visual identity (logo, color palette, typography) and tone-of-voice writing style from its live website, cross-referenced against company_specification.md's positioning and messaging, and write a reusable brand-kit.json + brand-kit.md to research/<slug>/brand-kit/. Use when the user asks for a brand kit, style guide, logo/colors extraction, brand voice analysis, or asset package for downstream design/content/website work.
compatibility: "Requires uv (Python 3.11+) and outbound network access to the target website; a web search/fetch tool is used for voice gap-fill when no harvest cache exists."
metadata:
  author: eusholli
  version: "1.0.0"
---

# brand-kit

Pulls a company's **visual identity** (logo, color palette, typography) and **tone-of-voice**
(writing-style descriptors backed by verbatim quotes) into one reusable local artifact, cross-
referenced against — never duplicating — the verbal identity `company-spec` already maintains in
`company_specification.md` §2 and §6. The result is a durable snapshot at
`research/<slug>/brand-kit/`, meant to be read by a human or a future automated flow when generating
on-brand website copy, ads, or other content assets.

**Every invocation refreshes the snapshot in place** — no cron, no bootstrap/revisit branching, no
append-only history (unlike `geo-audit`'s `citation-report.json`). Re-running against a redesigned
site overwrites `brand-kit.json`/`.md`/`assets/`.

## Phase 1 — Resolve the target URL

Priority, identical in shape to `geo-audit`'s `--domain` resolution:

1. A URL/domain given explicitly in the user's request wins.
2. Otherwise read `company_specification.md`'s `website:` frontmatter field.
3. Otherwise **hard-fail**: *"No target URL: give one explicitly, or add `website:` to
   `company_specification.md`'s frontmatter."*

**No MOCK fallback.** `geo-audit` mocks because it must synthesize four dimensions (personas,
stages, regions, terms) from nothing; `brand-kit` needs exactly one input the user can always supply
directly, and inventing a placeholder logo or hex palette would violate `evidence-rules.md`'s
"no invented statistics" doctrine applied to color.

If the spec exists, also note its `company:`/`slug:` frontmatter (for JSON provenance) — a spec-less
run still works, but write output under a slug derived from the domain (e.g. `example-com`) and flag
in the final report that no spec was found, so a later `company-spec` bootstrap in the same directory
naturally reconciles.

## Phase 2 — Scripted visual extraction

Run `extract_brand.py`:

```bash
uv run .cline/skills/brand-kit/extract_brand.py \
  --url "<resolved URL>" --slug "<slug>" --out "research/<slug>/brand-kit" \
  [--max-stylesheets 5] [--no-fonts] [--no-logo-sample] [--plan-only]
```

Pure scripted extraction — no LLM call, no `gtm.py` involvement (its domain, image/CSS parsing, is
orthogonal to `gtm.py`'s httpx+trafilatura text-harvest model, same reasoning `geo-audit/run_audit.py`
already established for provider-API dispatch). `--plan-only` prints the homepage URL and what it
would fetch, without fetching — useful before running against a slow or bot-defended site.

Every capability degrades independently — one failing never aborts the others, and the script prints
a one-line stderr `WARN ...` for each:

| Capability | Source | Degrades to |
|---|---|---|
| Logo | `<link rel="icon"\|"apple-touch-icon">`, `og:image`, header/nav `<img>` matching `logo` in class/alt/src | Empty candidate list, warning — never an invented placeholder |
| Colors (declared) | inline `<style>`, up to `--max-stylesheets` linked sheets, `<meta name="theme-color">`, CSS custom properties | Empty palette, warning |
| Colors (sampled) | Pillow pixel-sampling of the downloaded logo (raster); regex `fill=`/`stroke=`/`stop-color` scan (SVG) | Per-format gap noted (e.g. `fill="currentColor"`), not fatal |
| Typography | `font-family` regex across all collected CSS | Optional, `--no-fonts` strips it; on by default |

Output: `research/<slug>/brand-kit/brand-kit.json` (with `voice`/`verbal_identity` stubbed
`"status": "pending-model-phase"`) and downloaded assets under `research/<slug>/brand-kit/assets/`
(`logo-primary.<ext>` plus every runner-up candidate kept, never silently discarded — ambiguous
cases, like a dark-mode variant vs. a square social-share crop, are common). Read the script's stdout
digest; it is bounded and mirrors `gtm.py harvest`'s digest discipline (full palette/candidate list
on disk, only the top few in the digest).

## Phase 3 — Brand voice (model-judgment phase)

No new fetch code — reuse `gtm.py harvest`'s existing cache for the target domain:

- If `research/<slug>/work/harvest-index.json` already lists pages for this domain, read the cached
  text directly from `research/.cache/pages/<hash>.json` (per the index's `cache` field) — do not
  re-fetch.
- If nothing is cached yet, **say so explicitly** to the user, then either wait for them to run
  `uv run .cline/shared/scripts/gtm.py harvest` first, or run a small scoped harvest yourself
  (`--pages 6`) covering just the homepage and a handful of discovered on-site pages — voice only
  needs a sample of on-site writing, not a full competitive harvest.

From that cached text, derive tone-of-voice descriptors — formality register, sentence length/
rhythm, vocabulary patterns — **each one anchored to at least one verbatim quoted sentence with its
source URL**. This is `evidence-rules.md`'s discipline applied informally: no descriptor without a
quote backing it, and if the cached text is too thin to support a confident read, say so rather than
guessing.

Write the descriptor notes per `.cline/shared/references/writing-style.md`: no em-dash
splices, no AI-tell vocabulary, and each descriptor names who the speaker is, not a
mood (rule 10). Apply the writing-style keep-list: a descriptor must preserve the
site's odd specifics. The quotes stay verbatim, dashes and all. These descriptors
are the company voice layer that `writing-style.md` tells downstream skills (website-builder,
content-radar) to load before drafting public copy.

## Phase 4 — Cross-reference verbal identity (pointer, not copy)

Read `company_specification.md` §2 (Core Purpose & Differentiation) and §6 (Positioning &
Messaging) directly. Extract **by reference only**:

- The positioning statement's opening clause as a short excerpt (attribution, not the full
  paragraph).
- Messaging pillar *names* only (e.g. `"Pillar 1 — Built by the people who wrote IMS"`) — never
  their proof paragraphs.
- A pointer object naming the spec file and section headings.

This is the load-bearing anti-duplication rule: the spec is hand-authored and debated by the user
session over session, and `brand-kit` must never fork a second, driftable copy of it. If a future
`company-spec` revision changes §2/§6, this pointer means `brand-kit.md`'s readers go back to the
spec for the current text rather than trusting a stale excerpt.

## Phase 5 — Assemble and write

Read back `research/<slug>/brand-kit/brand-kit.json`, fill in `voice` (Phase 3) and
`verbal_identity` (Phase 4) in place of their `"pending-model-phase"` stubs, rewrite the file, then
write `research/<slug>/brand-kit/brand-kit.md` as a prose rendering: Logo (image reference +
alternates), Color Palette (hex / confidence / sources, sorted best-corroborated first), Typography,
Brand Voice (descriptors + verbatim quotes with links), Verbal Identity (pointer + short excerpt,
labeled *"see `company_specification.md` §2/§6 for the full, current text — do not copy this section
elsewhere"*), and a Warnings/Known Gaps block listing every degraded capability by name.

**No `gtm.py verify` gate** — deliberate, same reasoning `geo-audit` already applied to
`citation-report.json`: `brand-kit.json` is structured data (hex codes, file paths, font names), and
`brand-kit.md`'s prose carries no `[S#]`-taggable claims in the sense `verify` checks for. Its
untagged-statistic regex, Source Ledger resolution, and slop-vocabulary checks are built for
citation-ledger prose and don't map onto a color-swatch table or a file-path list. The prose still
honors `evidence-rules.md`'s spirit informally (every voice descriptor quote-backed, every
verbal-identity excerpt a pointer never a paraphrase) without running the mechanical gate.

## Phase 5.5 — Optional: type/spacing scale for a designed-from-scratch brand

`extract_brand.py`'s Phase 2 typography extraction is a `font-family` regex scan only — real-site
CSS is too fragmented across component-scoped styles, breakpoints and minified bundles to reliably
regex a coherent numeric type scale or spacing system out of it, and this stays a documented
ceiling of the scripted approach, not a gap to promise away. Never claim Phase 2 produced a type
scale; it did not and cannot.

When `source_mode` is `"designed-from-scratch"` (Phase 1 found no live site to scrape) — or when a
later design pass over an already-scraped brand-kit establishes explicit spacing/type conventions
that didn't exist before — add two optional fields, populated only when a real scale was actually
decided, never with a placeholder:

```json
"typography": {
  "...": "existing families/status/warnings unchanged",
  "type_scale": {
    "status": "designed | extracted | pending",
    "scale": [
      {"role": "display", "size": "3.5rem", "line_height": 1.05, "weight": 500},
      {"role": "h1", "size": "2.25rem", "line_height": 1.15, "weight": 500}
    ],
    "note": "Present only when a scale was actually established; omit the key entirely rather than emit a placeholder scale."
  }
},
"layout": {
  "status": "designed | pending",
  "container_max": "72rem",
  "container_max_narrow": "48rem",
  "gutter": "1.5rem",
  "section_rhythm": {"compact": "3rem", "standard": "5rem", "hero": "6rem"},
  "note": "Optional. Populated when a design pass established explicit spacing conventions; downstream website-builder runs should still apply its own generic whitespace guidance if this key is absent."
}
```

`layout` is a new top-level key alongside `logo`/`colors`/`typography`/`voice`/`verbal_identity`.
Render both sections in `brand-kit.md`'s Phase 5 output only when present, following the same
never-fabricate-a-fallback discipline already used for colors and logo — an absent `type_scale`/
`layout` key means the brand kit simply has no opinion yet, not a section rendered empty.

## Known gaps (read before running against an unfamiliar site)

- **Scraper-blocking incumbents.** Some sites 403 or redirect-loop `httpx` (same risk as
  gotcha #3 for `gtm.py` in `.clinerules/01-project.md`). Expect zero extraction from bot-defended marketing sites —
  degrade with a warning, never fabricate a fallback palette.
- **JS-rendered sites.** `httpx` fetches raw server HTML only, no headless browser. A React/Vue SPA
  injecting its logo/colors client-side (CSS-in-JS with no static stylesheet) yields a legitimately
  empty extraction — a known ceiling of this approach, not a bug.
- **SVG logos with no explicit fill** (`fill="currentColor"`, externally-applied CSS classes) — the
  regex scan finds zero colors. Expected, logged as a warning.
- **Ambiguous multiple logo candidates** (header mark vs. favicon vs. `og:image` disagree — common
  with a dark-mode variant or a social-share crop). Every candidate is downloaded and kept; only the
  top-scored one is `primary`.
- **Zero discoverable brand colors.** Report the emptiness plainly in `brand-kit.md`'s Warnings
  section — never invent a plausible-looking palette to avoid an empty-looking deliverable.
- **Logo-color background bias.** A raster logo flattened onto a white/transparent background can
  otherwise rank the background as a "brand color" — `sample_logo_colors` filters near-transparent,
  near-white, near-black and near-gray pixels before ranking; `logo-sample`-only colors still get
  lower confidence than anything corroborated by CSS or `theme-color`.
- **Voice phase depends on an existing `harvest` cache.** If none exists for the domain, say so
  explicitly rather than silently skipping the voice section.
- **Favicon-only fallback.** A site with no header logo and no `og:image` leaves a 16×16/32×32 icon
  as `primary` — legitimate but too small to color-sample reliably; flagged in `logo.warnings` so a
  human knows to source a better asset manually.
- **Type/spacing scale is never scripted-extracted.** `extract_brand.py`'s Phase 2 finds only
  `font-family` names; a numeric type scale (font-size/line-height/weight ramp) or a spacing/
  container-width system is out of reach for regex-based CSS scraping across real sites. When
  `source_mode: "designed-from-scratch"`, the model proposes a scale directly per Phase 5.5, as a
  design decision with a stated rationale — never as something "extracted."

## Reporting back

Summarize what was found: logo pick + alternate count; palette size and how many independent
sources corroborate the top entries (CSS vs. logo-sample vs. `theme-color`); fonts, or "none found";
voice — pages analyzed and quote count. Call out every degraded capability by name (per the tables
above), state plainly that this is a refreshable snapshot at a fixed path (re-running overwrites it,
unlike `geo-audit`'s append-only log), and give the output file paths.
