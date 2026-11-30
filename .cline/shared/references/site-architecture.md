# Site architecture — how `website/` is laid out, and why

Carried on every website session. The site is the company's statement of record and it changes
continuously, so its structure is the thing that has to stay maintainable. This file is the pattern
the tree already follows, written down so a change extends it rather than working around it. Four
of the rules below are enforced by `gtm.py design-check`, which is named against each one.

## The tree

```
src/app/<route>/page.tsx      one route. Composes section components and page metadata.
                              No section-level markup of its own          [page-raw-markup]
src/app/globals.css           the token contract. Colour, type, spacing, radius, the grain.
                              Changing a value here changes every page, which is the point
src/app/layout.tsx            fonts, the header, the footer, the skip link
src/components/sections/      one file per page section, named for what it says.
    <page>/<section>.tsx      Imports primitives, never another section      [section-imports-section]
src/components/primitives/    template-owned, copied from
                              .cline/skills/website-builder/primitives/. A hand-edit here is
                              lost on the next copy: a primitive that looks wrong is a token
                              value, changed in globals.css
src/components/site/          header, footer, button, wordmark
src/lib/routes.ts             THE route manifest. Header, footer, sitemap.ts, robots.ts and
                              llms.txt all read it; none keeps a list of its own [route-list-duplicated]
src/lib/metadata.ts           the per-route title and description helpers
src/app/blog/                 the blog index, [slug] and rss.xml: one manifest route, posts as
                              data (website-builder/references/blog.md)
content/blog/<slug>.md        one blog post. A file here is published
public/llms.txt               generated: `gtm.py site-read --site website --write-llms`
```

## The rules

**One route, one `page.tsx`, and it composes.** A page file reads as a list of the sections on that
page. Markup that describes a section belongs in a section component, even the first time it is
written and even if it is six lines. This is what makes a page's shape legible at a glance and a
section movable between pages.

**A section imports primitives, not other sections.** Sections are siblings. A shape two sections
share becomes a primitive or a `components/site/` component, never an import between them.

**`lib/routes.ts` is the only list of routes.** Every route carries a path, a label, a
one-sentence `purpose` and `serves`: `"company"` for a page that renders the one story to everyone
(the home page always does), or the id of a buyer in `company.md`'s Buyers section, the slug of that
buyer's `###` heading. `seo-check` warns, never fails, on a route without one or naming a buyer
that section does not hold. Nav, sitemap, robots and llms.txt read the manifest rather than keeping
parallel lists that drift. A route in the manifest is published: there is no release status, and an
unfinished page stays on a branch until it is ready (`.clinerules/02-website.md` rule 5).

**A component over about 120 lines is a warning, not an error.** It usually means two sections in
one file, or markup that wanted to be a primitive. Split it or say why it stays.

**The primitives are the vocabulary.** `Section`, `Container`, `Stack`, `Grid`, `Heading`, `Text`, `SectionIntro`,
`Prose`, `EvidenceTable`, `Stat`, `StatStrip`, `Bar`, `BarComparison`, `Figure`, `Chip`, `Callout`.
`Section` owns vertical rhythm and surface tone; `Container` owns width; `Stack` and `Grid` own the
gaps between children. A gap has exactly one owner, so a child never sets its own outer margin. The
full API is `.cline/shared/references/design-system.md` §4, read when a primitive's props are in
question rather than on every session.

**Next.js.** The version pinned here has breaking changes against most training data. When using an
App Router API you are not certain of, read the guide in `website/node_modules/next/dist/docs/`
before writing it. This is per-API, not per-session.
