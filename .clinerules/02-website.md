---
paths:
  - "website/**"
---

# Website work (Next.js) — read before editing `website/`

This is NOT the Next.js you know. The version pinned in `website/` has breaking changes against
most training data. When you use an App Router API you are not certain of, read its guide in
`website/node_modules/next/dist/docs/` before writing it, and heed deprecation notices. That is
per-API, not per-session: reading the docs for an API you already know is a tax on every change.

Migrated from `website/AGENTS.md` (which Cline also reads natively). The `website-builder` skill's
`SKILL.md` holds the build and verify loop for the site.

**When the spec declares `site_repo`, `website/` here is read-only.** The site is a clone of its own
repository, the rules below are honoured in that repository, and this repo reads the site and never
writes it. `.cline/shared/references/site-repo.md` says what still runs here and what moves there.

## The site is the source of truth, and the user is the author

`website/` is the only artifact in this repo a buyer ever sees, and it is the company's statement of
record: what every human and every bot understands about us. The spec, `strategy.md`, the brand
contract and the research vault describe it. They do not govern it. Five rules, and they bind every
client, not just `website-builder`.

**1. The user decides, and a request is the approval.** If the user asks for a change to the site,
make it. Do not run an approval step first, do not re-ask for what was already asked for, and do not
hold one item pending the next. Say what you did in the same pass, in plain language, so the user can
see it and change it. Iteration on a page is how this site improves, not an exception to be governed.

**2. The site is the truth about what we say.** Where the site and a document disagree on what the
company says in public, the site is right. Never quietly rewrite a page to match a document. No
document transcribes the site: what the site says is read out of the site, with
`uv run $G site-read --site website`, which costs about 3KB and cannot go stale. `strategy.md` is not
a description of the site. It holds the one story and the buyers, and the site is one execution of
them, so a page worded, ordered or pitched differently corrects nothing in it. A page that leaves its
guardrails (a claim, pillar or term it has not decided, a buyer it does not hold) gets one line,
"strategy change, or page choice?", and the user answers.

**3. Concerns are flagged, never enforced.** A session that notices something, whether a claim
drifting from `strategy.md`, a page whose argument no longer lands, a link into a 404, a sentence a
security reviewer would stop on, or two routes that duplicate each other, says so in one line, beside
the work it did, and lets the user decide. A concern never becomes a gate, a blocked commit, or a
question asked before the work. The one exception is rule 4.

**4. The floor.** No invented third party (a customer, a logo, a testimonial, a case study, a
partner), no measurement presented as run when it was not, and the legal pages literally true. A
request that would break the floor gets the sentence it would claim, in one line, and a decline. This
is the only place a session refuses, and there is nothing to negotiate.

**5. What is in the source ships.** No flag, environment variable or route status in the code
decides whether a reader sees a page. An unfinished page stays on a branch, and the team looks at it
on a preview deployment of that branch; it reaches production when the branch merges and
production deploys. Where something shows is chosen by which branch is deployed to which
environment, never by the source. The header, the footer, `sitemap.ts`, `robots.ts` and `llms.txt`
read the route manifest rather than keeping lists of their own.

## The documents, and what each one is for

| Document | What it is |
|---|---|
| `strategy.md` | the one story and the buyers: category, positioning, messaging (§6), who we sell to (§8). Read it for the claims a page may make and the buyer it serves, never for copy |
| `research/<slug>/website/decisions/` | why the site is built as it is: the fold, page order, which argument holds which page, the ask per buyer. `website-builder` writes one record per choice worth its reason |
| `company_specification.md` | the evidence: ICP, competitors, objections, the Source Ledger |
| `research/<slug>/brand-kit/brand-contract.md` | how it sounds and what it looks like: voice, lexicon, visual direction |
| `website/src/app/globals.css` | the colour, type and spacing contract. Not a transcription of anything: the values live here |
| `website/src/lib/routes.ts` | the routes and one sentence of purpose each. The only list of routes on the site |
| `.cline/shared/references/site-architecture.md` | how the tree is laid out, and which rules `design-check` enforces |

Copy written *for* the site, meaning page metadata, `llms.txt`, structured data and alt text, is
drawn from the shipped pages and the brand contract rather than from `strategy.md`. `strategy.md` holds no
page strings, routes or nav items, so a string found in it is drift to be removed rather than a
decision to obey.

## The gates

Three mechanical checks read the tree and report. They exist to catch a build that has broken
something, not to rule on what the site says:

```bash
npm run build && npm run lint                     # in website/
uv run $G design-check --site website             # the token contract, the vocabulary, the architecture
uv run $G seo-check --site website                # the publish contract
```

Both gates exit non-zero on a failure, and a failure is the site disagreeing with a decision this
company already took, so it gets fixed rather than routed around. A warning is a concern under rule
3. Nothing here blocks a change the user asked for.

`website/src/components/primitives/` is copied from `.cline/skills/website-builder/primitives/` and bound
to this company's token contract. It is template-owned, so a later run re-copies it and a hand-edit
made in place disappears. A primitive that looks wrong here is a token value, changed in
`globals.css`. A component the library has no name for is worth one line of comment saying why it
exists.
