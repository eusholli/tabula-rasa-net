# website-builder — the pass before handoff

The three mechanical gates are in `SKILL.md` step 3, and they run on every change. This file is what
those gates cannot read. Run it before handing off to `website-review` on any run that touched
layout, copy the reader sees, or the machine-readable surface. A failure here is baseline debt: fix
it before presenting, do not file it.

## 0. Browser preflight (once per machine, re-checked per run)

Navigate to `https://example.com`, confirm the "Example Domain" heading, take a screenshot. On
failure under Claude Code: `claude mcp list` and look for a `playwright` entry; if it is missing,
`claude mcp add playwright npx @playwright/mcp@latest` and retry the probe once. If the retry fails,
or the client is not Claude Code, stop and follow README.md's "Verify the agent browser (every
client)" rather than debugging browser installation mid-run.

Items marked **(browser)** cannot be signed off without this lane. A copy-only run with no layout
change may proceed without one; the skipped items are then baseline debt, named in the handoff.

## 1. The rendered pass

Run the dev server, then:

```bash
uv run .cline/shared/scripts/gtm.py seo-check --site website --serve http://localhost:3000
```

`--serve` adds what only real HTML shows: a route answering anything but 200, a link into a 404, the `<h1>` count per page, and the status-phrase scan over rendered copy, meta descriptions,
JSON-LD and `llms.txt`. Leave it at zero failures.

Two things it cannot catch, so read them by eye: a sentence reporting on our own evidence, testing or
release status that avoids every phrase on its list, and a third party (a logo, a quote, a case
study) that does not exist. The first is what the doctrine in `.clinerules/02-website.md` rule 4 is
for; the second is the floor.

## 2. The answer-engine pass

`curl` the touched pages and confirm each carries the entity-level JSON-LD its page type requires
(a service page a `Service` block, a definitional page a `FAQPage`, the About page an `AboutPage`
whose `Organization` names its `founder`, an article a `BlogPosting` with a `Person` author, every
indexable page a `BreadcrumbList`), not merely some `ld+json`. Every `sameAs` and `url` in those
blocks resolves to a live page. Then `curl localhost:3000/llms.txt`,
`/llms-full.txt`, `/sitemap.xml`, `/robots.txt` and confirm each returns 200 and names only
routes that have a page. The generation rules are `references/geo-seo-and-analytics.md`.

Check the answer nuggets by eye: every buyer question a page answers is answered in the first 40 to
60 words under its heading, in a form a model can lift whole. A heading reads as a parseable topic or
question, never a vague fragment like "The service outline", and no heading level is skipped.

`curl -sI localhost:3000/no-such-page` returns a real `404`, not a soft `200`. Once deployed, the
non-canonical host returns one `301` to the canonical host, and that returns `200` with no second
hop.

Spot-check the homepage and two touched pages for `<link rel="canonical">`,
`og:title`/`og:description`/`og:image`, `twitter:card`, the analytics snippet (production builds
only) and no `<img>` without an `alt`.

## 3. The leak greps

Grep the rendered HTML, the JSON-LD blocks and both `llms` files for:

- **Proof apparatus**: "Proof level", `evidenceTier`, evidence-tier labels, `[S#]` tags.
- **Internal framing**: page codenames ("definitional", "POV page"), framing devices ("Door 1"),
  working-list language ("fix-first", "priority page").
- **Style**: the em dash (U+2014) and the gated AI-tell vocabulary in
  `.cline/shared/references/writing-style.md`. Verbatim customer quotes are the only exempt hits.

Any hit is a leak, and the fix is deletion rather than restyling.

## 4. (browser) The visual pass, on any run that touched layout

- Resize across mobile, tablet and desktop on the homepage and one content-heavy page.
- At mobile width, confirm every primary nav item reachable on desktop is reachable: a menu toggle
  that opens, or the links rendered inline.
- Capture full-page screenshots before and after at desktop and mobile. Find the densest walls of
  copy and confirm they were composed into something scannable rather than left as prose.

## 5. What no check can see

- **The contrast pairings the palette states.** Re-run `uv run
  .cline/skills/brand-kit/contrast.py --palette <palette.json> --strict` rather than eyeballing it.
  `design-check` tests the three contract ink tokens against canvas; the palette has more pairings
  than that.
- **Hue and family counts**, against `brand-contract.md` §5's visual direction: no gradient, blob or
  emoji-icon default the contract did not ask for.
- **The squint test and the text-mask test**, `.cline/shared/references/design-floor.md` §9. Squint
  until type is illegible and confirm the hierarchy still reads; mask the copy and confirm the
  geometry still says what the page is about. A page can pass every mechanical rule here and still
  open on a masthead instead of an argument.
