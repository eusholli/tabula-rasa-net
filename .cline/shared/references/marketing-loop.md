# The marketing loop

The engine's operating cycle, written down once: which area owns each stage, what each stage
leaves behind, how a stale stage shows up, and what may run without a human starting it. The
README keeps a short summary and points here. `campaigns` loads it in Plan mode and `performance`
in `review-week`; any session that needs to know what runs next can load it too. Rewritten for
the 2026-11 areas refactor, which replaced the spec, strategy and `cmo` stages with one company
document, a campaign plan and a weekly performance review.

## Stages

| Stage | Owner | Artifact of record | Fresh when |
|---|---|---|---|
| Sense | `wiki`, `content-radar` (intel) | `research/<slug>/wiki/signal-report.md`; `intel/radar/latest` | the signal report promoted 14 days ago or less, and no `signals/<date>.md` page is newer than it |
| Decide | `company` | `company.md` | `verify` passes on it, no signal-report proposal is left unapplied, and it does not contradict what `gtm.py site-read` prints |
| Plan | `campaigns` | `research/<slug>/campaigns/plan.md`; each `campaigns/<id>/campaign.md` | `status: approved`, today inside its `horizon`, and its `derived_from` pin on `company.md` current |
| Express | `brand-kit` | `brand-contract.md`, `website/src/app/globals.css` | `verify` reports no stale pin, and `design-check` exits 0 |
| Execute | `website-builder`; `content`; `social-ops`, `comms`, `lifecycle`, `outbound` | `website/`; `research/content/<date>/`; each channel's directory | `design-check` and `seo-check` exit 0, and every Calendar row in the plan dated before today has shipped |
| Measure | `web-measure`, `social-ops`, `lifecycle`; the Performance and Growth pages | `site-ops/<domain>/data/`, `social-ops/<domain>/data/posts/` and `data/audience/`, `lifecycle/data/audience/`, `geo-audit/citation-report.json` | the daily pulls ran, a follower snapshot is dated in the last seven days, and an Answers spine run sits inside the plan's review cadence |
| Review | `performance` | `research/<slug>/reports/<date>-week.md`, its `<date>-week.json` actions and `growth.json`, and the Friday Slack summary; `<date>-brief.md`, the lines Home opens with | a week review dated in the last seven days |

`gtm.py verify` already reports every stale pin in this table as a warning and names the skill
whose rules govern the fix. The session that sees the warning makes the fix, or raises it with the
user there; it waits for another session only when the user defers it. The freshness column adds
no new check. It lists what the week review reads, so a stage nobody has run lately shows up on
Friday instead of in hindsight.

Precedence among the documents: `company.md`, then `brand-contract.md`. The campaign plan sits
below `company.md`, beside the brand contract. It chooses what we do in the next ninety days
inside `company.md`'s What we are testing now, and never revises it. When the plan needs a
decision `company.md` does not hold, or contradicts one it does, `campaigns` says so. In a local
session it offers to settle it under the `company` skill's rules there and then; in a team run it
names a next step for `company` (`runtime-contract.md`). That part of the plan waits only if the
user defers it.

The site sits above all of them. `website/` is the statement of record, so a document that
disagrees with what shipped is the document that gets corrected, in the session that finds the
disagreement (`.clinerules/02-website.md` rule 2). `company.md` is the exception: it holds the
story and the buyers the site executes, so only a page that leaves its claims, pillars, terms or
buyers sends it a question. Nothing transcribes the site: what it says is read out of it with
`gtm.py site-read --site website`, which costs about 3KB.

## First run on a fresh instance

1. `company`: `gtm.py init`, then the interview that fills `company.md`. Everything else waits for it.
2. `wiki`: bootstrap the vault. Once a sweep or your clipped sources have filled it, produce the
   first signal report, so the next `company` session argues from what the market is saying.
3. `web-measure` Answers mode: a baseline spine run against the public domain as it stands today,
   so the first objectives in What we are testing now have a real baseline.
4. `campaigns` Plan mode: the first campaign plan, debated section by section until you approve it.
5. `performance` Targets mode: the targets for What we are testing now's objectives, in `kpi-targets.json`.
6. `brand-kit`: `extract`, then `init` or `import`. Long adversarial interviews; run them on
   Opus at high effort.
7. `website-builder`: builds the site from `company.md` and the brand contract.
8. `content-radar`, then `content`: the first findings file, and the first piece written from one
   of its briefs.
9. `performance` `review-week`: the first week review measured against What we are testing now.

Steps 6 to 8 follow the plan's workstreams. If the approved plan puts content ahead of the site,
content runs first; the plan decides the order, not this list. Run `update-check` weekly from day
one: it has no company dependency.

## The standing loop

Steady state runs Sense, Decide, Plan, Express, Execute, Measure, Review, and the review's findings
feed the next round of sensing and debate. The triggers:

| Trigger | What runs, in order |
|---|---|
| Weekly, while the category is young | `wiki` sweep and a fresh signal report; `update-check` |
| Every Friday | `performance` `review-week` (audience, who subscribed, what worked and next week's actions), and one Slack summary |
| Each weekday, if switched on | `performance` `brief`, the lines Home opens with (`brief-daily` in the roster) |
| The signal report argues the market changed direction | `company` adopts or declines its proposals, and settles any test whose kill criterion was met; then `campaigns` Plan mode if the plan's pin went stale |
| `gtm.py diff` shows competitor pages changed | `intel` updates `competitors.md` and the battlecard; `content-radar` turns the change into gaps and briefs; `content` takes the top brief in the newest radar findings |
| A harvest or sweep reports pages it could not fetch | `gtm.py blocked` shows the queue grouped by host. Incumbents that refuse every scraper are expected and get sourced from trade press; say so in the document rather than leaving the gap silent |
| `company.md` revised | `campaigns` Plan mode, because the plan's `derived_from` pin is now stale. If the queries we must win changed, the Answers spine changes too and trend continuity restarts |
| An amendment trigger in the plan fires | `campaigns` Plan mode, on your agreement |
| A campaign's stop rule fires | `campaigns` ends it, on your agreement, and the next week review says so |
| New site ships or a redesign lands | `web-measure` Answers mode to measure citation movement, and `gtm.py site-read --site website --write-llms` to regenerate the answer-engine files |
| Someone edited the site by hand | nothing: the site is the record. The next session that needs to know what it says runs `gtm.py site-read --site website` |
| Monthly | `web-measure` Audit mode and the Answers spine |
| Occasionally, and never in the trend spine | `web-measure` Answers calibration: a capture sheet, you ask the chat products by hand, and the answers are scored against the newest API rows |
| Quarterly, or when the plan's horizon ends | a full `company.md` revisit; `campaigns` Plan mode renews the plan for the next ninety days |
| Daily 07:00 (automatic), and whenever you clip sources | `wiki-scan` (launchd on a Mac, a systemd timer on the server) queues new `raw/` drops; say "ingest" in a `wiki` session to synthesize them |
| Before committing a session's work | `review`, Content scope for documents and research, Site scope for the site and its decision records |

## What may run without you: three classes

The agent team (`agent-team.md`) may start Class A and B runs on a schedule, and brings every
Class C run to Slack as an approval card. The scheduled jobs outside the team, the wiki's 07:00
`wiki-scan`, the daily `pipeline-pull` (`gtm-os.md`), `web-measure`'s daily pull and
`social-ops`' daily drafting run, are deterministic preprocessing and never a skill run. The
drafting run creates Buffer drafts and publishes nothing.

| Class | What it covers | How it runs |
|---|---|---|
| A, mechanical | free: `gtm.py validate`, `diff`, `blocked`, `changes`, `harvest` (it fetches pages), `wiki-signals`, `wiki-index --check`, `verify` pin warnings, `run_audit.py --summarize`, the daily pulls. Paid: `discover` with a search key, the Answers spine sweep, `deep-research --go` | The free ones run inline. The paid ones run only on your explicit go; in a team run they go through `request_external` and an approval card |
| B, delegable | `wiki` expert mode; `content-radar`; `performance` `review-week` | They write vault pages, findings or a report and never commit |
| C, human-gated | `company`, `brand-kit`, `campaigns` Plan mode, `website-builder`, `outbound`, publishing anything, sending any outbound batch or touch, the review commits | Never run unasked. A run names each as a next step, with the objective it serves, and starts one only on your go. In a local session your request is the go; in the team runtime the save waits for an approver |

The line between B and C is the decision of record. A class B run produces material a later
decision reads. A class C run is the decision, or ships it, and that stays with a person.

## Rules of thumb

- **Never execute against stale decisions.** When `company.md` changes, amend the plan and rerun
  the execution skills before measuring again, or the measurement reads a site and content that
  no longer say what you committed to.
- **The Performance page and the week review never diverge by construction.** Both read the same
  pulled files and `kpi-targets.json`. Use the page for a glance between reviews.
- **Sensing belongs to intel.** The community and X channels, and the read on what the market is
  saying, come from the vault and its signal report. `content-radar` and `company` read them and
  do not re-mine `voices` while a vault exists. Two sweeps of the same channel produce two
  accounts of the market that disagree, and nobody owns the difference.

## Not in the loop, and why

On 2026-09-10 we audited this loop against a practitioner's SEO checklist. Three items were
adopted: citation-source targets in `geo-audit` (now `web-measure` Answers mode), refresh-before-new in `content-writer` (now `content`), and four
lines in `website-builder`'s baseline checklist. The tactics below were rejected. They are recorded
here so nobody proposes them again without new evidence.

| Tactic | Why not |
|---|---|
| Domain-naming rules (keyword domains, letter limits) | An instance decision made once at company setup, not engine behaviour |
| Indexing services and bulk indexing requests | Submitting the sitemap is enough. A page a search engine declines to index needs a better page, not more requests. One exception, adopted 2026-10-28 at the user's request: `web-measure` sends IndexNow from the site's CI after each production deploy, for the URLs that deploy changed and no others. That is a change notice, not a request to index; paid services and resubmitting unchanged URLs stay rejected |
| Third-party SEO suites and a second analytics stack | Plausible and `web-measure` cover the Measure stage; a second source is a second number to reconcile |
| Mass AI-generated articles, kept if they get traction | Every published claim passes `verify` against the Source Ledger. Volume generation cannot, and it is the slop the gate exists to stop |
| Paid links, link exchanges, directory blasting, cross-linking every site we own | Each one buys the look of an endorsement. Earned inclusion is the route: contributed data, a correction, an honest case put to the author of a page the answer engines already cite |
| Product links dropped into social comments | Spam to any reader. A useful reply links only when the link adds something |
| Google Trends as a trend feed | The wiki's X, Hacker News and Reddit sweep is the trend channel, ranked against this company's lens |
| A social derivative of every post, published automatically | Out of scope by decision on 2026-09-10. Adopted in part on 2026-10-29 at the user's request, once someone owned distribution: `social-ops` drafts one post per canonical piece or site change, per channel, and pushes it to Buffer as a draft a person approves there. Still rejected: publishing without that approval, automated likes, reshares and comments, reposting a link on a timer, and Reddit answers written for promotion. Outbound prospecting to scored accounts is a different job and lives in the `outbound` skill (`gtm-os.md`) |

## Roadmap

- **Decay-driven refresh.** The Search Console layer it waited on now exists: refresh the pages
  whose clicks decayed before writing new ones, taking the list from the `web-measure` weekly report.
  Wiring that list into `content` write mode's Phase 0 is the open step; until then Phase 0 applies
  refresh-before-new by target query.

The Search Console measurement layer, deferred here on 2026-09-10, was adopted on 2026-10-28 as the
`site-ops` skill (now `web-measure` Operate mode), once a public site had traffic to measure: coverage and indexing, queries with
impressions but few clicks, pages sitting in positions 8 to 20, click decay, and visitor numbers and
quality from Plausible.
