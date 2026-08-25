# The v0 method — how Vercel's builder works, and what this skill copies from it

Build-facing reference for `website-builder`. Load it before scaffolding a new site, and before any
run that touches layout, tokens or component structure.

**Why this file exists.** The instruction was to build the way Vercel v0 builds. v0 is the most
heavily exercised UI generator in the Next.js ecosystem and its conventions are not arbitrary: they
encode what stops a generated page from looking generated. This file records those conventions,
where each one comes from, and the four places this repo deliberately overrides them.

**Verified 2026-08-25.** Re-verify before trusting any version number or API shape here; the
re-verification checklist is at the end, and `update-check` watches the sources.

---

## 1. Precedence — read this before anything else

Three layers, and they do not compete:

1. **The design brief wins on design.** `research/<slug>/brand-kit/brand-kit.md` and
   `site-design.md` decide colour, type, motion, structure and what is banned. Where the brief
   speaks, it is the answer, and v0's generic defaults are irrelevant.
2. **The floors in §5 and §6 always apply.** Mobile-first, the Tailwind spacing scale, semantic
   tokens, semantic HTML, alt text, split components. These are quality floors, not taste. A brief
   cannot waive them, and their absence is a defect.
3. **v0's defaults fill the silence.** Where the brief has no opinion, use v0's default and say so
   in Reporting back, so the gap gets closed in the brief next time rather than re-decided per run.

## 2. Provenance

| Source | Tier | What it gives |
|---|---|---|
| [v0 Docs, Design Systems 2.0](https://v0.app/docs/design-systems-2) | A | `v0.json`, the design-system-as-skill model, the verifiability rule |
| [Vercel, How to prompt v0](https://vercel.com/blog/how-to-prompt-v0) | A | The build-brief template in §4 |
| [shadcn/ui registry docs](https://ui.shadcn.com/docs/registry) and [namespaced registries](https://ui.shadcn.com/docs/registry/namespace) | A | `components.json` registries, `@namespace/item` resolution, CLI verbs |
| [Next.js 16.3 release notes](https://nextjs.org/blog/next-16-3) | A | Current release line |
| [Mirrored v0 system prompt](https://github.com/x1xhlol/system-prompts-and-models-of-ai-tools/blob/main/v0%20Prompts%20and%20Tools/Prompt.txt) and its `Tools.json` | C | §5 design guidelines and §6 code conventions, quoted |

The system prompt is a third-party mirror, which under `evidence-rules.md` is Tier C: useful,
not authoritative, never cited as vendor fact. Every rule taken from it that could be corroborated
against first-party documentation has been, and the rules that could not are marked `[C]` below.
Treat a `[C]` rule as a strong convention with a known provenance, not as a contract Vercel owes
anyone.

## 3. The stack

Resolved from the npm registry on 2026-08-25:

| Package | Version that day |
|---|---|
| `next` | 16.3.2 |
| `react` / `react-dom` | 19.2.8 |
| `tailwindcss` | 4.3.3 |
| `@tailwindcss/postcss` | matches the `tailwindcss` minor |
| `tailwind-merge` | resolve at install |
| `shadcn` (CLI) | 4.19.0 |
| `lucide-react` | 1.34.0 |
| `motion` | 13.1.1 |
| `typescript` | 7.0.2 |

**Never pin from this table.** Resolve at scaffold time with `npm view <pkg> version` and record
what was installed in the run report. Two reasons this is not pedantry: Next.js had a security
release scheduled for 2026-08-26 covering the 16.3 and 15.5 lines, and TypeScript 7 is a rewritten
compiler rather than an incremental bump, so a scaffold and a rebuild three weeks apart can land on
materially different toolchains.

**Tailwind 4, CSS-first, no config file.** v0 states its own current setup directly: Tailwind CSS
v4 (`^4.3.3`) with `@tailwindcss/postcss` for the build pipeline and `tailwind-merge` for class
merging, and "theme tokens are configured in app/globals.css via `@import "tailwindcss"` and
`@theme`, rather than a tailwind.config.js file (which is the v3 pattern)". Build the same way.
Sourced from a v0 session on 2026-08-25 and reported by the user; the mirrored system prompt in §2
still shows `tailwind.config.ts` `theme.extend` examples, so on this point the mirror lags the
product. Where the two disagree, the live product wins.

**No database, ever, on a marketing site.** v0 defaults to provisioning Supabase and building real
auth because it builds applications. This skill builds a marketing site: content lives in the repo,
state lives nowhere, and a database dependency is a defect. That divergence is deliberate and is not
a gap to close.

## 4. The design brief doctrine

v0 calls a tool named `GenerateDesignInspiration` before design work, and its own definition says to
skip it when the user "has specific mockups, wireframes, or detailed requirements", closing with:
"If you generate a design brief, you MUST follow it." `[C]`

That is precisely the arrangement here. The two specification documents are the brief, argued with
the user in a `brand-kit` session instead of improvised per build, so this skill never needs the
inspiration step and never invents a look. The obligation transfers intact: **follow the brief.** A
build that quietly departs from the brief is the failure mode this whole arrangement exists to
prevent.

v0 Docs states the same discipline for design systems in general: "If a component, prop, or token
cannot be verified from the sources, v0 should not use it." Read `sources` as the two specs.

## 5. The build brief template

Vercel's published prompt framework, which is the shape the builder assembles from the specs before
writing a page:

```
Build [product surface: components, data, actions].
Used by [who],
in [what moment],
to [what decision or outcome].
Constraints:
- platform / device
- visual tone
- layout assumptions
```

Filled from: the site design spec's section list for the surface, the spec's ICP for who and the
moment, `strategy.md` §4 for the outcome, and the brand kit spec for tone and constraints. Vercel
reports that specificity here cut generation time and output size measurably; the mechanism is that
an unspecified surface gets invented rather than left out.

## 6. Design floors

Quoted from the mirrored system prompt `[C]`, condensed. These hold unless the brief overrules a
specific line, and §8 lists the ones the brief routinely does overrule.

**Colour**

- "ALWAYS use exactly 3-5 colors total": one primary brand colour, two or three neutrals, one or two
  accents. Never exceed five without explicit permission.
- "NEVER use purple or violet prominently, unless explicitly asked for." The generic AI palette is
  purple-to-blue gradient mesh, and using it concedes the category.
- Override a background colour and you must override its text colour in the same edit.
- "Avoid gradients entirely unless explicitly asked for. Use solid colors." If one is unavoidable:
  analogous hues only, two or three stops, never opposing temperatures, never on a primary element.

**Typography**

- Two font families maximum, one for headings and one for body. Multiple weights of one family are
  free; a third family is not.
- Body line-height between 1.4 and 1.6.
- No decorative faces for body text, and nothing below 14px.

**Layout and Tailwind**

- Mobile-first, then enhance upward.
- Flexbox first, CSS Grid only for genuine two-dimensional layouts, floats and absolute positioning
  only when there is no alternative.
- Use the Tailwind spacing scale, not arbitrary values: `p-4` and `py-6`, never `p-[16px]`.
- Space with `gap-*`. Never mix margin or padding with gap on the same element, and never use the
  `space-*` utilities.
- Wrap headlines and other important copy in `text-balance` or `text-pretty`.
- Apply fonts through `font-sans` / `font-serif` / `font-mono`, never a raw family name in a class.

**Tokens**

- Define every colour as a semantic token in `globals.css` and use `bg-background`,
  `text-foreground` and their siblings. "DO NOT use direct colors like text-white, bg-white,
  bg-black" anywhere in component code.
- Put the background token on the `<html>` element in the root layout, not on a wrapper div.
- Adding new tokens is allowed and expected when the brief calls for them.

**Visual elements and icons**

- Never generate "abstract shapes like gradient circles, blurry squares, or decorative blobs as
  filler".
- Never hand-roll SVG for complex illustration or for maps; use a real library for cartographic data.
- Never use emoji as icons. Use the project's icon set at 16, 20 or 24px.

**The closing rule**, quoted because the balance is the whole point: "Ship something interesting
rather than boring, but never ugly."

## 7. Code conventions

From the same source `[C]`, and consistent with Next.js documentation:

- Default to the App Router.
- "Split code up into multiple components. Do not have one large page.tsx file." A page assembles
  components; it does not contain them.
- Semantic HTML with correct ARIA, `sr-only` for screen-reader-only text, alt text on every image
  that is not decorative.
- Never fetch inside `useEffect`. Pass data down from a server component, or use SWR when client
  state genuinely has to sync between components. On a marketing site the answer is almost always
  the server component.
- Escape apostrophes and angle brackets in JSX text.
- Keep `layout.tsx` metadata and viewport current with what the page actually is.
- Before changing anything, gather context properly: do not stop at the first search match, check
  whether a parent or wrapper already handles the concern, and look for an existing utility before
  adding one. Layout bugs in particular are usually inherited from a parent or a global style.
- Debug with tagged console statements and remove them once the issue is closed.

## 8. Where this repo overrides v0

Four conflicts, each resolved in this repo's favour, each for a stated reason.

**Colour count.** v0 caps the system at five colours. A brand kit spec written here can legitimately
carry more, because it separates colour into layers with enumerated roles: structure, action, and a
measurement or accent family whose members mean specific things. The rule's purpose is scarcity with
intent, and an enumerated role list is a stricter form of the same discipline. The test the builder
applies: every hue in the spec has a written role and a stated count of the places it may appear. A
hue that fails that test is over the cap regardless of the arithmetic.

**Generated imagery.** v0 prefers generating real images over leaving placeholders. This repo forbids
inventing evidence, and a fabricated product screenshot, customer logo or dashboard is invented
evidence in the most damaging possible form. Generated imagery is permitted only where the brief
explicitly allows decorative or abstract art, and never as a depiction of the product, a customer, a
person or a result. Where the brief calls for product output and none exists, the section does not
ship. This subsumes v0's own ban on decorative filler shapes.

**Backend integrations.** Covered in §3. No database, no auth, no Supabase.

**Tailwind config shape.** Covered in §3. The mirrored prompt's Tailwind 3 config examples are
stale; v0 itself now builds on Tailwind 4 with tokens in `app/globals.css`. Never create a
`tailwind.config.js`.

## 9. Registries

shadcn/ui is the base component layer, and it is what v0 itself uses. Beyond it, shadcn supports
namespaced registries, which is the mechanism for pulling in a third-party component set without
adopting it as a dependency:

```json
{
  "registries": {
    "@componentry": "https://componentry.dev/r/{name}.json"
  }
}
```

Then `npx shadcn@latest add @componentry/<item>`. Two verbs are worth using before that one:
`shadcn view @ns/<item>` prints an item without installing it, and `shadcn search @ns --query "..."`
finds one. Registry URLs support `${VAR}` expansion for authenticated registries.

**Rules for this skill:**

- shadcn/ui is installed by default. Nothing else is.
- A third-party registry item is installed only when the site design spec names it for a specific
  effect, and the exact registry URL is verified at install time rather than assumed from this file.
- Componentry is one such registry, free and open source, useful for motion-heavy components. It is
  never a scaffold dependency, and its catalogue skews toward gradient and iridescent effects that
  most briefs written here will have banned outright. Check the brief's banned list before browsing
  it.
- Every installed component animates by default. The first pass after installing is turning it down.

## 10. Re-verification checklist

Run before trusting this file on a new scaffold, and whenever `update-check` reports drift:

- [ ] `npm view next react tailwindcss shadcn lucide-react version`: record what is current.
- [ ] Tailwind is still on the v4 CSS-first line, and `@theme` in `app/globals.css` is still how v0 configures tokens.
- [ ] shadcn CLI style names, since the default style has changed before and component patterns
      differ between them.
- [ ] The three first-party doc pages in §2, for changed API shape.
- [ ] The mirrored system prompt, for changed design guidelines. Diff against §5 and §6 and update
      the quotes rather than paraphrasing around them.
