# Primitives — the bounded vocabulary

Template-owned source. These files are **copied into a company's site**, not vendored per company
and not edited in place. The API and the reasoning behind each component are documented in
`.cline/shared/references/design-system.md` §4, which is the file to read first.

## Install

```bash
# from the repo root, once the token contract is in app/globals.css
mkdir -p website/components/primitives
cp .cline/skills/website-builder/primitives/*.tsx website/components/primitives/
cp .cline/skills/website-builder/primitives/index.ts website/components/primitives/
```

Use `website/src/components/primitives/` where the site has a `src` root. Match the site's existing
layout rather than imposing one.

Then import through the site's own path alias:

```tsx
import { Container, EvidenceTable, Heading, Section } from '@/components/primitives'
```

## Prerequisites

1. **The token contract is in `app/globals.css`.** Every class these components write resolves to a
   contract token from `design-system.md` §1. Install them against a file that lacks the contract
   and the page renders unstyled, which is the intended failure: it is loud, immediate, and
   impossible to ship by accident.
2. **`cn` exists at `@/lib/utils`, and its `tailwind-merge` knows the contract's type roles.** The
   shadcn convention, `twMerge(clsx(...))`, is not enough on its own. Stock `tailwind-merge` knows
   only Tailwind's default type scale, so it reads `text-display` as a text colour and deletes it
   when `Heading` adds `text-ink-primary` beside it. Every heading then renders at body size, and
   no gate fails. Register the roles as font sizes:

   ```ts
   const twMerge = extendTailwindMerge({
     extend: { theme: { text: ['display', 'title', 'heading', 'lede', 'body', 'caption',
                               'eyebrow', 'micro', 'metric', 'metric-compact'] } },
   });
   ```
3. **React 19 and Tailwind 4.** These are server components: no `'use client'`, no hooks, no
   context. The contrast surface works by re-pointing CSS custom properties for the subtree
   (`section.tsx`), which is why it needs neither.

## Upgrading

Re-copy the files. They carry no company-specific edits by construction, so a re-copy is safe and
`git diff` shows exactly what changed. If a re-copy produces a diff containing a hex value, a
company name or an arbitrary Tailwind value, someone edited a primitive in place and that edit is
the bug.

## Adding one

A new primitive is a brand decision, argued in a `brand-kit` session and written into
`brand-contract.md` before it is implemented here. `design-system.md` §5 has the reasoning. A vocabulary
that grows during a build is not a vocabulary.
