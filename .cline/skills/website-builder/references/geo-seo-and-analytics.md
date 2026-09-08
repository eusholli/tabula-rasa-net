# GEO/SEO implementation and analytics

Phase 9 detail, loaded when the GEO/SEO and analytics work is actually being done rather than on
every run. Two things stay in `SKILL.md` because they are not Phase 9: the **GEO/SEO baseline
audit** in Phase 2 (what the existing site already scores, read before anything is changed) and
the answer-first content rules in Phase 6. This file is the implementation those decisions land
in.

## Schema, llms.txt and metadata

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

## Analytics & measurement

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
