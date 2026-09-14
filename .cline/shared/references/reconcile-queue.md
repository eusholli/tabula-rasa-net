# The reconcile queue

Four documents in this repo hold decisions about the same company, and each one wins
over the next: `company_specification.md` is the evidence, `strategy.md` is the
decision, `brand-kit.md` is how that decision looks and sounds, `site-design.md` is
where it lands on a page. Every skill writes only the document it owns. When a session
changes something a neighbouring document repeats, it does not reach across and edit
that document. It says so, and defers the edit to the session that owns it.

That deferral is correct. A skill that edits outside its lane takes a decision it has
no authority over, and the same decision then gets revised in one file and not the
other, which is the failure the split exists to prevent.

**`website/` sits below all four, and it is the only one a buyer reads.** It is not a
fifth document and it never owes a row: a shipped page is the thing the documents are
about. The chain above decides what the site should say; the site decides the words it
says it in, and where the two disagree `.clinerules/02-website.md` rule 1 gives it to
the site. So the traffic between the site and the chain runs one specific way. A
rendering the site changed is reconciled *into* `site-design.md` in the build session
itself, with no row. A **claim** the site contradicts is the one case that reaches back
up to `strategy.md`, and that is the fifth row shape below.

The deferral is also where the system leaked. Until this file existed, "repairing that
is a `company-spec` session's job" was a sentence in a chat log that died when the
session ended. Nothing carried it forward, nothing counted it, and nobody could ask how
much of it was outstanding. Every other kind of state in this repo lives in an
artifact: decisions in `strategy.md`'s sections and the spec's Decision Log, beliefs in the
Assumption Ledger, research in
the wiki, the argument behind a decision in the dated session archives under
`research/<slug>/strategy/interviews/` and `research/<slug>/brand-kit/interviews/`, drift in
`site-design.md`. Cross-document edit debt was the one
kind still kept in conversation.

`research/<slug>/reconcile.md` is where it goes instead.

## What the file is

One table, appended to, never rewritten. A row is one edit that one document owes
because a different document changed.

```markdown
# <Company> reconcile queue

Cross-document edit debt. A row is opened by the session that changed something a
neighbouring document repeats, and closed by the session that owns that neighbour.
Not gated by `verify`, and carries no `[S#]`/`[A#]` apparatus: a row is a chore, not
a claim.

| Logged | What changed, and where | Document owing an edit | The edit | Status |
|---|---|---|---|---|
| 2026-09-09 | `strategy.md` retired the old category label on 2026-09-08 | `company_specification.md` | Open Question 4 still states the retired label in the present tense. Correct it to the label the Decision Log already carries | open |
```

`Status` is `open`, `cleared <date>`, or `declined <date>`. Declined is not a
failure state and gets used more than people expect: sometimes the neighbouring
document was right as written, and recording that stops the same row being reopened
every quarter. A declined row states why in the same cell.

## Who writes a row

Any session that defers an edit. The test is one question: did I just change something
another document repeats, and did I leave that document alone? If yes, write the row
before the session's summary, in the same breath as telling the user about it. A row
written after the fact is a row nobody writes.

The four common shapes:

- A `strategy` session moves a position the spec's §6 or §8 analyses. `strategy`
  Phase 8 already runs the divergence check; the row is where its result is kept.
- A `brand-kit` session overturns something `strategy.md` had committed. This one is
  the least expected and the most expensive, because the brand kit is downstream of
  the strategy and is not supposed to win. It happens anyway, when the render of a
  decision shows the decision was wrong.
- A `company-spec` session changes evidence that a committed decision rests on.
- A `wiki` session reaches a verdict on a live assumption. `wiki` never edits the
  spec, so its `## What this means for us` is a queue of its own; a row here points
  at it rather than copying it.
- A `website-builder` or `website-review` session ships a page that contradicts a
  **claim** `strategy.md` committed. This is the fifth shape and the one the queue was
  missing. Note what it is not: the site changing a *word*, a route, a slug, a nav item
  or a section order owes nothing to `strategy.md`, because that document holds none of
  those. The owed edit there is `site-design.md`'s, and `website-builder` Phase 2.5
  makes it in-session rather than writing a row. A row belongs here only when what the
  page *asserts* moved — the category, the roof, a pillar, a concession, an owned or
  refused term, whether the ask is a conversation or a trial — and the build session's
  bounded reopen clause did not settle it with the user there.

## Who clears a row

The session that owns the document in the "owing" column, as routine work at the top
of the session, before the interview starts. Read the open rows, act on the ones this
session's scope covers, and mark them cleared with the date. A row outside this
session's scope stays open and is not silently dropped.

Clearing is not automatic assent. A row proposes an edit; the session and the user
decide whether to make it. Declining is a legitimate outcome and gets the same row.

## What this is not

Not a gate. `verify` never reads this file, and an open row never fails a build. The
warning that surfaces staleness mechanically is the frontmatter ref check in
`gtm.py verify`, which compares a document's `derived_from`, `spec_ref`,
`strategy_ref` or `brand_kit_ref` against what those files now say. That check tells
you two documents disagree. This file tells you what somebody decided to do about it.

Not a backlog to groom. If the queue is long, the answer is a session, not a
prioritisation exercise. Five or six open rows is a signal that a `company-spec` or
`strategy` session is overdue.

Not a place for decisions. A row records that an edit is owed and what it is. Why the
decision was taken belongs in the Decision Log of whichever document took it, or,
since 2026-09-14, in the dated session archive that argued it:
`research/<slug>/strategy/interviews/<date>.md` for a claim, and
`research/<slug>/brand-kit/interviews/<date>.md` for how it sounds, looks or lands on a page.
