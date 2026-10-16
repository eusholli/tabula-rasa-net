# Known gaps in extraction

Read before running `extract` (or `import <website-url>`) against an unfamiliar site. Each is a
ceiling of the approach, not a bug, and each degrades with a warning rather than a guess.

- **Scraper-blocking sites.** Some hosts return 403 or redirect-loop `httpx`. Expect zero extraction
  from bot-defended marketing sites, degrade with a warning, and never fabricate a fallback palette.
- **JS-rendered sites.** `httpx` fetches server HTML only, with no headless browser. A client-side
  SPA with CSS-in-JS yields a legitimately empty extraction and an empty structure manifest. This is
  a ceiling of the approach, not a bug. When it happens, say so and fall back to the interview.
- **SVG logos with no explicit fill** (`fill="currentColor"`, external classes) sample zero colours.
- **Ambiguous logo candidates.** Header mark, favicon and `og:image` often disagree, especially with
  a dark-mode variant or a social crop. Every candidate is downloaded and kept; only the top-scored
  is `primary`.
- **Favicon-only fallback.** A site with no header logo and no `og:image` leaves a 32×32 icon as
  primary, too small to sample reliably. Flagged in `logo.warnings`.
- **Type and spacing scales are never extracted.** The typography pass finds `font-family` names and
  nothing else: real-site CSS is too fragmented across component scopes, breakpoints and minified
  bundles for a regex to recover a numeric ramp. A scale is always a decision made in the interview,
  recorded as one, and never described as extracted.
- **Structure crawl is capped** at `--max-pages` (default 12) and skips non-HTML routes. A large
  site's long tail is deliberately out of scope: a specification for 200 blog posts is a template
  decision, not 200 section lists.
- **Voice depends on a harvest cache.** With none for the domain, say so rather than skipping the
  voice section silently.
