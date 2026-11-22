---
name: enablement
description: "Customer marketing and sales enablement: turn company.md's Buyers and Messaging, the battlecards and the launch plans into material a seller or a buyer's champion uses, namely one-pagers, talk tracks per buyer, an objection guide, sales-ready battlecard summaries, case studies packaged from interview-built pieces, launch kits, and decks. Keeps the reference and testimonial tracker, with each customer's permission on record before anything names them. Every file is verify-gated and pinned to the company.md version it was written against. Use when the user wants sales material, a one-pager, a talk track, objection handling, a case study packaged, a reference tracked, a launch kit or a deck. DO NOT USE FOR: the battlecard's argument itself (intel), the customer interview behind a case study (content interview mode), positioning or messaging decisions (company), the launch plan (campaigns), public blog pieces (content). Parked under campaigns."
compatibility: "Requires uv (Python 3.11+) for gtm.py verify. No key and no script of its own: every output is a Markdown file under research/<slug>/enablement/, or a deck built with the brand-kit's template and a pptx tool."
metadata:
  author: eusholli
  version: "1.0.0"
---

# enablement

> Parked in the 2026-11 areas refactor, under the `campaigns` area. Nothing schedules it; a campaign
> that needs it raises that as a decision for the user.

A seller in a first meeting repeats what they remember, and a champion inside a buyer forwards what
they were handed. If neither is the company's argument, the strategy stops at the website. This
skill writes the short, usable form of what the company already decided, for the people who carry
it into rooms the company is not in.

It decides nothing. The argument is `company.md`'s, the competitive case is the battlecards', the
launch is `campaigns`' plan, and a customer's story is the customer's own words. A seller's question none
of them answers is a finding for the session that owns the answer, raised in one line or as a queue
row, never a claim this skill invents to fill the gap.

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G spec --file company.md --sections 2 7 --frontmatter   # Messaging, Buyers, the version to pin
uv run $G verify --file research/<slug>/enablement/<file>.md     # every file, every edit
```

## What lands where

Everything under `research/<slug>/enablement/`, plus the decks under `research/<slug>/campaigns/decks/`,
which this skill also owns:

| Path | What it is | Built from |
|---|---|---|
| `one-pagers/<name>.md` | one page a seller sends after a meeting: the problem, the category, what we do, proof, the ask | Messaging, Positioning |
| `talk-tracks/<buyer>.md` | what a seller says to one buyer from Buyers, in order: opener, the problem in the buyer's words, the three questions to ask, the proof, the next step | Buyers, Messaging |
| `objections.md` | each objection a buyer raises, the honest answer, and where we concede | battlecards, Messaging, the spec's proof gaps |
| `battlecards/<competitor>.md` | the sales summary of one battlecard: when they come up, how to tell, what to say, where they are better, the trap question | `research/<slug>/battlecards/<competitor>.md` |
| `case-studies/<customer>.md` | a published case study packaged for sales: the short version, the quote, the numbers, permitted uses | a `content` (interview mode) piece |
| `launch-kits/<launch>.md` | what sales and partners need on launch day: the one-line announcement, talk track changes, FAQ, what not to say yet | `campaigns/<launch>.md` |
| `references.md` | the reference and testimonial tracker | the user, and each customer's written yes |
| `campaigns/decks/<date>-<name>.pptx` | decks, with their source beside them in `campaigns/decks/source/` | the brand-kit's template |

## Every file

Each Markdown file opens with frontmatter that pins what it was written against, so a moved
strategy shows up as a stale pin in `verify`:

```markdown
---
document: talk-track
audience: internal                      # internal, or external for anything a buyer may read
derived_from: company.md @ <last_reviewed> (v<version>)
packages: battlecards/factory.md @ 2026-09-16   # battlecard summaries and case studies only
last_reviewed: 2026-11-01
---
```

`derived_from` takes the version `spec --frontmatter` prints. `verify` compares it and warns when
`company.md` has moved; the session that sees the warning reconciles the file then. `packages`
names the battlecard or piece a summary was cut from, with that file's `last_reviewed` date or its
own date; `verify` does not read it, so the refresh step below compares it by hand.

A file a buyer may read declares `audience: external`, and `verify` holds it to a reader's terms
(`verify-rules.md`). Evidence tags follow the house rules: a gated file keeps its `[S#]`, and the
copy a seller sends is the reader copy `gtm.py render-refs <file>` writes, which names each source.
A seller never sends a bare tag.

## The rules

1. **Permission before a name.** No file names a customer, a logo, a person or a quote until
   `references.md` records that customer's permission for that use, with where the yes lives (an
   email, a signed clause). Permission is per use: "named in a private deck" is not "logo on the
   site". A name with no row is removed before the file is committed. Anything naming a customer
   is Class C in an agent-team run.
2. **No new claims.** A sentence that states something `company.md`, the spec or a battlecard does
   not is either cut or raised to the owner. Shortening is this skill's job; extending the argument
   is not.
3. **Concede where they are better.** The battlecard summary and the objection guide keep every
   concession the battlecard makes. A seller who denies a competitor's real strength loses the room
   when the buyer has already seen it (`writing-style.md`, "The four that get skipped").
4. **Say who to refuse.** A talk track carries the disqualifying questions from Buyers, so a seller
   stops a deal that will not close or will not succeed.
5. **Internal stays internal.** A file is internal by default. Sending one outside the company, or
   flipping it to `audience: external`, is Class C.
6. **Contacts stay in the CRM.** `references.md` names the customer company and the contact's role,
   never a person's name, email or phone. Those live in the CRM, where access is controlled.

## The reference tracker

`references.md` is one table, one row per customer, edited only on the user's word:

```markdown
| Customer | Contact role | Permission | Uses allowed | Where the yes is | Granted | Review by |
|---|---|---|---|---|---|---|
| Acme Corp | VP Engineering | named-private | private decks, reference calls (2 a quarter) | email 2026-10-20, in CRM | 2026-10-20 | 2027-04-20 |
```

Permission is one of `none`, `asked`, `anonymous` (the story without the name), `named-private`
(name in material shared under NDA or one to one), `named-public` (name and quote in public), and
`logo` (logo on the site or a deck). A row past its review date is treated as `asked` until the user
renews it. The tracker is the KPI the agent card names: approved references on file.

## Modes

### Build

1. Read the inputs the file needs, by section rather than whole: `spec --file company.md
   --sections 2 4 7`, the one battlecard, the one plan. Load `writing-style.md`.
2. Write the file to the shape in the table above. A one-pager is one page; a talk track fits
   on two; a battlecard summary on one screen.
3. `verify --file` until it passes, then `render-refs` for the reader copy when the file carries
   tags.
4. Tell the user what is new, which buyer or competitor it serves, and any question it raised for
   another skill's owner.

### Case study

A customer's story is told in the customer's words, so `content` (interview mode) builds it, and its
interview bank is that skill's. This skill asks for one with a queue row (or by naming it to the
user) that names the customer and the permission row behind it, and packages the piece once it
lands: the short version, the quote, the numbers with their source, and which uses the permission
allows.

### Launch kit

When `campaigns` writes a launch campaign, the kit completes it: the one-line announcement in the plan's
words, the talk-track and objection changes the launch makes, an FAQ a seller can answer from, and
what not to say before launch day. The plan decides the launch; the kit never changes its date,
audience or claims.

### Decks

Decks build from the brand-kit's template (`research/<slug>/brand-kit/templates/`) with a pptx
tool, and keep their build source in `campaigns/decks/source/` so a later session can change a slide
without starting over. The deck's text follows the same rules as a Markdown file here, and a deck
that names a customer needs the permission row first.

### Refresh (monthly, or when strategy moves)

1. `verify` every file under `enablement/`; each stale `derived_from` pin is a file to reconcile now.
2. For each `packages:` line, compare the pinned date with the battlecard's or piece's
   `last_reviewed`; a newer source means the summary is behind it.
3. In `references.md`, list rows past their review date and ask the user to renew or drop them.
4. Ask the user which files sellers used and which they ignored. The ones nobody used are cut, not
   kept current.
