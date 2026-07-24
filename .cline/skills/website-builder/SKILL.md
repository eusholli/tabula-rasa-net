---
name: website-builder
description: Generate or iterate on the company's marketing website — a Next.js (App Router) + Keystatic (git-native CMS, no database) app in website/ — taking primary direction from strategy.md when present (positioning §2, message house §3, IA/page priorities and fix-first list §4 — the decision of record), with company_specification.md (§1–§9) as the market-research and evidence base and research/<slug>/brand-kit/brand-kit.json for look and feel, with GEO/SEO built into every page, every claim's proof points recorded in research/<slug>/website/proof-points.md (verify-gated, never rendered on the public site), a live local dev server, and a continuous iteration loop with the user. Use when the user asks to build the website, update the site, generate site copy, launch a dev preview, or work on the company's marketing site.
---

# website-builder

Scaffolds and iteratively maintains the focus company's real, running marketing website — the only
skill in this repo that writes application source code and manages a long-running local process,
rather than producing a document. Primary direction — positioning, messaging, information
architecture and page priorities — comes from `strategy.md` when it exists (the decision of
record); `company_specification.md` supplies the market research and evidence underneath it (ICP
segments, competitor dossiers, proof points, graded customer evidence, objection answers); look and
feel come from `research/<slug>/brand-kit/brand-kit.json`; content persistence is
**git-native, never a database** — [Keystatic](https://keystatic.com) in GitHub mode stores every
page and setting as a plain MDX/YAML file under `website/content/`, edited through a real Admin UI,
committed via git like everything else in this repo. This supersedes the smaller "website updates"
satellite the project roadmap once anticipated (copy-change proposals only) — this skill
builds and runs the actual site.

**Proof points are recorded, never rendered.** Every claim published on the site traces to a
proof point, and that mapping lives in `research/<slug>/website/proof-points.md` — an internal,
verify-gated ledger refreshed in place every run (Phase 6). No proof-level labels, evidence
tiers, or proof-gap caveats are rendered on the public site, in its JSON-LD, or in its
llms.txt: the site makes only claims the ledger backs, and the ledger is where the evidence —
and the gaps — are kept.

**Internal framing is direction, never copy.** Strategy/spec working names — page codenames
("the definitional page"), framing devices ("Door 1 / Door 2"), delivery-model tags ("fully
managed"), breadcrumb annotations ("Solutions · MVNO") — guide the builder; they are never
rendered on the public site as eyebrow/kicker/overline labels above headings. Genuine public
message copy (a pillar name the visitor should actually read) belongs in a heading or body
text, never in a small uppercase annotation strip.

**All rendered copy follows `.cline/shared/references/writing-style.md`.** Site copy is public
prose: Orwell base rules, no em-dash splices, no AI-tell vocabulary, written in the company
voice (`strategy.md` §3 decides what we say, brand-kit `voice.descriptors` decides how it
sounds). Load the reference before drafting any copy in Phase 6.

**No `gtm.py` involvement in the site itself** — this is TypeScript/Next.js application
territory, not Python harvest/verify territory. The one `gtm.py` touchpoint is the proof
ledger, gated with `verify --file` (Phase 6). Rendered site content is still not mechanically
gated — see Phase 6 and Open risk #4 below.

**Keystatic is a smaller, newer project than most of what this repo otherwise touches.** Before
Phase 4 writes `keystatic.config.ts`, confirm the current official Next.js App Router quickstart
(install command, exact `storage.kind`/`componentBlocks`/reader API shapes, Admin UI mount routes)
via web fetch/search tools (`fetch_web_content`, browser) rather than trusting this document's API
sketches from memory — they are
structural guidance, not a pinned API contract. Note any drift in Reporting back.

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

Locate `research/<slug>/brand-kit/brand-kit.json`. If missing, offer to invoke the `brand-kit` skill
now; if the user declines, proceed with Tailwind's neutral default palette and flag this plainly in
Reporting back — **never guess a brand color**.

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

## Phase 3 — Plan the site: IA and content mapping

Build a concrete page/block plan from the mapping table in "Spec/brand-kit → website mapping" below,
plus brand-kit's voice descriptors (the company voice layer, required for drafting per
`writing-style.md`; never a stored field).
Cross-reference §4's "Exists? No" rows (or `strategy.md` §4's priority-page ↔ query-map list,
which supersedes when present) and any `citation_success:false` geo-audit misses into a concrete
list of pages/`AnswerSnippetBlock`s to create.

**Present this plan to the user before writing any content.** This is the one place in this skill
closest to `company-spec`'s "never silently regenerate" doctrine — it decides what the site publicly
says about the company.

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

**Scaffold** (no `website/` yet): create it as a current Next.js App Router app + `src/` + TypeScript strict +
Tailwind CSS + Keystatic, following Keystatic's current official Next.js quickstart (confirm exact
commands per this file's header note) and then layering the structure below on top.

**Iterate** (`website/` exists): extend only what Phase 3 identified as new. Leave existing
hand-edited files untouched.

Apply brand tokens with an **explicit human-confirmation checkpoint** before writing `logo.primary`
or the top-ranked font family into source — `brand-kit.json` itself documents false-positive risk on
both (a customer-logo-wall scrape can rank above the real logo; the top font is often a generic
platform default, not a real brand typeface).

### Visual composition — defect detection, not taste

Premium, modern, scannable output is a requirement, and its absence is a detectable defect — not a
matter of preference. Apply these on every page you build or touch:

- **No wall-of-cards monotony.** More than two consecutive sections built from the *same* flat card
  pattern (same fill, same padding, a heading over a dense paragraph) is a defect. Vary the rhythm:
  alternate card grids, full-bleed dark panels, stat strips and split layouts so the page has visual
  cadence.
- **Synthesize prose into scannable components.** Dense paragraphs become bento grids, icon-led
  feature cards, stat nuggets or concise answer nuggets — never delete a core value proposition,
  reformat it into a punchier component.
- **Progressive disclosure for depth.** Secondary detail (long FAQs, objection answers, deep specs)
  goes into an accordion (`<details>`/`<summary>`, crawlable with no client JS) so the primary page
  stays scannable while the depth stays reachable and indexable.
- **Iconography over ornament.** Use the installed icon set (e.g. `react-icons`) for feature
  markers and bullets — never stock-photo filler or meaningless decoration.
- **Whitespace and hierarchy.** Generous section spacing, one typographic scale, a strict
  heading-by-heading information hierarchy. If a screenshot of the page reads as a uniform grey
  document, it fails this bar.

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

Configure `keystatic.config.ts` so **local dev never depends on the GitHub App**:

```ts
storage: {
  kind: process.env.NODE_ENV === 'development' ? 'local' : 'github',
  repo: { owner: '<owner>', name: '<repo>' }, // github mode only
}
```

(Verify this shape against current Keystatic docs — see header note.) Local dev writes straight to
`website/content/**` on disk; only the deployed `/keystatic` route needs the GitHub App (Phase 9).

### Directory layout

```
website/
├── keystatic.config.ts           # collections, singleton, componentBlocks, storage mode
├── .env.example                  # KEYSTATIC_GITHUB_CLIENT_ID / _SECRET, KEYSTATIC_SECRET
├── package.json / pnpm-lock.yaml / next.config.mjs / tailwind.config.ts / tsconfig.json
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
| brand-kit `typography.font_families` | `tailwind.config.ts fontFamily` | Human-confirm — often a generic platform default, not a real brand face |
| brand-kit `logo.primary` | `fields.image()` on `siteSettings.brand.logo*`, copied into `public/brand/` | Human-confirm — documented false-positive-candidate risk |
| brand-kit `voice.descriptors` | Company voice layer for all copy drafting (per `writing-style.md`) | Never a stored field |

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

## Phase 6 — Author and seed content

Draft real copy directly: headlines, pillar copy, FAQ answers, 40–60-word
`AnswerSnippetBlock` answers, using Phase 3's plan and brand-kit voice descriptors, and
following `.cline/shared/references/writing-style.md` in full (no em-dash splices, no AI-tell
vocabulary, company voice precedence). This is a judgment call, not a mechanical transform, so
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

## Phase 8 — Mark changes for review

One unified surface — a real simplification versus a database-backed CMS: `git status`/`git diff` on
`website/**` covers code, layout, config, *and* content, since a Keystatic entry is just a file.
Report code/component diffs and content diffs **separately in prose** for readability, but there is
only one mechanical review path underneath — no draft-vs-published split to keep straight. Never
auto-commit; leave everything in the working tree for the user's own review.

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
- `scripts/generate-llms-txt.ts` — standalone script using Keystatic's reader (`createReader` or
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

1. **Keystatic API/config currency.** A smaller, newer project than most prior art here; verify the
   exact current config shape against live docs at implementation time (see header note) rather than
   trusting this file's API sketches.
2. **GitHub App creation is a manual, one-time human step** the skill cannot automate — document it
   clearly in `DEPLOYMENT.md`; local dev must never depend on it (Phase 4's `NODE_ENV`-conditional
   `storage.kind`).
3. **Images committed to git.** `fields.image()` stores images as real files in the repo; a
   large/growing media library will bloat repo size over time. Acceptable for a marketing site at
   this stage; Git LFS is a future option if it becomes a problem, out of scope now.
4. **No mechanical honesty gate on rendered content.** The proof ledger IS `verify`-gated
   (Phase 6), but the rendered copy itself is not. Mitigate procedurally: every rendered claim
   must trace to a ledger row, and Reporting back must list every rendered claim whose ledger
   row is a flagged proof-gap, for human review before publish.
5. **Seed-script idempotency.** Both scaffold and iterate paths write content; must upsert by slug
   (never duplicate) and track skill-generated vs. hand-edited entries (`.seed-manifest.json`) so a
   re-run never silently overwrites a page a human edited via `/keystatic`.
6. **First JS/Node precedent in this repo** — no existing lint/format/CI convention to inherit;
   scaffold ESLint/Prettier by default (standard for a Next.js app).
7. **Logo/font auto-trust risk** — both the logo top-score pick and the top font in
   `brand-kit.json`'s `typography.font_families` carry documented false-positive/uncertainty risk;
   Phase 4's human-confirmation checkpoint exists specifically to catch this.

## Verification

1. Node ≥20 — confirm before Phase 4, plus the package manager matching the lockfile
   (`pnpm-lock.yaml` → `pnpm --version`; `package-lock.json` → `npm --version`). No Docker/Postgres
   prerequisite.
2. After scaffold: the build succeeds (`pnpm --dir website build`, or `npm --prefix website run
   build` per the lockfile) — catches TS/config errors before any dev-server work.
3. Run the Phase 5 sequence and confirm `http://localhost:3000` renders the seeded homepage with
   brand colors/logo applied, and `/keystatic` is reachable locally showing the seeded `pages`
   collection and `siteSettings` singleton.
4. Spot-check GEO output: view-source or `curl` a page for `Organization`/`WebPage`/`FAQPage`
   `<script type="application/ld+json">` blocks; `curl localhost:3000/llms.txt`, `/llms-full.txt`,
   `/sitemap.xml`, `/robots.txt`. **Assert the page-type schema table, not just the presence of any
   `ld+json`:** each page carries the entity-level type its page type requires (a service page has a
   `Service` block, a definitional page a `FAQPage`, every indexable page a `BreadcrumbList`).
5. Resize the browser (or DevTools responsive mode) across mobile/tablet/desktop breakpoints on the
   homepage and one content-heavy page (`/compare`) to confirm responsiveness.
5a. **Heading-semantics check.** View-source each touched page: exactly one `<h1>`, no skipped
   heading levels, and every heading reads as a parseable topic or buyer question (no vague
   fragments like "The service outline").
5b. **Visual audit on layout-touching runs.** When a run builds or restructures a page's layout,
   capture full-page screenshots (Playwright) before and after at desktop and mobile, and run the
   "most text-dense sections" pass: identify the densest walls of copy and confirm they were
   synthesised into scannable components per the visual-composition rules.
6. Make one live content edit through the local `/keystatic` admin UI while the dev server is
   running, confirm it appears without a restart, and confirm `git status` shows the corresponding
   content file as changed — validates the unified Phase 8 review mechanic.
7. Re-run the skill a second time against the now-existing site and confirm it takes the iterate
   path (Phase 2) rather than re-scaffolding, and that unpublished hand-edits under `website/**`
   survive untouched.
8. Confirm the proof ledger gates: `uv run .cline/shared/scripts/gtm.py verify --file
   research/<slug>/website/proof-points.md` exits 0.
9. Confirm no proof apparatus or internal framing renders: `curl` (or view-source) the built
   pages and grep for ledger-only markers — "Proof level", `evidenceTier`, evidence-tier
   labels — plus the JSON-LD blocks and `/llms.txt`/`/llms-full.txt`. Also grep the rendered
   HTML for internal-framing vocabulary from strategy.md/the spec — page codenames
   ("definitional", "POV page"), framing devices ("Door 1", "Door 2"), working-list language
   ("fix-first", "priority page") — and for eyebrow/kicker class patterns such as
   `uppercase tracking-widest` above headings. Any hit is a leak; fix it before Phase 8.
10. **Style-grep the rendered output.** `curl` (or view-source) each touched page plus
    `/llms.txt`/`/llms-full.txt` and grep for the em dash (U+2014) and the gated AI-tell
    vocabulary from `writing-style.md` (delve, tapestry, ever-evolving, "it's important to
    note", "look no further", "in conclusion", "not just … but", supercharge, unleash; and
    the rule-9 additions: "it's worth noting", "at the end of the day", "here's the thing",
    "what nobody tells you", "what most people get wrong", "experts agree", "studies show",
    "widely regarded as", "marks a pivotal moment", "plays a vital role", "stands as a
    testament", meticulous(ly), intricate, paramount, multifaceted, embark). Any hit in
    visible copy, meta descriptions, JSON-LD text or llms.txt files is a leak; fix it
    before Phase 8. Verbatim customer quotes are the only exempt hits.
11. **Metadata and analytics spot-check.** `curl` (or view-source) the homepage and two
    touched pages: assert a `<link rel="canonical">`, `og:title`/`og:description`/
    `og:image` and `twitter:card` tags, the analytics snippet (production builds only;
    for Plausible, the `pa-*.js` URL and the inline `window.plausible` init stub, both
    present in the initial HTML), and no `<img>` without an `alt` attribute.
    `curl -sI localhost:3000/llms.txt` returns 200. Any miss is baseline debt; fix it
    before Phase 8.

## Reporting back

Summarize: scaffold vs. iterate; what changed (a single `git diff --stat` covering code and content
together, described in plain sentences); which brand assets were applied vs. flagged for human
confirmation; GEO/SEO artifacts written; dev server URL and whether it's still running; the proof
ledger path and its `verify` result; every rendered claim traceable to a ledger-flagged proof gap,
for a sanity check before publishing. If Keystatic's live API diverged from this document's
sketches, say so explicitly so the divergence gets noticed rather than silently baked in.
