---
paths:
  - "website/**"
---

# Website work (Next.js) — read before editing `website/`

This is NOT the Next.js you know. The version pinned in `website/` has breaking changes — APIs,
conventions, and file structure may all differ from your training data. Read the relevant guide in
`website/node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

Migrated from `website/AGENTS.md` (which Cline also reads natively). The `website-builder` skill's
`SKILL.md` holds the full scaffold/iterate/build/verify loop for the site.

## The site is the master

`website/` is the only artifact in this repo a buyer ever sees. Everything else — the spec,
`strategy.md`, the brand kit, the site design, the research vault — is internal reasoning about
what the site should say. That asymmetry sets three rules, and they bind every client, not just
`website-builder`.

**1. Where the site and a specification disagree, the site is right.** Someone shipped that page
for a reason, and the reason is not in the specification or it would not have been overridden.
Reconcile the document to what shipped; never quietly rewrite the page to match a document. This
is `website-builder`'s existing Phase 2.5 rule, stated here so it applies outside that skill too.

**2. Nothing under `website/` changes without explicit approval, item by item.** Not a heading, not
a colour token, not a typo. Describe what the site says now, what it would say instead, and why,
then wait. Approval for one item is not approval for the next. This is stricter than the rest of
the repo on purpose: a wrong sentence in `company_specification.md` costs a correction, a wrong
sentence on the site is already in front of a buyer and already in a model's index.

**3. Inconsistencies get resolved through the skills, never by hand on either side.** Run
`gtm.py site-audit --site website` to read the drift mechanically, take it through
`website-builder` Phase 2.5, and settle a **claim** question in a `strategy` session where it is
argued against the evidence and logged. Approved site changes then route through `website-review`
before they are committed.

**A wording question is not a claim question, and treating it as one is how this rule used to
misfire.** A claim is what the page asserts: the category, the umbrella claim, which pillars, what
each concedes, the terms we own and refuse, whether the ask is a conversation or a self-serve trial.
Those belong to `strategy.md` and a site that contradicts one goes to a `strategy` session. The
words, the routes, the slugs, the navigation and the section order are not claims. They belong to
`site-design.md`, the site is right about them under rule 1, and the fix is a `site-design.md` edit
under rule 2's item-by-item approval — not a strategy session, and not a re-run of anything. One
test: does the shipped page still make the same claim? If yes, nothing strategic is in play.
`strategy.md` holds no page strings, routes or nav items by design, so there is nothing there for a
wording change to contradict; a string found in it is drift to be removed, not a decision to obey.

**The primitives are the site's vocabulary, and a new one is a specification decision.**
`website/components/primitives/` is copied from `.cline/skills/website-builder/primitives/` and
bound to this company's token contract. It is template-owned: a later run re-copies it, so a
hand-edit made in place disappears. A primitive that looks wrong here is a token value, changed in
`globals.css`. A component the library has no name for goes through `brand-kit` and lands in the
specifications, exactly as a ninth type role would, because a component invented in a build session
is a decision with no record of why. `gtm.py design-check --site website` is the gate, and rule 2
above applies to its output like any other site change: a defect it reports is described and
approved before it is fixed, item by item.

A consequence worth stating, because it is where this rule actually bites: copy written *for* the
site — page metadata, `llms.txt`, structured data, alt text — is drawn from the shipped pages and
the brand kit, not from `strategy.md`. If those two sources disagree, rule 1 decides, and rule 3
says the disagreement is a strategy session, not an edit.
