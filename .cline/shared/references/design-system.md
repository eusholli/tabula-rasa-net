# Design system — the token contract and the primitive API

This file is the bounded vocabulary: what the builder is allowed to compose a page from. Its last
two sections, §7 and §8, are how a new or restructured page is composed; `design-floor.md` holds
the craft rules every page keeps.

Two halves, and they are one mechanism:

- **The token contract** (§1 to §3). A fixed set of semantic token names that never change from
  company to company. `brand-kit` decides what they point at; `website-builder` writes them into
  `globals.css`; the primitives read them.
- **The primitive API** (§4 to §6). A fixed set of components with typed props. These are the names
  the builder **may** use and **must not** invent around.
- **Composing a page** (§7 and §8). Framing the reader's job and choosing the arrangement, read
  only when a page is new or being restructured.

`gtm.py design-check` enforces both mechanically.

## Why a contract rather than guidance

A company's brand kit already decides its type scale, spacing scale, container widths, radius scale
and elevation. Historically none of that reached the build: it stayed as prose in a specification
while the site was assembled from arbitrary values re-derived per file. Measured on one live site
before this contract existed: a single container string repeated verbatim 21 times, 13 distinct
`max-w-` values, and more than 100 arbitrary type sizes, against a brand kit that had specified
exactly eight type roles and two container widths.

Guidance did not fix that and would not. A contract does, because a name that does not resolve is a
build error rather than a matter of taste.

---

# 1. The token contract

Every name below is fixed. A company fills the values; nobody renames the keys.

The names live in Tailwind 4's own namespaces, which is deliberate: a contract token generates a
real utility class, so the primitives write `bg-surface-canvas` and `max-w-page` rather than
arbitrary values, and there is no parallel vocabulary to keep in step.

All of it goes in `app/globals.css` inside plain `@theme`, including the aliases. Tailwind 4 is
CSS-first: there is no config file. **Not `@theme inline`**, which inlines the alias target into
the utility and never emits the contract name, leaving `Section tone="contrast"` with nothing to
re-point. §2.1 has the measurement.

## 1.1 Surfaces (`--color-surface-*`)

| Token | Means | Required |
|---|---|---|
| `--color-surface-canvas` | The page ground. The default surface everything sits on | yes |
| `--color-surface-raised` | A discrete object: card, panel, computed artifact. May equal canvas if the design separates by border alone | yes |
| `--color-surface-sunken` | A tinted band marking a section as a different kind of region | yes |
| `--color-surface-accent` | A second tinted band, warmer or stronger than sunken, for the closing call to action and inset panels | if the design has a second tint |
| `--color-surface-contrast` | The inverted region, where the design has one. Set equal to canvas if it does not | yes |
| `--color-surface-contrast-raised` | A card on the contrast surface | if contrast differs from canvas |

## 1.2 Ink (`--color-ink-*`)

| Token | Means | Contrast floor |
|---|---|---|
| `--color-ink-primary` | Headings and the strongest type | 7:1 on canvas |
| `--color-ink-body` | Default body copy | 4.5:1 on canvas and on sunken |
| `--color-ink-muted` | Captions, labels, metadata. **Never body copy** | 3:1, large text and icons only |
| `--color-ink-on-contrast` | Body type on the contrast surface | 4.5:1 on contrast |
| `--color-ink-on-contrast-muted` | Secondary type on contrast | 3:1 on contrast |

`--color-ink-muted` is the trap the brand kit warns about and the check tests for: it passes for
labels and fails for prose, and it looks fine on a good monitor either way.

## 1.3 Borders (`--color-border-*`)

`--color-border-subtle` · `--color-border-strong` · `--color-border-on-contrast` ·
`--color-border-focus`

## 1.4 Action (`--color-action-*`)

`--color-action-primary` · `--color-action-primary-hover` · `--color-action-primary-ink` (type on
the primary fill) · `--color-action-primary-tint` (the faintest wash of the action colour: a
secondary control's hover fill, a resolved node in a diagram) · `--color-action-secondary-ink` ·
`--color-action-on-contrast`

The brand kit enumerates which roles the action colour is permitted in and counts them. This
contract does not add a role.

## 1.5 Data and status (`--color-data-*`, `--color-status-*`)

`--color-data-1` through `--color-data-6`, in the order a chart should use them. A company that
uses fewer defines fewer, and the check reads how many exist rather than assuming six.

`--color-status-ok` · `--color-status-warn` · `--color-status-risk` · `--color-status-info` ·
`--color-status-neutral`

Where a company's measurement palette is legible on only one surface, it says so in the brand kit
and defines the on-contrast variants: `--color-data-1-on-contrast` and siblings.

## 1.6 Containers (`--container-*`)

| Token | Means |
|---|---|
| `--container-page` | Full content width |
| `--container-reading` | The reading measure cap for continuous prose |
| `--container-narrow` | A centred column narrower than page, for a focused block |

Tailwind generates `max-w-page`, `max-w-reading`, `max-w-narrow` from these. **These three are the
only permitted content widths.** A fourth is a specification decision.

## 1.7 Spacing (`--spacing-*`)

The relational bands from `design-floor.md` §5.2, plus the page gutter and section rhythm.

| Token | Means |
|---|---|
| `--spacing-within` | Inside one thought: heading to its paragraph, label to its value |
| `--spacing-between` | Between peer items in a list or grid |
| `--spacing-turn` | The argument moves on |
| `--spacing-chapter` | The page changes register. Rare |
| `--spacing-gutter` | Horizontal page gutter |
| `--spacing-section-compact` | Vertical padding, dense section |
| `--spacing-section-standard` | Vertical padding, default section |
| `--spacing-section-hero` | Vertical padding, the opening |

Section rhythm is usually written as a `clamp()` so one token covers desktop and mobile:
`--spacing-section-standard: clamp(4.5rem, 8vw, 7.5rem);`. A company that prefers discrete values
per breakpoint says so and the primitive reads a responsive pair. The `clamp()` form is preferred
because it removes a breakpoint from the build.

## 1.8 Type (`--text-*`)

Tailwind 4 carries line height, weight and tracking as sub-properties of a text token, so one name
carries a whole role and `text-display` sets all four at once.

| Token | Role |
|---|---|
| `--text-display` | The page's one H1 |
| `--text-title` | Section openers |
| `--text-heading` | Card titles, subsections |
| `--text-lede` | The sentence under a display or title |
| `--text-body` | Default prose |
| `--text-caption` | Footnotes, metadata, source lines, table captions |
| `--text-eyebrow` | Section labels and kickers |
| `--text-micro` | Chips, badges and in-panel labels, below caption. Size only, no leading or tracking of its own, so it drops into a flex row without moving it |
| `--text-metric` | Displayed numbers, at the size a number owning its own band wants |
| `--text-metric-compact` | The same role at the small end of the brand's stated range, for a number inside a card. Define it whenever a metric appears in a column narrower than the number |

Each is written with its full set:

```css
--text-display: 3.75rem;
--text-display--line-height: 1.03;
--text-display--font-weight: 600;
--text-display--letter-spacing: -0.03em;
```

**These roles, and the build uses no size outside them.** A new one is a specification decision.

Two tracking tokens sit beside them, in Tailwind's `--tracking-*` namespace, because a `tracking-*`
utility sets `--tw-tracking` and therefore beats whatever tracking a type role carries built in:
`--tracking-eyebrow` for the eyebrow lockup and the wordmark, `--tracking-label` for the in-panel
label that needs the tracking without the eyebrow's size. Two, not five. Every further value a page
reaches for is a value nobody decided.

Families use Tailwind's own `--font-*` namespace: `--font-sans`, `--font-mono`, and
`--font-display` where the design has a third. Two families is the floor from `v0-method.md` §6; a
third is a brand-kit decision.

Two role-family tokens sit in the same namespace, because two roles carry a family that is a
decision rather than an inherited default: `--font-eyebrow` and `--font-metric`, which the `Text`
primitive and the `Stat` value read. A brand whose eyebrow is its display face and whose metric is
its body face states that in two lines; a brand whose metric is monospace, or whose eyebrow is,
states that instead. `var(--font-sans)` is the normal answer for a brand with one family, and both
tokens are required, on the same grounds as the size roles they qualify: a blank row is a decision
not taken, and this one used to be taken by the primitives on the brand's behalf while the
specification said something else.

## 1.9 Radius and elevation

`--radius-panel` · `--radius-control` · `--radius-chip` · `--radius-flush` (usually `0`)

`--shadow-panel` · `--shadow-hero` · `--shadow-panel-hover`

A design with no elevation defines these as `none` rather than leaving them undefined. An
undefined contract token is a check failure, and "this brand has no shadows" is a decision worth
recording explicitly.

---

# 2. How a company fills the contract

The alias map lives in `globals.css` itself, which is the contract. It is an alias layer: the
contract token on the left, the brand's own token or literal value on the right. `brand-kit`
writes it there, with a provenance comment naming the `brand-contract.md` section it came from,
and nothing transcribes it anywhere else.

Keep the brand's own vocabulary. The company still names its colours the way its designers name
them; the contract sits on top as an alias layer, which is exactly the pattern shadcn already uses
in the same file.

## 2.1 Worked example

A brand kit decides these in its own words, in `brand-contract.md` §5 and in the values it writes
into `globals.css`. One company's values, carried through end to end so the mechanics are
visible rather than described:
Deep `#0A1833` for the console surface, Mist `#F2F6FC` for tinted bands, an eight-level type scale
topped by H1 at 60/1.03/600/−0.03em, a spacing scale of 4·8·12·16·24·32·48·64·96·120·160, section
padding of 120px desktop and 72px mobile, content width 1200 with prose capped at 680, and radii of
12/8/6/0.

The alias map, and then the contract layer it produces:

```css
/* The brand's own tokens stay exactly as the brand kit names them. */
@theme {
  --color-canvas: #ffffff;
  --color-tint: #f2f6fc;
  --color-deep: #0a1833;
  --color-deep-raised: #132546;
  --color-ink: #0f1b2e;
  --color-body-text: #43536e;
  --color-muted-text: #7a8aa5;
  /* ... */
}

/* The contract, aliased on top. This is the layer the primitives read.
   Plain @theme, not @theme inline: the primitives re-point these names at
   runtime, and `inline` would compile the alias target into every utility and
   emit no contract property to re-point. Measured on Tailwind 4.3.3 --
   plain @theme gives `.text-ink-primary{color:var(--color-ink-primary)}`,
   `inline` gives `.text-ink-primary{color:var(--color-ink)}`. */
@theme {
  --color-surface-canvas: var(--color-canvas);
  --color-surface-raised: var(--color-canvas);
  --color-surface-sunken: var(--color-tint);
  --color-surface-contrast: var(--color-deep);
  --color-surface-contrast-raised: var(--color-deep-raised);

  --color-ink-primary: var(--color-ink);
  --color-ink-body: var(--color-body-text);
  --color-ink-muted: var(--color-muted-text);
  --color-ink-on-contrast: var(--color-on-deep);
  --color-ink-on-contrast-muted: var(--color-on-deep-muted);
  /* ... */
}

@theme {
  --container-page: 1200px;
  --container-reading: 680px;
  --container-narrow: 880px;

  --spacing-within: 0.75rem;
  --spacing-between: 1.5rem;
  --spacing-turn: 4rem;
  --spacing-chapter: 7.5rem;
  --spacing-gutter: 1.5rem;
  --spacing-section-compact: clamp(3rem, 6vw, 4rem);
  --spacing-section-standard: clamp(4.5rem, 9vw, 7.5rem);
  --spacing-section-hero: clamp(4rem, 10vw, 8rem);

  --text-display: 3.75rem;
  --text-display--line-height: 1.03;
  --text-display--font-weight: 600;
  --text-display--letter-spacing: -0.03em;
  /* title, heading, lede, body, caption, eyebrow, metric follow */

  /* Both role families are the body face here, so both lines say so. */
  --font-eyebrow: var(--font-sans);
  --font-metric: var(--font-sans);

  --radius-panel: 12px;
  --radius-control: 8px;
  --radius-chip: 6px;
  --radius-flush: 0px;
}
```

Two things the example shows. The brand's own names survive, so a designer reading `globals.css`
still recognises their system. And every value in the contract came from a line the brand kit had
already written, which is the entire point: nothing here is a new decision, it is the decisions
arriving.

## 2.2 Names a brand token may not take

Tailwind resolves a utility name against several namespaces, and where two namespaces offer the
same name one of them wins silently. Nothing errors, nothing warns, and the page renders the wrong
property. Three cases have already cost a migration:

**`--color-body` kills `--text-body`.** A brand that calls its body-copy colour `body` generates a
`text-body` colour utility, and that utility beats the `text-body` font-size the contract defines.
Every element the build moved onto the body role silently lost its size and its leading. The same
trap is set by any brand token named `display`, `title`, `heading`, `lede`, `caption`, `eyebrow` or
`metric`. So: **no `--color-*` token may share a name with one of the eight type roles.** One
kit's is `--color-body-text`, with `--color-ink-body` aliasing it.

**`prose` is Tailwind's, not ours.** `max-w-prose` is a static utility fixed at `65ch`; it is not
generated from `--container-*` and a `--container-prose` definition is ignored. The reading measure
is therefore `--container-reading`, which is why §1.6 names it that.

**A brand ramp may not be named for a framework ramp.** `--color-blue-500` shadows Tailwind's own
`blue-500`. This one is the quietest of the three, because nothing breaks: the utility resolves to
the brand value and the page is correct. What is lost is the ability to tell the two apart. A reader
of `bg-blue-500` cannot say whether that is a brand decision or a framework default left in, and
`design-check`'s `default-ramp` rule cannot either, because the class name it reads is the one it
exists to ban. So a brand ramp takes the brand's own name for the hue: a kit that already named a
Signal Blue gets `--color-signal-*`. The banned names are Tailwind's twenty-two:
slate, gray, zinc, neutral, stone, red, orange, amber, yellow, lime, green, emerald, teal, cyan,
sky, blue, indigo, violet, purple, fuchsia, pink, rose.

`design-check` catches all three at the definition: a `--color-*` token sharing a role name fails as
`role-shadowed`, a `--container-prose` definition fails as `reserved-name`, and a `--color-<ramp>-<step>`
fails as `ramp-shadowed`. To see a collision
yourself, build once and read the generated CSS for the role utility. `.text-body{font-size:…}` is
right; `.text-body{color:…}` is the collision, and the source looks correct either way.

## 2.3 Mobile type

Where a brand kit states a separate mobile scale, write the contract token as a `clamp()` between
the two stated values rather than defining a parallel set of mobile tokens. An H1 stated as 38
mobile and 60 desktop becomes `--text-display: clamp(2.375rem, 5vw, 3.75rem)`. Body never scales
down, so it is a single value.

---

# 3. What is banned once the contract exists

These are the rules `design-check` enforces. Each one is only enforceable because the contract
gives the correct alternative a name.

1. **No arbitrary Tailwind value where a contract token exists.** `text-[13px]`, `max-w-[1200px]`,
   `p-[24px]`, `tracking-[0.06em]`, `rounded-[12px]`. The token is the value.
2. **No framework default colour ramps.** `slate-*`, `zinc-*`, `gray-*`, `neutral-*`, and the bare
   `text-white` / `bg-white` / `bg-black`. Every colour is a contract token.
3. **No literal hex in TSX**, including SVG `fill` and `stroke`. A chart colour is
   `--color-data-1`, read through a CSS variable or a utility class.
4. **No content width outside the three containers**, and no page gutter set anywhere except
   `Container`.
5. **No `space-*` utilities, and no margin mixed with gap on the same element.** Gap ownership from
   `design-floor.md` §5.1, carried over from `v0-method.md` §6.
6. **No brand token named after a type role, and no `--container-prose`.** Both are silent
   namespace collisions; §2.2 has the mechanism.
7. **No repeated layout literal.** The same container or section-padding string appearing in more
   than one file means the primitive was bypassed.
8. **No `outline-none` without a visible replacement** (warns rather than fails). The focus
   indicator `globals.css` defines is the replacement; a `focus-visible:` ring, outline,
   border or surface change anywhere in the same file satisfies it. This one warns because only a
   person can see whether the ring that remains reads against the surface behind it, which is why
   `verification.md` walks the page by keyboard as well.

---

# 4. The primitive API

Source of truth: `.cline/skills/website-builder/primitives/`. Installed into a company's site
beside its existing components directory, as `components/primitives/` (or
`src/components/primitives/` where the site uses a `src` root), and imported through the site's own
path alias.

The primitives are **template-owned**. They are copied in, not vendored per company and not edited
in place. They contain no company vocabulary, no hex, and no arbitrary value: every visual decision
in them resolves through a contract token, which is what lets one implementation serve every
company. A site-specific need is met by composing primitives, never by editing one.

**The rule, stated the way the builder needs to hear it: these are the names you may use, and you
must not invent around them.** A page that needs a shape no primitive makes has found a
specification decision, not a licence to write a local `<div className="mx-auto max-w-[1180px]">`.

## 4.1 Layout and type

### `Section`

A horizontal region of the page. Owns vertical rhythm and surface, and nothing else does.

```tsx
<Section tone="canvas | raised | sunken | contrast" rhythm="compact | standard | hero">
```

`tone` sets the surface and, on `contrast`, the ink context so descendant type, borders and
controls resolve to their on-contrast tokens without every child restating them.

`rhythm` sets vertical padding from the three section tokens. **No other element sets section
padding.** This is the rule that collapses a site's vertical rhythm from eleven values to three.

The plan for this work named a separate `Band` component for the contrast surface. It is folded in
here instead: one component that owns a page region beats two that overlap, and a bounded
vocabulary is worth more when it is short.

### `Container`

Owns max-width and the horizontal gutter.

```tsx
<Container width="page | reading | narrow" as?="div | nav | header | footer | main">
```

Three widths, from the three container tokens. This component exists because the alternative,
measured, was the same three-class string written out 21 times.

`as` exists because a landmark keeps its own tag. The site's primary navigation is a `<nav>` with
an `aria-label`, and a `Container` that could only render a `div` would have forced that one case
back onto a hand-written string. Remaining props pass through, so the label goes on the component.

### `Stack` and `Grid`

Own the gaps between their children. Children own nothing above or below themselves.

```tsx
<Stack gap="within | between | turn" as?="div | ul | ol">
<Grid cols={2 | 3 | 4} gap="within | between">
```

`Grid` collapses to one column below the site's small breakpoint and to two at `cols={3}` and
`cols={4}` on tablet. That responsive behaviour is in the component so no page restates it.

### `Heading` and `Text`

Bind type to a named role. Semantics and size are separate props, because a page frequently needs
an `h2` at heading size and the alternative is a heading level chosen for its looks.

```tsx
<Heading level={1 | 2 | 3 | 4} role?="display | title | heading">
<Text role="lede | body | caption | eyebrow | metric" tone?="primary | body | muted | inherit">
```

`role` defaults from `level` where it is not given. `tone="inherit"` is how type inside a contrast
Section picks up the on-contrast ink. The `eyebrow` and `metric` roles take their family from
`--font-eyebrow` and `--font-metric` rather than from the primitive, so a brand decides it and the
component does not.

Both components add `text-balance` (headings) and `text-pretty` (text), which change where lines
break. That is the right default for new work and it is why an existing site cannot adopt these two
in a migration that has to stay pixel-neutral: the role utilities go on first, the components
follow as an approved change. `tailwind-merge` puts `text-wrap`, `text-balance`, `text-pretty` and
`text-nowrap` in one group, so `className="text-wrap"` is the escape hatch where a specific heading
must not rebalance.

### `Prose`

Continuous prose: a rendered Markdown body, a long-form block.

```tsx
<Prose>{children}</Prose>
```

Caps the measure at `--container-reading` and owns the spacing between **every** child element type
through a single descendant rule. Not a rule per element type. A site shipped a document renderer
once where headings, paragraphs and lists each had their own padding rule and the list items did
not, so every list on the site sat flush against the paragraph above it, and nobody saw it for a
month because each individual rule was correct.

Media fills the column and no wider. An image, a video or an embedded player sits in a `Figure`, a
player holds a 16:9 frame before it paints, and so a post never scrolls sideways on a phone. What
renders for each kind of source is `website-builder/references/blog.md`, "Media".

### `SectionIntro`

The eyebrow, heading and lede that open a section, with any further text at the measure.

```tsx
<SectionIntro eyebrow?="…" heading="…" level?={1 | 2 | 3 | 4} lede?="…" layout?="split | stacked">
  {more paragraphs, a short list, a definition list}
</SectionIntro>
```

`split`, the default, puts the eyebrow and heading in five of twelve columns and the lede and
children in seven, capped at the measure, stacking below the large breakpoint. `stacked` is one
measured column. It exists because every section on the first site to ship hand-rolled the intro
as a reading-width `Stack` left-aligned in a page-width `Container`, which left a third of each row
empty on one side (design-floor.md §5.5). It holds no brand value, only a layout that shares the
row, so it was added to the template without a `brand-kit` session.

## 4.2 Evidence

### `EvidenceTable`

A semantic table where the alignment defect is unrepresentable.

```tsx
<EvidenceTable
  caption="What this shows, and where the numbers came from"
  columns={[
    { key: 'vendor',  label: 'Vendor',       align: 'text' },
    { key: 'latency', label: 'p99 latency',  align: 'numeric' },
  ]}
  rows={[{ vendor: 'Example', latency: '12.4 ms' }]}
  width?="evidence | prose"
/>
```

The API is data-driven rather than compositional on purpose. `align` is declared once per column
and applied to the `<th>` and to every `<td>` in that column from the same value, so a header
cannot disagree with its own numbers. That disagreement is the most-cited table defect in
published guidance on this, and here there is no way to express it.

Also owned by the component: `width` defaults to `evidence`, which is the full width of its
Section rather than the prose measure; `scope` on every header; the first column rendered as
`th scope="row"`; tabular numerals and right alignment on numeric columns; baseline vertical
alignment; a caption that is required by the type signature; and horizontal overflow handled by
scrolling the table rather than by compressing its columns.

### `StatStrip` and `Stat`

```tsx
<StatStrip>
  <Stat label="Median time to first answer" value="4.2 s" detail="n=1,204, Q3 2026" />
</StatStrip>
```

Peers share role, size, weight and numeric treatment by construction. `detail` is where the unit,
period and population from `design-floor.md` §6.3 go, and it is a required prop so a bare round
number cannot be shipped without one.

### `BarComparison` and `Bar`

```tsx
<BarComparison caption="…" max={100} unit="%">
  <Bar label="Example" value={62} />
</BarComparison>
```

The parent owns the scale and the three lanes. Label, plot and value are columns of one parent
grid, so every row's lanes line up. Sizing each row from its own content is what makes generated
bar charts ragged, and the parent grid is the fix.

`max` is explicit rather than derived from the data, so two comparisons on one page can share a
scale. Bars start at zero and there is no prop to change that.

### `Figure`

```tsx
<Figure caption?="A source, or what to notice">{chart}</Figure>
```

Wraps any visual evidence. The caption is optional: it carries a line worth saying, such as where
the numbers came from, and a figure with none is complete.

### `Chip` and `Callout`

```tsx
<Chip tone="ok | warn | risk | info | neutral">Verified</Chip>
<Callout tone="info | warn">…</Callout>
```

`Chip` pairs its colour with a label, never colour alone. `Callout` is the one earned surface, so
that an emphasised block is not rebuilt from a bordered div each time it is needed.

---

# 5. Adding to the vocabulary

A new primitive, a ninth type role, a fourth container width or a new action-colour role is a
**specification decision**. It is argued in a `brand-kit` session, written into the specification,
and only then implemented. It is not a local invention during a build.

The reason is the one Vercel gives for taking these decisions away from the model at all: a
vocabulary that grows during the build is not a vocabulary. Two sessions each adding one reasonable
container width is how a site arrives back at thirteen.

---

# 6. Verification

`uv run .cline/shared/scripts/gtm.py design-check --site website` enforces §1 and §3 mechanically
and reports what it cannot check. It is a gate in `website-builder`'s verification list, not a
lint, and it exits non-zero.

It reads a class list wherever a scanned file writes one: in a `className`, and in the consts and
variant maps a cva-style component keeps its base and its variants in, which is how shadcn
scaffolds every control. A component assembled as `className={cn(base, variantClass[variant])}`
is held to the same rules as one written inline. What it reads is source, so a class that a
merging helper drops at runtime stays invisible to it.

What it cannot check is judgment: whether the composition was the right one, whether the headings
are claims. Those stay in
`design-floor.md` and in the squint test, which is the honest division. A check catches a failure
that has already been named. Naming new ones is what the review pass is for.

# 7. Frame the reader's job

Before any composition, answer four questions for the page. One paragraph, said out loud in
the session and distilled into the route's one-sentence `purpose` in `website/src/lib/routes.ts`.

1. **Who opens this, in what moment, to decide what.** Not a persona label. A moment: "a network
   architect, midway through a vendor shortlist, deciding whether to spend an hour on a demo."
   `company.md`'s ICP segments and Buyers sections (§5 and §7) already carry the ICP and the buying
   committee, so this costs the session nothing beyond reading them.
2. **The strongest answer the evidence supports.** One sentence, in the company's own words. If it
   cannot be written in one sentence, the page has more than one job and should be more than one
   page.
3. **The evidence that earns it.** Named artifacts, not adjectives. A benchmark, a customer
   sentence, a screenshot of the thing running, a number with a method behind it.
4. **The expectation this page has to pre-empt.** Who arrives believing something else, and which
   sentence meets them. A page that qualifies nothing is read as a page that knows nothing, and a
   page that confesses its own testing status is read as a company that has not shipped. The
   difference is whose belief the sentence is about: theirs, or ours.

The four answers decide the composition. A page whose evidence is one strong number wants a
different arrangement from a page whose evidence is a comparison across six vendors, and the
arrangement is chosen after the evidence is known, never before.

**The company decides what a page claims, and the page says it at full strength.** This file decides
arrangement, never values, so it does not adjudicate which claim is true. What it does decide is that
a page which hedges its own claim into a status report has failed at composition: the reader came for
the argument, and a paragraph about the state of our evidence is not part of it. What a claim rests
on is answered by the dated site audit when one is asked for, and the composition pass
spends its judgment on finding the claim a home rather than on qualifying it.

---

---

# 8. Choose the composition

## 8.1 Name the obvious layout, then reject it unless it is earned

Every page category has a layout its training data reaches for. A product page becomes a hero, a
three-column feature grid, a logo strip, a testimonial, a call to action. A comparison page becomes
a table with the company's column shaded. A pricing page becomes three cards with the middle one
scaled up.

Write down the obvious one. Then use it only if you can say what about **this** material makes it
right. Sometimes it is right: a genuine three-way choice really does want three columns. Most of
the time it is a shape the material is being cut to fit.

## 8.2 Compare two hypotheses before building one

Sketch two arrangements that differ in **topology, density and evidence placement**. Not in
palette, not in corner radius, not in which of two headline strings is better. The difference has
to be structural or the comparison is theatre.

Useful axes to differ on:

- **Where the evidence sits.** Leading the page, or supporting a claim that leads it.
- **One column or two.** A single column reads as a document. Two read as an interface.
- **Density.** Everything on one page at speed, or spread across generous vertical rhythm.
- **What the first viewport contains.** A claim, a comparison, an artifact, or a tool.

Put both in front of the user as a section-by-section outline, cheaply, and let them pick. Two
arrangements described in flowing prose read as two reasonable paragraphs, and a user who cannot
picture either agrees with both. Name the one that was rejected and why in the same message: saying
it out loud is what stops the next session quietly rebuilding it.

## 8.3 Match the opening to the job

The first viewport is the argument, not a masthead followed by throat-clearing.

| The reader's job | Opening that fits |
|---|---|
| Decide whether this category applies to them | **Claim-led.** The claim, the qualifier, and one number |
| Choose between named alternatives | **Comparison-led.** The comparison itself, above the fold, not teased |
| Judge whether the thing is real | **Evidence-led.** The artifact, running |
| Work out what it would cost or do for them | **Tool-led.** The input, already interactive |

A hero that states the category and then explains what the category is has spent the reader's four
seconds on setup.

## 8.4 Section count is a decision, not an accumulation

Every section answers to the page's stated goal. A section that does not is cut, not shrunk. Six
sections that each move the reader beat eleven that fill a scroll, and a page assembled from every
section type the category permits is the accumulation failure rather than a composition.
