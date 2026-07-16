# Competitive analysis

Load this for sections 04 (Landscape) and 05 (Dossiers).

## Tier the field. Most analyses only see tier 2, and lose to tiers 4 and 5.

| Tier | Who | Why it matters |
|---|---|---|
| **1 — Incumbent giants** | The safe, default choice | You rarely lose to their *product*. You lose to *"nobody got fired for buying them."* That is a risk objection, not a feature gap, and it needs a risk answer. |
| **2 — Direct challengers** | Same shape, same pitch | The head-to-head. Where win/loss data actually matters. |
| **3 — Specialists / adjacent** | Overlap on part of the scope | Often *also your partners*. Handle channel conflict explicitly. |
| **4 — DIY / open source** | The customer builds it | The most underrated competitor. Ignoring it does not make it go away; the buyer's engineers are already costing it out. |
| **5 — The status quo** | Do nothing, defer, keep the old thing running | **Usually the most common loss.** In infrastructure, "we'll revisit next budget cycle" beats every vendor. |

If your competitive section has nothing to say about tiers 4 and 5, it is incomplete.

## Per-competitor dossier — the shape

For each competitor that matters (not all of them — rank by how often you actually meet them):

- **What they are, in one line.** Plain language.
- **Their pitch, in their words.** Quote the site `[S#]`. Do not paraphrase it into something
  weaker so it is easier to beat — that is how sellers get ambushed.
- **Who they genuinely beat us with, and why.** Be specific about the buyer type.
- **Where they are genuinely better — concede it.** *This is the part LLM reports refuse to
  write, and it is the part sellers most need.* A rep who can say "yes, their X is better, and
  here is why it doesn't matter for you" is trusted. A rep who claims total superiority is not.
- **Where they are weak — and how to expose it.** Not "they're expensive" but the specific
  question that makes the weakness visible to the buyer.
- **How they will attack us.** Assume they have a battlecard with our name on it. What is on it?
  Write their attack, then write our answer. If we have no answer, that is a **proof gap**.
- **Trap-setting questions.** Questions we plant early that make their weakness matter later.
  A good trap question is one the buyer will repeat back to the competitor.
- **Evidence.** Cite everything `[S#]`. Pricing, positioning, customers, architecture.

## Counter-positioning — the strongest move available to a challenger

Ask: **what can we do that they cannot copy without damaging their own business?**

Not "what can we do that they haven't yet." *Cannot* — structurally.

- An incumbent selling perpetual licences + services cannot go usage-priced without
  cannibalising their own revenue and upsetting their sales comp.
- A vendor whose margin depends on professional services cannot make deployment trivial.
- A hardware-attached vendor cannot become truly infrastructure-agnostic.
- A public company under quarterly pressure cannot serve a segment below a certain deal size.

That asymmetry is the durable position. **Find it, name it, and build the pitch on it.** If no
such asymmetry exists, say so — you are in a feature race, and the strategy must reflect that
uncomfortable truth rather than pretend otherwise.

## The comparison matrix — rules

Build it, but build it honestly:

- Choose axes **the buyer** cares about, not the axes we happen to win on. A matrix where we
  have every tick and rivals have none is read as marketing and discarded.
- Include at least one axis where we **lose**. It buys credibility for all the others.
- No "✓ / ✗" where the truth is "partially, with caveats" — say the caveat.
- Cite every cell `[S#]`. An uncited matrix is a rumour in a table.
- Date it. Competitive facts rot; `gtm.py diff` exists because of this.

## Win/loss — what to look for when you have no CRM data

Most companies running this will not hand you clean win/loss data. Substitute, in order:

1. **Their customer wins vs. ours.** Who announced what, when, in which segment. Press releases
   are a public loss record if you read them properly.
2. **Hiring.** Job posts reveal strategy 6–12 months before marketing does. A rival hiring
   heavily into a vertical is entering it.
3. **Pricing-page changes.** Compare over time (`gtm.py diff`). A new low tier means they are
   coming downmarket, at you.
4. **Message drift.** When a rival's homepage headline changes, their positioning has changed.
   That is a strategic event.
5. **The gaps in their proof.** Which segments do they have *no* references in? That is where
   they are weak and where you should hunt.

Label all of this `[Inferred]` with the reasoning shown. It is inference from public signal,
not fact — but it is *good* inference, and it is what a real analyst does.

## Coopetition

When a competitor is also a partner or a customer (it is common, and it will show up in the
harvest), do not paper over it. Write:

- What the relationship actually is today, per the evidence `[S#]`.
- The channel-conflict rule: *in which deals do we lead with them, and in which do we compete?*
- The answer to the buyer's question — *"aren't you competing with your own partner?"* — in one
  sentence a seller can say without hesitating.

Ducking this makes the seller look evasive in the exact moment they need to look candid.
