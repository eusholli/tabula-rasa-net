---
name: website-builder
description: "Build and iterate on the company's marketing website in website/ (Next.js App Router, Tailwind 4, shadcn/ui). Use when the user asks to build the website, update the site, change site copy, add or finish a page, launch a dev preview, or work on the company's marketing site. The site is the company's statement of record: the user's request is the approval, the change is made in-session, and no document is reconciled to it afterwards. This skill decides every execution choice on the site (the fold, page order, which argument holds which page, the ask per buyer) and records the ones worth a reason. On an empty repo it scaffolds, following references/v0-method.md. DO NOT USE FOR: the brand contract itself (brand-kit), or reviewing and committing pending site changes (website-review)."
compatibility: "Requires Node.js 20+, npm or pnpm, outbound network access for installs, and a verified Playwright browser lane for the visual check: Cline ships the browser tool built in, Claude Code/Cursor/other MCP clients use Microsoft's @playwright/mcp server. Setup and the one-time verification probe are in README.md, 'Verify the agent browser (every client)'."
metadata:
  author: eusholli
  version: "3.2.0"
---

# website-builder

**When the spec declares `site_repo`, this skill stands down.** The site is built in that
repository, so say so in one line, name it, and do the work in a session opened there
(`.cline/shared/references/site-repo.md`).

The site in `website/` is what every human and every bot understands about this company. It is the
statement of record, so this skill changes it directly and nothing downstream has to be kept in step
by hand. The documents read the site; the site does not transcribe the documents.

That is why this skill is short. A page change reads the files it touches and three small references,
not a chain of specifications describing the page.

**The user decides, and a request is the approval.** `.clinerules/02-website.md` is the binding rule;
this is its short form. The user asks, the session builds. No approval step first, no re-asking. A
session that disagrees says so in one line beside the work and does the work anyway. A concern is
never a gate.

## What this skill decides

`strategy.md` holds the one story (§6) and the buyers (§8). The site is the execution of them, and
every execution choice is decided here, in a website session, not in a strategy one: the headline
and the fold, the order of a page, which argument holds which page and for which buyer, the emotion
a page carries, the ask, the fix-first page and how a stealth site is built (whether there is a
stealth phase at all is strategy §3's). Those choices are meant to change as the work goes, and
none of them flows back into `strategy.md`.

One thing does. A page that makes a claim, leads on a pillar or uses a term `strategy.md` has not
decided, or speaks to a buyer §8 does not hold, has left the guardrails. Do the work, then say in one
line: "strategy change, or page choice?" The user answers. A strategy change is made under
`strategy`'s rules, in this session if the user says go.

**Record a choice when its reason is worth keeping.** "The customer result sits above the fold because
a visitor who reads nothing else still sees what changed for someone like them" is a record; a
reworded subheadline is not. One file
per choice in `research/<slug>/website/decisions/<id>.md`, plain markdown, no rendered document:

```
---
id: home-fold-proof
route: /
serves: company
status: active          # active | superseded
supersedes:
date: <today>
---
The choice in one or two sentences. Then why, and what it gives up.
```

A changed choice is a new record whose `supersedes:` names the old one, which is set to
`superseded`. `uv run $G recall <terms>` finds them. Read the active records for a route before
changing that route's structure, so a choice argued once is not re-argued by accident.

## What to read

Always, before the first edit:

```
the .tsx / .css file(s) the change touches
research/<slug>/brand-kit/brand-contract.md          voice, lexicon, visual direction
.cline/shared/references/design-floor.md             the standing craft floor
.cline/shared/references/site-architecture.md        the file and component pattern
```

Only when the change demands it:

| Trigger | Pull |
|---|---|
| A new page, or restructuring an existing one | `.cline/shared/references/design-composition.md` |
| A page's structure, fold or ask changes | the active records for that route in `research/<slug>/website/decisions/` |
| A page serves a buyer | that buyer's profile in `strategy.md` §8, via `uv run $G spec --sections 8 --file strategy.md` |
| The change asserts or moves a claim | `strategy.md` §5–§6, via `uv run $G spec`. A figure stays a literal in the copy: `site-read` reads literals and drops an imported value, so `llms.txt` would lose it. `claims-sweep` lists every copy when `strategy.md` retires a figure |
| A claim needs evidence behind it | `company_specification.md` §N, via `uv run $G spec` |
| Colour, type or spacing | `website/src/app/globals.css` — it is the token contract |
| A new page, or JSON-LD, `llms.txt`, sitemap, metadata, analytics | `references/geo-seo-and-analytics.md` |
| Adding the blog, publishing a post, or changing how posts render | `references/blog.md` |
| A primitive's exact props | `.cline/shared/references/design-system.md` §4 |
| No `website/` yet — a fresh clone | the scaffold branch at the bottom of this file |

Read nothing else. A document that describes the site is not an input to changing the site.

## The run

**1. Read.** The files above. Then the file being changed, in full, before editing a line of it.

**2. Make the change.** Compose from the primitives: `Section`, `Container`, `Stack`, `Grid`,
`Heading`, `Text`, `SectionIntro` (every section's opening heading and lede), `Prose`, `EvidenceTable`, `Stat`, `StatStrip`, `Bar`, `BarComparison`, `Figure`,
`Chip`, `Callout`. Three rules hold, and `design-check` enforces all three:

- **A primitive that does not exist is a brand decision**, not a local invention. Take it to
  `brand-kit`. A component invented in a build session is a decision with no record of why.
- **A primitive that looks wrong here is a token value**, not a primitive edit. The primitives are
  template-owned and re-copied from `.cline/skills/website-builder/primitives/`, so a hand-edit
  there disappears on the next copy. Change the value in `globals.css`.
- **A route belongs in `src/lib/routes.ts` and nowhere else.** The header, the footer, `sitemap.ts`,
  `robots.ts` and `llms.txt` all read it. Each route names who it `serves`: `company` for a page that
  renders the one story to everyone, as the home page does, or a buyer id from `strategy.md` §8.
  `seo-check` warns on a route with none, or one naming a buyer §8 does not hold.

Copy follows `.cline/shared/references/writing-style.md` and `brand-contract.md` §2's voice and
lexicon. Rule 12's website row sets person on page copy: "we" is the company, the visitor is "you",
no "I", and the About boilerplate and press page name the company in the third person. A blog post
keeps the person of the gated piece it copies, so a bylined post keeps its author's `stance`. Run the two-pass edit audit on every block written: edit, name up to three remaining tells,
revise once.

**3. Check.** All four are mechanical and cost no model tokens:

```bash
G=".cline/shared/scripts/gtm.py"
cd website && npm run build && npm run lint && cd ..
uv run $G design-check --site website     # the token contract, the vocabulary, the architecture
uv run $G seo-check --site website        # the publish contract: what a reader and a crawler get
```

`design-check` reads this site's own `globals.css`, so every failure is the site disagreeing with a
decision this company already took. `seo-check` fails a nav link, sitemap entry or `llms.txt` line that leads
to a page that does not exist, and a rendered sentence that reports on our own status. Fix what they fail before showing the user anything.

**4. Regenerate the machine-readable surface.**

```bash
uv run $G site-read --site website --write-llms
```

`public/llms.txt` and `public/llms-full.txt` are generated from the pages, never hand-edited. Each
file keeps its hand-written opening block, down to the first `## ` heading; everything below it is
rewritten from the tree. Run this after any copy, heading, route or CTA change.

**5. Record and report.** Write a decision record for any choice worth its reason (above). Then, in
plain language: what changed, what it now says, any concern in one line each, and the "strategy
change, or page choice?" line if a page left the guardrails. Hand off to `website-review` for the
walkthrough and the commit; it commits the decision records with the page change they explain.
Never auto-commit.

## Unfinished pages stay on a branch

`src/lib/routes.ts` carries a path, a label and a one-sentence `purpose` per route, and every route
in it is published. A page still being written lives on a branch, and the team reviews it on that
branch's preview deployment. It merges when it carries its real argument, its sections and its
metadata. Never gate a page on an environment variable or a status field: what is in the source
ships (`.clinerules/02-website.md` rule 5).

## Seeing it live

Detect the package manager from the lockfile (`pnpm-lock.yaml` → pnpm, `package-lock.json` → npm)
and use it consistently.

```bash
npm --prefix website run dev      # Bash run_in_background: true
```

Wait for Next's "Ready in" banner, then `open http://localhost:3000`. Never open the browser before
the ready signal. The dev server stays up between turns; Fast Refresh picks up file writes, and only
a dependency change or a dead process needs a restart. Re-check liveness with
`curl -sf http://localhost:3000` at the start of a later turn rather than assuming.

With the server up, the `--serve` pass is worth the minute it costs:

```bash
uv run $G seo-check --site website --serve http://localhost:3000
```

It adds what only a rendered page shows: a route answering anything but 200, a link into a 404, the `<h1>` count, and the GEO answer-nugget check. The rest of the pre-handoff checklist,
including the browser lane probe and the visual pass, is
[references/verification.md](references/verification.md).

## Asking what should change

When the user wants direction rather than a specific edit, ask against the pages, not in the
abstract. "Any feedback?" gets "looks good".

- Run `uv run $G site-read --site website` and read what the site actually says back to them. It is
  about 3KB, and it is the same thing a language model sees.
- Walk the routes and ask, per page, what it is failing to do.
- Name what you would change first if it were your site, and why. A proposal gets a real answer; an
  open question gets a shrug.
- Ask the questions that decide a site's shape. Which page actively damages trust today, and goes
  first? Which pages exist to be cited by answer engines, and which to convert people? Confusing the
  two produces pages that do neither. Which of `strategy.md` §8's queries we must win has no page to
  land on? Does each buyer reach a page that serves them, and is its ask the one the sales motion
  wants?
- Where the user asks for something the brand contract rules out (a sixth hue, a claim that invents
  a customer), say which rule it breaks and what it costs, then do what they decide. They own the
  brand. Say in the report that the departure happened.

## Scaffold — a fresh clone with no `website/`

Rare, and the only path that reads more than this file. Build it the way v0 builds, per
[references/v0-method.md](references/v0-method.md), and read
[references/risks.md](references/risks.md) before making scaffold decisions.

- `create-next-app@latest`, App Router, `src/`, TypeScript strict, React.
- **Tailwind 4, CSS-first.** `@import "tailwindcss"` and a `@theme` block in `app/globals.css`;
  `@tailwindcss/postcss` in the pipeline; `tailwind-merge` for class merging. **Never create a
  `tailwind.config.js`** — that is the v3 pattern.
- shadcn/ui as the component base.
- Content is git-native TSX. No database, and no CMS: a site with one editor does not need one.
- **Write the token contract into `globals.css` first.** It goes in plain `@theme`, colour aliases
  included, and **not** in `@theme inline` — with `inline`, Tailwind writes the alias target into
  each utility and never emits the contract property, so `Section tone="contrast"` has nothing to
  re-point. Keep `@theme inline` for shadcn's own `--background`/`--foreground` layer, where that
  behaviour is wanted. The data palette (`--color-data-*`, and the brand values it aliases) goes in
  `@theme static` instead, because `Bar` reads it from an inline style that plain `@theme` cannot
  see, and a plain block ships charts with empty bars (design-system.md §1.5). The contract, with what each name means and its contrast floors, is
  `.cline/shared/references/design-system.md` §1, and §2.1 is a worked example in real CSS. A row
  the brand contract left blank is a brand decision: take it to `brand-kit`, do not invent it here.
- **Then copy the primitives** from `.cline/skills/website-builder/primitives/*.tsx` into
  `website/src/components/primitives/`, and run `design-check` before building a page. Running it
  after ten pages ship means finding the same defect ten times.
- Lay the tree out per `.cline/shared/references/site-architecture.md` from the first file.
- Apply brand assets with an **explicit human-confirmation checkpoint** before writing
  `logo.primary` or the top-ranked font family into source: `brand-kit.json` documents false-positive
  risk on both.

## Deployment prep only

Scaffold `vercel.json` and `website/DEPLOYMENT.md` documenting that no database is needed, and the
branch-per-environment deploy: each branch gets a preview deployment where the team looks while
pages are being written, and production deploys the main branch. Nothing in the source changes
between the two. When `strategy.md` calls for a
stealth launch, also write the four indexing-control files for the blocked state per
`references/geo-seo-and-analytics.md`'s stealth-launch bullet, and document the launch-day
file-by-file revert in `DEPLOYMENT.md` — a code change, not an env var.

**Never run `vercel deploy`, `vercel --prod`, or any deploy command.**
