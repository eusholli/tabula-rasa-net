---
company: Tabula Rasa
slug: tabula-rasa
website: https://tabula-rasa.net
hq: TBD (open question)
founded: 2026
category: AI marketing operations platform
retrieved: 2026-08-10
last_reviewed: 2026-11-30
version: 2
policy_version: 3
---

# Tabula Rasa

> The company document: the story every channel tells, who we sell to and refuse, and what we
> are testing now. It states the agreed decisions and nothing else. The reasoning behind a
> decision is in the commit that made it and in the decision log. Competitors and the market
> around them are in `research/tabula-rasa/intel/`.

> **Evidence key.** `[S#]` = sourced (URL in the Source Ledger). `[A#]` = a tracked
> assumption with a row in the Assumption Ledger. `[Inferred]` = reasoned from sourced facts,
> reasoning stated. `[Assumption]` = unvalidated, with a stated way to validate it cheaply.
> Tag every claim: the tooling treats an untagged claim as an assumption, and `verify` fails
> on an untagged statistic.

## 1. Positioning

**The disease.** AI has collapsed the cost of building software. A quarter of one Y Combinator
batch shipped on codebases that are 95% AI-generated [S14], recent batches reach meaningful
revenue with fewer than ten people [S14][S15], and YC's president tells founders to count tokens,
not headcount [S15]. Work that took months of hand-coding now takes a fraction of that with
agents [S13]. When building stops being the hard part, every category fills with credible
alternatives fast, and the buyer's question changes from "which of these can do the job" to
"which one do I remember". Finding and holding a distinct position has to run at the speed the
product now ships, and a marketing org that moves at hiring speed cannot keep up [Inferred]
(reasoning from S13 to S15).

**The category.** We compete inside the settling "AI marketing agents" category on the axis none
of the harvested competitors holds: market discovery run as a standing, machine-speed process
instead of a periodic human one [Inferred] (the 2026-08-10 harvest of eight competitors, one
pass, confidence Medium). We coin our own language for it, the Marketing Department of One and
the M-FDE, and escalate to full category creation only when adoption evidence arrives (the
triggers are in the decision log).

**What it is.** One accountable human making the judgment calls, a team of eight marketing
agents running the work across seven areas (company, intelligence, brand, web, campaigns,
content and performance, with an operations agent checking every change), and, for design
partners, a Tabula Rasa advisor on positioning, category and messaging [Inferred] (the engine in
this repository: `.cline/agents/`, `control-panel/team/`). You talk to the team in your own
Slack. Every agent reads one company document. Nothing is saved, spent, sent or published until
you approve it, through an approval card in Slack, and a panel shows what ran, what it cost and
what waits on you [Inferred] (the same source: `QUICKSTART.md`, `control-panel/`).

**What it is not.** Not a set of tools for a team you already have: Jasper, Typeface and Writer
all assume the team exists [S4][S5]. Not a single-task bot with a name: Ava and Alice run
outbound only [S6][S7]. Not an agency or a classic fractional CMO, whose playbook lives in a
person and leaves with the person. Not a do-it-yourself agent stack that ages the day its builder
gets busy.

**The rules of the category.** A product counts as this category when it runs the whole marketing
function rather than a slice; one named human keeps positioning, category and earned media; best
practice is codified in a maintained skill framework whose improvements ship to every deployment;
it is priced against the org it replaces, never per seat; and it runs market discovery
continuously, not on a hiring cycle or a quarterly plan.

**The position.** For founders of new B2B companies whose product now ships faster than any
marketing org can be hired and onboarded to keep pace with it, Tabula Rasa is the Marketing
Department of One: a workforce of marketing agents, forward-deployed inside your company, with
senior human guidance on the judgment work AI does not replace. Unlike a first marketing hire or a
fractional CMO, the playbook stays in the platform and runs market discovery continuously, not on
a hiring cycle. Unlike AI marketing tools, it does not assume you already have a team.

**The POV a competitor can disagree with.** The AI labs embed human engineers to make their
models work inside companies [S12]; we forward-deploy the marketers, and the marketers are
software. Jasper would argue that teams augmented beat teams replaced. HubSpot cannot say the hub
is optional.

## 2. Messaging

### The roof
Own your market. At machine speed.

Elevator pitch: Tabula Rasa is the Marketing Department of One: a forward-deployed workforce of AI
marketing agents under senior human judgment, running market discovery at the speed your product
ships. One accountable human. A team of eight marketing agents that works in your Slack and asks
before it acts. One shared memory. Every role moves at the same speed you do.

The Marketing Department of One does not lead the home page. It is the definitional anchor for
the M-FDE, carried by the Manifesto and the coinage target in §7, until the repeat-back test in §9
retires or promotes it.

### Pillars

**1. The whole department, not another tool.** Eight agents over one engine and one memory cover
research and intelligence, the company story, brand, the website and AI-search measurement,
campaigns across channels, content, and performance reporting, and the buyer does not assemble,
integrate or manage a stack. Proof: the team and its skills run this company's marketing today,
and the repository is public [Inferred] (this repository). Proof gap: it has never run inside a
customer's company, and no design-partner output exists yet. Concede: on any single task a
specialist wins today. Jasper sells self-serve content at $59 to $69 a month [S3], and 11x brings
a 400M+ contact database to outbound [S11]. We win the org chart, not the task.

**2. Your judgment, our workforce.** Positioning, category and earned media stay with you. The
agents do the work, and nothing is saved, spent, sent or published until you approve it in
Slack. Design partners also get a Tabula Rasa advisor on the judgment work itself. Proof: the
approval gate is architectural, since the team's runtime holds every write, spend, send and
publish until an approval card is answered, and every decision lands in a log with what would
reverse it [Inferred] (`control-panel/team/`, the decision log). Proof gap: the advisory is
founder-delivered, with no second advisor and no published method. Concede: a buyer who wants
zero involvement should hire an agency. We refuse them.

**3. The playbook compounds, and it is auditable.** Best practice is codified as skills, every
improvement ships to every deployment, and every claim the team makes is tagged to a source; the
quality gate fails a document on anything less. When the first marketing hire arrives, they
inherit a running department with a full decision record, not a blank slate. Proof: the gate
passes on this company's own document, and the template-to-instance flow is the shipping
mechanism [Inferred] (this repository). Proof gap: the cross-customer improvement loop is a
design, not a dataset, with one company's evidence [A2]. Concede: agencies carry scar tissue
from dozens of clients. Our loop has to earn that.

### Terms we own

| Term | What it means | Never say instead |
| --- | --- | --- |
| the Marketing Department of One | one accountable human plus the agent team, doing the work of a marketing department | marketing team of one, one-person marketing team |
| M-FDE (Marketing Forward Deployed Engineer) | an agent deployed inside the customer's company to run marketing work, as FDEs deploy inside customers to make software work | AI marketer, marketing bot, AI SDR |
| the agent team | the eight agents over seven areas that run the work, in Slack, under approval | 12 named roles, 12 roles, twelve named roles, AI tool suite |
| approval card | the Slack card an agent raises before it saves, spends, sends or publishes; nothing lands without it | autopilot, set and forget, autonomous marketing |
| design partnership | the offer: the agent team plus a Tabula Rasa advisor, priced as an engagement against the org it replaces | subscription, seat licence, per-seat plan |
| market discovery | the standing work of finding and holding a distinct position, run continuously | brand awareness campaign, marketing automation |

### Copy rules
- Never "autonomous marketing", "set and forget" or "autopilot": nothing lands without approval.
- Never "replaces your marketing team": we serve the company that does not have one. Hiring
  language stays about timing, before you would otherwise hire.
- Never per-seat pricing language, and never "AI does your positioning": advisory, not
  outsourcing.
- Never the word "tool" for ourselves, except in "not another tool".
- Never a claim without a source; the quality gate makes this mechanical.
- Schedules are real: the team runs set jobs on a schedule the customer chooses, and every result
  that would change something waits for approval. Never say the team only acts when invoked.

## 3. Pricing, target and stop rule
The offer is a design partnership: the agent team, set up in the customer's own Slack and repo,
plus a Tabula Rasa advisor on positioning, category and messaging, priced as an engagement
against the cost of the org it replaces and never per seat. No price is published; the number is
an open question. The customer brings a Slack workspace and a Claude plan, since runs bill the
customer's plan [Inferred] (`QUICKSTART.md`, Part 1).

Anchors: 11x sells one outbound worker from $3,750 a month billed annually [S7]; Jasper sells
self-serve content from $59 a month billed yearly [S3]. The engagement sits above the tool and
below the org [Inferred] (from those two anchors). The core claim, one human plus agents
outproducing a small team [S1], is unproven and carried as a proof gap.

Motion: founder-led sales, one ask on every page (apply for the design partnership, meaning a
founder conversation, not a trial form) [Inferred] (buyer and user are one person, so no
committee exists to route around). The engagement is the learning bridge to a standalone
product; the stop rule is test 4 in §9.

Bullseye, inner ring: the founder's network, building in public (the public repository and the
panel), and comparison pages. Outer ring: earned media, which the thesis keeps for the human
[S1], and communities once we find where buyers gather.

## 4. What it replaces
- **The founder doing marketing at night, or not at all.** The real default. Better at nothing
  except cost.
- **The first marketing hire and the early org around it** (content, demand generation,
  operations) [A1]. Better: a person builds relationships and earned media we leave to the human.
- **A fractional CMO or boutique agency.** Our closest rival, since our engagement borrows its
  shape. Better: scar tissue from many clients. The difference: they sell a person's time and the
  playbook leaves with the person; we sell the advisor plus the team that keeps the playbook.
- **Point tools assembled by hand:** Jasper for content [S3], HubSpot's free CRM wedge [S10], 11x
  or Artisan for outbound [S6][S7]. Better: each wins its own task, and Jasper wins self-serve
  price.
- **The incumbent's bundled agents** (HubSpot Breeze, Salesforce Agentforce) [S9]. Better:
  distribution and data already in place. Our counter, untested: bundled agents serve the
  vendor's data gravity [A11].
- **A do-it-yourself agent stack** built by the technical co-founder. Better: total control. What
  it lacks is a maintained framework, a quality gate and improvements that arrive while the
  builder is busy.

The landscape, the tiers and each competitor's strengths are in
`research/tabula-rasa/intel/competitors.md`.

## 5. ICP segments and triggers

| | Initial segment | Second segment |
| --- | --- | --- |
| Who | The founder or CEO of a new B2B company (seed or Series A) with no marketing department, who owns growth and needs presence, positioning and awareness now [A3] | The solo CMO or first marketing hire at a Series A or B company, expected to produce the output of a larger team [A4]; deferred until after launch |
| Where we find them | The founder's network, building in public, comparison searches and AI answers for marketing with no team [Assumption] (validate with the first ten applications' source) | LinkedIn practitioner posts and trade press, where the voices run says this market talks [Inferred] (HN and Reddit returned too little, 2026-08-10) |
| Triggers | The product now ships faster than a marketing org can be hired and onboarded to keep pace; a launch, a raise or a competitor claiming the position first [A3] | A board asking for pipeline with no team budget; the first hire drowning in tool sprawl [A4] |

The ambition register: address the buyer as fast and intending to own the market, never as
lacking understanding.

## 6. Anti-ICP and the inbound script
Refuse politely:
- Existing marketing teams shopping for tools. That is Jasper's buyer, not ours.
- Buyers who want human execution as a hiring stopgap; that contradicts the premise [S1].
- Enterprises with procurement gates (security review, SOC 2, contract redlines) that a
  pre-launch vendor cannot pass [A12].
- Anyone who wants positioning done for them with no owner on their side, or zero involvement.
  The approval cards need an owner, and so does the advisory.

The inbound script: "Thanks for writing. We work with founders who own their positioning and want
a team that asks before it acts. What you describe sounds like [a tool for your team / an agency
/ an enterprise vendor], and here is who does that well: [the named alternative]. If that
changes, we would like to hear from you."

## 7. Buyers

**The founder-CEO, economic buyer.** Owns growth, the burn and the board. Fears: output that does
not sound like the company, an agent acting without permission, and what it costs against one
hire [A6]. Asks: what does a month look like, what do I approve, and what does it cost against a
marketer. The render: a marketing department for the price of an engagement, live in weeks; you
keep every judgment call and approve everything that lands.

**The technical co-founder, the do-it-yourself sceptic.** Owns the stack and would rather build
the agent team in-house [A3]. Fears: a black box and lock-in. Asks: can I inspect it, and where
does it run. The render: yes, you could build this; the engine is git-native and inspectable,
runs in your repo and your Slack, and the public repository shows it working. What you cannot
rebuild cheaply is the maintained framework, the gate, and improvements that ship while you do
your real job.

**The justifying champion, the founder alone before the co-founder or board.** Needs one page:
what marketing costs as hires, as an agency and as Tabula Rasa; what ran this month, what it
produced, what it cost. The panel reads the same artifacts the team writes, so the board numbers
are the system's numbers [Inferred] (`control-panel/`).

### The queries we must win
Buyer language here is [A6]: reasoned from competitor behaviour, not observed buyers.
- Marketing Department of One
- Marketing Forward Deployed Engineer
- M-FDE
- how to do marketing with no marketing team
- AI marketing platform for lean teams
- best AI marketing agents for startups
- AI marketing agents with human approval
- fractional CMO alternative
- AI marketing tools vs a marketing department
- Tabula Rasa AI marketing (the name is crowded, so the brand query is a target too [A14])

## 8. Proven and unproven attributes

| Attribute | True? | Durable? | Verdict |
| --- | --- | --- | --- |
| Whole-function agent team: eight agents over seven areas, one engine | True at prototype level; it runs this company's marketing [Inferred] (this repository) | A funded competitor could claim the scope; none of the harvested eight does [Inferred] (2026-08-10 harvest) | The position, proof gap stated |
| Approval before anything lands | True and inspectable: the runtime holds every save, spend, send and publish for a card [Inferred] (`control-panel/team/`) | Copyable, but it costs a competitor the "autopilot" pitch | Part of the position |
| Human advisor paired with the team | True now, founder-delivered | Agencies copy advisory, platforms copy services; the pair plus codification is the hard part | Part of the position |
| Codified improvement loop | True as mechanism: engine improvements merge into every deployment | The cross-customer data loop does not exist yet [A2] | Claim with stated proof gap |
| One memory and a hard quality gate | True: every agent reads `company.md`, and the gate fails an untagged statistic, a dangling citation or a dead link [Inferred] (this repository) | Copyable in principle, culturally hard: it means refusing publishable but unsourced copy | Part of the position |
| The language itself | Unclaimed when last searched [Inferred] (exact-phrase searches, 2026-08-10, no marketing results) | Only until someone coins it first | The reason to publish |

**The reference base.** None. Pre-launch: no customers, logos or case studies exist [S1]. This
stays empty until a real customer exists, and design partners or friends do not pad it.

**Friction points.**
1. "AI output is generic and will damage my brand." Counter: you keep positioning and approve
   everything that lands; the brand contract and the gate hold the voice. Writer and Typeface
   lead with brand control, so the fear is real [S4][S5].
2. "I can build this myself." Counter: the asset is the maintained framework and its improvement
   loop, not any one agent [Inferred] (from S1's codification claim).
3. "My platform vendor bundles agents already." Counter: bundled agents serve the vendor's data
   gravity [A11].
4. "Why not hire a marketer?" The honest answer stays incomplete until pricing exists: one human
   plus agents outproducing a small team is the claim [S1] and the proof gap.
5. "No customers, why trust you?" Fair. Counter: the company runs its own marketing on the team,
   in public. First artifacts beat first promises.

## 9. What we are testing now

| Test | Owner | Kill criterion |
| --- | --- | --- |
| Repeat-back: in every conversation the Manifesto generates, does the buyer repeat "Marketing Department of One" or "M-FDE" unprompted | Founder | Five conversations with nobody repeating either phrase: drop the coinage from the Manifesto and the query list |
| Five customer calls: read the position to five ICP-fit founders and ask what they would have done instead | Founder | Three of five declining a second meeting: re-open the ICP or the position before any content spend |
| Transcript: does the seller stay in the house language on engagement calls | Founder | Two consecutive calls that abandon it: rewrite the house from the transcripts |
| Engagement economics: advisory hours per design partner | Founder | Hours not falling by the third partner: we are a consultancy with good tooling, and the platform thesis and pricing re-open |
| FDE trend and AI-build abundance watch, quarterly [S12][S14] | Company agent | Two consecutive quarters of decline: drop M-FDE, and the "machine speed" frame re-opens |
| Design-partner pull from the Manifesto | Founder | Fewer than three ICP conversations within six weeks of the rebuilt site going live: re-open the lead language |

## Appendices (split out of this file)
Five append-only sections sit beside this document: the Source Ledger, the Assumption Ledger,
the Decision Log, the Quarantine and the Review History. They are tracked in git and remain the
record that `verify` resolves every `[S#]` and `[A#]` against. Open questions are in
`research/tabula-rasa/company/open-questions.md`.

| Section | File |
|---|---|
| Source Ledger | `research/tabula-rasa/company/source-ledger.md` |
| Assumption Ledger | `research/tabula-rasa/company/assumption-ledger.md` |
| Decision Log | `research/tabula-rasa/company/decision-log.md` |
| Quarantine | `research/tabula-rasa/company/quarantine.md` |
| Review History | `research/tabula-rasa/company/review-history.md` |

Print one instead of opening it:
`uv run .cline/shared/scripts/gtm.py spec --sections "Source Ledger"`. Add a row by
editing that file. A row that comes back into this document fails `gtm.py verify`.
