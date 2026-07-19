# Buyer questions, objections, and the answer bank

Load this for section 09 (Buyer Questions & Answer Bank) and section 11 (Content & AI-search).

Build the bank **once**, then render it twice: as **sales battlecards** and as an **AI-search /
content target list**. Same underlying questions, two consumers.

## Where real questions come from (in order of quality)

1. **Recorded sales calls and lost-deal notes.** Unbeatable. Ask for them.
2. **The RFP/tender document.** States requirements verbatim. In regulated and infrastructure
   markets this *is* the question list, and it is often public.
3. **Support tickets and onboarding friction.** What confused customers after they bought is
   what will confuse prospects before.
4. **Community threads** — if the buyers are actually there. `gtm.py voices` tells you whether
   they are. If it reports the channel empty, **do not invent questions from adjacent noise.**
5. **Competitor FAQ and comparison pages.** They have already done this research; their FAQ is a
   map of the objections *they* keep hearing.
6. **Analyst evaluation criteria.** In enterprise markets the analyst's scorecard becomes the
   buyer's checklist.

If you only have 5 and 6, say so, and tag the section `[Assumption]`. The fix is five customer
calls, and the report should say that in plain language.

## Jobs To Be Done — what generates the *real* question, not the polite one

The buyer's stated question ("what's your uptime SLA?") is rarely the real one ("will this get me
fired?"). JTBD gets you to the second.

**The four forces** acting on any switch:

| Force | Question to ask | What it produces |
|---|---|---|
| **Push** (pain with the status quo) | What is broken now, and what does it cost them? | Urgency |
| **Pull** (attraction of the new) | What outcome do they imagine? | Desire |
| **Anxiety** (fear of the new) | What could go wrong, and who gets blamed? | **The objection** |
| **Habit** (inertia of the present) | What is comfortable, sunk, or politically safe? | **The stall** |

Most GTM work over-invests in Pull (features!) and ignores Anxiety and Habit — which is exactly
where deals die. **The anxiety and habit forces are where your best content and best
enablement live.** For an infrastructure buyer, the dominant force is nearly always anxiety:
*this carries live traffic; if it breaks, it is my career.*

Also capture the **functional / emotional / social** job. The social job — "how do I look to my
board / my CTO / my peers?" — decides more enterprise deals than any feature, and is never in
the RFP.

## The objection taxonomy

Sort every objection into one of these. The type determines the answer; a proof answer to a
politics objection fails.

| Type | Sounds like | The answer is |
|---|---|---|
| **Risk** | "You're small. What if you're gone in 3 years?" | Escrow, references at scale, financial transparency, support SLAs, an exit plan. **Never** a feature. |
| **Proof** | "Show me someone like me who did this." | A reference, a case study, a benchmark. If you have none, this is a **proof gap** — name it, do not bluff. |
| **Price / value** | "That's more than we budgeted." | Reframe to TCO and the cost of the status quo. Find the budget line it displaces. |
| **Status quo / inertia** | "Now isn't the right time." | A trigger and a cost of delay. Usually the real competitor. |
| **Politics** | (unsaid) "The CTO chose the incumbent." | A champion, an internal business case, air cover. Not a demo. |
| **Feature gap** | "Do you support X?" | Honest answer + roadmap + workaround. Lying here loses the deal at the technical evaluation stage. |
| **Trust / credibility** | "Never heard of you." | Third-party validation, analyst mention, named logos, the founder's credibility. |

**For each objection, write:** the question in the buyer's words · who asks it (persona) · when
(stage) · the honest answer · the proof artifact that backs it · **and, if there is none, flag
the proof gap.** A battlecard that answers everything with confidence and nothing with evidence
is worse than no battlecard.

## Persona × stage grid

Run the grid; it stops you writing everything for one reader.

| | Unaware | Evaluating | Justifying (to others) | Negotiating |
|---|---|---|---|---|
| **Economic buyer** | Why does this matter to my P&L? | What's the TCO and the risk? | How do I defend this to the board? | What are the commercial terms? |
| **Technical buyer** | Is this architecture sane? | Does it integrate? Does it scale? | Will my team be able to run it? | What's the support model? |
| **End user / operator** | Does this make my job worse? | What changes day-to-day? | — | — |
| **Procurement / risk** | — | Are you compliant? Certified? | Vendor viability? | Contract, escrow, exit |

The **"Justifying"** column is the one everyone forgets, and it is the one that decides
committee purchases. Your champion has to sell this internally *without you in the room.* Give
them the internal business case, the one-slide summary, and the answer to the question their CFO
will ask. If you arm nobody but yourself, you lose in a meeting you never attend.

## MEDDICC — use it to find the *gaps*, not to fill in a form

- **M**etrics — what number improves, and who owns that number?
- **E**conomic buyer — have we actually met them? (Usually: no.)
- **D**ecision criteria — whose criteria? If the incumbent wrote them, we have already lost.
- **D**ecision process — what are the actual steps, and how long?
- **I**dentify pain — is it a business pain or a technical annoyance?
- **C**hampion — do we have someone who will fight for us when we are not there?
- **C**ompetition — including the status quo.

The value is that the empty boxes tell you what to do next. Write the empty boxes into the
report as actions.

## Rendering 1 — battlecards

Per competitor and per objection. One page. Written to be **used mid-call**, not read at leisure:

- **Their pitch** (verbatim, cited)
- **Where they genuinely win — concede it**
- **Trap-setting questions** to plant early
- **Their attack on us, and our answer**
- **Proof we can point to** — with links a rep can send in the follow-up email
- **Proof we lack** — so the rep does not walk into it unprepared

## Rendering 2 — AI-search / AEO, and why it matters now

Buyers increasingly ask an LLM before they ask a vendor. *"Best cloud-native IMS for a tier-2
operator?"* is now a real, high-intent query — and the answer is being synthesised from whatever
the model can find and trust. Being absent from that answer is the modern equivalent of not
being in the analyst's quadrant.

**What makes content citable by an answer engine** (this is different from classic SEO):

- **Answer the question directly, in the first sentence.** Models extract answers, not vibes.
- **Structure it**: clear headings phrased as the question, tables, comparisons.
- **Be specific and quantified.** Vague marketing prose is unquotable and gets skipped.
- **Cite your own sources.** Sourced content is preferentially trusted and reproduced.
- **Comparison pages** ("X vs Y", "alternatives to Z") are disproportionately cited, because
  that is exactly the shape of the question being asked.
- **Third-party corroboration** matters more than your own site. A model triangulates: your
  claim carries far more weight when trade press, a review site, or a customer says it too.
- **Be the source of the category's reference material** — the definitive explainer, the
  benchmark, the glossary. Reference content gets cited far beyond its traffic.

**Build the query map:** for each real buyer question, record — the query as a buyer would type
it · the asset that answers it · whether we currently rank or get cited · who owns it · and the
check (literally ask ChatGPT/Claude/Perplexity the query and see whether you appear, and what it
says about you). That check is free, takes ten minutes, and almost nobody does it.

Track it as a metric: **share of AI answers in which we appear, and what they say about us.**
