---
name: outbound
description: "Own the engine's half of lead generation: the ICP as versioned scoring rules, the signal registry, messaging blocks per segment and channel, batch review sheets a person approves before anything is sent, ad-audience company lists, warm-intro paths through the founders' and investors' networks, and re-tuning the rules on pipeline evidence. The engine sources accounts from signals, enriches them (each value checked against its source page) or takes a Clay or vendor export, scores them and reads pipeline results back; a rented CRM and sequencer hold people and send. Use when the user asks to set up or change outbound, prospecting, lead scoring, the ICP rules, a Clay or CRM integration, a cold email or LinkedIn sequence, warm intros or The Swarm, an outbound batch, ad audiences from a target list, or why pipeline is or is not converting by segment or signal. DO NOT USE FOR: deciding who the ICP is or adding a segment (company), public content (content; social derivatives of posts are out of scope), or the loop-wide status read (performance, which reads this skill's counts)."
compatibility: "Requires uv (Python 3.11+). Scoring and rules need no keys. Enrichment needs MANUS_API_KEY. The pull needs ATTIO_API_KEY; the endpoint needs SCORE_API_TOKEN; the digest's Slack post needs SLACK_WEBHOOK_URL. Execution runs in rented tools the user operates."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Outbound

Manually invoked, like every skill here. Load `.cline/shared/references/gtm-os.md` first, every
session: it holds the split between what the engine owns and what it rents, the five rules, the
compliance floor and the wiring. This file is the order of work.

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## The failure this skill exists to prevent

A list of names with a sequence attached, sent because the tools made it easy, scored by a
judgment nobody wrote down, and read back as "replies are up". Three things stop it. The ICP is
rules with evidence tags, so a weight is a claim someone can test. Every account carries the
contract version and source signal that chose it, so pipeline traces back to a decision. And a
person releases every batch, so nothing reaches an inbox that nobody read.

The second failure is quieter: personal data drifting into the repo. A batch sheet committed by
habit, a CSV export dropped in `research/`, a free-text CRM field echoed into `pipeline.json`.
People live in the CRM. Anything here that names a person lives under the ignored
`research/<slug>/gtm-os/raw/`, and a session that finds one anywhere else moves it there before
doing anything else.

## Phase 0: Preconditions and routing

1. Hard-require `company.md` with an ICP section. No ICP, no rules: route to `company`.
2. A request to add, drop or redefine a segment is a `company` decision. Say so in one line,
   and carry on with what this skill owns once `company.md` names it.
3. Read the bounded state: `uv run $G icp-contract --check` (rules, tags, the decision behind
   the version, staleness) and, when `gtm-os/pipeline.json` exists, `uv run $G pipeline-digest`.
   If `origin/pipeline-data` exists, it holds pipeline data the server published and main has not
   taken yet. In a local session, merge it first: `git fetch origin && git merge
   origin/pipeline-data`, push main, then `git push origin --delete pipeline-data`, so the next
   run starts again from main. In a team run, which cannot run git, say in the report that the
   branch is waiting for the user to merge, and read what main holds.
4. Pick the mode from the request: **rules**, **messaging**, **batch**, **intros**,
   **audience**, **setup** or **re-tune**. A first session on an instance runs rules, then setup, then
   messaging, then one batch.

## Rules mode: the ICP as a contract

Write or edit `research/<slug>/gtm-os/icp-rules.yaml` from `company.md`'s ICP and anti-ICP
sections: `uv run $G spec --file company.md --sections 5 6`.

- One segment per column of the strategy table, `strategy_column` naming the column exactly, so
  `--check` can hold the two in step. `priority` follows the order strategy works them in.
- A segment strategy names but nobody works yet gets `parked: true`: it keeps its rules, never
  qualifies an account, costs no enrichment and runs no signal. Park and unpark with a decision
  record.
- Criteria are account-level Clay columns. Ops: `in`, `contains_any` (whole words),
  `gte`, `lte`, `within_days`, `true`. Mark a criterion `required` only when `company.md`'s ICP
  segments and triggers table makes it a gate; everything else is weight.
- Every criterion carries a tag on its `id` line: `[S#]` when a source stands behind it, `[A#]`
  for a registered assumption, otherwise `[Assumption]` or `[Inferred]`. Until a customer signs,
  most weights are assumptions, and the file should say so rather than dress a guess as a fact.
- `decision` names what set this version: the commit to `company.md` (its short sha), or a dated
  row in `research/<slug>/company/decision-log.md`. A version set before the 2026-11 areas refactor
  may still name a `strategy.md` commit or a `strategy/archive/decisions/` file; leave it as
  history.
- Register every signal source in `signals.yaml`: `id`, `segment` (a segment id or `all`),
  `run` (`engine`, `manual` or `vendor`), `kind` (`finds` or `refires`), `source`, `query`,
  `cadence`, `owner`. A `run: engine` signal also carries a `brief` whose `{field}` slots the
  segment's rules fill, and `returns`, the contract fields its source page states (a funding
  signal returns `last_funding_date`). A person-level intent vendor is `run: vendor`; the engine
  builds none. `--check` fails an unknown segment, an unfillable brief or a missing key.

Then compile and gate:

```bash
uv run $G icp-contract           # writes icp-contract.json; refuses on any problem
uv run $G icp-contract --check   # exits 1: untagged weight, unruled segment, no decision, stale
uv run $G score --selftest       # the scorer against its fixture
```

Test the rules on five accounts you already know the answer for (`score --row '<json>'`). A
known-good account that fails, or a known-bad one that qualifies, is a rule bug. Fix it before a
single row reaches enrichment.

## Setup mode: wiring the rented tools

Walk the user through it; the engine holds no vendor credential apart from the CRM read key.

1. **CRM.** `uv run $G pipeline-pull --setup` creates the attribution fields. Then a CRM workflow
   copies `icp_contract_version`, `icp_segment`, `source_signal` and `outbound_channel` from the
   company to each new deal.
2. **Endpoint.** On the host: `SCORE_API_TOKEN` in `.env`, the `mkt-score@` unit, which runs
   `uv run $G score-serve` on loopback (`--host`, `--port`, default 8790), and the Caddy route from
   `control-panel/docs/deployment.md`. Check with
   `curl -H "Authorization: Bearer $SCORE_API_TOKEN" https://<host>/score/health`.
3. **Enrichment.** Write `gtm-os/enrich.yaml`: one question per contract field, phrased the
   way the rule means it, and `skip:` for a field no public page states in a checkable form. Run
   `uv run $G enrich --csv <list> --limit 5` on accounts whose answer you know before a full
   list. Clay, when bought, replaces this step with an HTTP API column per table, sending the
   contract's `field` names only; the recipe is `gtm-os.md`, "Wiring".
4. **Sending domain and sequencer.** A separate domain, warmed, SPF, DKIM and DMARC set; a
   sequencer whose replies sync to the CRM. CAN-SPAM: postal address, opt-out, suppression list.
5. **Connectors.** Name who will introduce us (founders, employees, investors, advisors who
   agree), and ask each for their LinkedIn connections export. Place each file at
   `gtm-os/raw/network/<group>/<connector>.csv` and list every connector's group in
   `raw/network/groups.csv` (connector, group). A connector's file is theirs: it stays in `raw/`,
   is never pushed to the CRM, and is deleted the day they ask. The Swarm, when bought, replaces
   the exports: invite the connectors there, set `SWARM_API_KEY`, and run `warm-paths --backend
   swarm`. Start its trial only once the target list and the connectors are ready.
6. **The timers.** `pipeline-pull --publish` daily, and `pipeline-pull --raw-only` with a `git
   fetch origin` hourly, from the deployment doc. The second feeds the panel's `/campaigns/outbound`
   grid, which is why the console sits behind basic auth before any company reaches it.

Budget, who works replies and who books meetings are not marketing calls. Where the user is not
the person who owns them, make the setup on a stated working assumption and log the dependency in
the session's open-questions file for that person's review.

## Messaging mode: blocks per segment and channel

One file per segment and channel: `research/<slug>/gtm-os/messaging/<segment>-<channel>.md`.
Built from `company.md`'s Messaging section and the brand contract's voice, and written for one
reader at one company. Each block holds:

- `serves:`, the buyer from `company.md`'s Buyers the block is written for;
- the trigger line, keyed to a `signals.yaml` id: what we saw and why it matters to them;
- the problem in the buyer's words (`gtm.py voices` and the wiki's signal report);
- the one claim, at the proof status `company.md` gives it, and no stronger;
- one ask, small: a reply, not a meeting;
- for email, a sequence of at most three touches, each under 90 words; for LinkedIn and X, a
  connection note and one follow-up, written to be sent by hand and edited before sending.

Variables are `{{company}}`, `{{signal_detail}}` and `{{first_name}}`, filled in the sequencer,
never here.

The `intro` channel, `<segment>-intro.md`, is the one block a connector forwards. It holds two
parts split by a bare `---` line: a covering note to the connector (two or three lines, asking
whether they would forward it), then the forwardable body: who we want to meet and why, three
value points each with its proof at `company.md`'s status, and `{{ideas}}`, the three ideas
specific to the account. Its variables are `{{connector_first_name}}`, `{{target_first_name}}`,
`{{target_title}}`, `{{company}}` and `{{ideas}}`, which `warm-paths --merge` fills in the
ignored sheet. A forwarded note travels past the founder: while the company is in stealth, write
nothing in it you would not put on the site. Gate each file with `uv run $G verify --file <path>`: the house style, the lexicon and
the em-dash rule apply to cold email exactly as to the site.

## Batch mode: a person releases every batch

1. Source the accounts: `uv run $G signal-run <id>` prints the brief and spends nothing; the
   user's go is `--go`, which writes `raw/signals/<stamp>-<id>.csv`. A manual or vendor signal
   is built into the same columns (`gtm-os.md`, "Signals"). Then `uv run $G enrich --csv
   <that file>`, which checks the signal's own values, reuses recent answers and asks only for
   the rest, then `uv run $G score --csv <name>.enriched.csv`. A Clay or vendor export goes straight to
   `score`. Account columns only; both commands refuse a person field.
2. Keep the qualified accounts, ranked by score and freshest signal. `uv run $G accounts`
   prints every company the signals and enrich runs have seen, rescored now against the
   current contract, with its stage and what fails or is missing; `--domain` shows one with
   its sources. Then `uv run $G accounts --push`: every company past the signal check goes to the
   CRM by domain, with its stage, score and values, and the count-only `runs.json` is rebuilt for
   the panel's trends. Names reach the CRM and the ignored `raw/`, never git; commit `runs.json`
   so the hosted panel sees it. `--dry-run` first on a new contract version.
   `uv run $G hiring` refreshes every account's open engineering roles for free; run it before
   a batch, and again a few weeks on, since the change between runs is the growth reading. Fifty or fewer to a batch
   while a segment is new: a small batch is one a person can read.
3. Write the review sheet to `research/<slug>/gtm-os/raw/batches/<date>-<batch-id>.md`, never
   anywhere tracked. One row per account: company, segment, score, the signal that fired, the
   messaging block chosen, and the filled first touch for that account.
4. The user reads it, strikes rows, edits lines and says go. That go is the approval; then the
   user imports the batch into the sequencer with `outbound_batch` set, or sends the LinkedIn and
   X touches by hand, choosing people for each account in the CRM or Clay with every record whose
   `contact_source` is `newsletter` left out (`gtm-os.md`: a subscriber is never an outbound
   contact). This skill never sends, and never imports. Once the batch is in the
   sequencer, delete the sheet: the sequencer and the CRM hold the record from then on.
5. Replies come back through the sequencer's CRM sync. Draft a reply on request, in session; a
   person sends it.

## Intros mode: asking a connector for an introduction

The aim is a few intros a month from people who know the buyer, counted like any other channel.
Strength ranks accounts beside the score and never changes it (`gtm-os.md`, "Warm paths").

1. **Map.** `uv run $G warm-paths` runs every held account against the connectors (`--backend
   swarm` when The Swarm is set). The digest is counts only: accounts reached, buyer paths, hops,
   by group. `uv run $G accounts --sort warm` shows them beside the score; `--domain <d>` writes
   that account's paths to `raw/warm/<d>.md` for the user to open. Do not open it yourself.
2. **Find.** `warm-paths --finds --resolve` writes buyer paths at companies we do not hold as a
   signal handoff, `raw/signals/<stamp>-warm-path.csv`, which goes to `enrich` and `score` like
   any signal. Before the cut it leaves out each connector's own past employers (their LinkedIn
   `Positions.csv`, saved as `raw/network/<group>/<connector>.positions.csv`), the companies in
   `raw/network/exclude.txt` (carriers, large integrators, anyone outside the ICP; a name also
   drops its regional arms) and fields that name no company. `--max-connections N` drops
   companies where the connectors know more than N people, a proxy for too large. It keeps the
   top `--top` (50) by buyer paths; `--resolve` fills each domain from one web search, cached in
   `raw/warm/domains.json`, and leaves it blank unless a result is plainly the company's own
   site. Fill or strike the blanks, then enrich. The newest finds list replaces the earlier
   ones, so a rerun with a different cut does not queue the last run's companies. `warm-paths --csv <list>` runs an inbound list (a waitlist, event leads) the same way.
3. **Sheet.** `warm-paths --sheet --top 10` writes `raw/batches/<date>-intro-<id>-accounts.md`:
   qualifying accounts with buyer paths, their use-case facts and empty idea slots, and no person.
   Write three ideas per account into the slots, each tied to the account's own facts and at the
   proof status `company.md` gives the claim behind it.
4. **Merge.** `warm-paths --merge <id>` joins the ideas with the paths and the `intro` block into
   `raw/batches/<date>-intro-<id>.md`. The user reads it, strikes rows and says go; the founder
   sends each ask to the connector. The engine sends nothing. Delete the sheets once the asks
   are out.
5. **Read back.** The user sets `intro_status` and `intro_group` on the CRM company, and adds the
   target as a person with `contact_source = warm_intro` once the connector agrees. `pipeline-pull`
   counts them. The panel's `/campaigns/outbound?tab=warm` shows `outbound.intros_asked` and
   `outbound.intros_made` against their targets, the intro funnel, every held company ranked by
   buyer paths with its intro status, and each run's counts. It reads the pushed CRM fields, so
   run `accounts --push` after `warm-paths`.

Register the plays in `signals.yaml`: `warm-path` (`run: engine`, `via: warm-paths`, no
`brief`), `inbound-warm` (`run: engine`, `via: warm-paths`, for `--csv` lists),
`former-champion` (manual: a past user or buyer who moved company) and `referral` (manual, an
introduction nobody asked for).

## Audience mode: ad retargeting from a scored list

Export the qualified accounts as a company list (name and domain) for LinkedIn Matched Audiences
to `research/<slug>/gtm-os/raw/audiences/<date>-<segment>.csv`. That file is ignored too: a
target list is commercially sensitive, even with no person on it. Google Customer Match needs
emails or phone numbers, so this skill does not build it.

## Re-tune mode: closing the context loop

Run when `campaigns` names one as a next step or the user asks why a segment or signal is or is not converting.

1. `uv run $G pipeline-digest`, and compare within one contract version only. `uv run $G funnel`
   puts the outbound counts beside site, social, email and paid ones, by owner and never summed
   (`--json`, or `--write` for `gtm-os/funnel.json`).
2. Name the divergence in numbers: a signal producing deals at twice the rate its weight implies,
   a required gate that blocks accounts that then arrive inbound, a segment with replies and no
   deals. Fewer than about twenty accounts in a cell is noise; say so and wait.
3. Edit `icp-rules.yaml`, record the decision (a commit to `company.md` for a change of
   segment, a dated decision-log row for a weight), set `decision` to its id, recompile.
4. Where the evidence moves an assumption, propose the Assumption Ledger change and, on the
   user's go, apply it in this session under `company`'s rules.

## Handoff

Report in two or three lines: what changed, the contract version now, and the next step owed
(a batch to approve, a re-tune, a `company` decision), offering to take it now in this session. Leave everything uncommitted for
`review`, which confirms nothing under `gtm-os/raw/` is staged before it commits.
