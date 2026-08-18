---
company: Tabula Rasa
slug: tabula-rasa
website: https://tabula-rasa.net
hq: TBD (Open Question 2)
founded: 2026
category: AI marketing operations platform
retrieved: 2026-08-10
last_reviewed: 2026-08-17
spec_version: 1
policy_version: 2
---

# Tabula Rasa: Strategic Company Specification

> **Evidence key.** `[S#]` = sourced (URL in the Source Ledger). `[A#]` = a tracked
> assumption with a row in the Assumption Ledger, revisited on a cadence. `[Inferred]` =
> reasoned from sourced facts, reasoning stated. `[Assumption]` = unvalidated, with a
> stated way to validate it cheaply; for one-off claims not worth tracking. Tag every
> claim — untagged claims are treated as assumptions by the tooling, and `verify` fails
> on an untagged statistic.

## 1. Company Overview
Tabula Rasa is a pre-launch, AI-native marketing company [S1]. The product is a marketing
operations platform run by AI agent employees, built so that a single CMO can operate a
company's entire marketing function without human marketing hires [S1]. The division of
labor is explicit in the founding narrative: the platform runs marketing execution and
codifies current best practice as a framework of complementary skills, so improvements
compound inside the platform instead of leaving with employees; the CMO keeps the judgment
work, namely positioning, category creation, and earned media [S1]. What it replaces has
not been stated. The plausible answer is the early marketing org a startup would otherwise
assemble (first content hire, demand generation generalist, operations contractor)
[A1] (the founder narrative says what the platform does, not which hire it
displaces).

The website https://tabula-rasa.net was registered but not built as of 2026-08-10; DNS did
not resolve the domain that day [Inferred] (curl could not resolve the host on http or
https that session). As of 2026-08-11 the site is built and live-in-progress: six pages
(Home, The Manifesto, The Workforce, Alternatives, The Engagement, Running in Public) under
`website/`, per `strategy.md` §4's Website Direction [Inferred] (repo state: `website/`
directory and `research/tabula-rasa/website/proof-points.md` both exist and are current).
The company name comes from the philosophical blank slate: start with a blank sheet of
paper and fill in the narrative [S1][S2].

### Leadership
Not yet stated. The founder supplied the §2 narrative directly [S1]; name, background and
any co-founders are Open Question 1. The implied GTM shape is founder-led and product-led,
sold to the person who is the marketing org of one [Inferred] (S1 assigns execution to the
platform, so the buyer is the remaining human).

## 2. Core Purpose & Differentiation
No public website exists yet, so the only verbatim claims on record are the founder's own
narrative [S1]:

> "I have been creating a GTM team of one, run by AI agents. Codifying the latest best
> practice in a framework of complementary skills that then allows improvements to be
> systemically managed as part of the platform rather than being held in the experience of
> people. I strongly believe that future success comes from platforming GTM execution
> underneath the still artisanal/human skill of positioning, category creation, and human
> endorsement (earned media/coverage). The latter is the job of CEO/CMO (growth), the
> first is the job of software first CMO."
>
> Founder, company-spec bootstrap session, 2026-08-10 [S1]

The durable differentiator claim, parsed out of the narrative: best practice written down
as complementary skills inside a platform, with improvement managed systemically, beats
the same quality held as tacit knowledge in marketing employees [S1]. Why it could be
hard to copy: each improvement ships to every user of the platform, so the asset
compounds, while hire-based quality walks out the door with people [Inferred] (reasoning
from S1's "improvements systemically managed as part of the platform"). Why it might not
be: any funded competitor can codify the same public best practices, and the real moat
would be an improvement data loop that does not exist yet [A2] (no product exists
to inspect).

The founder is already running a working prototype of the thesis: this repository hosts a
system of marketing agent skills over one shared engine, built to operate a real company's
GTM [Inferred] (the repo's README and .cline/skills directory describe the same "framework
of complementary skills" as S1, and its memory bank records live use on another company).

## 3. Market & Audience

### ICP Hypotheses (tracked as [A3], [A4] and [A5] until validated)
Proposed by the agent from the §1 narrative, pending founder ratification (Open Question 5).

- H1, primary: the CEO or co-founder who owns growth at a seed or Series A B2B startup
  with no marketing hire. Buyer and champion are the same person. Blocker: the technical
  co-founder who would rather build the agent stack in-house [A3] (untested;
  validate with five problem interviews once the founder confirms the target list).
- H2, secondary: a solo CMO or first marketing hire at a Series A or B company, expected
  to produce the output of a larger team [A4] (same validation as H1).
- H3, channel-shaped: fractional CMOs and boutique agencies running marketing for several
  clients, who could operate the platform per client. Also a potential competitor if they
  sell their own codified playbook [A5] (same validation as H1).

### Reference Base / Customer Evidence
| Customer | Evidence strength | Basis |
|---|---|---|
| None yet | - | Pre-launch; no customers, logos or case studies exist [S1] |

This table stays empty until a real customer exists. Do not pad it with design partners
or friends; downstream skills build strategy on whatever it claims.

## 4. ICP Search Behaviors
Buyer language in this section is [A6] throughout. The `voices` run found this
market's buyers absent from HN and Reddit (§5), so the patterns below are reasoned from
harvested competitor behavior, not observed buyers. Validation: five interviews per §3
hypothesis.

H1 (founder-CEO, no marketing hire):
- Likely AI-search queries: "how do I do marketing with no marketing team", "best AI
  marketing tools for startups", named-vendor comparisons [A6] (unobserved;
  interview validation).
- Comparison behavior is proven at category level: 11x runs a farm of "vs" pages [S11]
  against Artisan, Unify, Outreach, Qualified and HubSpot Breeze, and a vendor listicle
  topped the results for "AI marketing agent platform vendors" in this session's search
  pass [S9] [Inferred] (buyers of agent products start from named-vendor comparisons,
  not category education).
- Anxiety questions that stall a deal: "will the output sound like my brand", "who fixes
  it when the agent is wrong", "what does it cost against one hire" [A6].

H2 (solo CMO, small team):
- Likely queries: "AI marketing platform for lean teams", "enterprise marketing AI
  platform" (Typeface's exact positioning [S4]), "agent you delegate to" (Writer's
  framing [S5]) [A6] (the persona-to-query mapping is ours, not observed).
- Anxieties: brand safety and compliance. Writer and Typeface both lead with brand
  control [S4][S5] [Inferred] (their messaging emphasis reads as a map of buyer fear).

H3 (fractional CMO or boutique agency):
- Likely queries: "white-label AI marketing platform", per-client pricing questions
  [A6] (no evidence either way; cheapest validation is asking two fractional
  CMOs).

## 5. Ecosystem & Communities

### GTM & Channel Partners
None identified yet. Fractional CMOs and boutique agencies (§3 H3) are the natural channel
candidates and double as competitors [A7] (untested with the founder). The
incumbent marketplaces (HubSpot, Salesforce) are the obvious distribution shelves and are
also Tier 1 competitors; any listing decision there is coopetition and belongs to the
strategy skill [A8] (untested).

### Communities & Forums
The `voices` run on 2026-08-10 is the finding: across 7 search terms, HN and Reddit
returned 4 substantive items against a threshold of 6, and the tool's verdict is that this
market's buyers do not discuss purchases on those channels [Inferred] (gtm.py voices
output, this session). Treat every buyer-language claim in this document as covered by [A6]
until interviews. Where the signal likely lives instead, per the voices guidance:
LinkedIn posts by named practitioners, trade press, conferences, and RFP documents.
Direct customer interviews are the substitute that always works.

### Media, Analysts & Influence Hubs
Two category pages exist and matter: Gartner's "AI Agents for Marketing" review category
and G2's "AI Marketing Agents" category (both sit in Quarantine: seen in search results,
unconfirmed because both sites block fetchers). Vendor-run comparison blogs and listicles
currently do most of the category narrating [S9][S11].

## 6. Positioning & Messaging
Evidence view only. Committed positioning and messaging decisions belong to strategy.md
once the strategy skill runs.

Competitive alternatives (what the buyer does without Tabula Rasa):
- assemble point tools (Jasper or Typeface for content, 11x or Artisan for outbound, HubSpot for CRM) [Inferred] (from the harvested positionings);
- buy the incumbent's bundled agents (HubSpot Breeze, Salesforce Agentforce) [S9];
- hire marketers or an agency (§7 Tier 5);
- or build an agent stack in-house (§7 Tier 4) [Inferred] (from the §7 tiers).

Unique attributes claimed: whole-function scope, one human keeping positioning, category
creation and earned media, and a codified skill framework whose improvements ship to every
user [S1]. No harvested competitor claims the whole marketing org. Jasper is "the AI
purpose-built for marketing" [S3]; Typeface orchestrates "AI agents, brand intelligence,
and workflows" for enterprises [S4]; Writer sells "an agent you delegate to" to Fortune
500 companies [S5]; 11x and Artisan sell sales workers [S6][S7]; Tofu personalizes B2B
campaigns [S8]. The team-of-one frame is unclaimed in this harvest [Inferred] (none of
the 8 harvested positionings addresses it; confidence Medium, one pass).

Proof gaps: every Tabula Rasa claim rests on a founder statement [S1]. Competitors bring
artifact machines. Tofu fields named case studies with quantified outcomes (Techmode,
Napta, Avanan) [S8]; Artisan publishes named-customer results for SaaStr and SumUp [S6];
Jasper lists Ulta Beauty, Morningstar and Sanofi among its logos [S3]. Tabula Rasa's
first proof artifacts do not exist yet.

Concessions, where competitors are genuinely stronger today: Typeface owns enterprise
brand governance [S4]; Writer owns Fortune 500 trust language [S5]; HubSpot owns
distribution and the free CRM wedge [S10]; 11x brings a 400M+ verified B2B contact
database to outbound [S11]; Jasper owns self-serve at $59 to $69 per month [S3]; Artisan
owns the "hire an AI BDR named Ava" framing in outbound [S6].

Messaging hierarchy: not drafted here. The strategy skill builds it from this evidence.

## 7. Competitive Landscape

### Competitor Seed List
Proposed by the agent from the founder narrative [S1] and general market knowledge on
2026-08-10, pending founder ratification (Open Question 4). First harvest the same day
added Tofu to Tier 2 as a NEW discovery find; four more candidates sit in Quarantine.

Tier 1: incumbent marketing platforms adding agents
HubSpot (hubspot.com) · Salesforce (salesforce.com) · Adobe (adobe.com)

Tier 2: direct challengers selling AI marketing or GTM workers
11x (11x.ai) · Artisan (artisan.co) · Jasper (jasper.ai) · Copy.ai (copy.ai) · Typeface (typeface.ai) · Writer (writer.com) · Tofu (tofuhq.com) [A9] (agent-proposed seed, pending founder ratification; Tofu added from the first harvest)

Tier 3: specialists and adjacent tools
Clay (clay.com) · Regie.ai (regie.ai) · Unify (unifygtm.com) · Common Room (commonroom.io) · Lindy (lindy.ai) · Relevance AI (relevanceai.com) · AirOps (airops.com) · Profound (tryprofound.com)

Tier 4: build it yourself
DIY agent stacks (LangGraph, CrewAI, n8n, Claude Code skills) assembled in-house; this
repository's own template is one such stack [Inferred] (it is a framework of complementary
marketing skills over one engine, matching the S1 description).

Tier 5: the status quo (do nothing)
The status quo: hire marketers, an agency, or a fractional CMO.

<!-- One "### SWOT: <Competitor>" subsection per named competitor goes below this line.
     Concede where they are genuinely better. A battlecard that wins on every axis gets
     the rep laughed out of the room. -->

## 8. Strategic Growth Vectors & GTM Motion
Motions observed in the first harvest, cheapest first: Jasper runs self-serve PLG at $59
per month billed yearly, $69 billed monthly, with a free trial [S3]; HubSpot runs the
free CRM wedge into paid hubs [S10]; 11x runs demo-led sales with Alice starting at
$3,750 per month billed annually [S7]; Typeface runs demo-only enterprise with no public
pricing [S4].

- The buyer-is-user shape of §3 H1 and H2 favors founder-led sales plus a self-serve tier
  [Inferred] (the platform replaces the team, so no committee exists to sell to; Open
  Question 6 pricing is the blocker).
- Jasper already markets a "GEO Score" check [S3]. AI-search visibility is a line item
  buyers now recognize [Inferred] (an incumbent would not sell the check otherwise), which
  supports making this repo's geo-audit motion part of the product surface.
- Comparison SEO is the category's proven battleground: 11x maintains comparison pages [S11]
  against at least Artisan, Unify, Outreach, Qualified and HubSpot Breeze. A pre-launch
  site can rank for "X alternatives" queries long before it ranks for the category head
  term [A10] (standard search dynamics; validate with early search-console data).
- Bullseye, inner ring: the founder's network, building in public (this repository is the
  working proof), comparison pages. Outer ring: earned media, which the thesis reserves
  for the human [S1], and communities once §5 finds where buyers gather.

## 9. Friction Points & Mitigations
Objections, with the counter-narrative for each:

1. "AI output is generic and will damage my brand." Counter: the division of labor puts
   positioning and endorsement with the human; the platform executes [S1]. The anxiety is
   real and competitors map it: Writer and Typeface both lead with brand control and
   compliance [S4][S5].
2. "I can build this myself." Expected from the §3 H1 technical co-founder. Counter: the
   asset is the maintained framework and its improvement loop, not any single agent; a
   DIY stack ages the day its builder gets busy [Inferred] (from S1's codification claim).
3. "My platform vendor bundles agents already." Counter-positioning: bundled agents serve
   the vendor's data gravity; an independent platform serves the buyer's whole stack
   [A11] (untested counter; validate in early sales calls).
4. "Why not hire a marketer?" The thesis's core question. The honest answer stays
   incomplete until pricing exists (Open Question 6): the claim is that one CMO plus
   agents outproduces a small team [S1], and the proof gap is §6's.
5. "No website, no customers, why trust you?" Fair. Counter: the company runs its own GTM
   on the platform's prototype [Inferred] (this repository). First artifacts beat first
   promises.

Anti-ICP, refuse politely:
- Buyers who want humans for execution too, using the platform as a stopgap while hiring
  [Inferred] (that contradicts the S1 premise).
- Enterprises with procurement gates (security review, SOC 2, contract redlines) that a
  pre-launch vendor cannot pass; the honest answer is "not yet" [A12] (founder to
  confirm appetite).
- Anyone outsourcing positioning or earned media; the platform deliberately leaves those
  to the human [S1].

## Open Questions
Ranked by decision impact.

1. Who is the founder (name, background, prior companies), and is there a co-founder?
   Leadership shape decides which GTM motion §8 can plausibly recommend. Cheap fix: one
   paragraph from the founder.
2. HQ and legal entity. Frontmatter `hq:` is TBD; without it, regional positioning and
   GEO query regions are guesses. Cheap fix: one line from the founder.
3. Founded year. Frontmatter says 2026 [A13] (confirm with the founder).
4. Does the founder ratify the agent-proposed §7 seed list, and which names are missing?
   The discovery pass this session flags candidates the list missed.
5. Which ICP hypothesis (§3 H1, H2 or H3) describes the first ten target accounts? Cheap
   fix: the founder picks one; five problem interviews would test it.
6. Pricing model: per-agent seat, platform fee, or outcome-based? Needed for §8. No data
   yet. Cheap fix: founder states current thinking, even as a hypothesis.
7. Name collision: other companies trade as Tabula Rasa, including a healthcare analytics
   firm and smaller agencies [A14] (from general knowledge, not yet searched;
   the discovery pass plus a trademark search would confirm). SEO and GEO implication:
   tabula-rasa.net must win a crowded name.

## Decision Log
An append-only record of what got resolved and what settled it: state, episode and
decision stay separate (day-1000 plan step 7). The sections above are current state,
`## Review History` is the episode log (a session happened), this is the decision
record. When an Open Question or Assumption Ledger row resolves, move it here with its
resolution rather than deleting it, so a later session can see it was already answered
instead of re-litigating it.

| Date | Resolved | Resolution | Evidence |
|---|---|---|---|

## Quarantine
- Gartner lists a review category named "AI Agents for Marketing" and G2 one named "AI
  Marketing Agents" [A15] (seen as search results on 2026-08-10; both sites return
  403 to fetchers, so the category definitions are unconfirmed; confirm via a browser
  session or trade press). If true, the market's category name is settling, which feeds
  the strategy skill's category decision and the frontmatter `category:` wording.
- HubSpot Breeze pricing "around $800 per month" per Tofu's comparison post [S9]: a
  vendor-blog number, Tier C. Corroborate against HubSpot's own pages before reuse.
- Copy.ai's current platform positioning is unclear from the harvest; its cached pages
  were mostly SEO comparison content, not product pages [Inferred] (harvest digest,
  2026-08-10). Refetch targeted product pages before the spec quotes it.
- Blaze (blaze.ai), Gumloop (gumloop.com), Lyzr (lyzr.ai) and 6sense (6sense.com)
  surfaced in discovery and wait for a later harvest [Inferred] (discover.json note,
  this session).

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
| A5 | H3, channel-shaped ICP: fractional CMOs and boutique agencies running marketing for several clients, operating the platform per client; also a potential competitor if they sell their own codified playbook | Same interviews as A3 | 2026-08-11 | | open |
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

## Source Ledger
| ID | Source | URL | Retrieved |
|---|---|---|---|
| S1 | Founder narrative and company facts, given in the company-spec bootstrap session (site not yet built) | https://tabula-rasa.net | 2026-08-10 |
| S2 | Wikipedia, "Tabula rasa" (name origin) | https://en.wikipedia.org/wiki/Tabula_rasa | 2026-08-10 |
| S3 | Jasper pricing page (positioning, prices, customer logos) | https://www.jasper.ai/pricing | 2026-08-10 |
| S4 | Typeface platform page (enterprise agentic marketing positioning) | https://www.typeface.ai/platform | 2026-08-10 |
| S5 | Writer homepage ("not a tool you prompt, an agent you delegate to") | https://writer.com/ | 2026-08-10 |
| S6 | Artisan customers page (Ava AI BDR; named customers SaaStr, SumUp) | https://www.artisan.co/customers | 2026-08-10 |
| S7 | 11x Alice pricing page (digital AI worker pricing) | https://www.11x.ai/products/alice/pricing | 2026-08-10 |
| S8 | Tofu case-study hub (named B2B customer outcomes) | https://www.tofuhq.com/case-study | 2026-08-10 |
| S9 | Tofu blog, "The 7 Best AI Agents for Marketing in 2026" (vendor blog, Tier C) | https://www.tofuhq.com/post/best-ai-agents-for-marketing | 2026-08-10 |
| S10 | HubSpot CRM pricing page (free wedge into paid hubs) | https://www.hubspot.com/pricing/crm | 2026-08-10 |
| S11 | 11x comparison-page farm (example: 11x vs HubSpot Breeze AI) | https://www.11x.ai/comparison/11x-vs-hubspot-breeze-ai | 2026-08-10 |
| S12 | The New Stack, "Why OpenAI and Anthropic are hiring forward deployed engineer teams" (FDE trend: OpenAI FDE team since 2024, Anthropic/OpenAI/Cohere investing; Tier B trade press) | https://thenewstack.io/forward-deployed-engineers-ai | 2026-08-10 |
| S13 | Y Combinator Library, "Sam Altman: Never a Better Time to Do a Startup" (Startup School 2026, in conversation with Garry Tan: Altman says work that took three months of hand-coding at Loopt in 2005 now compresses to a small fraction of that with agents; press accounts of the same remark diverge on the exact figure, so only the compression claim itself is cited, not a specific duration; Tier A, YC's own publication) | https://www.ycombinator.com/library/Uu-sam-altman-never-a-better-time-to-do-a-startup | 2026-08-11 |
| S14 | TechCrunch, "A quarter of startups in YC's current cohort have codebases that are almost entirely AI-generated" (25% of one YC batch ships on 95%-AI-generated codebases; batches reaching meaningful revenue with single-digit headcounts; Tier B trade press) | https://techcrunch.com/2025/03/06/a-quarter-of-startups-in-ycs-current-cohort-have-codebases-that-are-almost-entirely-ai-generated | 2026-08-11 |
| S15 | Forbes, "Start A Business? There's An AI Agent For That! Y Combinator Head Explains How" (Aug 9 2026; Garry Tan: founders no longer need "a team of 50 or 100 engineers," "tokenmaxx, don't headcountmaxx"; Tier B trade press) | https://www.forbes.com/sites/joemckendrick/2026/08/09/go-all-ai-y-combinator-head-urges/ | 2026-08-11 |
| S16 | CNBC, "Y Combinator startups are fastest growing, most profitable in fund history because of AI" | https://www.cnbc.com/2025/03/15/y-combinator-startups-are-fastest-growing-in-fund-history-because-of-ai.html | 2026-08-11 |

## Review History
| Date | Investigated | Sections Touched | Notes |
|---|---|---|---|
| 2026-08-10 | Bootstrap: founder interview (identity, narrative, name origin), agent-proposed ICP hypotheses and seed list, first research pass (browser-run discovery, harvest of 8 competitors, voices on HN and Reddit) | All sections | Instance setup done (origin renamed upstream, instance .gitignore); verify passes with one expected warning (own domain unresolvable); community signal empty, recorded as a finding; Gartner and G2 category pages quarantined |
| 2026-08-11 | Doc-sync audit against the now-built website and skill instructions (no new research pass) | §1 Overview | §1 updated to record that `website/` was built same-day as the instance cutover commit (6 pages live-in-progress); the domain-unresolved finding from 2026-08-10 is now historical, not current state |
| 2026-08-17 | Day-1000 retention migration after the upstream merge (retention gate, client-update skill); `gtm.py migrate --apply` plus hand edits | Assumption Ledger, Decision Log, evidence key, §1-§9 tags, Open Questions, Quarantine | policy_version 2 stamped; research/tabula-rasa/kpi-targets.json scaffolded; 15 Assumption Ledger rows A1-A15 created from the 20 bare-[Assumption] candidates (5 folded into A6); Decision Log created, no rows yet |
