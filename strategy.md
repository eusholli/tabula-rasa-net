---
company: Tabula Rasa
slug: tabula-rasa
status: committed
version: 2
derived_from: company_specification.md @ 2026-08-10
last_reviewed: 2026-08-11
---

# Tabula Rasa: Market Strategy

> Decision document, debated and committed via the `strategy` skill. Evidence lives in
> `company_specification.md`; citations here resolve against its Source Ledger. Every decision
> records its rationale and its falsifier ("what would change our mind"). The verbatim interview
> record: `research/tabula-rasa/strategy/interviews/2026-08-10.md` (bootstrap),
> `research/tabula-rasa/strategy/interviews/2026-08-11.md` (D2 revision, roof hero) and
> `research/tabula-rasa/strategy/interviews/2026-08-11-market-discovery.md` (D1 re-score, D2
> second revision, D10–D11: market-discovery-speed reframe).

## 1. Market Category

### The decision: create or win

**Win now on an unclaimed axis, build the creation assets, escalate on evidence.** We compete
inside the settling "AI marketing agents" category (the Gartner and G2 category names sit in the
spec's Quarantine, unconfirmed) on the axis none of the eight harvested competitors occupies:
market discovery, the work of finding and holding a distinct position, run as a continuous,
machine-speed process instead of a periodic human one [Inferred] (spec §6, confidence Medium, one
pass). We coin our language now because it is unclaimed: exact-phrase searches for "Marketing
Forward Deployed Engineer" and "M-FDE" returned no marketing results, one engine, two query
shapes, confidence Medium-High [Inferred] (this session's search pass, archive Entry 2). We
escalate to full category creation only when adoption evidence arrives (see the Decision Log for
triggers).

The three-part creation test, re-scored 2026-08-11 against new evidence: **genuinely new
problem, now passing.** AI has collapsed the cost of building software: a quarter of Y
Combinator's startups now ship on codebases that are 95% AI-generated [S14], recent batches reach
meaningful revenue with fewer than ten people [S14][S15], and YC's own president tells founders
to stop counting headcount and start counting tokens [S15]; work that took months of hand-coding
now compresses to a fraction of that with agents [S13]. Before this shift, positioning did not
need to move at product speed, because the product itself did not; the mismatch between a
fast-shipping product and a human-paced marketing org is new, not a repackaging of old capacity
pain [Inferred] (reasoning from S13–S15). **Runway** stays unknown (pre-launch, funding
unstated). **Market power** still fails: zero customers, no market share, and vendor listicles
narrating the category without us [S9]. One of three now passes, one is neutral, one fails:
stronger than the prior read (zero of three), not yet a green light. Full creation today is still
the expensive way to lose: we would spend the education budget while Jasper and HubSpot harvest
demand in a category we have not yet proven we can win.

Rationale: the axis is open, the language is free, and the market-formation trend itself does
part of our education for us, since buyers are already hearing that the old build-a-team model no
longer holds [S13][S14][S15]. Falsifiers: (b) the five-customer-calls test kills the axis if the
room rejects it; (c) a competitor coins the marketing-FDE language first, or the analyst category
name hardens into the budget line, flipping the verdict fully to win-within; (d) the market-power
leg turns once the first design partners exist, which is the trigger to revisit full creation.

### Category POV

Every marketing AI vendor sells tools for a team, and their pricing depends on the team existing:
seats, hubs, licenses. They can promise more output from that team; none can promise to notice a
competitive shift and change what the company says about itself before the product moves again,
because that decision still runs through a human, on a human's schedule [Inferred] (spec §7
dossiers: all eight harvested competitors sell task-level tools or point workers, none sells
standing market-discovery capacity).

AI has collapsed the cost of building software. A quarter of Y Combinator's startups now ship on
codebases that are 95% AI-generated [S14]; recent batches reach meaningful revenue with fewer
than ten people [S14][S15]; YC's own president tells founders to stop counting headcount and
start counting tokens [S15]; work that took months of hand-coding now compresses to a fraction of
that with agents [S13]. When building the product stops being the hard part, every category fills
with credible alternatives fast, and the buyer's problem stops being "which of these can do the
job" and becomes "which one do I actually remember." Market discovery, the ongoing work of
finding and claiming a distinct position in the buyer's mind, has to run at the same speed the
product now ships [Inferred] (reasoning from S13–S15). It cannot run on a human team's hiring and
quarterly-planning clock while the product ships weekly.

The next marketing org is not a team with better tools. It is one accountable human running a
deployed workforce of agents that treats market discovery as a standing process, not a periodic
one. We call them M-FDEs.

The inversion that carries the POV: Palantir embedded human engineers to make software work
inside companies; OpenAI and Anthropic now embed humans to make AI work inside companies [S12].
Tabula Rasa embeds software to make marketing work, at the speed the market now moves. The AI
labs hire humans to forward-deploy their models; we forward-deploy the marketers, and the
marketers are software.

A competitor can publicly disagree: Jasper would argue that teams augmented beat teams replaced.
HubSpot cannot say the hub is optional. That is a POV.

### Blueprint: is / isn't / rules / economics

What it is: one accountable human making the judgment calls, a workforce of M-FDE agents running
execution across the whole function, and, in the design-partner phase, a Tabula Rasa human
advising on positioning, category and messaging.

What it is not: not a tool suite for an existing team (Jasper, Typeface and Writer all assume the
team exists [S3][S4][S5]); not a single-task bot with a name (Ava and Alice run outbound only
[S6][S7]); not an agency or a classic fractional CMO, whose playbook lives in a person and leaves
with the person; not a DIY stack that ages the day its builder gets busy.

The rules: what must be true for a product to count as this category.

1. Runs the whole marketing function, not a task slice.
2. One named human keeps the judgment work: positioning, category, earned media.
3. Best practice codified in a maintained skill framework; improvements ship to every deployment.
4. Priced against the cost of the org it replaces, never per seat.
5. Runs market discovery continuously: competitive and earned-media scanning, message testing and
   AI-citation measurement never stop for a hiring cycle or a quarterly plan.

The economics: the category replaces the early marketing org (first content hire, demand
generation generalist, operations contractor [Assumption], spec §1) and the fractional-CMO
retainer. Market anchors: 11x sells one outbound worker at $3,750 per month billed annually [S7];
Jasper sells a tool at $59–69 per month [S3]. Our engagement sits above the tool and below the
org. No price number is committed; that stays spec Open Question 6 for the product phase. The
core maths claim, one human plus agents outproducing the small team [S1], is unproven and carried
as a proof gap, not a bluff.

### Lightning strikes (or explicit rejection, with reasons)

One strike, affordable now: the Manifesto, "The Marketing Department of One," published at
tabula-rasa.net's launch and timed to the live FDE news cycle [S12]. Its proof artifact is
inspectable: this company runs its own marketing on the platform, and the artifacts show it.
Owner: the founder; the cost is writing time. Kill criterion: fewer than three design-partner
conversations from the ICP within six weeks of publication means the language failed, and we
re-litigate D2. A paid launch or conference play is rejected: no budget line exists for it, and
the coinage costs nothing to publish.

## 2. Positioning

### Competitive alternatives (incl. status quo & DIY)

What the ICP does without us:

- The founder does marketing at night, badly, or not at all. The real default.
- Hires the first marketer and assembles the early org (spec Tier 5).
- Hires a fractional CMO or boutique agency. Our closest rival: our engagement borrows its shape,
  so the difference must be said plainly. They sell a person's time, and the playbook leaves with
  the person; we sell the person plus the platform that keeps it.
- Assembles point tools: Jasper for content [S3], HubSpot's free CRM wedge [S10], 11x or Artisan
  for outbound [S6][S7].
- The technical co-founder builds a DIY agent stack (spec Tier 4; this repo's own template is one
  such stack).

### Unique attributes: true?/durable? verdicts

| Attribute | True? (artifact) | Durable? | Verdict |
|---|---|---|---|
| Whole-function workforce: twelve named roles over one engine | True at prototype level; the roster runs this company's GTM today [Inferred] (spec §2: this repo is the working prototype of the [S1] thesis) | A funded competitor could claim the scope; none does [Inferred] (spec §6, Medium) | The position; proof gap stated |
| Human FDE advisory paired with the platform | True now, founder-delivered | Agencies copy advisory, platforms copy services; the pair plus codification is the hard part | Part of the position |
| Codified improvement loop | True as mechanism: engine improvements merge into every deployment | The cross-customer data loop does not exist yet [Assumption] (spec §2) | Claim with stated proof gap |
| One memory and a hard quality gate | True and inspectable: every role reads the same specification and vault, and the build fails on an untagged statistic, a dangling citation or a dead link [Inferred] (the engine, this repo) | Copyable in principle, culturally hard: it means refusing publishable-but-unsourced copy | Part of the position |
| The language itself | Unclaimed today (archive Entry 2) | Only until someone coins it first | The point of publishing now |

### Value

- Whole-function workforce: no stack to assemble or manage, so presence and positioning execution
  start in weeks, so awareness compounds at flat burn while the company moves at its own cadence
  [Assumption] (validate in the five-customer-calls test).
- Advisory plus agents: senior calls made with senior help but owned by the founder, so no agency
  dependency and no knowledge walking out when the engagement ends [Assumption] (same test).
- Both chains reach the buyer's P&L by the third "so what?": deferred hires and pipeline timing.

### Who cares a lot

One ICP at launch: the founder of a new B2B company, scaling faster than a marketing org can be
hired, who needs presence, positioning and awareness now. Addressed in the ambition register:
fast, intending to own the market, never as lacking understanding. The solo CMO (spec H2) is
deferred post-launch; the fractional-CMO channel (spec H3) is now primarily a rival shape.

Anti-ICP, refuse politely: existing marketing teams shopping for tools (Jasper's buyer, not
ours); buyers wanting human execution as a hiring stopgap; enterprises with procurement gates we
cannot pass yet; anyone wanting positioning done for them with no owner on their side. Advisory
requires an owner.

### Market frame: choice, rivals, cost

Frame C, the adjacent-trend enabler: we ride the FDE trend, which is real and funded (OpenAI has
run a forward-deployed team since 2024, and Anthropic, OpenAI and Cohere are all investing in the
model [S12]), while competing inside the settling "AI marketing agents" category on the
whole-function axis. Rivals this frame selects [Inferred] (spec §6 and §7): Jasper, 11x and
Artisan in comparison queries, and fractional CMOs in engagement conversations. The cost: we
inherit comparison criteria we do not lead, self-serve price [S3] and contact databases [S11],
and we concede them explicitly on every comparison page.

### Positioning statement

For founders of new B2B companies whose product now ships faster than any marketing org can be
hired and onboarded to keep pace with it, Tabula Rasa is the Marketing Department of One: a
workforce of marketing agents, forward-deployed inside your company, with senior human guidance
on the judgment work AI does not replace. Unlike a first marketing hire or a fractional CMO, the
playbook stays in the platform and runs market discovery continuously, not on a hiring cycle.
Unlike AI marketing tools, it does not assume you already have a team.

### One-liner

Tabula Rasa is the Marketing Department of One: a forward-deployed workforce of AI marketing
agents under senior human judgment, running market discovery at the speed your product ships.

## 3. Message House

### Roof

Own your market. At machine speed. The home page leads with this claim: your product ships fast
now, so your position has to move at the same speed, and a hiring-paced marketing org cannot keep
up [Inferred] (this session's POV rewrite, D1 re-scored and D2 revised 2026-08-11). "The
Marketing Department of One" no longer leads; it stays live as the definitional anchor for the
M-FDE mechanism, carried by the Manifesto page and the GEO coinage target (§4), because the
repeat-back test that would retire it has not run [Assumption].

One accountable human. A forward-deployed workforce of twelve named marketing roles. One shared
memory. Every role moves at the same speed you do. The roles, published by function: the
strategist, the positioning lead, the market analyst, the writer, the AI-search analyst, the
brand designer, the web engineer, the researcher, the chief of staff, the platform engineer, the content reviewer, the website reviewer
[Inferred] (the platform's skill roster, this repo).

### Pillars: proof artifact + proof gap each

**Pillar 1: The whole department, not another tool.** Twelve specialized roles over one engine and
one memory: research, strategy, content, brand, web, AI-search measurement. The buyer does not
assemble, integrate or manage a stack of point tools. Proof artifact: the roster exists and runs
this company's GTM today (this repo). Proof gap: it has never run inside a customer's company; no
design-partner output portfolio exists. Concede: on any single task a specialist wins today;
Jasper sells self-serve content at $59–69 per month [S3], and 11x brings a 400M+ contact database
to outbound [S11]. We do not win task-for-task. We win the org chart.

**Pillar 2: Your judgment, our workforce.** Positioning, category and earned media stay with the
buyer; execution goes to the agents; nothing runs unattended, ever. Design partners also get a
human forward-deployed engagement advising on the judgment work itself. Proof artifact: manual
invocation is architectural, and the interview archive records the human's decisions verbatim
with their falsifiers. Proof gap: the advisory is founder-delivered; no second advisor and no
published engagement method exists. Concede: a buyer who wants zero involvement should hire an
agency. We refuse them.

**Pillar 3: The playbook compounds, and it is auditable.** Best practice is codified as skills;
every improvement ships to every deployment; every claim the workforce makes is tagged to a
source, and the build fails on anything less. When the first marketing hire arrives, they inherit
a running department with a full decision record, not a blank slate. Proof artifact: the quality
gate has passed on this company's own strategy output, and the upstream/instance flow is the
shipping mechanism (this repo). Proof gap: the cross-customer improvement loop is a design, not a
dataset; it has one company's evidence. Concede: agencies carry scar tissue from dozens of
clients. Our loop has to earn that.

### Per-persona renders

**Economic buyer (the founder-CEO):** a marketing department for the price of an engagement, live
in weeks: presence, positioning and awareness while burn stays flat. You keep every judgment
call. Priced against the org it replaces, never per seat.

**Technical buyer (the technical co-founder, the DIY skeptic):** yes, you could build this; the
engine is git-native and inspectable, no black box. What you cannot rebuild cheaply is the
maintained framework: the roles, the quality gate, and improvements that ship to every deployment
while you are busy doing your actual job. Concede: a strong engineer can assemble a working
stack. That is precisely the person this saves.

**The justifying champion (the founder, alone before the co-founder or board):** one page: what
marketing costs as hires, what it costs as an agency, what it costs as Tabula Rasa; what ran this
month, what it produced, what it cost. The platform ships its own board report: the status
dashboard reads the same artifacts the workforce writes, so the numbers in the board pack are the
numbers in the system.

### What we stopped saying

No legacy copy exists; the site is unbuilt, so this list is preventive, and the spec carries no
stop-saying entries yet. Never "autonomous marketing" or "set and forget" (nothing runs
unattended). Never "replaces your marketing team" (we serve the company that does not have one).
Hiring-timing language, when it appears in supporting copy, stays about timing, not substitution:
it means before you would otherwise hire, never instead of a team that already exists. Never
per-seat pricing language. Never "AI does your positioning" (advisory, not outsourcing).
Never a claim without a source (the quality gate makes this mechanical). Never the word "tool"
for ourselves.

## 4. Website Direction

### Information architecture

Six pages, in launch order:

1. **The Manifesto** ("The Marketing Department of One"): the POV and the M-FDE definition. The
   lightning-strike asset and the definitional page answer engines cite for the coinage; carries
   the phrase the home page no longer leads with.
2. **Home**: the roof ("Own your market. At machine speed."), a link into the Manifesto for
   the department-of-one claim, the named roster, the division of labor, one call to action.
3. **The Workforce**: the twelve roles with names, what each does, and how the shared memory and the
   quality gate work. The page that makes "department" credible instead of decorative.
4. **The Engagement**: the design-partner motion: human forward-deployed advisory plus the
   deployed workforce, priced as an engagement, what the founder keeps. The model is described,
   not tabulated; no price numbers (spec Open Question 6).
5. **Running in Public**: we operate our own marketing on this platform, and the artifacts are
   inspectable: the specification, the decision archives, the quality gate, the status dashboard.
   Our proof substitute until design partners exist.
6. **Alternatives**, first page: "AI marketing tools vs the department," conceding where tools
   win. "Fractional CMO alternative" follows post-launch.

Deliberately absent: a customers page (none exist; the spec forbids padding), a pricing table, a
blog shell with nothing in it (content-radar and content-writer fill that after launch).

### Priority pages ↔ buyer query map

The spec's §4 queries are all [Assumption]-grade (buyers unobserved on HN and Reddit); this map
is a hypothesis set that the five-customer-calls test checks:

| Buyer query | Asset | Exists? |
|---|---|---|
| "how do I do marketing with no marketing team" [Assumption] | The Manifesto | No; build first |
| "marketing forward deployed engineer" / "M-FDE" | The Manifesto (definitional) | No; zero competition today |
| "marketing department of one" | The Manifesto (Home links into it) | No |
| "AI marketing platform for lean teams" / "best AI marketing tools for startups" [Assumption] | Home; the tools-vs-department comparison | No |
| "will the output sound like my brand" / "who fixes it when the agent is wrong" / "what does it cost against one hire" [Assumption] | The Engagement (FAQ block): the quality gate, the division of labor, the engagement model | No |
| "fractional CMO alternative" | Alternatives page two | No; post-launch |

### GEO/SEO targets

The list `geo-audit` measures against: "Marketing Department of One"; "Marketing Forward Deployed
Engineer" / "M-FDE"; "how to do marketing with no marketing team"; "AI marketing platform for
lean teams"; "fractional CMO alternative" (once page two ships). Name collision: other companies
trade as Tabula Rasa, so the home page must make this one unambiguous to answer engines from day
one [Assumption] (spec Open Question 7).

### Conversion paths

One ask, on every page: apply for the design-partner engagement, meaning a founder conversation,
not a trial form. This matches the founder-led motion the spec's §8 describes [Inferred] (buyer
is user; no committee to route around). The technical co-founder path runs through the Workforce
and Running in Public pages (inspectability, the quality gate) and lands on the same ask. The
solo-CMO render (spec H2) is deferred; the house survives them, but launch copy speaks to the
founder.

### Fix-first list

The domain resolves to nothing [Inferred] (spec §1, checked 2026-08-10). That is the list: every
day without the Manifesto online, the M-FDE coinage sits claimable by someone else (falsifier c).

## 5. Validation & Measurement

### Tests: owner, cost, kill criterion each

Sequencing committed: the Manifesto ships first; tests run against live reactions, because losing
the coinage (falsifier c) is the expensive failure and calls can re-litigate everything else.

1. **The repeat-back test** (the coinage test). In every conversation the Manifesto generates,
   the founder records whether the buyer repeats "Marketing Department of One" or "M-FDE"
   unprompted. This tracks the coinage carried by the Manifesto, independent of the home page's
   roof line. Owner: founder. Cost: zero marginal. Kill criterion: five conversations in which
   nobody repeats either phrase means the coinage failed; drop it from the Manifesto and the GEO
   target list, re-litigate D2's revision.
2. **The five-customer-calls test.** Read the positioning statement to five ICP-fit founders;
   watch for the flinch; ask "what would you have done instead?" That answer is the real
   competitive alternative. Owner: founder. Cost: five hours plus recruiting. Kill criterion:
   three of five declining a second meeting means the ICP or the positioning is wrong;
   re-litigate before any content spend.
3. **The transcript test.** Once engagement conversations run: does the seller stay in the house
   language or quietly route around it? Owner: founder. Cost: zero marginal. Kill criterion: two
   consecutive calls with abandoned house language means the house fails contact; rewrite from
   the transcripts.
4. **The engagement-economics check.** The platform's destination is standalone; the human
   engagements are the learning bridge. The founder tracks advisory hours per design partner.
   Owner: founder. Cost: a running tally. Kill criterion: hours not declining by the third
   partner means we are a consultancy with good tooling; the platform thesis and the pricing
   model get re-litigated.
5. **Falsifier (a) watch.** Quarterly: is the FDE term still rising in press and hiring? Owner:
   the strategy skill, one hour per quarter. Kill criterion: two consecutive quarters of decline
   drops M-FDE from the Manifesto and the roster naming; the home roof ("Own your market. At
   machine speed.") is unaffected either way, and Frame C gets re-litigated.
6. **AI-build-abundance watch.** Quarterly: are YC and comparable accelerators still reporting
   rising AI-generated-codebase share and falling headcount-per-revenue [S14][S15][S16]? Owner:
   the strategy skill, one hour per quarter, folded into the falsifier (a) check. Kill criterion:
   two consecutive quarters of the trend reversing (teams growing again relative to output) drops
   the "machine speed" framing from the roof and D1's re-scored problem leg reverts to its prior
   read.

### Measurement loop & cadence

`geo-audit` against §4's five GEO targets, monthly, starting the week the Manifesto ships. The
baseline is zero citations; the first milestone is an answer engine citing tabula-rasa.net for
"marketing forward deployed engineer" within thirty days of publication [Assumption] (a target we
set, not a fact). Results land in the citation report and the control panel reads them; the
monthly run doubles as the drift alarm on our own messaging.

## 6. Decision Log & Open Questions

Decisions D1–D9 below were debated and committed in the 2026-08-10 session (the interview archive
cited in the header); D1, D2 and D6 were revised, and D10–D11 added, in the 2026-08-11 sessions
(`research/tabula-rasa/strategy/interviews/2026-08-11.md` and
`research/tabula-rasa/strategy/interviews/2026-08-11-market-discovery.md`). D12 was added in the 2026-08-15 session (`research/tabula-rasa/strategy/interviews/2026-08-15.md`).

| # | Decision | Rationale | What would change our mind |
|---|---|---|---|
| D1 | Hybrid category verdict, re-scored 2026-08-11: win the "AI marketing agents" category on the market-discovery-speed axis now; coin the language; escalate to creation on evidence. The "genuinely new problem" leg of the creation test now passes (AI-driven build-cost collapse makes the product/positioning clock-speed mismatch a new problem, not repackaged capacity pain [S13][S14][S15][S16]); runway stays unknown; market power still fails (zero customers) | One of three creation-test legs now passes, one neutral, one fails: stronger than the original zero-of-three read, not yet a green light; the axis is open and the language is free | (b) the five calls reject the axis; (c) a competitor coins the language first, or the analyst category name hardens into the budget line; (d) the market-power leg turns once design partners exist, triggering a full-creation review |
| D2 | Lead language, revised 2026-08-11 (second revision): "Own your market. At machine speed." leads as the roof, replacing "Skip the hiring queue."; "The Marketing Department of One" stays demoted to the M-FDE's definitional anchor, carried by the Manifesto and the GEO coinage target; M-FDE remains the named mechanism | The hiring-queue framing surfaced client feedback that hiring only appeared in the roof line and nowhere else in the house; the machine-speed framing (D1's re-scored problem) gives the roof a claim the whole house actually carries, and demotes hiring cadence to one supporting fact rather than the headline | The repeat-back test still fails after five Manifesto conversations (retires the coinage entirely); design-partner calls show buyers respond better to the department framing than to "own your market" (promotes it back to roof); or the five calls flinch at "machine speed" as a claim (reopens the roof) |
| D3 | Design-partner motion: human forward-deployed advisory plus the agent workforce, engagement-priced, as the learning bridge to a standalone platform | The ICP wants help with judgment work itself; the engagement funds and feeds codification | Advisory hours per partner not declining by the third partner |
| D4 | Primary ICP: founder of a new B2B company, no marketing department, needs presence, positioning and awareness; ambition register | Ratifies spec hypothesis H1; the platform's buyer-is-user shape | Three of five calls decline a second meeting |
| D5 | Monitor falsifier (a) first: FDE-term fade | The borrowed trend is the cheapest education we have | Two consecutive quarters of FDE-discourse decline |
| D6 | Trigger, revised 2026-08-11: "founders whose product now ships faster than a marketing org can be hired and onboarded to keep pace with it" | Folds the hiring-speed fact into the larger machine-speed argument (D1, D2) instead of standing alone; still no implied customer ignorance | The five calls flinch at it |
| D7 | Publish the role roster with functional names (the strategist, the writer, the researcher) | Concreteness beats copyability risk for a company whose deficit is proof; functional names keep the department frame, not the pet-bot frame | A competitor ships a named roster first and ranks for it |
| D8 | First comparison page: "AI marketing tools vs the department," then "fractional CMO alternative" | Leads the launch into the category-axis fight | The five calls name the fractional CMO as the real alternative |
| D9 | Ship the Manifesto before running the five-calls test | Losing the coinage is the expensive failure; calls can re-litigate the rest | A competitor coins the language while we polish |
| D10 | Shared-memory tagline, added 2026-08-11: "One shared memory. Every role moves at the same speed you do." replaces "Every role works from the same truth." | Client feedback flagged "truth" as a loaded, contestable word for corporate copy; under the machine-speed reframe the line is actually about continuous, shared-pace learning, not epistemic accuracy, so the rewrite fixes both the word choice and the claim it makes | The five calls read "moves at the same speed you do" as vague rather than concrete (falls back to a plainer claim about the shared memory mechanism itself) |
| D11 | Source Ledger gained S13–S16 (Y Combinator, TechCrunch, Forbes, CNBC on AI-driven build-cost collapse), backing D1's re-score and the POV rewrite | Evidence rule 1: no new facts enter `strategy.md` without a spec ledger citation | N/A (evidence entries, not a strategic bet) |
| D12 | Publish the extended roster: twelve named roles, adding the content reviewer and the website reviewer to the published roster | The two review skills (content-review, website-review) landed in the engine 2026-08-14 and now run this company's GTM; the roster must count the roles that actually run the platform, so the site and the strategy stop diverging | A review role gets folded back into an existing role, or a reviewer role is removed |

Open questions, ranked:

1. The engagement price number (spec Open Question 6), needed before the first design-partner
   conversation quotes one. Cheap fix: the founder states a hypothesis.
2. When the solo-CMO render (spec H2) gets its own page render.
3. When "fractional CMO alternative" ships as the second comparison page.
4. Escalation triggers to full category creation: repeat-back success, first GEO citations, and
   a second company using the language.

Next session should re-litigate: the pillar wording against the first five calls, and the
Engagement page's pricing description once Open Question 6 has a number.
