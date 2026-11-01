# The marketing loop

The engine's operating cycle, written down once: which skill owns each stage, what each stage
leaves behind, how `cmo` tells a stale stage from a fresh one, and what may run without a human
starting it. The README keeps a short summary and points here. `cmo` loads this file in Plan
mode and in Review mode Phase 1b; any session that needs to know what runs next can load it too.

## Stages

| Stage | Owner | Artifact of record | Fresh when |
|---|---|---|---|
| Sense | `wiki` | `research/<slug>/wiki/signal-report.md` | promoted 14 days ago or less, and no `signals/<date>.md` page is newer than it |
| Adjudicate | `company-spec` | `company_specification.md` | `last_reviewed` inside the `freshDays` bands in `kpi-targets.json`, and no signal-report proposal left unapplied |
| Decide | `strategy` | `strategy.md` | `verify` reports no stale `derived_from` pin, and `strategy.md` does not contradict what `gtm.py site-read` prints |
| Plan | `cmo` | `research/<slug>/cmo/operating-plan.md`; launch and campaign plans under `cmo/plans/` | `status: approved`, today inside its `horizon`, and its `derived_from` pin on `strategy.md` current |
| Express | `brand-kit` | `brand-contract.md`, `website/src/app/globals.css` | `verify` reports no stale `spec_ref` or `strategy_ref` pin, and `design-check` exits 0 |
| Execute | `website-builder`; `content-radar` (gaps and briefs); `content-writer` (pieces) | `website/`; `research/content/<date>/` | `design-check` and `seo-check` exit 0, and every Calendar row in the plan dated before today has shipped |
| Measure | `geo-audit`; the control panel | `research/<slug>/geo-audit/citation-report.json`; `kpi-targets.json` | a spine run inside the plan's review cadence |
| Review | `cmo` | `cmo/<date>.md` briefings; the `cmo/actions.md` ledger | a briefing inside the plan's review cadence |

`gtm.py verify` already reports every stale pin in this table as a warning and names the skill
whose rules govern the fix. The session that sees the warning makes the fix, or raises it with the
user there; it waits for another session only when the user defers it. The freshness column adds no new check. It lists what `cmo` reads, so a stage
nobody has run lately shows up in the next briefing instead of in hindsight.

Precedence among the documents does not change: `company_specification.md`, then `strategy.md`,
then `brand-contract.md`, each winning over the next. The operating plan sits below `strategy.md`,
beside the brand contract. It chooses what we do in the next ninety days inside the committed
strategy and never revises it. When the plan needs a decision `strategy.md` does not hold, or
contradicts one it does, `cmo` says so in the briefing and offers to settle it under
`strategy`'s rules in the same session; that part of the plan waits only if the user defers it.

The site sits above all of them. `website/` is the statement of record, so a document that
disagrees with what shipped is the document that gets corrected, in the session that finds the
disagreement (`.clinerules/02-website.md` rule 2). `strategy.md` is the exception: it holds the
story and the buyers the site executes, so only a page that leaves its claims, pillars, terms or
buyers sends it a question. Nothing transcribes the site: what it says is
read out of it with `gtm.py site-read --site website`, which costs about 3KB.

## First run on a fresh instance

1. `company-spec`: the bootstrap interview. Everything else waits for it.
2. `wiki`: bootstrap the vault. Once a sweep or your clipped sources have filled it, produce the
   first signal report, so the first strategy session argues from what the market is saying and
   not from the spec alone.
3. `strategy`: category, positioning, message house, the buyers and the queries we must win
   the measurement skills use.
4. `geo-audit`: a baseline spine run against the public domain as it stands today. It measures
   the site before anything changes and gives the plan's first objectives a real baseline.
5. `cmo`, Plan mode: the first operating plan, debated section by section until you approve it.
   Its metric-backed objectives land in `kpi-targets.json` in the same approval.
6. `brand-kit`: `extract`, then `init` or `import`. Long adversarial interviews; run them on
   Opus 5 at high effort.
7. `website-builder`: builds the site from the two brand documents.
8. `content-radar`, then `content-writer`: the first findings file, and the first piece written
   from one of its briefs.
9. `cmo`, Review mode: the first briefing measured against the plan.
10. `client-update`: the first client report, on your approval only.

Steps 6 to 8 follow the plan's workstreams. If the approved plan puts content ahead of the site,
content runs first; the plan decides the order, not this list. Run `update-check` weekly from day
one: it has no company dependency.

## The standing loop

Steady state runs Sense, Adjudicate, Decide, Plan, Express, Execute, Measure, Review, and the
review's findings feed the next round of sensing and debate. The triggers:

| Trigger | What runs, in order |
|---|---|
| Weekly, while the category is young | `wiki` sweep and a fresh signal report; `update-check`; a `company-spec` revisit of one debated section |
| The signal report argues the market changed direction | `company-spec` adopts or declines its ledger proposals; `strategy` if a test's kill criterion has been met or the report contradicts a committed decision; then `cmo` Plan mode if the plan's pin went stale |
| `gtm.py diff` shows competitor pages changed | `company-spec` §7 touch-up; `strategy` if an assumption broke; `content-radar` turns the change into gaps and briefs; `content-writer` takes the brief the plan ranks first |
| A harvest or sweep reports pages it could not fetch | `gtm.py blocked` shows the queue grouped by host. Incumbents that refuse every scraper are expected and get sourced from trade press; say so in the document rather than leaving the gap silent |
| `strategy.md` revised | `cmo` Plan mode, because the plan's `derived_from` pin is now stale; then the execution skills run the amended plan. If the queries we must win in Buyers changed, geo-audit's spine changes too and trend continuity restarts |
| An amendment trigger in the operating plan fires | `cmo` Plan mode, on your agreement |
| New site ships or a redesign lands | `geo-audit` to measure citation movement, and `gtm.py site-read --site website --write-llms` to regenerate the answer-engine files. No `brand-kit` re-run is needed unless the brand itself changed |
| Someone edited the site by hand | nothing: the site is the record. The next session that needs to know what it says runs `gtm.py site-read --site website` |
| The plan's review cadence (monthly by default) | `geo-audit` spine sweep, then `cmo` Review mode |
| Occasionally, and never in the trend spine | `geo-audit` calibration: `--calibrate-sheet` writes a capture sheet, you ask the chat products by hand, `--calibrate-score <date>` scores the answers against the newest API rows |
| On your client-reporting cadence | `client-update` |
| Quarterly, or when the plan's horizon ends | full `company-spec` and `strategy` revisit; `cmo` Plan mode renews the plan for the next ninety days |
| Daily 07:00 (automatic), and whenever you clip sources | the launchd `wiki-scan` queues new `raw/` drops; say "ingest" in a `wiki` session to synthesize them |
| Before committing a session's work | `content-review` for the spec, strategy and research; `website-review` for the site and its decision records |

`cmo` is the reader that turns this table into work. Review mode Phase 1b checks which triggers
have fired, and Phase 6 writes them into the briefing's Next sessions queue in dependency order.

## What may run without you: three classes, all inside a session

Amended 2026-10-31: the user adopted an agent team (`agent-team.md`). Its runtime may start Class A
and B runs on a schedule or from the task queue, and it brings every Class C run to Slack as an
approval card. The classes below are unchanged and the team uses them as its autonomy rules. The
paragraph that follows records the doctrine for sessions a person starts.

Nothing in this loop runs on a timer. The no-cron doctrine in `.cline/skills/README.md` stands,
and so does the 2026-08-08 decision against scheduled report generation. The scheduled jobs that
exist, the wiki's 07:00 `wiki-scan`, the console's hourly transcript collector, the daily
`pipeline-pull` (`gtm-os.md`), `site-ops`' daily pull and `social-ops`' daily drafting run, are
deterministic preprocessing and never a skill run. The drafting run creates Buffer drafts and
publishes nothing. The classes below govern what `cmo` may do
inside a session you started.

| Class | What it covers | How `cmo` handles it |
|---|---|---|
| A, mechanical | free: `gtm.py validate`, `diff`, `blocked`, `changes`, `wiki-signals`, `wiki-index --check`, `verify` pin warnings, `run_audit.py --summarize`. Paid: `harvest`, the geo-audit spine sweep | Runs the free ones inline. Offers the paid ones with a cost flag and runs them only on your explicit go |
| B, delegable | `wiki` expert mode; `content-radar` | Offers them. On your go, loads that skill's `SKILL.md` and follows it in the same session. They write vault pages or findings and never commit |
| C, human-gated | `company-spec`, `strategy`, `brand-kit`, `cmo` Plan mode, `website-builder`, `outbound`, publishing anything, sending any outbound batch or touch, `client-update`, the review commits | Never runs them unasked. Names each in the Next sessions queue, with the action it serves, and once the briefing is written offers to start the first in the same session, loading that skill's `SKILL.md` on your go |

The line between B and C is the decision of record. A class B run produces material a later
decision reads. A class C run is the decision, or ships it, and that stays with a person in the
room. The person is already in the room, so a class C run waits for their go, not for another
session.

## Rules of thumb

- **Never execute against stale decisions.** When `strategy.md` changes, amend the plan and rerun
  the execution skills before measuring again, or `geo-audit` measures a site and content that no
  longer say what you committed to.
- **The dashboard and `cmo` never diverge by construction.** Both read the same artifacts and
  `kpi-targets.json`. Use the control panel for a glance between sessions and `cmo` for the debate
  about what to do next.
- **Sensing belongs to the wiki.** The community and X channels, and the read on what the market
  is saying, come from the vault and its signal report. `content-radar` and `company-spec` read
  them and do not re-mine `voices` while a vault exists. Two sweeps of the same channel produce two
  accounts of the market that disagree, and nobody owns the difference.

## Not in the loop, and why

On 2026-09-10 we audited this loop against a practitioner's SEO checklist. Three items were
adopted: citation-source targets in `geo-audit`, refresh-before-new in `content-writer`, and four
lines in `website-builder`'s baseline checklist. The tactics below were rejected. They are recorded
here so nobody proposes them again without new evidence.

| Tactic | Why not |
|---|---|
| Domain-naming rules (keyword domains, letter limits) | An instance decision made once at company setup, not engine behaviour |
| Indexing services and bulk indexing requests | Submitting the sitemap is enough. A page a search engine declines to index needs a better page, not more requests. One exception, adopted 2026-10-28 at the user's request: `site-ops` sends IndexNow from the site's CI after each production deploy, for the URLs that deploy changed and no others. That is a change notice, not a request to index; paid services and resubmitting unchanged URLs stay rejected |
| Third-party SEO suites and a second analytics stack | Plausible and `geo-audit` cover the Measure stage; a second source is a second number to reconcile |
| Mass AI-generated articles, kept if they get traction | Every published claim passes `verify` against the Source Ledger. Volume generation cannot, and it is the slop the gate exists to stop |
| Paid links, link exchanges, directory blasting, cross-linking every site we own | Each one buys the look of an endorsement. Earned inclusion is the route: contributed data, a correction, an honest case put to the author of a page the answer engines already cite |
| Product links dropped into social comments | Spam to any reader. A useful reply links only when the link adds something |
| Google Trends as a trend feed | The wiki's X, Hacker News and Reddit sweep is the trend channel, ranked against this company's lens |
| A social derivative of every post, published automatically | Out of scope by decision on 2026-09-10. Adopted in part on 2026-10-29 at the user's request, once someone owned distribution: `social-ops` drafts one post per canonical piece or site change, per channel, and pushes it to Buffer as a draft a person approves there. Still rejected: publishing without that approval, automated likes, reshares and comments, reposting a link on a timer, and Reddit answers written for promotion. Outbound prospecting to scored accounts is a different job and lives in the `outbound` skill (`gtm-os.md`) |

## Roadmap

- **Decay-driven refresh.** The Search Console layer it waited on now exists: refresh the pages
  whose clicks decayed before writing new ones, taking the list from the `site-ops` weekly report.
  Wiring that list into `content-writer` Phase 0 is the open step; until then Phase 0 applies
  refresh-before-new by target query.

The Search Console measurement layer, deferred here on 2026-09-10, was adopted on 2026-10-28 as the
`site-ops` skill, once a public site had traffic to measure: coverage and indexing, queries with
impressions but few clicks, pages sitting in positions 8 to 20, click decay, and visitor numbers and
quality from Plausible.
