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
`website-builder` Phase 2.5, and settle any positioning question in a `strategy` session where it
is argued against the evidence and logged. Approved site changes then route through
`website-review` before they are committed.

A consequence worth stating, because it is where this rule actually bites: copy written *for* the
site — page metadata, `llms.txt`, structured data, alt text — is drawn from the shipped pages and
the brand kit, not from `strategy.md`. If those two sources disagree, rule 1 decides, and rule 3
says the disagreement is a strategy session, not an edit.
