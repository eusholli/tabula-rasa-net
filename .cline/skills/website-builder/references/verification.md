# website-builder — Verification checklist

Run every item before Phase 8 (review). Any failure is baseline debt: fix before presenting.

Two items are gates rather than checks. Item 12 (`site-audit --check`) holds the specifications
to what shipped; item 13 (`design-check`) holds the build to the vocabulary the specifications
decided. Both exit non-zero and neither is routed around.

0. **Browser preflight.** Before anything else, confirm the client's browser lane works:
   navigate to `https://example.com`, confirm the "Example Domain" heading is present, take a
   screenshot. On failure, under Claude Code: run `claude mcp list` and check for a `playwright`
   entry; if it is missing, run `claude mcp add playwright npx @playwright/mcp@latest` and retry
   the three-step probe once. If the retry still fails, or the client is not Claude Code, stop and
   follow README.md's "Verify the agent browser (every client)" section instead of debugging
   browser installation mid-run. Items marked **(browser required)** below (3, 5, 5b, 5c, 6)
   cannot be signed off without this lane; every other item is build- or `curl`-based and passes
   without it. A copy-only run with no layout changes may proceed without a browser; the skipped
   visual items are then baseline debt, named explicitly in the Phase 8 review.

1. Node ≥20 — confirm before Phase 4, plus the package manager matching the lockfile
   (`pnpm-lock.yaml` → `pnpm --version`; `package-lock.json` → `npm --version`). No Docker/Postgres
   prerequisite.
2. After scaffold: the build succeeds (`pnpm --dir website build`, or `npm --prefix website run
   build` per the lockfile) — catches TS/config errors before any dev-server work.
2a. **Storage-optional build.** Run the same build with all three `KEYSTATIC_GITHUB_*`/
   `KEYSTATIC_SECRET` vars unset. It must succeed and serve pages normally — a build that only
   succeeds with those vars present means `storage.kind` regressed to an `NODE_ENV` check (Open
   risk #2). Then `find .next -iname '*.nft.json' | xargs grep -l siteSettings` (or the singleton's
   file name) and confirm it appears in every route's trace, including `/keystatic/[[...params]]`
   and the `[[...slug]]` catch-all — an empty result means `outputFileTracingIncludes` is missing
   or misconfigured (Open risk #8). `npm run start` (or `pnpm start`) against that build and load a
   slug outside the prerendered set to confirm no "singleton is missing" / entry-not-found error at
   request time.
3. **(browser required)** Run the Phase 5 sequence and confirm `http://localhost:3000` renders
   the seeded homepage with brand colors/logo applied, and `/keystatic` is reachable locally
   showing the seeded `pages` collection and `siteSettings` singleton. (The reachability half is
   a `curl` 200 check; the brand-colors/logo half is the visual part that needs the browser.)
4. Spot-check GEO output: view-source or `curl` a page for `Organization`/`WebPage`/`FAQPage`
   `<script type="application/ld+json">` blocks; `curl localhost:3000/llms.txt`, `/llms-full.txt`,
   `/sitemap.xml`, `/robots.txt`. **Assert the page-type schema table, not just the presence of any
   `ld+json`:** each page carries the entity-level type its page type requires (a service page has a
   `Service` block, a definitional page a `FAQPage`, every indexable page a `BreadcrumbList`).
   Then check the host and status rules with `curl -sI`: locally, `/no-such-page` returns `404`,
   not a soft `200`; once deployed, the non-canonical host (`www` or apex, whichever lost)
   returns one `301` whose `Location` is the canonical host, and that location returns `200`
   with no second hop.
5. **(browser required)** Resize the browser (or DevTools responsive mode) across
   mobile/tablet/desktop breakpoints on the
   homepage and one content-heavy page (`/compare`) to confirm responsiveness.
5a. **Heading semantics.** Item 13's `multiple-h1` rule covers the one-`<h1>` half mechanically.
   What stays here is the half no check can read: view-source each touched page and confirm no
   skipped heading levels, and that every heading reads as a parseable topic or buyer question
   rather than a vague fragment like "The service outline".
5b. **(browser required) Visual audit on layout-touching runs.** When a run builds or restructures a page's layout,
   capture full-page screenshots (Playwright) before and after at desktop and mobile, and run the
   "most text-dense sections" pass: identify the densest walls of copy and confirm they were
   synthesised into scannable components per the visual-composition rules.
5c. **(browser required) Mobile and tablet navigation check.** At a mobile viewport width, confirm every primary nav
   item reachable on desktop is also reachable: either an operable hamburger/menu toggle exposes
   the same links, or the nav already reflows visibly (as `Footer.tsx` does). A `hidden md:flex`
   (or equivalent) nav block with no mobile counterpart is a defect, not an acceptable
   simplification. **Also check tablet widths (768-1024px, e.g. iPad portrait at 768-820px)** —
   the Tailwind `md` breakpoint fires at exactly 768px, so a nav with a realistic page count (5+
   items) plus wordmark and header CTA can clear the `md:flex` cutoff and still overflow or wrap
   at tablet width, with the hamburger already hidden. Pick the collapse breakpoint (`Header.tsx`'s
   `hidden … md:flex`/`MobileNav.tsx`'s `md:hidden`, or their equivalents) from the actual rendered
   nav-item count, not a default: count wordmark + nav links + header CTA width against the
   breakpoint's minimum viewport, and raise the breakpoint to `lg` (1024px) whenever that sum
   doesn't comfortably fit at the lower one. A visual check confirming no wrap/overflow between
   768px and 1024px is required whenever the nav item count changes.
5d. **(browser required) Keyboard and focus.** Tab through each touched page from the top and
   confirm three things: every interactive element the mouse can reach is reachable by keyboard,
   each one shows a visible focus indicator when it has focus, and the tab order follows the
   reading order. The focus ring is whatever `brand-kit.md` 6.3 specified; a control that removes
   the outline without a replacement at least as visible is a defect, not a style choice. This is
   the one accessibility floor with no mechanical backstop: `design-check` can flag an
   `outline-none` with no `focus-visible:` sibling, but it cannot see whether the ring that
   remains is actually visible against the surface behind it.
6. **(browser required)** Make one live content edit through the local `/keystatic` admin UI
   while the dev server is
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
   HTML for internal-framing vocabulary from strategy.md/the spec: page codenames
   ("definitional", "POV page"), framing devices ("Door 1", "Door 2"), working-list language
   ("fix-first", "priority page"). Any hit is a leak; fix it before Phase 8. The hand-rolled
   eyebrow pattern this item used to grep for (`uppercase tracking-widest` above a heading) is
   now item 13's job: an eyebrow is the `--text-eyebrow` role on `Type`, and a hand-built one
   fails `arbitrary-value`.
9a. **Plain-English proof-gap admissions are leaks too, not just structured markers.** Grep
   rendered pages for gap-admission phrasing: "we have no", "we do not yet have", "not yet",
   "still being set", "still validating", "we are validating", "will not publish until",
   "coming soon", "check back", "0 customers"/"zero customers". A hit is a leak *unless* the
   page is Running in Public (the one named exception in strategy.md's Website Direction — the whole page's premise
   is showing unfinished internal state). Anywhere else, the fix is to delete the section, not
   to keep the sentence and only restyle it — a well-designed callout box still renders the
   forbidden claim, it just renders it more prominently.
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

12. **The specifications describe what shipped.** `uv run .cline/shared/scripts/gtm.py site-audit
    --site website --check` exits 0. A non-zero exit lists the material changes still sitting
    outside `brand-kit.md`/`site-design.md`: resolve each with the user (Phase 2.5's rules apply,
    the site wins), write the specifications back, then re-record the baseline with `--write` and
    re-run this item. Skip only when the instance has no specifications at all, and say so in the
    review. Editorial patches and cosmetic file churn never fail this item, by design.
13. **`design-check` exits 0.** `uv run .cline/shared/scripts/gtm.py design-check --site website`.
    This is the second gate, and it stands to design where `verify` stands to prose: it is not a
    lint and is not routed around. It reads the company's own `globals.css` rather than a universal
    rule set, so every failure is the site disagreeing with a decision this company already took.

    What it settles, so no item above has to grep for it: the token contract is complete and every
    contract token resolves; ink clears its contrast floor on canvas; no framework default ramp
    (`slate-`, `gray-`, `text-white`) stands in for a brand token; no arbitrary value where a token
    exists; no `space-*` utility and no element that owns its gap twice; no container literal
    repeated where a primitive belongs; no utility naming a token that resolves to nothing; no raw
    hex outside the token layer; every `<table>` captioned; `--color-ink-muted` off body copy; one
    `<h1>` per page; and every file that moves named in the motion table, where moving covers a
    motion utility, a frame loop, and a state change a timer or a transition renders.

    Read `--json` output when you want the arbitrary-value histogram rather than the count. A
    failure is fixed at its source: a missing token goes into `globals.css`, a repeated literal
    becomes a primitive, a reach past the vocabulary becomes a specification decision. A floor
    broken on the user's explicit instruction is fine and belongs in the session's record under
    `research/<slug>/brand-kit/interviews/<date>.md`; one broken
    silently is a defect.

14. **What the check cannot see.** `design-check` reads vocabulary, never judgment. Three floors
    stay human, and a run that skips them has verified nothing about how the page reads:

    - **The contrast pairings the palette states.** Re-run `uv run
      .cline/skills/brand-kit/contrast.py --palette <palette.json> --strict` rather than eyeballing
      it. The checker tests the three contract ink tokens against canvas; the palette has more
      pairings than that.
    - **Hue and family counts.** Against `brand-kit.md` §3's palette and §4's family list, plus no
      gradient, blob or emoji-icon default the specifications did not ask for.
    - **The squint test and the text-mask test**, `.cline/shared/references/design-craft.md` §9.
      Squint until type is illegible and confirm the hierarchy still reads; mask the copy and
      confirm the geometry still says what the page is about. A page can pass every mechanical
      rule in this file and still open on a masthead instead of an argument.
