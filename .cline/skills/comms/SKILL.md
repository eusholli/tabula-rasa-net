---
name: comms
description: "PR, analyst relations, events and speaking: keep the media and analyst list (tier, beat, route, last touch), draft pitches, releases and analyst briefing packs from company.md's Messaging, keep the calendar of calls for speakers and awards, and log the coverage the company wins into the Source Ledger. Acts on the earned-media actions content-radar finds and campaigns takes up. Sends nothing: every pitch, briefing request and submission is a file a person sends. Use when the user wants a press or analyst list, a pitch, a press release, a briefing pack, an embargo plan, a talk submission, an awards entry, or coverage logged. DO NOT USE FOR: finding the earned-media openings (content-radar), the company's own blog pieces (content), positioning or messaging decisions (company), customer quotes or case studies (enablement, parked), social posts (social-ops)."
compatibility: "Requires uv (Python 3.11+) for gtm.py verify and ledger-add. No key and no script of its own: every output is a Markdown file under research/<slug>/comms/."
metadata:
  author: eusholli
  version: "1.0.0"
---

# comms

A journalist, an analyst and a programme committee each decide in under a minute whether a company
is worth their time, and they remember who wasted it. This skill keeps the short list of people
whose attention the campaign plan needs, writes what goes to each of them, and keeps the dates.
A person sends every word of it.

It decides nothing about what the company says. The argument is `company.md`'s, the openings come
from `content-radar`'s earned-media actions once `campaigns` has approved them into the plan's Open actions, and
the timing is the campaign plan's. When the plan holds the argument back, as a stealth plan does,
this skill prepares under embargo and publishes nothing.

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G spec --file company.md --sections 1 2 --frontmatter     # Positioning, Messaging, the version to pin
uv run $G verify --file research/<slug>/comms/<file>.md            # every gated file, every edit
uv run $G ledger-add <url> --tier B --kind "trade press"           # coverage won, before it is cited
```

## What lands where

Everything under `research/<slug>/comms/`:

| Path | What it is |
|---|---|
| `list.md` | the media and analyst list: one row per outlet, firm, event or award, with the public name of the person there when the role has one |
| `calendar.md` | calls for speakers, awards and analyst cycles, with their deadlines |
| `pitches/<date>-<outlet>.md` | one pitch to one person at one outlet |
| `releases/<date>-<name>.md` | a press release |
| `briefings/<date>-<firm>.md` | an analyst or trade briefing pack, plus the notes from the briefing once held |
| `coverage.md` | every piece of coverage won, with its Source Ledger ID |

## The list

`list.md` is one table, kept short on purpose: a list of a dozen chosen names beats two hundred
scraped ones, because each row needs a reason the person would care.

```markdown
| Name | Kind | Tier | Beat | Why them | Route | Last touch | Status | Next |
|---|---|---|---|---|---|---|---|---|
| Example Weekly, J. Doe | trade title | 1 | developer tooling | covered both funded rivals' rounds [S17] | warm: investor intro | 2026-10-20 email | briefed | follow up after the January news |
```

Kind is one of analyst, trade title, journalist, podcast, event or award. Tier 1 is a name whose
coverage a buyer reads before a meeting; tier 3 is reach without that weight. Why them cites what
the person published, from a source the sweep or a search found, never a guess at their interests.
Route says how the first touch happens: warm through a named introducer, an analyst inquiry, a
public call, or cold. Status runs `candidate`, `contacted`, `briefed`, `covered`, `declined`.

The list holds names a person publishes under. Email addresses and phone numbers stay in the
user's inbox or CRM, never in the repo.

## The calendar

`calendar.md` is one table, ordered by deadline:

```markdown
| Event or award | Kind | Deadline | Date | Fit | Cost | Owner | Status |
|---|---|---|---|---|---|---|---|
| Example Summit | call for speakers | 2026-11-30 | 2027-03-12 | VP Engineering audience, platform track | none | Geoff | drafting |
```

Fit names the buyer from `company.md` the audience holds. Cost names any entry fee or sponsorship;
a nonzero cost is a spend, so it goes to the user as Class C before anything is drafted for it,
and once approved, `campaigns` adds it to `campaigns/budget.md`.
Status runs `watching`, `drafting`, `submitted`, `accepted`, `declined`, `missed`.

The deadline check (Class A) runs when `campaigns` asks for it and reads the table and reports every deadline inside 30 days whose
status is still `watching` or `drafting`. It changes nothing.

## Every draft

A pitch, release or briefing pack opens with frontmatter that pins what it was written against:

```markdown
---
document: pitch
audience: external
to: Example Weekly, J. Doe            # a row in list.md
embargo: 2027-01-14                   # omit when there is none
derived_from: company.md @ 1a2b3c4 (v3)
last_reviewed: 2026-11-01
---
```

Every draft is `audience: external`, so `verify` holds it to a reader's terms (`verify-rules.md`).
The draft keeps its `[S#]` tags for the gate, and the copy a person sends is the reader copy
`gtm.py render-refs <file>` writes, which names each source. A journalist never sees a bare tag.

A pitch is short: why this person, in one sentence that cites what they wrote; the news or the
argument, in two; the proof; the ask. A release follows the same order at length, with a dateline,
one quote from a named company spokesperson that the user agreed word for word, and the boilerplate
from the brand contract. A briefing pack carries what an analyst needs to place the company: the
category and why it is new, the buyer and the problem in the buyer's words, where competitors are
better, the proof and the proof gaps, the roadmap the user cleared, and the three questions we want
the analyst's view on.

## The rules

1. **Nothing leaves from here.** A pitch sent, a briefing booked, a submission made, a release
   distributed: each is a person's act, and in an agent-team run each is Class C. This skill writes
   the file and says it is ready.
2. **No new claims.** A sentence that `company.md` or a battlecard does not support is
   cut or raised to its owner. A figure carries its tag on the same line, as in any gated file.
3. **Embargo is the plan's call.** When the campaign plan holds an argument back, every draft
   carrying it names the embargo date, and no draft goes to anyone outside the briefing list the
   plan names. A session never moves an embargo.
4. **Quotes are agreed, never written.** A spokesperson's quote is the user's words or words the
   user agreed verbatim. A customer's quote, name or logo needs the permission row in
   `enablement`'s `references.md` for that use first.
5. **Concede where they are better.** A briefing pack keeps every concession the battlecards make.
   An analyst has already heard the competitor's case, and a pack that denies it loses the room.
6. **No paid placement.** Coverage, inclusion and awards are earned. Paid articles, pay-to-win
   awards and link exchanges are ruled out for the reason in `marketing-loop.md`. An entry fee for
   an award judged on merit is a spend the user decides.
7. **Coverage is evidence once it is in the ledger.** Coverage won goes into `coverage.md` and the
   Source Ledger with `gtm.py ledger-add` in the same session, at its real tier: a trade
   title is usually B, the company's own release is never better than C about itself.

## Modes

### List

1. Read the plan's workstream for analysts, press or events, and `company.md`'s Buyers, by section.
2. Find candidates from what already exists: the Source Ledger (who covered the competitors),
   the wiki, `content-radar`'s findings, and a web search for who writes on the category. Run
   bulk fetching through `gtm.py harvest`, never page by page in context.
3. Write or update `list.md`. Each new row cites why; a candidate with no reason is left off.
4. Tell the user who was added and why, and ask which to keep.

### Draft

1. Read the row in `list.md`, the opening the draft answers (an action-ledger row, a radar finding
   or the user's word), and the `company.md` sections it draws on. Load `writing-style.md`.
2. Write the file in the shape above; `verify --file` until it passes, then `render-refs`.
3. Say what is ready, for whom, and what the person sending it should check, such as a date or an
   embargo.

### Calendar

1. Search for calls for speakers, awards and analyst research cycles that fit the plan's buyer and
   horizon, and add each with its deadline, fit and cost.
2. Report deadlines inside 30 days; for each one the user takes, draft the submission as a file.

### Log coverage

1. When the user reports coverage, or a sweep finds it, add the source with `gtm.py ledger-add`,
   then a row to `coverage.md`: date, outlet, headline, link, kind, ledger ID, and the list row it
   came from.
2. Update that row's status and last touch in `list.md`.
3. Name the piece to `campaigns` as a result for the action-ledger row it closes.

### Review (monthly, on request)

1. `verify` every draft; reconcile each stale `derived_from` pin or retire the draft.
2. List rows untouched for 90 days and ask the user to keep or drop them.
3. Count coverage, briefings held and talks accepted against the plan's objective, from
   `coverage.md`, `briefings/` and `calendar.md`, and report the counts by name.
