---
name: company
description: "Keep company.md, the one company document: positioning, messaging and the Terms we own, pricing and the stop rule, what it replaces, the ICP and anti-ICP, the buyers and the queries we must win, the proven and unproven attributes, and what we are testing now. Use when the user asks to work on the company, its story, positioning, messaging, pricing, ICP, buyers, what we are testing, or to add evidence behind a claim. company.md is the current state: a session edits it in place and git is its history. DO NOT USE FOR: facts about a competitor, the market map or battlecards (wiki, intel), page copy or page structure (website-builder), the brand contract (brand-kit), campaign plans (campaigns), writing a piece (content)."
compatibility: "Requires uv (Python 3.11+) for the verify gate; harvest and ledger-add need network."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Company: the one company document

`company.md` at the repo root holds the decisions every channel executes, as they stand today. It
replaced `company_specification.md` and `strategy.md` in the 2026-11 areas refactor. Its
append-only registers live beside it in `research/<slug>/company/`: the Source and Assumption
Ledgers, the decision log, the quarantine, the review history, the open questions and the decks.
Competitors, the market around them and the market map are Intelligence's, in
`research/<slug>/intel/`.

**Git is the history.** Every change is a commit whose message carries the user's words, so
`git log -p company.md` answers "why did this change". The decision log keeps one dated row per
decision: `| Date | Decided | Why | What would reverse it |`.

## The user decides

A request is the decision. When the user states a direction, make the change, run the gate and
commit. A problem you see goes in one line beside the work: a contradiction with the evidence, a
proof gap, a claim a competitor now makes too. Then carry on.

Agreed wording goes in verbatim (`memory/agreed-words-are-verbatim.md`). A line the user wrote or
agreed is never reworded to pass a rule; flag it and let them change it. Lines that are live on the
website are the same: `.clinerules/02-website.md` makes the site the statement of record, and a
page leaving this document's claims, pillars, terms or buyers is the one case that sends a question
back here.

**Explore only when asked.** On "explore", "think through" or "challenge my assumptions", lay out
the options and their trade-offs, argue the strongest case against the standing decision, and end
on an open question. An explore session writes nothing to `company.md`.

## What goes where

| Section | Holds |
|---|---|
| 1. Positioning | The disease, the category, what it is and is not, the cure, the position |
| 2. Messaging | The roof and pitch, the pillars with their proof gaps, the Terms we own, the copy rules |
| 3. Pricing, target and stop rule | What a customer pays, the target, the motion, Bullseye, pricing signals |
| 4. What it replaces | The false cures and the alternatives, with where each is better |
| 5. ICP segments and triggers | Who buys, where we find them, what makes them buy now |
| 6. Anti-ICP and the inbound script | Who we refuse, and what we say when they arrive |
| 7. Buyers | One profile per buyer, then the queries we must win |
| 8. Proven and unproven attributes | What is true and durable, the reference base, the friction points |
| 9. What we are testing now | The tests campaigns serve, each with an owner and a kill criterion |

The parsers find sections by title, so keep the titles. Three are load-bearing: `### Terms we own`
(`claims-sweep` and `verify` fail without it), `## 9. What we are testing now` (`verify` fails
without a kill criterion), and the `## 5.` segment table (`icp-contract` reads its header row).

## Phase 0: what to read

1. `company.md` in full, or the section in hand with `gtm.py spec --sections "<title>"`.
2. `research/<slug>/company/open-questions.md`, if it exists.
3. `research/<slug>/wiki/signal-report.md`, if it exists: what the market says now.

Pull the rest only when the work needs it: `gtm.py site-read --site website` when a claim's public
wording is in question, `gtm.py recall <terms>` for a past position, a wiki page for a named company.

With no `company.md`, bootstrap: run `uv run $G init`, interview the user for identity, the ICP
they believe they win and the competitors they name, and fill the sections with them. Evidence comes
from `discover`, `harvest --pages 10 --competitors 8` and `voices`, per `AGENTS.md` and the gotchas
there; an empty `voices` result is a finding, said in the document. Search free first: `discover`
with no search key prints its queries for your own web search, and a paid search or a
`deep-research --go` brief is offered to the user, never started unasked
(`.cline/shared/references/runtime-contract.md`, "Search: free first").
Open questions live in `research/<slug>/company/open-questions.md`, never in `company.md` itself.

## Evidence

Every factual claim is tagged per `.cline/shared/references/evidence-rules.md`. A fact found
mid-session goes in the ledger by this session, then gets cited:
`uv run $G ledger-add <wiki source page | url>` prints the `S#`. An assumption worth revisiting gets
an `[A#]` row (`ledger-add --assumption`), not a bare `[Assumption]`. Load `writing-style.md` before
writing a line, and `desire-mechanism.md` before Positioning or Messaging.

## Edit, gate, commit

1. **Edit `company.md` in place**, writing each decision as it now stands. A superseded line goes,
   and nothing points back at it. One sentence per decision, plus the constraint it puts on
   someone else's work; the reason is in the commit message.
2. **Run the gate:**

   ```bash
   uv run $G verify --file company.md --links
   ```

   It fails on an untagged statistic, a dangling citation, slop and style, a missing Terms we own
   table or kill criterion, and the 6,000-word prose budget (tables, URLs and tags excluded). Over
   budget, decide with the user what moves out, usually to `intel/`; never shave a sentence to say
   the same in fewer words. Keep each number and its tag on one physical line.
3. **Settle.** Bump `version` when a decision changed; a reword moves `last_reviewed` only. A bump
   stales every `derived_from` pin naming `company.md` (and any older `spec_ref` or
   `strategy_ref` pin still in a file), and `verify`
   names each one: re-pin it, or reconcile it under the owning skill's rules. A retired figure
   means `gtm.py claims-sweep`, and each live copy fixed under its owner's rules. A claim that
   changed means the market map may be stale: say so, and re-place under `wiki` or `intel` on the
   user's go. Add a decision-log row. Keep `open-questions.md` to twelve live items: add what the
   session raised and could not settle, delete what it settled.
4. **Commit** `company.md` and everything step 3 touched in one commit. The body quotes the user's
   words that decided it and names what moved.

## Reporting back

What changed in a line or two, whether `verify` passed, which pins and copies the settle step
touched, and the commit. Never report as settled what the user has not stated.

`$G` is `.cline/shared/scripts/gtm.py`.
