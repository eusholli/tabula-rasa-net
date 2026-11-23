# GEO/SEO implementation and analytics

Phase 9 detail, loaded when the GEO/SEO and analytics work is actually being done rather than on
every run. Two things stay in `SKILL.md` because they are not Phase 9: the **GEO/SEO baseline
audit** in Phase 2 (what the existing site already scores, read before anything is changed) and
the answer-first content rules in Phase 6. This file is the implementation those decisions land
in.

## Schema, llms.txt and metadata

- `SchemaInjector` (RSC) — `Organization` JSON-LD once in root `layout.tsx` from `siteSettings`,
  with `sameAs` listing the company's own public profiles (LinkedIn, X, GitHub), each one live;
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
  | About page | `AboutPage` whose `mainEntity` is the site `Organization`, carrying `founder` as `Person` (with `sameAs`), and `foundingDate` and `address` where `company.md` has them |
  | Article / blog post | `BlogPosting` with `headline`, `datePublished`, `dateModified`, `image`, `publisher` (the site `Organization`) and `author` as a `Person`: `name`, `sameAs` to that person's live profiles, `url` to their entry on the About page |
  | Every indexable page | `BreadcrumbList` |

- **An article names its author.** The byline is visible on the page, matches the `Person` markup,
  and is the real author: a `voice: author` piece's author, never a placeholder. Google asks whether
  a byline leads to "further information about the author" and calls a fabricated creator profile
  "a form of deception" ([Creating helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)).
  Links into the site's own pages carry anchor text that names the target. The `Person` and
  `sameAs` fields are the ones Google recommends for
  [Article](https://developers.google.com/search/docs/appearance/structured-data/article) and
  [Organization](https://developers.google.com/search/docs/appearance/structured-data/organization)
  markup.
- **Answer-nugget rule.** Every page's H1 is immediately followed by a self-contained, quotable
  definition of ~40–60 words (the unit AI answer engines lift). Write every heading as a direct
  topic or a buyer's question — never a vague fragment ("The service outline", "Overview") — and
  prefer geo-audit's engine-tested `query_text` phrasing for FAQ questions where it exists.
- `public/llms.txt` (the table of contents) and `public/llms-full.txt` (the pages in full) are
  **generated, never hand-edited**: `uv run .cline/shared/scripts/gtm.py site-read --site website
  --write-llms` reads the routes out of `src/lib/routes.ts`, extracts each page's headings,
  copy and calls to action from the components themselves, and rewrites both files. Each keeps its
  hand-written opening block, down to the first `## ` heading. Run it after any copy, heading, route
  or CTA change; `seo-check` polices both files against the routes, so a stale one fails the gate.
- `app/sitemap.ts` (Next `MetadataRoute.Sitemap`) and `app/robots.ts` (`MetadataRoute.Robots`,
  explicit `Allow` for `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `OAI-SearchBot`) —
  both read `src/lib/routes.ts`, which is the only list of routes on the site.
- **Stealth launch (optional, only when `company.md` calls for one).** The site stays reachable
  by link but asks every crawler, search and AI alike, to leave it alone until a public launch
  date. Write it directly into the four files that already decide indexing, unconditionally
  blocking — never as an env var or a runtime flag, since a launch already means a code change
  (the `llms.txt` regen below) and a flag is one more place to forget to flip: `app/robots.ts`
  disallows `*` plus each named AI crawler individually rather than trusting a bare `*` rule to
  cover a bot that also checks its own name; `app/sitemap.ts` returns `[]`; the root
  `layout.tsx` metadata sets `robots: { index: false, follow: false, nocache: true, googleBot: {
  index: false, follow: false } }`; `next.config.ts` adds an `X-Robots-Tag: noindex, nofollow`
  header for non-HTML responses a crawler might fetch directly. `public/llms.txt` and
  `public/llms-full.txt` carry a hand-written stealth notice in place of their usual generated
  content. Coming out of stealth is editing those same four files back to the normal form this
  page already describes, in the same diff as the real `--write-llms` regen — document the
  launch-day procedure in `DEPLOYMENT.md`. `gtm.py seo-check` detects a disallow-all
  `robots.txt` by content and stands down the sitemap-content and llms.txt-content checks
  accordingly.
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
- **llms.txt carries live pages and nothing else.** No "planned" block, no roadmap dates, no sentence
  about the company being pre-product, pre-revenue or early. An engine reading a roadmap learns that
  this company's pages are not worth fetching, and the file exists to be fetched. The shape that works
  is a one-line answer naming the category and the mechanism, then a link per live page with the
  claim that page argues. `gtm.py seo-check` fails a `Planned` heading in the file, warns on a
  path it names that no page implements, and a file shorter than a title with nothing under it warns, because a table of
  contents that lists nothing gives an answer engine nothing to cite.

## The About page

Every company site ships one. Google's guidance names "a site's About page" as a place a reader
finds the "background about the author or the site that publishes it"
([Creating helpful content](https://developers.google.com/search/docs/fundamentals/creating-helpful-content)),
and it is where an answer engine asked who the company is finds the facts in one place. The same
page says E-E-A-T "isn't a specific ranking factor", so the case is trust and accurate answers,
not a score. The shape, each part held to the rules that already govern the site:

1. The answer nugget: "<Company> is a <category> that <does what> for <whom>", from `company.md`.
2. What the company does, one H3 per offering, two or three sentences on what each produces.
3. What makes it different, competitors named. Every contrast is sourced per `evidence-rules.md`,
   and at least one concedes where a competitor is better (`writing-style.md`, "Concede").
4. Who it is for: the buyers in `company.md`'s Buyers section, in the words a buyer would use.
5. The team: each founder and author by name, a two-sentence background, links to their live
   profiles. Each person has an anchor an article's `author.url` can point at.
6. Key facts as an HTML `<dl>`: name, category, founded, founders, headquarters, offering, pricing
   model, competitors, profiles. Every row is a fact from `company.md`. A row with no
   fact is left out, never filled with "none yet" or "coming soon": `seo-check` fails a rendered
   sentence about our own status, and `.clinerules/02-website.md` rule 4 rules out anything
   presented as real that is not. A company with no clients has no "notable clients" row.
7. FAQ, through the existing `AnswerSnippetBlock`/`FAQ` pattern.

Nothing on it is invented. A missing fact is a question for the user, not a gap to fill. Whether
the page changes what answer engines say is measured, not assumed: `web-measure` Answers mode's `entity` probes
read what each engine says about the company against the key facts.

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
  regardless of which analytics stack ships. Once the site is public, `web-measure` Operate mode's launch
  mode does the rest: API access to Search Console and Bing, IndexNow on deploy, the
  `Engaged` quality event, and the daily pull behind its weekly report.
