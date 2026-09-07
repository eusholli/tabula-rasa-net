---
name: website-builder
description: "Build and iterate on the company's marketing website in website/ (Next.js App Router, Tailwind 4, shadcn/ui, built the way v0 builds). On a new site it follows brand-kit's two specifications, research/<slug>/brand-kit/brand-kit.md and site-design.md, and refuses to build without them. On an existing site the site wins: gtm.py site-audit reconciles the specifications to what was actually shipped, then a change interview drives the work, and approved changes are written back into the specifications. strategy.md is the decision of record for positioning and messaging, company_specification.md the evidence base, and every claim's proof lands in research/<slug>/website/proof-points.md (verify-gated, never rendered). Keystatic is an opt-in CMS layer, not the default. Use when the user asks to build the website, update the site, generate site copy, launch a dev preview, or work on the company's marketing site."
compatibility: "Requires Node.js 20+, pnpm or npm, outbound network access for installs, and a verified Playwright browser lane for the visual audit items: Cline ships the browser tool built in, Claude Code/Cursor/other MCP clients use Microsoft's @playwright/mcp server. Setup and the one-time verification probe are in README.md, 'Verify the agent browser (every client)'; enforced at item 0 of references/verification.md."
metadata:
  author: eusholli
  version: "2.0.0"
---

# website-builder

Scaffolds and iteratively maintains the focus company's real, running marketing website — the only
skill in this repo that writes application source code and manages a long-running local process,
rather than producing a document. Primary direction — positioning, messaging, information
architecture and page priorities — comes from `strategy.md` when it exists (the decision of
record); `company_specification.md` supplies the market research and evidence underneath it (ICP
segments, competitor dossiers, proof points, graded customer evidence, objection answers); look,
feel and structure come from `brand-kit`'s two specifications (below). Content persistence is
**git-native, never a database**. By default that means plain TSX in the repo. When a non-developer
needs to edit copy, [Keystatic](https://keystatic.com) is added as a layer: it stores every page and
setting as a plain MDX/YAML file under `website/content/`, edited through a real Admin UI and
committed via git like everything else here. This supersedes the smaller "website updates"
satellite the project roadmap once anticipated (copy-change proposals only) — this skill
builds and runs the actual site.

**The two specifications are the build brief, and the brief is followed.** `brand-kit` writes
`research/<slug>/brand-kit/brand-kit.md` (positioning, voice, colour, type, visual direction,
component styles) and `research/<slug>/brand-kit/site-design.md` (sitemap, section lists,
wireframes, fold discipline, exact copy, motion budget, build notes). v0's own instruction about a
generated design brief is that it must be followed rather than reinterpreted, and these two
documents are that brief authored deliberately. This skill builds what they say and argues with the
user when it disagrees, rather than quietly substituting its own judgment. How v0 builds, and where
this repo overrides it, is in [references/v0-method.md](references/v0-method.md); read it before the
scaffold path.

**Two shared references decide how a page is designed, and both are loaded on every run that builds
or restructures a page.** `.cline/shared/references/design-craft.md` is the judgment layer: framing
a reader's job, choosing a composition, geometry before components, gap ownership, evidence
discipline, and the named reflexes to reject. `.cline/shared/references/design-system.md` is the
vocabulary: the token contract every company shares and the primitive API this site composes from.
The specifications decide the values; these two decide the craft floor and the names, and neither is
waived by a brief.

**Precedence, when sources disagree:**

1. **The live site wins over the specifications** on an iterate run. Someone edited a real page for
   a real reason. Phase 2.5 reconciles the specs to the site, not the other way round.
2. `strategy.md` wins over `brand-kit.md` on positioning and messaging.
3. `brand-kit.md` and `site-design.md` win over this document's own defaults on anything they
   decide: colour, type, layout, the section list, the motion budget.
4. This document's defaults fill what the specs leave silent, and every silence filled that way gets
   reported as a spec gap rather than absorbed.

**Proof points are recorded, never rendered.** Every claim published on the site traces to a
proof point, and that mapping lives in `research/<slug>/website/proof-points.md` — an internal,
verify-gated ledger refreshed in place every run (Phase 6). No proof-level labels, evidence
tiers, or proof-gap caveats are rendered on the public site, in its JSON-LD, or in its
llms.txt: the site makes only claims the ledger backs, and the ledger is where the evidence —
and the gaps — are kept.

**"Proof-gap caveat" includes plain-English admissions, not just structured labels.** A sentence
like "we have no customer quote yet" or "we are still validating this" is a proof-gap caveat in
prose form, exactly as forbidden as a rendered `evidenceTier` field — the fact that it reads as
polished, on-voice copy does not exempt it. This has shipped once already (a "no customer quote
yet" disclaimer sat live on the Engagement page): the pull toward writing an honest-sounding
apology sentence instead of just omitting the claim is real, and it produces a page that reads
like an internal status note leaked into the copy. When a page has nothing to say about a topic
because the proof does not exist yet, the fix is to **not have a section about it**, not to
narrate the absence. If the company's positioning genuinely calls for showing an evidence gap
publicly (radical-honesty branding), that must be a decision made in `strategy.md` and named
explicitly as such — check for one before authoring caveat prose, never author it as a local,
undocumented judgment call in Phase 6. Running in Public is this site's one deliberate exception,
by strategy.md §4's own design ("our proof substitute until design partners exist") — that page's
entire premise is showing unfinished internal state, so it does not trigger this rule; a caveat
sentence dropped into an unrelated page (Engagement, a solutions page, anywhere else) does.

**Internal framing is direction, never copy.** Strategy/spec working names — page codenames
("the definitional page"), framing devices ("Door 1 / Door 2"), delivery-model tags ("fully
managed"), breadcrumb annotations ("Solutions · MVNO") — guide the builder; they are never
rendered on the public site as eyebrow/kicker/overline labels above headings. Genuine public
message copy (a pillar name the visitor should actually read) belongs in a heading or body
text, never in a small uppercase annotation strip.

**All rendered copy follows `.cline/shared/references/writing-style.md`.** Site copy is public
prose: Orwell base rules, no em-dash splices, no AI-tell vocabulary, written in the company
voice (`strategy.md` §3 decides what we say, brand-kit `voice.descriptors` decides how it
sounds, its `voice.lexicon` decides which words). Load the reference before drafting any copy in Phase 6.

**Two `gtm.py` gates run against the site, and nothing else does.** `site-audit` reads what moved
and reconciles the specifications to it; `design-check` reads whether the build stayed inside the
vocabulary the specifications decided. Both are static analysis over the source, both exit non-zero,
and neither is routed around. Everything else here is TypeScript/Next.js application territory, not
Python harvest/verify territory. The remaining `gtm.py` touchpoint is the proof
ledger, gated with `verify --file` (Phase 6). Rendered **copy** is still not mechanically gated:
`design-check` reads the build's vocabulary, not its prose, so the style greps in
`references/verification.md` items 9 to 11 remain hand-run. See Phase 6 and Open risk #4 in
[references/risks.md](references/risks.md).

**Keystatic is an opt-in layer, and it is a smaller, newer project than most of what this repo
otherwise touches.** Everything about it in this document applies only once the user has asked for a
CMS (Phase 4). Before writing `keystatic.config.ts`, confirm the current official Next.js App Router quickstart
(install command, exact `storage.kind`/`componentBlocks`/reader API shapes, Admin UI mount routes)
via whatever web fetch/search and browser tools the client provides (Cline: `fetch_web_content`; Claude Code: WebFetch) rather than trusting this document's API
sketches from memory — they are
structural guidance, not a pinned API contract. Note any drift in Reporting back. Version floor
verified 2026-08-13: `@keystatic/next@5.0.4` declares peer `next >=14` with React `^18.2 || ^19`,
so the Next.js 16.3 line scaffolds inside its supported range — re-check the peer range whenever
either side ships a new major.

## Phase 1 — Gather context

Hard-require `company_specification.md` at repo root. **Unlike `geo-audit`, there is no MOCK
fallback** — a website is the highest-stakes place in this repo to avoid inventing positioning. If
it's missing, stop and point the user at the `company-spec` skill.

Read §1–§9 directly and in full — not brand-kit's thin pointer-only excerpt. A website genuinely
needs the full section text (pillar Proof/Proof-gap/Fix, comparison-matrix rows, objection
answers/proof-gaps), a deliberate, documented departure from brand-kit's "pointer, never copy" rule.
Parse the `slug:` frontmatter field — the same field every other command in this repo keys its
output path on.

Locate `strategy.md` at repo root. **When present, it is the decision of record** for positioning,
messaging and page priorities: take the positioning statement and message house from its §2–§3 and
the IA/priority-page build list and fix-first list from its §4, rather than re-deriving them from
the spec's §6/§4 — the spec remains the market-research and evidence base (ICP segments, competitor
dossiers, proof points, citations, graded customer evidence) every claim on the site must trace
back to. When absent, derive from the spec as before and note in Reporting back that no committed
strategy exists yet.

**Locate the two specifications: `research/<slug>/brand-kit/brand-kit.md` and
`research/<slug>/brand-kit/site-design.md`.** What happens when they are missing depends on the
path:

- **Scaffold path (no `website/` yet): both are required.** Stop and say so:
  *"No brand kit and site design specification. Run `brand-kit init` first, or `brand-kit import`
  if there is an existing site or repo to start from. Building without them means inventing the
  brand at the keyboard, and what comes out looks like every other generated site."* Do not offer to
  proceed with defaults. This is the one hard gate in this phase, and it exists because a site built
  from nothing is expensive to unbuild.
- **Iterate path (`website/` exists): missing specs are a gap, not a stop.** Say that reconciliation
  and spec write-back are unavailable this run, offer `brand-kit import <the live URL>` to create
  them from what already exists, and continue if the user declines.

Read both in full when they exist. `site-design.md`'s copy tables are exact strings, not
descriptions: they are what Phase 2.5 compares the built site against.

Also read `research/<slug>/brand-kit/brand-kit.json` when present. It is a projection of
`brand-kit.md` for machine readers, so the document wins wherever the two disagree, and a
disagreement is worth reporting because it means the projection is stale. On an older instance with
a `brand-kit.json` but no specifications, treat the JSON as the brand source and note in Reporting
back that the site is being built without a design brief. **Never guess a brand colour** in any
case.

Optionally read `research/<slug>/geo-audit/citation-report.json` if present. Handle both row shapes
that coexist in that file (legacy `model_used` field vs. newer `engine`/`model`/`region_localized`
fields). Its `citation_success:false` rows' `query_text` values are real, engine-tested buyer
phrasing — higher-signal than anything synthesized fresh for `AnswerSnippetBlock` seeds.

On iterate runs, read `research/<slug>/website/proof-points.md` if present — the previous run's
claim→proof map. New claims must be added to it and changed claims updated (Phase 6).

## Phase 2 — Detect existing site: scaffold vs. iterate

Check for `website/` at repo root.

- **Absent** → full scaffold path (Phase 4).
- **Present** → iterate path: inventory existing content by listing `website/content/**`, check
  `git status`/`git diff` on `website/**` for uncommitted work already sitting from a prior session,
  and diff this run's changes against that baseline. **Never regenerate the whole tree on an iterate
  run** — only Phase 3's newly-identified gaps get scaffolded; everything else is left alone.
  Then run the **strategy-drift check**: if `strategy.md` exists, compare its `version`/
  `last_reviewed` frontmatter and committed decisions against what the live site currently says
  (hero, pillars, IA, page set). Where the strategy has moved past the site, the drift items —
  together with `strategy.md` §4's Fix-first list and any §5 measurement findings that demand copy
  changes — become the highest-priority work of this run, ahead of any new-page scaffolding.
  Report drift found (or "no drift") in Reporting back.

### GEO/SEO baseline audit (iterate path)

A site that predates this skill — or one assembled before the GEO/SEO implementation section was
followed — can be missing the baseline entirely, and every iterate run then builds pages on an
unchecked foundation. On **every iterate run**, audit the baseline before any content work. Missing
items are **baseline debt**: fix them first, ahead of new pages, and list them in Reporting back.

Checklist:

- [ ] `app/sitemap.ts` (Next `MetadataRoute.Sitemap`) present and covering every public route.
- [ ] `app/robots.ts` (`MetadataRoute.Robots`) with explicit `Allow` for the AI answer engines:
      `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `OAI-SearchBot`.
- [ ] `llms.txt` (table-of-contents) and `llms-full.txt` (concatenated) served and reachable.
- [ ] `Organization` JSON-LD in the root layout (from `siteSettings`).
- [ ] Per-page `WebPage` JSON-LD, and the page-type schema table (below) applied.
- [ ] `FAQPage` JSON-LD wherever visible FAQ content exists.
- [ ] Per-page metadata beyond a bare title: a real `description`, `alternates.canonical`,
      and OpenGraph/Twitter card fields on every public route, plus an OG image (file
      convention or generated).
- [ ] Every `<img>`/`Image` carries a meaningful `alt` (purely decorative images use an
      empty alt).
- [ ] Analytics mounted in the root layout per the Analytics & measurement section below,
      and the privacy page accurately describes what runs (no stale "no trackers" claims).

**Decouple the baseline from the CMS.** The llms.txt generator and sitemap/robots below read the
Keystatic `pages` collection — but the baseline must never wait for Keystatic to exist. If the site
has no CMS (or a hand-rolled one), provide a **no-CMS fallback**: a static route manifest for
`sitemap.ts`/`robots.ts` and static `public/llms.txt`/`llms-full.txt` files, kept in sync by hand
until Keystatic lands. Never leave the GEO baseline absent because the CMS isn't installed yet —
that is precisely the failure mode this audit exists to catch.

## Phase 2.5 — Reconcile the specifications to the site (iterate path)

Skip on a scaffold run. On an iterate run this comes before any new work, and nothing else in this
skill happens until it is settled.

**The site wins.** Someone edited a real page for a real reason, possibly a typo they spotted at
7am, possibly a rewrite they thought hard about. The specifications describe the site; when the two
disagree, the specifications are what gets corrected. That is the opposite of how a design brief
usually works, and it is deliberate: a brief that overwrites the user's own edits stops being worth
keeping.

**Read the drift mechanically, not by reading files.** A model re-reading `website/**` on every run
to spot a changed word is an expensive way to find nothing, and most runs find nothing:

```bash
uv run .cline/shared/scripts/gtm.py site-audit --site website          # what moved
uv run .cline/shared/scripts/gtm.py site-audit --site website --write  # record the new baseline
```

The manifest lives at `research/<slug>/website/site-manifest.json`. The first run against a site
with no baseline prints an inventory (routes, tokens, fonts, components, per-route section order)
and says to re-run with `--write`. Every later run prints only what moved, sorted into three
buckets, and you act on each differently:

| Bucket | What it means | What you do |
|---|---|---|
| **Material** | The specifications are now wrong about something structural: a route, a design token, a font, a component, a section list or its order, a site setting, or a spec-quoted string that was genuinely rewritten | Bring each one to the user. Argue whether the site or the spec is right. Usually the site is, and the spec gets updated to match |
| **Editorial** | A spec-quoted string changed by about a typo's worth (90% or more similar) | Patch the specification verbatim. No debate, no user question, no rewrite of the surrounding sentence |
| **Cosmetic** | Everything else that got touched | Nothing. The output says "Do not read these files" and it means it |

A clean run prints six lines and ends. That is the common case and it should stay cheap.

**Handle material items one at a time, and get approval per item.** For each: say what the site now
does, say what the specification currently claims, and recommend which one is right. A section
removed from a page might be a deliberate cut or an accident during an edit, and only the user
knows which. Record every resolution in `site-design.md`'s audit log with a date and a priority.

**Then rewrite the specifications to match**, bump their `version` and `last_reviewed`, and add a
change-log entry naming what the site taught them. Re-record the baseline with `--write` only after
the specifications actually match, because the baseline's whole job is to mean "the specs describe
this".

**When the extraction warns**, part of the site could not be read mechanically. Treat that area as
unverified rather than unchanged, and say so in Reporting back. A warning is not a pass.

**When no specifications exist**, skip this phase, say it was skipped and why, and offer
`brand-kit import <live URL>` to create them. Do not fabricate a specification from the site as a
side effect of a build run: that is `brand-kit`'s interview, and it needs the user in the room.

## Phase 3 — Plan the site: IA and content mapping

**When `site-design.md` exists, it already is this plan.** Its sitemap is the route list, its
per-page section lists are the block plan, its copy tables are the strings, and its motion table is
the animation budget. Do not re-derive any of that from the spec: read it, and bring anything it
does not cover to the user as a gap in the specification rather than filling it silently. The
mapping table below then applies only to what `site-design.md` leaves open, and the default IA is
overridden entirely.

Without `site-design.md`, build a concrete page/block plan from the mapping table in
"Spec/brand-kit → website mapping" below,
plus brand-kit's voice descriptors and `voice.lexicon` (the company voice layer, required for
drafting per `writing-style.md`; never stored fields).
Cross-reference §4's "Exists? No" rows (or `strategy.md` §4's priority-page ↔ query-map list,
which supersedes when present) and any `citation_success:false` geo-audit misses into a concrete
list of pages/`AnswerSnippetBlock`s to create.

**Then the framing pass, per page, before the plan is presented.** Read
`.cline/shared/references/design-craft.md` §1 to §3 first. For every page this run builds or
restructures, four questions and one rejection:

1. Who opens this page, in what moment, to decide what. Sourced from `company_specification.md` §3
   and `strategy.md` §4, so it costs the user nothing to answer.
2. The strongest answer this company can support, in one sentence.
3. The evidence that earns it. The artifact, not the adjective.
4. The caveat that changes it: who should conclude something else, and why.

Then name the composition this page category suggests by default, and reject it unless the material
earns it. Compare two hypotheses that differ in topology, density and where the evidence sits, never
in palette. The first viewport is the argument, not a masthead followed by setup.

**Render the pair and let the user choose.** Two arrangements described in prose read as two
reasonable paragraphs, and a user who cannot picture either one agrees with both, which is the same
failure as an interview where every recommendation was accepted. Copy
`.cline/skills/website-builder/references/composition-wireframe.html` to
`research/<slug>/brand-kit/compositions/<page>-<date>.html`, fill the two frames, open it, and ask
which one the reader's job selects. **The user picks.** Two hypotheses, not three: a third is
usually the first two averaged, and a choice between three is a choice nobody makes. The skeleton
is greyscale on purpose, so this renders on a from-scratch run where `website/` and the token
contract do not exist yet, and so the user is judging the shape of the argument rather than its
finish.

**Where `site-design.md` §2.0 already carries this, read it rather than redoing it**, and bring any
page whose framing is blank to the user as a gap in the specification. Where a page has no §2.0 yet,
write the answers into `site-design.md` as part of this phase, because the next run should not have
to re-derive them and a framing that lives only in a plan is a framing that gets lost.

**Present this plan to the user before writing any content.** This is the one place in this skill
closest to `company-spec`'s "never silently regenerate" doctrine — it decides what the site publicly
says about the company. Present the chosen composition alongside the route list: a section list
is an answer, and the user cannot check an answer without the question.

Suggested default IA — adjust to what the spec can actually honestly support, never force a page the
evidence doesn't back:

| Route | Content |
|---|---|
| `/` | Hero + Pillars + FeatureGrid + CTA |
| `/product` | Core product narrative |
| `/solutions/<segment>` | One per primary ICP segment from §3 |
| `/compare` | §7 comparison matrix, `ComparisonTable` block |
| `/customers` | Named references + sourced quotes — evidence grading lives in the proof ledger, not on the page |
| `/faq` | §9 objections, `FAQ` + `AnswerSnippetBlock`s |
| `/about` | §1/§5 overview, partners |
| `/contact` | — |
| *(as flagged)* | Any page §4 marks missing (e.g. pricing-approach, TCO) — only if the spec has enough honest material |

## Phase 4 — Scaffold or extend the codebase

**Scaffold** (no `website/` yet): build it the way v0 builds, per
[references/v0-method.md](references/v0-method.md). Read that file before running anything here;
what follows is the short form.

- Next.js App Router on the latest stable line (`create-next-app@latest`), `src/`, TypeScript
  strict, React.
- **Tailwind 4, CSS-first.** `@import "tailwindcss"` and a `@theme` block in `app/globals.css`,
  `@tailwindcss/postcss` in the build pipeline, `tailwind-merge` for class merging. **Never create a
  `tailwind.config.js`**: that is the v3 pattern, and the sections of this document that mention one
  apply only to a pre-existing v3 site.
- shadcn/ui as the component base. Any other registry is a deliberate addition named in
  `site-design.md` §6, declared in `components.json`'s `registries` map, never a prerequisite.
- The design floors in `v0-method.md` §6 always apply, and `brand-kit.md` and `site-design.md`
  override them wherever they decide something more specific.

**Content model on a scaffold: plain TSX by default.** Copy lives in components, in the repo, under
git, reviewed as a diff like everything else. Keystatic is an **opt-in layer added after the site is
approved**, and only when someone other than the builder will edit copy. Do not scaffold a CMS into
a site that has one editor: it doubles the moving parts, adds a schema to keep in sync with every
block, and buys nothing until a non-developer needs the admin UI. Every Keystatic instruction below
(schema, storage mode, reader, output-file tracing, the GitHub App) applies once that layer is
added, and not before. `site-design.md` §6 records which model this site chose.

**Without a CMS the GEO baseline still ships in full.** Use the no-CMS fallback described in the
baseline audit above: a static route manifest driving `sitemap.ts` and `robots.ts`, and hand-kept
`public/llms.txt` and `public/llms-full.txt` updated in the same diff as any route change. A missing
CMS is never a reason for a missing baseline.

**Iterate** (`website/` exists): extend only what Phase 3 identified as new. Leave existing
hand-edited files untouched. Match the site's existing stack rather than upgrading it mid-run: if it
is on Tailwind 3 with a config file, keep working in that shape and raise the upgrade as a material
item for the user to decide.

### The token bridge and the primitives — two hard steps, both gates

These run before any page is built, on the scaffold path and on the first iterate run that adopts
them. Neither is a suggestion, and `design-check` fails the build on either one being skipped.

**1. Write the token contract into `globals.css`.** Transcribe `brand-kit.md` §6.10 and
`site-design.md` §7 without interpretation. The whole contract goes in plain `@theme`, colour
aliases included, and **not** in `@theme inline`. With `inline` Tailwind writes the alias target
into each utility and never emits the contract custom property, so `.text-ink-primary` compiles to
`color: var(--color-heading-ink)` and `Section tone="contrast"` has nothing to re-point: the six
properties it sets for its subtree resolve against names no utility reads. Plain `@theme` compiles
to `color: var(--color-ink-primary)`, which is what makes the contrast surface work with no prop
and no context. Keep `@theme inline` for shadcn's own `--background`/`--foreground` layer, where
that is exactly the behaviour wanted. The contract, with what each name means and its contrast
floors, is `.cline/shared/references/design-system.md` §1, and §2.1 is a worked example in real
CSS.

Keep the company's own vocabulary underneath. The contract is an alias layer over the brand's colour
names, never a replacement for them, so `--color-ink-body: var(--color-body)` is right and renaming
`--color-body` is wrong.

A contract row the specifications left blank is a specification gap, not a value to invent here.
Take it back to `brand-kit` rather than deciding it in a build session: a token decided in a build
session is a decision with no record of why.

**2. Install the primitives.** Copy `.cline/skills/website-builder/primitives/*.tsx` into
`website/components/primitives/`. They are template-owned: on a later run they are re-copied from
the template, so a hand-edit made here is a hand-edit that gets overwritten. See
`.cline/skills/website-builder/primitives/README.md`.

They read contract tokens and nothing else, which is what lets one library serve every company. If a
primitive looks wrong on this site, the fix is a token value, not a primitive edit. If the site
genuinely needs a component the library has no name for, that is a specification decision that goes
through `brand-kit`, exactly as a ninth type role would.

Verify both with `uv run .cline/shared/scripts/gtm.py design-check --site website` before building a
page. Running it after a page is built means finding the same defect in every file that shipped.

Apply brand tokens with an **explicit human-confirmation checkpoint** before writing `logo.primary`
or the top-ranked font family into source — `brand-kit.json` itself documents false-positive risk on
both (a customer-logo-wall scrape can rank above the real logo; the top font is often a generic
platform default, not a real brand typeface).

### Visual composition — defect detection, not taste

Premium, modern, scannable output is a requirement, and its absence is a detectable defect, not a
matter of preference.

**The craft is `.cline/shared/references/design-craft.md`.** Read it, do not re-derive it here. It
carries the reader's-job framing (§1), the two reading speeds (§2), composition selection (§3),
geometry before components (§4), gap ownership and rhythm (§5), table, chart and statistic
discipline (§6), restraint (§7), the twenty-five named reflexes to reject (§8), and the squint and
text-mask tests (§9). Its §8 is the list this section used to hold in prose.

**The vocabulary is `.cline/shared/references/design-system.md`,** installed by Phase 4 and read by
every page you build. Three consequences for a build session, and they are the whole reason the
vocabulary exists:

- **`Section` owns vertical rhythm and surface. `Container` owns width and gutter. `Stack` and
  `Grid` own the gap.** No page component sets its own section padding, container width or sibling
  spacing, and no page reaches for a `space-*` utility. A container literal repeated across files is
  a missing primitive, and `design-check` reports it as one.
- **`Heading` and `Text` bind to the eight contract roles.** `text-[56px]` is not a smaller
  version of a decision; it is the absence of one. `--text-micro` and `--text-metric-compact`
  are advised extensions, defined when the brand needs them and named in the contract when it does.
- **Evidence goes through `EvidenceTable`, `Stat`, `BarComparison` and `Figure`.** A hand-rolled
  table whose numeric header disagrees with its own cells is the single most common evidence defect,
  and the primitive's data-driven column API makes it unrepresentable rather than merely discouraged.

What is genuinely site-specific, and stays here:

- **No wall-of-cards monotony.** More than two consecutive sections built from the *same* flat card
  pattern (same fill, same padding, a heading over a dense paragraph) is a defect. Vary the rhythm:
  alternate card grids, contrast panels, stat strips and split layouts so the page has cadence.
- **Synthesize prose into scannable components.** Dense paragraphs become bento grids, icon-led
  feature cards, stat nuggets or concise answer nuggets. Never delete a core value proposition;
  reformat it into a punchier component.
- **Progressive disclosure for depth.** Secondary detail (long FAQs, objection answers, deep specs)
  goes into an accordion (`<details>`/`<summary>`, crawlable with no client JS) so the primary page
  stays scannable while the depth stays reachable and indexable.
- **Iconography over ornament.** Use the installed icon set for feature markers and bullets, never
  stock-photo filler or meaningless decoration.
- **The renderer-output bug, which shipped once and cost a design-pass detour.** A page's custom
  component blocks and its raw document-renderer output (plain markdown headings, paragraphs and
  lists authored directly in content, rendered as siblings alongside the blocks) are not the same
  kind of thing. Blocks self-pad; raw markdown output does not. If spacing is assigned per element
  type as content grows, it is only a matter of time before one element type ships unpadded and runs
  edge-to-edge on narrow viewports while its siblings look fine. `Prose` exists for exactly this: it
  applies spacing through **one selector covering every sibling element type the renderer can emit**
  and caps the measure at `--container-reading`. Wrap renderer output in it. Keep per-element-type
  rules for font styling only, separate from the shared spacing rule.

If a screenshot of the page reads as a uniform grey document, or any text touches the viewport edge
at any width, it fails this bar.

### Accent color — scarcity and roles

Map `brand-kit.json`'s palette onto explicit roles: **primary** (the main brand color), **neutral**
(backgrounds/surfaces/text) and, where the palette supports it, a single **accent** for energy and
eye-direction. Apply a **60-30-10 discipline**: ~60% neutral, ~30% primary, ≤10% accent. The accent
is scarce by design — icon markers, one emphasized stat per strip, interactive/focus states — and
never large fills, never body text, at most a couple of sightings per viewport; the moment it is
everywhere it stops directing attention. Choose the accent through the same human-confirmation
checkpoint as the logo and font (extraction confidence is low for palette colors; a complementary
hue — e.g. a warm orange against a blue primary — gives the strongest eye-pull). A site may also
deliberately *adopt* a new accent as a brand decision; record that decision and apply it as a single
design token (e.g. `--color-accent`) so it stays disciplined.

Configure `keystatic.config.ts` so **neither local dev nor a production build ever depends on the
GitHub App existing**. Switch `storage.kind` on whether the three GitHub App secrets are actually
present in the environment, never on `NODE_ENV`:

```ts
const hasKeystaticGithubCreds =
  !!process.env.KEYSTATIC_GITHUB_CLIENT_ID &&
  !!process.env.KEYSTATIC_GITHUB_CLIENT_SECRET &&
  !!process.env.KEYSTATIC_SECRET;

storage: hasKeystaticGithubCreds
  ? { kind: 'github', repo: { owner: '<owner>', name: '<repo>' } }
  : { kind: 'local' },
```

(Verify this shape against current Keystatic docs — see header note.) An `NODE_ENV === 'production'
? 'github' : 'local'` conditional is a defect, not a stricter default: it makes a production build
hard-fail with `Missing required config in Keystatic API setup when using the 'github' storage
mode` on every deploy made before the GitHub App exists, including the first one. The GitHub App
is genuinely optional — it only backs the deployed `/keystatic` admin UI's *write* path (Phase 9);
public pages read `website/content/**` straight off the filesystem at build/request time
regardless of storage kind, so the site builds and serves correctly with zero Keystatic env vars
set. Document this in `DEPLOYMENT.md`'s "Required environment variables" section explicitly: which
vars, that all three are needed together for `github` mode, and that their absence degrades only
the admin UI's persistence, never the live site.

**Output File Tracing must be told about `content/` explicitly, or production reads it can still
break even with `storage.kind` fixed.** Keystatic's reader (`createReader(process.cwd(),
keystaticConfig)`) builds its file paths from the config object at runtime rather than through a
statically analyzable `import`/`require`/literal-path `fs` call, which is exactly the case Next's
own Output File Tracing docs (`@vercel/nft`, used to decide which files ship inside each route's
deployed serverless function) flag as one tracing "might fail to include." Any route that is not
fully static — the `/keystatic` admin routes always are dynamic, and so is any `[[...slug]]` request
outside `generateStaticParams`'s known set, via Next's default on-demand fallback — can then throw
a "singleton is missing" / entry-not-found error in production even though the build itself
succeeded and the content file is committed. Preempt it in `next.config.ts`:

```ts
const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/*': ['content/**/*'],
  },
};
```

`content/**/*` resolves from the Next.js project root (`website/`), so this one entry covers the
`siteSettings` singleton, every `pages` entry, and anything else Keystatic manages, without
enumerating files. Verify it worked by grepping the build output's trace files for a known content
path, e.g. `find .next -iname '*.nft.json' | xargs grep -l siteSettings` should list every route
including `/keystatic/[[...params]]` and the slug catch-all.

### Directory layout

```
website/
├── keystatic.config.ts           # collections, singleton, componentBlocks, storage mode
├── .env.example                  # KEYSTATIC_GITHUB_CLIENT_ID / _SECRET, KEYSTATIC_SECRET
├── package.json / pnpm-lock.yaml / next.config.mjs / tsconfig.json
├── tailwind.config.ts             # Tailwind v3 only — v4 has no such file; config lives in
│                                   # globals.css's `@theme`/`@theme inline` block instead. Verify
│                                   # the installed Tailwind major version before assuming either.
├── vercel.json                   # prep-only, see Phase 9
├── DEPLOYMENT.md                 # incl. one-time GitHub App setup instructions
├── content/
│   ├── pages/<slug>/             # one Keystatic entry per page (content.mdoc + local fields)
│   └── siteSettings/             # singleton: organization, brand, header, footer
├── public/{favicon.ico, llms.txt, llms-full.txt, brand/}
├── scripts/
│   ├── generate-llms-txt.ts      # prebuild step, Keystatic reader — pure filesystem, no DB
│   └── seed.ts                   # Phase 6 helper, built on Keystatic's reader/writer utilities
└── src/
    ├── app/
    │   ├── keystatic/[[...params]]/page.tsx      # Admin UI mount (verify route at impl time)
    │   ├── api/keystatic/[...params]/route.ts    # Admin UI backend (verify route at impl time)
    │   ├── layout.tsx, globals.css
    │   ├── [[...slug]]/page.tsx      # catch-all public site, generateMetadata() per page
    │   ├── sitemap.ts
    │   └── robots.ts
    ├── blocks/{Hero,FeatureGrid,Pillars,ComparisonTable,CTA,Testimonial,FAQ,TechSpecBlock,StatHighlightBlock,AnswerSnippetBlock}/Component.tsx
    ├── components/{SchemaInjector.tsx, RenderContent.tsx, Header.tsx, Footer.tsx}
    └── lib/{keystatic.ts, seo.ts}
```

Each `blocks/<Name>/Component.tsx` renders one Keystatic `componentBlock`; its schema lives in
`keystatic.config.ts` (or a colocated `schema.ts`), per the field table below rather than
enumerated file-by-file here.

### Keystatic schema (concrete fields)

- **`pages` collection** — `title` (text), `slug` (from entry path), `seo` (object: `title`,
  `description`, `canonicalURL`, `ogImage` → `fields.image()`), `content` (`fields.document()` with
  all ten block schemas below registered as `componentBlocks` — Keystatic's equivalent of Payload's
  blocks-array field, the closest match available).
- **`siteSettings` singleton** — `organization` (object → schema.org Organization: `legalName`,
  `url`, `logo` → `fields.image()`, `sameAs` array, `foundingDate`, `address`), `brand` (object:
  `primaryColor`/`secondaryColor`/`accentColor` text, `fontHeading`/`fontBody` text,
  `logoLight`/`logoDark` → `fields.image()` — seeded from `brand-kit.json`, editable afterward via
  `/keystatic`), `header` (nav array, CTA), `footer` (columns, legal/social links).
- **No `Media`/`Users` collections.** Images are inline `fields.image()` values stored as files
  under a configured directory (e.g. `public/brand/`, referenced by relative path). Auth is
  GitHub-account-based via the GitHub App in production, filesystem-only (no auth) in local dev — no
  separate auth schema needed.
- **GEO component blocks** (verbatim from the original technical brief):
  - `TechSpecBlock` — `functionName`, `protocolStandard`, `displayAs: definitionList|table`,
    `specs[]`. Renders `<dl>/<dt>/<dd>` or a table.
  - `StatHighlightBlock` — `primaryMetric`, `descriptor`, `context`, `sourceLabel`. Renders
    `<figure><data>…</data><figcaption>…</figcaption></figure>`.
  - `AnswerSnippetBlock` — `userQuery`, `directAnswer`. **Validate 40–60 words in the block's
    `schema` validation function** and self-count before writing rather than relying on the editor
    to catch it. Feeds `SchemaInjector`'s FAQPage JSON-LD.
- **Baseline marketing blocks** (needed beyond the 3 GEO blocks for a real site): `Hero`,
  `FeatureGrid`, `Pillars`, `ComparisonTable` (losing-axis-first row order, with visible copy
  framing the concession), `CTA`, `Testimonial`, `FAQ`. **No proof-apparatus fields** — no
  proof-gap `note` fields, no `evidenceTier`: proof points, evidence tiers and gaps live in the
  proof ledger (Phase 6), never in rendered content. **No label fields either** — no
  `eyebrow`/`kicker`/`overline` text fields on any block schema: annotation labels restating
  internal framing are never rendered (doctrine above), and the schema is where that is
  enforced structurally.

### Strategy/spec/brand-kit → website mapping

| Source | Artifact | Note |
|---|---|---|
| `strategy.md` §2 positioning statement (spec §6 when no strategy yet) | Homepage `Hero` headline/subhead | Full text from the source document, not brand-kit's excerpt |
| `strategy.md` §3 message-house pillars (spec §6 pillars when no strategy yet) | `Pillars` block | Proof-gaps carried into the proof ledger, never omitted — never rendered |
| `strategy.md` §4 priority pages ↔ query map **and Fix-first list** (spec §4 "Exists? No" rows when no strategy yet) + geo-audit misses | New pages + `AnswerSnippetBlock` seeds; fix-first repairs ahead of new builds | Prefer real engine-tested `query_text` phrasing where available |
| §7 comparison matrix | `/compare`, `ComparisonTable` | Row order preserved (losing axis first) |
| §9 objections | `FAQ` block | Honest answers public; proof-gap text carried into the proof ledger |
| §3 Anti-ICP / decline script | **Not** a public page | Sales-conversation language — fold the qualifying truth into segment-page copy + one FAQ entry instead |
| §1/§5 overview, partners | `About`/`Partners` | Never publish a "dead"/resolved-as-non-competitor partner as a live logo |
| brand-kit `colors.palette` | `tailwind.config.ts` + `siteSettings.brand` | Filter `confidence:"confirmed"` first, fall back down the tier list |
| brand-kit `typography.font_families` | `tailwind.config.ts fontFamily` (v3) or `@theme --font-*` (v4) | Human-confirm — often a generic platform default, not a real brand face |
| brand-kit `typography.type_scale` / `layout` (optional; see brand-kit `SKILL.md`) | `globals.css` `@theme` `--text-*`/`--spacing-*`/`--container-*` tokens | Human-confirm — brand-kit only ever proposes a scale for `source_mode: designed-from-scratch` runs (no live site to extract cadence from); for a scraped brand this key is typically absent, and this skill's own whitespace/type-scale guidance above is the fallback, not a value to copy verbatim from a live site's computed styles |
| brand-kit `logo.primary` | `fields.image()` on `siteSettings.brand.logo*`, copied into `public/brand/` | Human-confirm — documented false-positive-candidate risk |
| brand-kit `voice.descriptors` | Company voice layer for all copy drafting (per `writing-style.md`) | Never a stored field |
| brand-kit `voice.lexicon` | Which words that copy uses: owned terms verbatim, refused terms never, the reader's noun in body copy. Also governs page metadata, `llms.txt` and structured data, which is where a model reads the category from | Never a stored field |

Two-tier brand config is deliberate, don't collapse it later: Tailwind config (build-time) seeds
sensible defaults; `siteSettings.brand` (runtime, via CSS custom properties) is what a content editor
tweaks without a rebuild.

## Phase 5 — Start the dev server and open it live

No database step. Detect the package manager from the lockfile first (`pnpm-lock.yaml` → pnpm,
`package-lock.json` → npm — existing scaffolds may use either) and use it consistently for every
command. Simply:

```bash
pnpm --dir website dev          # or: npm --prefix website run dev — Bash run_in_background: true
```

Monitor-tail the backgrounded process for Next's "Ready in"/"started server on" banner, **then**:

```bash
open http://localhost:3000      # macOS
```

Never open the browser before the ready signal.

The browser used here is the client's Playwright lane, set up and verified once per machine
(README.md, "Verify the agent browser (every client)"): Cline ships the browser tool built in;
Claude Code, Cursor and other MCP clients use Microsoft's `@playwright/mcp` server. Item 0 of
[references/verification.md](references/verification.md) re-checks the lane before Phase 8.

## Phase 6 — Author and seed content

Draft real copy directly: headlines, pillar copy, FAQ answers, 40–60-word
`AnswerSnippetBlock` answers, using Phase 3's plan, brand-kit voice descriptors and the lexicon, and
following `.cline/shared/references/writing-style.md` in full (no em-dash splices, no AI-tell
vocabulary, no unnamed actors, company voice precedence). Run the two-pass edit audit on every
copy block: edit, name up to three remaining tells, revise once. This is a judgment call, not a mechanical transform, so
it stays in the agent's own authoring rather than a script.

**Then write the proof ledger: `research/<slug>/website/proof-points.md`.** Every claim the site
publishes maps to a row: page/section → the claim → the proof point or artifact behind it →
`[S#]` source or `[Inferred]`/`[Assumption]` tag → evidence tier → status (**backed** or **gap**,
with the fix named for each gap). Proof-gap/caveat language from `strategy.md` §3's pillars and
the spec's §6/§9 is carried into this ledger, never quietly dropped — and never rendered on the
site. Citations resolve against `company_specification.md`'s Source Ledger (the standard
fallback), so append any new source there before citing it. Refresh the ledger in place every
run: added claims get rows, removed claims lose theirs. Gate it before Phase 8:
`uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/website/proof-points.md` must
exit 0.

Write content as Keystatic entries under `website/content/pages/<slug>/` — either via a small
`website/scripts/seed.ts` helper built on Keystatic's own reader/writer utilities (safer than
hand-authoring the component-block serialization format from scratch — verify the exact format at
implementation time), or, for one-off edits during iteration, directly via Write/Edit like any other
file in this repo. New pages are new files; edits to an existing page are an ordinary working-tree
diff — reviewed identically via `git diff` in Phase 8, no separate draft/publish mechanism.

Track skill-generated vs. hand-edited entries in a gitignored `website/.seed-manifest.json` so a
re-run never overwrites a page a human editor changed via the live `/keystatic` route without saying
so.

## Phase 7 — Live iteration loop

The dev server stays running between turns — most content and component edits go live via direct
file writes + Next Fast Refresh, no restart needed. At the start of each new turn, re-check
liveness (`curl -sf http://localhost:3000`) before assuming the server is still up. Restart only on:
dependency changes, `keystatic.config.ts` schema changes (new/changed component blocks or fields),
or a dead process.

**The loop ends only when the user says they're done.** Keep proposing/making changes and checking
back for direction until then.

**Compose from the primitives, always.** Every page in this loop is built out of `Section`,
`Container`, `Stack`, `Grid`, `Heading`, `Text`, `Prose`, `EvidenceTable`, `Stat`, `BarComparison`,
`Figure`
and `Chip`, plus this site's own domain components built on top of them. Reaching past the
vocabulary is how the last site ended up with one container string repeated twenty times and a
hundred arbitrary type values, each one a decision the specification had already taken.

Three rules, and `design-check` enforces all three:

- **A primitive that does not exist is a specification decision**, not a local invention. Take it to
  `brand-kit`, the way a ninth type role goes there. A component invented in a build session is a
  decision with no record of why, and the next run cannot tell it from a mistake.
- **A primitive that looks wrong on this site is a token value**, not a primitive edit. The
  primitives are template-owned and get re-copied; a hand-edit here is a hand-edit that disappears.
- **Run `design-check` before Phase 8, not after.** A vocabulary defect found after ten pages ship
  is the same defect ten times.

### The change interview

Once Phase 2.5 has left the specifications and the site agreeing, ask what should change. Not "any
feedback?", which gets "looks good". Ask against the documents, because they are what makes a
specific question possible:

- Walk the pages in `site-design.md`'s priority order and ask, per page, what it is failing to do.
- Name what you would change first if it were your site, and why. A proposal gets a real answer;
  an open question gets a shrug.
- Check the things the specifications flagged and the build could not resolve: every
  `[OPEN DECISION]` still open, every claim in `proof-points.md` with status **gap**, every item in
  `site-design.md`'s audit log left unresolved.
- Where the user asks for something the specifications rule out (a sixth hue, a third animated
  component, a section with no proof behind it), say which rule it breaks and what it costs, then
  do what they decide. They own the brand. Log the departure.

**Implement, then show the result before writing anything back.** Run the dev server, walk the
changed pages with the user, and run the relevant verification items. A change the user has not
seen rendered is not approved, whatever they said about the description of it.

**On approval, write the changes back into the specifications.** This is the half of the loop that
gets skipped, and skipping it is what makes a specification stale enough to be ignored, which
eventually makes it worthless:

1. Update `site-design.md`: section lists, wireframes, copy tables with the exact new strings, the
   motion table, the audit log.
2. Update `brand-kit.md` for anything that touched colour, type, component styles or voice. New
   colour pairings mean re-running `contrast.py --strict` and pasting the new output into §3, never
   editing a ratio by hand.
3. Bump `version` and `last_reviewed` in both, and add a change-log entry saying what changed and
   why. Name what did **not** change too: a reader six months out needs to know which parts of the
   build are still described correctly.
4. Regenerate `brand-kit.json` from the updated `brand-kit.md` if the brand kit moved.
5. Re-record the site baseline: `gtm.py site-audit --site website --write`. Do this last, after the
   specifications match, because the baseline means "the specs describe this site" and recording it
   early makes that a lie.

## Phase 8 — Mark changes for review

One unified surface — a real simplification versus a database-backed CMS: `git status`/`git diff` on
`website/**` covers code, layout, config, *and* content, since a Keystatic entry is just a file.
Report code/component diffs and content diffs **separately in prose** for readability, but there is
only one mechanical review path underneath — no draft-vs-published split to keep straight. Never
auto-commit; leave everything in the working tree for the user's own review.

State plainly whether the specifications were written back (Phase 7) and whether the site baseline
was re-recorded. `gtm.py site-audit --site website --check` exits 0 only when nothing material sits
outside the specifications, and running it here is the cheapest way to be sure the two documents
still describe what is about to be reviewed. A non-zero exit is not a blocker for the user's review,
but it is something they need told.

The plain-language walkthrough and the commit itself belong to `website-review`. Hand off to it
rather than explaining the diff twice.

## Phase 9 — Deployment prep only

Scaffold `vercel.json` and `website/DEPLOYMENT.md` documenting:

- The one-time, manual, human step of creating a GitHub App for Keystatic's GitHub-mode storage
  (the skill cannot do this — it requires the user's own GitHub account/org settings) and the env
  vars it produces (`KEYSTATIC_GITHUB_CLIENT_ID`, `KEYSTATIC_GITHUB_CLIENT_SECRET`,
  `KEYSTATIC_SECRET` — verify exact names at implementation time).
- That no database/`DATABASE_URL` is needed at all.

**Never run `vercel deploy`, `vercel --prod`, or any deploy command.**

## GEO/SEO implementation

- `SchemaInjector` (RSC) — `Organization` JSON-LD once in root `layout.tsx` from `siteSettings`;
  per-page `WebPage` JSON-LD from `pages.<slug>.seo`; `FAQPage` JSON-LD auto-built by walking a
  page's `content` document for every `AnswerSnippetBlock`/`FAQ` item.
- **Schema by page type.** Every page ships at least one entity-level JSON-LD beyond a bare
  `WebPage`, chosen by what the page is:

  | Page type | JSON-LD |
  |---|---|
  | Homepage | `Organization` + `WebSite` |
  | Definitional / POV page ("What is X?") | `FAQPage` + `BreadcrumbList` |
  | Service page (a thing the company runs/sells) | `Service` (+ `BusinessAudience`) + `FAQPage` + `BreadcrumbList` |
  | Segment / solution page | `FAQPage` + `BreadcrumbList` |
  | Comparison page | `WebPage` (+ `ItemList` where it honestly fits) |
  | Every indexable page | `BreadcrumbList` |

- **Answer-nugget rule.** Every page's H1 is immediately followed by a self-contained, quotable
  definition of ~40–60 words (the unit AI answer engines lift). Write every heading as a direct
  topic or a buyer's question — never a vague fragment ("The service outline", "Overview") — and
  prefer geo-audit's engine-tested `query_text` phrasing for FAQ questions where it exists.
- `website/scripts/generate-llms-txt.ts` — standalone script using Keystatic's reader (`createReader` or
  equivalent — verify exact API at implementation time) directly against the filesystem, wired as
  `"prebuild"` in `package.json`; reads all `pages` entries, writes `public/llms.txt` (ToC) +
  `public/llms-full.txt` (concatenated). No database means no "unreachable at build time" failure
  mode to guard against — a plain, reliable filesystem read. If Keystatic is not installed, ship
  static `public/llms.txt`/`llms-full.txt` by hand instead (see the baseline audit's no-CMS
  fallback) — never omit them.
- `app/sitemap.ts` (Next `MetadataRoute.Sitemap`) and `app/robots.ts` (`MetadataRoute.Robots`,
  explicit `Allow` for `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `OAI-SearchBot`) —
  both read the same Keystatic reader, or the static route manifest on a no-CMS site.
- `[[...slug]]/page.tsx` `generateMetadata()` reads `pages.<slug>.seo`, falls back to `title` + an
  auto-derived description if SEO fields are empty.
- **Full social/canonical metadata on every page.** Beyond title/description:
  `alternates.canonical` (absolute, from the same site-origin constant the sitemap uses),
  `openGraph` (title, description, url, siteName, type) and `twitter` (card type), plus one
  OG image via the `opengraph-image` file convention (a static asset or an
  `ImageResponse`-generated one; the root-level file covers every page that does not
  override it). Build this through one shared helper so no route ships a bare title.
- **Keep llms.txt aligned.** Any run that adds or removes a route updates
  `llms.txt`/`llms-full.txt` in the same diff.

### Analytics & measurement

Ship measurement with the site, never as an afterthought, and keep it compatible with the
company's privacy posture:

- **Default stack: cookieless and GDPR-clean.** For an EU company, prefer an EU-hosted,
  cookieless analytics tool (e.g. Plausible) plus the deployment platform's real-user
  performance monitoring (on Vercel: `@vercel/speed-insights`, Core Web Vitals from real
  visits). Neither sets cookies or tracks individuals, so neither forces a consent
  banner. GA4 is a valid choice only behind a consent-management platform; do not wire it
  in without one, and expect ad-blocker attrition either way.
- **Mount in the root layout, production-only** (`NODE_ENV === 'production'`), so local
  dev does not pollute stats. Keep the analytics script configurable via env
  (`NEXT_PUBLIC_*`), documented in `website/.env.example` and `DEPLOYMENT.md`.
- **Plausible: ship the site-specific snippet, never the legacy one.** The current
  snippet (dashboard: site settings, "Review Installation") has two parts: an inline
  `window.plausible` init stub and a `pa-<hash>.js` script whose URL hash identifies
  the site; there is no `data-domain` attribute anymore. New site entries fail
  Plausible's installation check with the legacy `script.js` + `data-domain` format.
  Port both parts as `next/script` tags with `strategy="beforeInteractive"`, the
  inline stub first and carrying an `id`: it is the only strategy with documented
  execution order, and it puts both parts in the initial HTML, which the installation
  check scans for (`afterInteractive` injects client-side after hydration, invisible
  to the scan). Back the script URL with a `NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL` env
  var, not a domain var. Off the registered domain the script still loads but logs
  "Ignoring Event: localhost" and sends nothing: expected, not a bug. DEPLOYMENT.md
  records the dashboard steps (create the site entry, re-run the installation check
  after deploy).
- **Measure the one conversion that matters.** Fire a custom event on the primary CTA
  (the demo-booking form submit) and register it as a goal in the analytics dashboard
  (manual step, documented in DEPLOYMENT.md). Call `window.plausible(...)` through a
  tiny helper that no-ops when the function is absent; the init stub queues calls
  made before the external script loads, so early events are not lost.
- **The privacy page must tell the truth.** Whatever runs must be described there
  accurately: which tool, where it is hosted, that it sets no cookies and collects no
  personal data (when that is the case). A stale "no analytics" claim on a site that runs
  analytics is a defect on par with a broken page.
- **Search Console is not analytics.** Verify the property and submit the sitemap
  (manual, documented in DEPLOYMENT.md) regardless of which analytics stack ships.

## Open risks / tradeoffs

Tracked in [references/risks.md](references/risks.md) — Keystatic API currency, the manual
GitHub App step, git-committed images, the rendered-content honesty gap (#4, applied in Phase 6),
seed-script idempotency, the repo's first JS/Node conventions, and logo/font auto-trust risk.
Load it before making scaffold decisions.

## Verification

The full pre-Phase-8 checklist lives in [references/verification.md](references/verification.md):
environment and build, dev-server smoke test, GEO schema-by-page-type assertions, responsive and
heading-semantics checks, visual audit on layout-touching runs, Keystatic live edit, iterate-path
re-run, the proof-ledger gate, leak greps (proof apparatus, internal framing, style), and the
metadata/analytics spot-check. Run every item; any failure is baseline debt, fixed before Phase 8.

Two of those items are gates rather than checks, and neither is routed around. **Item 12**,
`site-audit --check`, holds the specifications to what shipped. **Item 13**, `uv run
.cline/shared/scripts/gtm.py design-check --site website`, holds the build to the vocabulary the
specifications decided: the contract complete and resolving, no framework default ramp, no arbitrary
value where a token exists, no repeated container literal, no uncaptioned table, one `<h1>` a page.
It reads this company's own `globals.css`, so every failure is the site disagreeing with a decision
this company already took. **Item 14** is what no check can see: the contrast pairings the palette
states, the hue and family counts, and the squint and text-mask tests from `design-craft.md` §9.

## Reporting back

Summarize: scaffold vs. iterate; the Phase 2.5 reconciliation result (material items and how each
was resolved, editorial patches applied, or "nothing moved"); whether the specifications were
written back and their new versions; what changed (a single `git diff --stat` covering code and content
together, described in plain sentences); which brand assets were applied vs. flagged for human
confirmation; GEO/SEO artifacts written; dev server URL and whether it's still running; the proof
ledger path and its `verify` result; every rendered claim traceable to a ledger-flagged proof gap,
for a sanity check before publishing. If Keystatic's live API diverged from this document's
sketches, say so explicitly so the divergence gets noticed rather than silently baked in.
