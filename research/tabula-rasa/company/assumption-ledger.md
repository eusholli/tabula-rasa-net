<!-- Assumption Ledger, split out of company.md.
     Append-only: it grows forever, so it sits beside the document instead of
     inside it, where every session reading the spec whole paid for it.
     `gtm.py verify` resolves citations against this file. Keep it tracked in git.
     Print it: uv run .cline/shared/scripts/gtm.py spec --sections "Assumption Ledger" -->

## Assumption Ledger
An assumption worth tracking over time gets an ID here instead of a bare `[Assumption]`
tag, so it can be revisited on a cadence instead of re-litigated from scratch every
session. `verify` fails on any `[A#]` that does not resolve to a row below, exactly like
the Source Ledger fails on a dangling `[S#]`. Renew a row (bump `Renewed`) when you
re-confirm it still holds instead of adding a duplicate row. Retire a row (`Status:
retired` or `invalidated`) when it stops mattering or gets settled by real evidence;
the settlement then belongs in the Decision Log.

| ID | Assumption | Validation path | Logged | Renewed | Status |
|---|---|---|---|---|---|
| A1 | What the platform replaces: the early marketing org a startup would otherwise assemble (first content hire, demand generation generalist, operations contractor) | Ask the founder | 2026-08-11 | | open |
| A2 | The durable moat is an improvement data loop across the platform's users; it does not exist yet | Revisit once the platform has users | 2026-08-11 | | open |
| A3 | H1, primary ICP: the CEO or co-founder who owns growth at a seed or Series A B2B startup with no marketing hire; the blocker is the technical co-founder who would rather build the agent stack in-house | Five problem interviews once the founder confirms the target list (Open Question 5) | 2026-08-11 | | open |
| A4 | H2, secondary ICP: a solo CMO or first marketing hire at a Series A or B company, expected to produce the output of a larger team | Same interviews as A3 | 2026-08-11 | | open |
| A5 | H3, channel-shaped ICP: fractional CMOs and boutique agencies running marketing for several clients, operating the platform per client; also a potential competitor if they sell their own codified playbook | Same interviews as A3 | 2026-08-11 | | retired |
| A6 | All buyer language and query patterns in §4 are reasoned from harvested competitor behavior, not observed buyers (the voices run found this market's buyers absent from HN and Reddit) | Five interviews per §3 hypothesis | 2026-08-11 | | open |
| A7 | Fractional CMOs and boutique agencies are the natural GTM channel candidates and double as competitors | Untested with the founder | 2026-08-11 | | open |
| A8 | Listing on the incumbent marketplaces (HubSpot, Salesforce) is a coopetition decision, not a free distribution win | Untested; belongs to the strategy skill | 2026-08-11 | | open |
| A9 | The Tier 2 competitor seed list (11x, Artisan, Jasper, Copy.ai, Typeface, Writer, Tofu) is agent-proposed and unratified | Founder ratifies; each discovery pass flags names the list missed (Open Question 4) | 2026-08-11 | | open |
| A10 | A pre-launch site can rank for "X alternatives" queries long before it ranks for the category head term | Early search-console data once the site ships | 2026-08-11 | | open |
| A11 | Counter-positioning to bundled incumbent agents: bundled agents serve the vendor's data gravity, while an independent platform serves the buyer's whole stack | Untested counter; validate in early sales calls | 2026-08-11 | | open |
| A12 | Enterprises with procurement gates (security review, SOC 2, contract redlines) are anti-ICP for a pre-launch vendor; the honest answer is "not yet" | Founder confirms appetite | 2026-08-11 | | open |
| A13 | Founded year is 2026 (Open Question 3) | Confirm with the founder | 2026-08-11 | | open |
| A14 | Other companies trade as Tabula Rasa, including a healthcare analytics firm and smaller agencies, so tabula-rasa.net must win a crowded name (Open Question 7) | Discovery pass plus a trademark search | 2026-08-11 | | open |
| A15 | Gartner lists a review category named "AI Agents for Marketing" and G2 one named "AI Marketing Agents" (in Quarantine: both sites block fetchers) | Confirm via a browser session or trade press | 2026-08-11 | | open |
