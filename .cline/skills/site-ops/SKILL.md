---
name: site-ops
description: "Launch and run the measurement of a live public site: verify Search Console and Bing Webmaster Tools, install cookieless analytics and IndexNow-on-deploy, pull search, index-coverage and visitor data daily, and write a weekly report with a ranked improvement plan. Works on any site repo and any stack, by domain. Use when the user launches a site, asks how a live site is performing, asks for traffic, visitors, rankings, indexing or search-console data, or asks what to improve on a live site. DO NOT USE FOR: building or editing pages (website-builder, or the site repo's own skills), AI-answer citation sweeps (geo-audit), the marketing operating plan (cmo)."
compatibility: "Requires uv (Python 3.11+) and outbound network access. Each source is key-gated and skipped with a notice when its key is absent: GSC_SERVICE_ACCOUNT_FILE, BING_WEBMASTER_API_KEY, PLAUSIBLE_API_KEY. The optional daily pull job is macOS-only (launchd)."
metadata:
  author: eusholli
  version: "1.0.0"
---

# site-ops

A site that is live has two jobs left: be found, and be worth the visit. This skill measures both
and turns the numbers into a short list of changes the user chooses from. It has two modes:
**launch**, once per site, and **operate**, weekly for as long as the site runs.

All network work happens in `site_ops.py`, which ships with this skill and runs with `uv run`
(invariant 1). The model reads the bounded digest `report` prints, never the raw pulls. Never
re-implement a pull in a session: the script carries the quota guards, the back-fill and the
one-owner rule for each number.

```bash
S=".cline/skills/site-ops/site_ops.py"
uv run $S init --domain example.org --repo ../example --launched 2026-10-21
uv run $S check --site example.org          # launch gate, exits 1 on any failure
uv run $S submit-sitemap --site example.org
uv run $S pull --site example.org [--since 2026-10-21] [--source gsc bing]
uv run $S report --site example.org [--weeks 1] [--json]
uv run $S indexnow --site example.org /tools/x /changes   # manual fallback only
bash .cline/skills/site-ops/install-schedule.sh install example.org
```

Everything for one site lands in `research/<slug>/site-ops/<domain>/`: `site.json` (config),
`data/<source>/<date>.json` (daily pulls), `inbox/` (manual AI-report exports),
`reports/<date>-weekly.md` and `work/` (logs and the URL Inspection state).

## What can and cannot be automated

| | Bing and the IndexNow engines | Google |
|---|---|---|
| Tell the engine a URL changed | Yes: IndexNow from the site's CI after each production deploy, changed URLs only | No. Google does not take IndexNow, its Indexing API is limited to job postings and livestreams, and the sitemap ping was retired. Accurate `lastmod` and the submitted sitemap are the levers |
| Query and page performance | Yes, Bing Webmaster API | Yes, Search Analytics API |
| Index coverage | Yes, crawl issues | Yes, URL Inspection API, 2,000 checks a day per property |
| AI citation reports (Copilot, AI Overviews, AI Mode) | No API: export by hand into `inbox/` | No API: export by hand into `inbox/` |

Bing's own URL submission API is deliberately unused. IndexNow already reaches Bing, and sending
both submits every URL twice. `marketing-loop.md` records why bulk resubmission stays rejected.

## Launch mode

Run once, when a site goes public. The site repo may be a different repository from this one, with
its own rules, so this mode never edits the site repo from here.

1. **Init.** `site_ops.py init --domain <d> --repo <path>` writes `site.json`, mints the IndexNow
   key and prints the checklist. Confirm the Search Console property form: a site verified by DNS
   is a Domain property, `sc-domain:<domain>`, which `init` assumes; a URL-prefix property needs
   `--gsc-property https://<domain>/`. Confirm `bing_site_url` in `site.json` matches the site as
   Bing lists it.
2. **The user's account steps.** Walk the user through `references/launch-checklist.md`, part A:
   Plausible Business and its goal, the Google service account added as a Full user, the Bing API
   key. These need the user's logins; a session cannot do them.
3. **Site-side changes.** Make the list in `references/launch-checklist.md`, part B, in the site
   repo, under that repo's own `AGENTS.md` and skills, read before the first edit. The templates in
   `templates/` are the starting point for the IndexNow workflow and the Engaged event. Where the
   site repo is `website/` in this repo, `website-builder` makes the changes under
   `.clinerules/02-website.md`.
4. **Gate.** `site_ops.py check` until it exits 0. A FAIL names the integration and the reason.
5. **Baseline.** `submit-sitemap`, then `pull --since <launch date>`, then install the daily job.
   Search Console keeps 16 months, so a late baseline loses nothing on Google; Plausible starts
   counting only when its snippet ships.

## Operate mode (weekly)

1. Ask the user to drop any Bing AI Performance or Search Console generative-AI exports into
   `inbox/` as CSV. Optional; the report says when there are none.
2. Run `site_ops.py report`. If the newest data is more than two days old, run `pull` first: the
   Mac may have been off.
3. Write `reports/<YYYY-MM-DD>-weekly.md` with three sections:
   - **Numbers.** Unique visitors and the engaged share, by channel, against the week before;
     Google and Bing clicks and impressions; indexed pages against sitemap pages; AI-assistant
     referrals. Definitions are `references/metrics.md`; never restate a metric another way.
   - **What changed and why we think so.** Each claim names the evidence in the digest. A week of
     a few dozen visitors is noise: say so rather than read a trend into it.
   - **Improvement plan.** At most seven items, ranked by expected effect on the two goals. Each
     names the page, the change, the metric it should move, and the result by which we would call
     it a failure. The patterns that earn a place are in `references/metrics.md`, "From numbers to
     changes".
4. Show the user the plan. The user decides which items to do. A chosen item is implemented in
   the site repo's own session, and the next report says whether its metric moved.
5. Run `uv run .cline/shared/scripts/gtm.py verify --file <report>`. Put the Numbers section in a
   table, which the untagged-statistic check skips. A figure in prose carries `[Inferred]` and names
   the data it came from on the same physical line, as `cmo` does for the signal report:
   "Organic visitors rose 30% (site-ops report, week to 2026-11-02) [Inferred]".

## Rules

- **One owner per number.** site-ops owns every Plausible pull. `geo-audit` reads the `ai_30d`
  block from site-ops' newest Plausible file when a `site.json` exists for its domain, and calls
  the API itself only when none does.
- **Report emptiness as a finding.** No AI referrals is a lower bound, not proof of invisibility;
  JavaScript analytics never sees a crawler.
- **Stale company plans get raised, not fixed here.** If a report shows a goal the operating plan
  does not carry, say so in one line and point at `cmo`.
- **The privacy statement is part of the instrument.** A site whose privacy text no longer matches
  what runs fails launch, and a change to analytics changes the statement in the same commit.
