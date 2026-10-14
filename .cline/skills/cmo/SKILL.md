---
name: cmo
description: "Own the marketing operating plan and run the marketing loop against it. Plan mode agrees the plan with the user section by section (objectives, channels, workstreams with owners and kill criteria, calendar, amendment triggers), and every launch or campaign plan the same way, until the user approves it; it is amended only through the same debate. Review mode, the default once a plan is approved, measures the current status across all skills and tools against that plan: GEO citation metrics vs targets, spec/strategy freshness, content and brand artifacts, competitor cache changes, the committed strategy, and a state-of-belief read (what we believe, what is open, what the standing concerns are) that catches a belief contradicted by evidence nobody has applied yet. Site audit mode writes one dated report measuring the website, the company's statement of record, against what we intend and what competitors say on the same ground. It refreshes stale loop stages in-session, produces a prioritized, evidence-tagged next-actions briefing traced to plan workstreams, keeps an action ledger it closes on evidence, and ends with an ordered queue of the sessions to run next. Use when the user asks what to do next, for a status briefing, a CMO readout, a marketing plan, a launch or campaign plan, to prioritize marketing work, or how strong or weak the website is. DO NOT USE FOR: a client-facing report or executive summary meant to be sent outside the team (client-update), or revising strategy itself (strategy)."
compatibility: "Requires uv (Python 3.11+). Plan and review read local repo artifacts only and need no network or API keys; the refresh steps it offers to run inherit each command's own requirements."
metadata:
  author: eusholli
  version: "2.1.0"
---

# cmo

Manually invoked, like every skill in this repo. This skill owns the marketing plans and runs the
loop against them. It is the conversational successor to the retired control-panel chat agent:
the panel is a read-only status dashboard, and all judgment work happens here, in the open, with
the user.

**The one rule that makes the advice trustworthy: read repo artifacts, never the control-panel
database.** `control-panel/data/control.db` is a rebuildable projection of the artifacts; the
dashboard and this skill describe the same world precisely because both read
`research/<slug>/...` and `research/<slug>/kpi-targets.json`, nothing else. Reading the DB from
here would couple the skill to gitignored runtime state.

The loop itself, its stages, the freshness signal for each and the three classes of work this
skill may run inside a session, is `.cline/shared/references/marketing-loop.md`. The plan
templates and the action ledger's columns are `references/operating-plan-template.md`.

Ground rules:

- `strategy.md` is the decision of record; `company_specification.md` is the evidence twin. The
  operating plan executes the strategy inside those two and never revises either. When the plan
  needs a decision `strategy.md` does not hold, or contradicts one it does, say so in one line in
  the report and leave that part of the plan waiting for the strategy session.
- Never invent numbers. If a metric is missing, say so and name the run that would produce it.
- Never restate a claim's wording or figure as a rule of the plan. Point at the row in
  `strategy.md`'s Terms we own that holds it ("the saving, in its Terms we own form"). A plan
  that spells the figure out is a copy that goes stale the day the strategy changes it, and an
  instruction to publish a retired figure is worse than no instruction.
- Trend claims about GEO citation rates need at least 3 runs of the frozen verbatim query
  spine. A single-run shift is sampling noise; say so.
- Concede where competitors are genuinely stronger. Name the proof gaps behind claims.
- Emptiness is a finding: when a channel has no data, report the emptiness; do not synthesize
  sentiment from noise.
- Every paid action (live geo sweep, harvest) carries an explicit cost flag, and runs only on the
  user's explicit go.
- Every recommended experiment and every workstream carries a kill criterion: the result that
  would make us stop.
- Every belief reported traces to a register row, a decision log entry or a research verdict,
  with the file named. This skill reports the state of what we believe; it never edits the
  registers that hold it.
- This skill writes only under `research/<slug>/cmo/` and, on the user's approval, to
  `research/<slug>/kpi-targets.json`. Nothing is written before the user approves it.

The company slug comes from the `slug:` frontmatter in `company_specification.md`; artifact
paths below use `<slug>`.

## Phase 0: Which mode, and continuity

Read the frontmatter of `research/<slug>/cmo/operating-plan.md`, if it exists, and pick the mode:

- **Plan mode** when no approved operating plan exists, when its `horizon` has ended, when the
  user asks for a plan or a launch or campaign plan, or when a review's proposed amendment has
  been agreed. Go to Plan mode below.
- **Site audit mode** when the user asks how strong or weak the site is: how it reads against
  what we intend, and against what competitors say on the same ground. Go to Site audit mode
  below. It is a one-off report, not a maintained file.
- **Review mode** otherwise, and whenever the user asks for a status briefing. Continue with the
  rest of this phase and Phases 1 to 6.

A briefing with no approved plan is allowed when the user wants the status first. Run Review
mode, replace the Plan vs actual table with one line saying no plan is approved, and put Plan
mode first in the Next sessions queue.

Continuity for Review mode:

1. **The action ledger.** Read the `open` rows of `research/<slug>/cmo/actions.md`. For each one,
   check the evidence: `git log --oneline` for the commit that did it, the date of the artifact it
   should have produced, the metric it should have moved. Close a row only on named evidence,
   writing the closing date and the evidence in Result, and leave the rest open. A row dropped
   on the user's word gets `dropped` and the reason. Present the closures before writing them.
2. **The last briefing.** Read the newest dated `research/<slug>/cmo/<date>.md`. Carry its
   state-of-belief section into Phase 3 as the baseline to diff against, and its Plan vs actual
   table into Phase 2, because an amendment trigger fires on two reviews running. If none exists,
   say so: this is the first briefing, so Phase 3 establishes the baseline rather than comparing
   to one.

## Plan mode

The operating plan is agreed with the user, not written for them. Load
`references/operating-plan-template.md` and `.cline/shared/references/marketing-loop.md` first.
Run this mode on Opus 5 at high effort where the client allows: the plan is the argument every
later review is measured against.

**Load.** In this order, all cheap:

1. The `strategy.md` sections the plan executes against:

   ```bash
   uv run .cline/shared/scripts/gtm.py spec --sections 3 4 5 6 7 9 --file strategy.md
   ```

   The category (§3), the cure (§4), positioning (§5), messaging (§6), the stakes (§7) and
   validation and measurement (§9), which is where the gates and the metrics the objectives carry
   are decided. §1 and §2 are the diagnosis and the false cures: they argue why the strategy is
   right, and a plan executes it rather than re-deciding it. §8 is website direction, which
   `website-builder` owns against the site itself; its GEO/SEO target queries reach this plan
   through the `geo-audit` report in step 4. Read a further section when an objective turns on it,
   and `gtm.py records --doc strategy --section N` gives the argument behind any decision without
   re-reading the document. If `strategy.md` does not exist, stop and point the user at the
   `strategy` skill: a plan with no committed strategy to execute is a list of activities.
2. `uv run .cline/shared/scripts/gtm.py spec --sections 4 5 8 "assumption ledger"`: the search
   behaviours, the channels, the growth motion and what is still unproven.
3. `research/<slug>/wiki/signal-report.md` when it exists, read as Phase 1 step 6 describes.
4. `uv run .cline/skills/geo-audit/run_audit.py --output
   research/<slug>/geo-audit/citation-report.json --summarize` for the baselines. With no report
   yet, the GEO objectives carry the baseline "none yet" and the plan's first workstream includes
   the baseline run.
5. `research/<slug>/kpi-targets.json`, the existing plan and its Amendment Log when amending, and every plan under
   `research/<slug>/cmo/plans/`. A planning document written before this skill owned plans (a
   launch plan under some other `research/<slug>/` directory) is an input too. Propose moving it
   under `cmo/plans/` with the sub-plan frontmatter, and move it only on the user's agreement.

**Debate, section by section.** Propose each section of the template in turn: Objectives, then
Channels, then the Execution Plan, the Calendar, the review cadence and amendment triggers, and
Risks. For each one give the evidence behind the proposal, concede what it cannot know, and let
the user cut, reorder or rewrite. Three things to hold to while arguing:

- An objective moves a number or a named manual measure, with a baseline, a target and a date.
  "Raise awareness" is not an objective until it names what would be counted.
- A channel earns its row by reaching the buyer `strategy.md`'s The Stakes section names, with evidence. Record the
  channels considered and refused; a plan that says yes to everything decides nothing.
- Name the publication venues for bylined content as channels in their own right: which of
  LinkedIn and X articles, the company blog, contributed articles in other publications, Hacker
  News and short promotion posts the company uses, under whose name, and in what order a piece
  moves between them. `.cline/shared/references/distribution.md` profiles each venue;
  `content-interviewer` places every piece it builds against these rows.
- A workstream the evidence cannot support at this company's size is cut, not softened. Three
  workstreams done beat seven started.

**Approve and write.** Nothing is written until the user approves the whole plan. Then:

1. Write `research/<slug>/cmo/operating-plan.md` from the template: `status: approved`,
   `version` 1 for the first plan and one higher for each amendment, `approved` and
   `last_reviewed` set to today, `horizon` ninety days from today on a new plan or a renewal,
   `derived_from` pinned to `strategy.md`'s current `last_reviewed` and version, and one
   Amendment Log row saying what changed, why, and who agreed.
2. Update `kpi-targets.json` for every objective whose measure is a metric key, setting the target
   and `"objective": "O<n>"` on it. Show the diff first and write it in the same approval. The
   dashboard's flags change the moment that file does, so it is never edited silently.
3. Run the gate and fix what it reports:

   ```bash
   uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/cmo/operating-plan.md
   ```

   The gate's check is structural: it fails an Execution Plan that never mentions a kill
   criterion and warns on one that names no owner, and the template's column headers alone
   satisfy both. So read every row yourself before approval. A workstream with an empty owner or
   kill-criterion cell is the failure the gate cannot see.
4. Hand the commit to `content-review`.

**Amending.** Run the same debate over the sections the amendment touches, then the same four
steps. The horizon stays unless the amendment renews it. An amendment makes every sub-plan pinned
to the old version show a stale pin in `verify`: check each against the amended plan in the same
session, and re-pin it or queue its amendment in the next briefing.

**A launch or campaign plan** is Plan mode scoped to one workstream, written from the sub-plan
template to `research/<slug>/cmo/plans/<date>-<name>.md`, with `serves:` naming the workstream
and `derived_from` pinned to the operating plan. It needs an approved operating plan to serve.
When none exists, agree the operating plan first; the launch is then one of its workstreams.

## Records, and rendering the plan

The operating plan's prose sections are rendered from decision records, the same mechanism
`strategy.md` uses and `brand-contract.md` gained on 2026-09-27. One file per decision under
`research/<slug>/cmo/decisions/<id>.md`, the format in that directory's `README.md`: `id`,
`section` (the heading slug, as `records --doc cmo` prints it), `status`, `supersedes`, `date` and
`anchor`, a short verbatim phrase the rendered section must contain. A record is never edited after
the session that wrote it; a changed decision is a new record and the old one flips to `superseded`.

1. **Write or supersede a record for every decision an approval or an amendment settled.** The
   Amendment Log row says what changed and who agreed; the record says what now holds and why.
2. **Render each prose section from its active records.** The plan says what we are doing. The
   argument behind it sits in the record.
3. **Stay inside the section caps.** `uv run .cline/shared/scripts/gtm.py records --doc cmo` prints
   prose words against the cap for each of the eight prose sections. Over a cap, `--demote <id>`
   moves the least load-bearing decision to `background`; `--promote <id>` brings it back. Never
   shave words to fit.
4. **A section with no records stays exactly as it is written.** The directory starts empty. A
   section earns its first record the next time a session argues about it.

Two limits worth knowing before trusting the caps here. A prose cap cannot bind a table, and in
the instance that set these caps the plan measured 59% table by word count, so the action ledger, the
calendar and the objectives table grew unwatched by this mechanism; `records --doc cmo` names each
such section and its table word count, and lists any heading no cap watches at all.
And the **Amendment Log is append-only**, with two prose words in it, so no prose cap will ever see
it grow. `verify` windows it at twelve rows and warns above that, the same window the spec's Review
History uses. Move the older rows to `research/<slug>/cmo/amendment-log-archive.md` by hand: this
document has no `migrate` step.

## Site audit mode

The site is the company's statement of record, so this is the one report that measures it. It is
dated, written once, and never kept in step with anything: a later audit is a new file, and the
old one stays as the record of what the site said then.

1. **Read the site.** `uv run .cline/shared/scripts/gtm.py site-read --site website`, about 3KB.
   That is the claim list: every heading, every body claim, every call to action, per live route.
2. **Read what we intend.** `strategy.md`'s Positioning, Messaging and Website Direction sections.
   Website Direction is a recommendation, not a blueprint: where the site has gone another way, the
   site is the decision and Website Direction is what owes the edit.
3. **Read what the ground looks like.** The spec's competitive section, and the harvest cache for
   what competitors say on the same claims. `uv run .cline/shared/scripts/gtm.py diff` names the
   competitor pages that moved since the last harvest; grep the cache rather than re-fetching.
4. **Write `research/<slug>/website/<date>-site-audit.md`**, four sections and nothing else:

   - **What the site claims.** One row per claim, with the route it is made on.
   - **What backs each claim.** The artifact, or `[Assumption]` when there is none. A claim with
     no artifact is the most valuable row in the table and is never softened into a maybe.
   - **What competitors say on the same ground.** Where they are genuinely better, say so. A
     comparison we win on every axis is not an audit.
   - **Where we are weak against what we intend.** An argument `strategy.md` commits to that the
     site never makes; an argument the site makes that the strategy does not support; a claim an
     answer engine cannot repeat because nothing on the page states it plainly.

5. **Gate it.** `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/website/<date>-site-audit.md`.
6. **Report the weaknesses first**, then the claim table. Each weakness names the session that
   would fix it: a website session for the page, a `strategy` session for Website Direction, a
   `content-writer` session for the proof that does not exist yet.

Nothing in this mode edits the site, `strategy.md` or any other document. It measures.

## Phase 1: Load the status (script-first, zero API cost)

Run the bounded digests instead of loading raw artifacts into context. In order:

```bash
uv run .cline/shared/scripts/gtm.py validate                 # spec parse + gap list
uv run .cline/shared/scripts/gtm.py diff                     # competitor cache changes
uv run .cline/skills/geo-audit/run_audit.py \
  --output research/<slug>/geo-audit/citation-report.json --summarize   # trend read, no keys needed
```

Then read, in this order (all cheap):

1. `research/<slug>/kpi-targets.json`: the shared targets and flag rule. If it is missing,
   say so and treat every metric as informational (no flags) until the user creates it. The
   `outbound.*` keys have no metric in the DB: the console computes them on `/outbound`, so read
   them there or from `pipeline-digest`, and never report them as missing data.
2. `research/<slug>/cmo/operating-plan.md` and any approved plans under `cmo/plans/`: the
   objectives, workstreams, calendar and amendment triggers this review measures against.
3. `strategy.md`: what we committed to. The briefing recommends *within* it or explicitly
   proposes revisiting it (that is the strategy skill's job, not this one's).
4. The belief registers, for Phase 3: `company_specification.md`'s `## Open Questions`, plus the
   Assumption Ledger and Decision Log beside it in `research/<slug>/spec/`
   (`gtm.py spec --sections "Assumption Ledger" "Decision Log"` prints all three without
   opening a file). `strategy.md` keeps no such registers since
   2026-09-14: it records decisions, and its open unknowns are the tests in its Validation &
   Measurement section. Then the verdict section of the newest dated research under `research/<slug>/` that grades
   those registers (a `strategy` synthesis, a `wiki` page in `questions/` marked answered). Read
   the verdict section only, never the whole report.
5. What is in flight right now: `uv run .cline/shared/scripts/gtm.py changes` (the bounded
   digest of uncommitted work, meaning started-but-uncommitted effort) and a recent `git log
   --oneline` for what landed lately.
6. Artifact inventory, by file existence and date only: `research/<slug>/geo-audit/` (citation,
   belief, ai-referral reports), `research/<slug>/brand-kit/brand-kit.json`, the newest
   `research/<slug>/website/<date>-site-audit.md` if one exists, dated content (`research/content/<date>/` with the
   `latest` symlink: `content-radar` findings, `content-writer` and `content-interviewer` pieces, and
   each published piece's `<slug>.metrics.json`, read against `kpi-targets.json`), and the research wiki
   (`research/<slug>/wiki/index.md` plus the tail of `wiki/log.md`: research freshness and what
   got ingested lately, including any X-derived sources from the user's curated X Lists, a
   leading indicator of where tracked voices are moving). Grep an artifact for a specific number
   only when the briefing needs it; never load whole JSON files.
7. `research/<slug>/wiki/signal-report.md` **in full**, when it exists: the wiki's one
   output, and the closest thing the repo has to an outside read on the category. Its
   `## What changed` says whether the market moved since the last report and its
   `## What this means for us` proposes changes to `strategy.md` and the spec's Assumption
   Ledger. Those proposals are exactly the deferred-application case this skill's sharpest
   check hunts: a report proposing a ledger change that no `company-spec` session has
   applied is a row fresh by date and wrong by evidence. Check the report's own freshness
   too: one older than 14 days, or a `signals/` page newer than the promoted copy, is a
   finding worth a line in the briefing.

   Two things about that file that change how it is used here. **Its `## Check these`
   section is the report telling you where to distrust it**: auto-accepted sources that
   were marginal, a theme that moved on one source alone, a stale interest lens. A signal
   whose only support is flagged there is not evidence for an action, and a lens flagged
   stale makes the whole report provisional: the action is a `wiki` session to refresh
   the lens, before anything is built on what the report says. **And its `[S#]` tags
   resolve against its own embedded Source Ledger, not the spec's.** Citing one straight
   through would silently point at a different source with the same number. To use a
   signal-report claim here, either add its original source to
   `research/<slug>/spec/source-ledger.md` in a `company-spec` session and cite the new row, or tag it `[Inferred]` and name
   `research/<slug>/wiki/signal-report.md` on the same physical line. In chat, never print `[S#]` or `[A#]` to the user: name each source and link it (`gtm.py render-refs [file] --refs S3 S7`).

8. `research/<slug>/gtm-os/pipeline.json`, when it exists: the outbound loop's counts, read
   through `uv run .cline/shared/scripts/gtm.py pipeline-digest` rather than opened. If
   `origin/pipeline-data` exists, merge it first (`git fetch origin && git merge
   origin/pipeline-data`, then push main and delete the branch, the `new-chat` ritual in
   `deployment-hetzner.md`), or name it as unmerged. Flag three things: a segment or source signal whose deals run well ahead
   of or behind what its weights in `icp-rules.yaml` predicted, deals with no source signal (the
   attribution leak, which makes every other number unreliable), and accounts scored under an old
   contract version. Compare conversion only within one contract version, and divide by
   `accounts_contacted`, never `accounts_attributed`, which also counts companies not yet written
   to. The `outbound.*` targets in `kpi-targets.json` are the ones `/outbound` flags against. A divergence is a
   Next sessions entry for an `outbound` re-tune, never an edit here. The doctrine is
   `.cline/shared/references/gtm-os.md`.

If a channel turns up nothing (no belief report, no content sweep yet, empty cache diff),
record the emptiness as a finding and move on.

## Phase 1b: Refresh the loop

Walk the stage table in `marketing-loop.md` and mark each stage fresh or stale from what Phase 1
already read. Then act by class:

- **Class A, free:** run inline whatever the stale stages need and Phase 1 did not already run:
  `gtm.py blocked`, `gtm.py wiki-signals`, `gtm.py wiki-index --check`, and `gtm.py verify --file`
  on each pinned document for its pin warnings.
- **Class A, paid:** `harvest` and the geo-audit spine sweep. Offer them with the cost flag, and
  run them only on the user's explicit go.
- **Class B:** a `wiki` expert run or a `content-radar` sweep, when the stage it feeds is stale.
  Offer it. On the user's go, load that skill's `SKILL.md` and follow it in this session. Its
  output stays uncommitted and goes into the briefing as evidence.
- **Class C:** never run here. Every stale stage owed a class C session goes into the Next
  sessions queue in Phase 4.

A stage nobody refreshed stays stale in the briefing, with the reason. The point is that the
briefing never measures a stale stage as though it were current.

## Phase 2: Compute the flags (same rule as the dashboard)

For every target in `kpi-targets.json`, compute the flag exactly as the control panel does:

- **target_met** when the latest value meets the target in the given direction
- **watch** when the relative gap to target is at most `watchBand` (0.15)
- **alert** otherwise
- **no_target** when a metric exists but `kpi-targets.json` defines no target for it. Report it
  as a definition gap and propose a target; never read it as "on track", and never propose work
  to move a number that nothing has agreed a goal for.

The latest values come from the same artifacts the panel imports (`citation-report.json` rates
per engine and overall, brand mention rate). Spec/strategy freshness uses the shared band:
`on_track` at `freshDays.onTrack` (30) days or newer, `watch` to `freshDays.watch` (90),
`alert` beyond. Where the summarize output flags a trend across 3+ frozen-spine runs, state
it; where there are fewer than 3 runs, say "no trend claim possible yet".

**Plan vs actual.** For every objective in the operating plan, take the flag of its metric by
the same rule. A manual measure takes its value from wherever the plan says it is counted, or
from the user, with the source named; it gets `no_data` when nobody has counted it. Then check
the plan's amendment triggers: an objective at `alert` in this review and the last one, a stale
`derived_from` pin on the plan, a workstream whose kill criterion has fired, a signal report
arguing the market changed direction, and any trigger the plan adds. Each one that fired becomes
a proposed amendment in Phase 4.

## Phase 3: State of belief

The status table says whether the numbers are moving. This says whether what we believe is still
true, and it runs first because an action list built on a belief that has already been contradicted
is confident work in the wrong direction.

Report, never repair. The registers below belong to `company-spec` and `strategy`; the output here
is the finding that one of those sessions needs to run.

**1. What we believe is true.** Assemble from the registers read in Phase 1, never from memory.
Group by evidence strength rather than by document:

- *Well evidenced*: rows carrying `[S#]` citations or a research verdict that renewed them, and
  decisions in the spec's Decision Log or in `strategy.md` that a later document has not disturbed.
- *Believed on evidence, recently corrected*: anything a research document changed since the last
  briefing. Say what it used to say, because a reader who acted on the old version needs to know.
- *Believed and unproven*: every claim whose proof today is `[Assumption]` with no artifact. A
  claim goes here however confidently `strategy.md` states it. This group is usually the largest
  one early in an engagement, and saying so out loud is the honest read of where the company is.

**2. Open questions.** Take `company_specification.md`'s `## Open Questions` together with the tests
in `strategy.md`'s Validation & Measurement section, whose kill criteria have not been reached and
which are therefore open questions with a name attached. Group by *what would close each one*
instead of by which document holds it. Buyer questions close with buyer calls; competitor questions
close with research; pricing questions close with a pricing test. The regrouping is the value: it
turns two overlapping lists into a short list of things to go and do, and those things feed Phase 4.

**3. Standing concerns.** The register nothing else in this repo keeps, which is why this skill
derives it every time rather than reading it from a file. Build each concern from recorded
evidence and name what would retire it. The places to look:

- Proof gaps: every `strategy.md` pillar whose proof artifact is still `[Assumption]`, and every
  claim the site makes with no artifact behind it. `uv run .cline/shared/scripts/gtm.py site-read
  --site website` prints what the site claims, in about 3KB, which is the list to check against.
- Tests whose kill criterion has been met or is close. Every test in `strategy.md`'s Validation &
  Measurement section carries one; check each against what the artifacts now say. A kill criterion
  the company itself set, met, and nobody acted on is the sharpest concern available, because the
  strategy already agreed it would matter.
- Competitors named in a decision document with no Source Ledger row. A position argued against a
  rival nobody has researched is an intention, not a plan.
- Channels that came back empty, and metrics flagged `alert` or `no_target`.
- Actions still `open` in the ledger past the date their workstream should have delivered them,
  carried from Phase 0.

Rank concerns by damage if real, not by how likely they are to come up. Do not soften one to keep
the briefing balanced, and do not invent one to fill the section: an engagement with three real
concerns has three.

### The staleness check that matters

`spec.assumptions_due_renewal` already flags a row nobody has looked at in 180 days, and the
dashboard shows the same flag. The failure that target cannot see is a row that is **fresh by date
and wrong by evidence**: newer research reaches a verdict against it and the ledger still reads
`open`, because applying the verdict was correctly deferred to a `company-spec` session that has
not run yet.

So ask both questions of every Assumption Ledger row:

1. Is it past its renewal date? The dashboard answers this one.
2. Does any research document dated after the row's `Renewed` date reach a verdict on it? The
   newest signal report is the most common such document and the easiest to miss, because
   `wiki` deliberately never edits the spec: everything it concluded about the category is
   sitting in `## What this means for us` waiting for a session that has not run. If so,
   put the row's recorded status and the verdict side by side and name the file that holds the
   verdict. Everything reading the spec until that session runs (this briefing, the control
   panel, a `client-update`) is reading the stale side, so say which consumers are affected.

Report a disagreement between `strategy.md` and `company_specification.md` the same way. The
strategy is the decision of record and the spec is the evidence twin; a contradiction between them
tells you which session needs to run and is not something to settle here.

One mechanism records such a disagreement rather than leaving it to be rediscovered, and it is
cheap to read. `gtm.py verify` warns when a document's `derived_from`, `spec_ref`, `strategy_ref`
or `brand_kit_ref` no longer matches what those files say, which catches the disagreement nobody
wrote a row for. Run it across every document that carries a pin, the operating plan and its
sub-plans included, and report what it says: an unqueued stale pin is worse than a queued one,
because nobody has decided anything about it yet.

Present all three reads in chat before moving on, and let the user challenge them.

## Phase 4: The briefing

Present, in chat:

1. **The `<today>` sweep and the category**: pull the newest `research/<slug>/wiki/signal-report.md`
   (its `## What this means for us` and any signals bearing on the committed category) into a
   short read of what this run's sweep implies for the category and for named competitors:
   validation, erosion, or both. If no signal report is newer than the last briefing, say so in
   one line instead of re-summarizing the same one twice.
2. **Status table** mirroring the dashboard: one row per target (metric, value, target, flag),
   plus freshness rows. Tables are exempt from verify's tagging rules, so keep the numbers here.
3. **Plan vs actual**: one row per objective, with the columns Objective, Metric, Target, Actual,
   Flag and By, flagged as Phase 2 computed.
4. **What changed** since the last briefing (or since the artifacts' dates): cache diffs, new
   sweeps, strategy/spec edits, shipped website work, and the ledger rows Phase 0 closed.
5. **Recommended next actions**, prioritized, as a table with the columns #, Action, Workstream,
   Owner, Evidence, Expected effect, Cost and Kill criterion. Owner is the owning skill
   (`geo-audit`, `content-radar`, `content-writer`, `website-builder`, `company-spec`,
   `strategy`, `brand-kit`, `wiki`, `update-check`, or direct `gtm.py` work). Workstream is the
   plan workstream the action serves, or `outside plan: <reason>`. An outside-plan action is
   allowed, and a run of them is an amendment signal worth saying out loud. Cost is a flag when
   the action spends API budget; Kill criterion is required when the action is an experiment.
   An earned-media action comes from `content-radar`'s findings or straight from
   `run_audit.py --summarize`'s `citation_sources_where_absent`: a third-party page the engines
   cite on our queries when they skip us, recurring across runs. Its route is honest inclusion
   (contributed data, a correction, a case put to the author), never a paid placement or a link
   exchange. Tag every prose claim: `[S#]` resolves against the spec's Source Ledger (do NOT embed a
   ledger in the briefing: `verify` falls back to `company_specification.md`'s); numbers read
   from artifacts get `[Inferred]` with the artifact path named on the same physical line
   (verify's tagging check is per line).
6. **Proposed plan amendments**: each amendment trigger that fired in Phase 2, the evidence, and
   the change proposed. These are proposals only. An amendment is applied in Plan mode, on the
   user's agreement, never by this briefing. If none fired, say so in one line.
7. **Next sessions**: the class C sessions to run next, in dependency order. Reconcile debt and
   stale decisions come first (`company-spec`, then `strategy`, then `cmo` Plan mode for an
   agreed amendment), then the Express and Execute sessions. Each entry names the skill, the
   action or ledger row it serves, and why it is due now.

Every standing concern from Phase 3 gets one of two things in the action list: an action that
retires it, or an explicit note that it stays open and why. A concern raised and then dropped
silently is worse than one never raised, because the briefing implies it was handled. Where a
concern is retired by a session rather than a task (a contradicted ledger row needs
`company-spec`, a met kill criterion needs `strategy`), the session is the action.

Debate the list with the user: challenge priorities against the plan and `strategy.md`, concede
uncertainty, and let the user cut or reorder. Do not write anything yet.

Last, draft the **Executive Summary**: two to four sentences, the elevator pitch of the latest
status. It is compression only, drawn from the sections above once they exist (the sweep and
category read, the state of belief from Phase 3, the plan's standing and the headline of the
action list), never a new claim. Tag it the same as everything else.

The control panel parses the written briefing by heading and column name. Keep "Status" in the
status section's heading and "actions" in the action list's heading, keep the action table's
Action, Owner, Cost and Kill criterion columns, and keep both words out of every other heading.

## Phase 5: Write and gate

Only on the user's approval, write `research/<slug>/cmo/<today>.md` in this order: the
Executive Summary, then the `<today>` sweep and category read, then the state of belief from
Phase 3 (the three reads, plus any stale-by-evidence rows the staleness check found), the status
table, the plan vs actual table, the what-changed summary, the final action list, the proposed
plan amendments and the Next sessions queue. The Executive Summary goes first: it is the part a
reader who opens the file and reads one paragraph should still see. The sweep and category
section follows it, ahead of the supporting detail, because it is this run's freshest read; state
of belief comes next and is still what the next briefing's Phase 0 compares against. Then run the
gate:

```bash
uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/cmo/<today>.md
```

A failure is the gate working: fix tags/citations/slop and re-run. Do not use `--links`
(briefings carry no ledger of their own; the spec's ledger was link-checked at the spec
level).

Then update the action ledger, `research/<slug>/cmo/actions.md`, creating it from the template on
first use: one `open` row per approved action, with the next unused `X` ID, and the closures
Phase 0 presented. Actions the user cut get no row. Apply the ledger's retention rule when it
applies. Hand the briefing, the ledger and any artifacts they cite to `content-review` for the
commit.

## Phase 6: Handoff

Close with the Next sessions queue and ask the user which to start. The first entry is usually
the one to run: the order exists because a later session built on a stale earlier one repeats
work. Changes to `kpi-targets.json` are never made silently: propose them explicitly, because the
dashboard's flags change the moment the file does, and outside Plan mode they wait for it.
Strategy-level disagreements go to a strategy session and spec gaps to a company-spec session,
each through the queue.
