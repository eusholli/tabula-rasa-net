---
name: performance
description: "Say how the work is doing, in numbers with dates. review-week reads the week's site visitors and sources, search impressions and clicks, each campaign's posts and the visitors they sent, against company.md's What we are testing now, writes one dated report and one plain Slack summary. brief writes the few lines the console's Home page opens with, each weekday or when the user asks. Targets mode changes kpi-targets.json on the user's word. Use when the user asks how the week went, for today's brief or summary, how a campaign is doing, whether an objective is on track, or to set a target. DO NOT USE FOR: changing the campaign plan (campaigns), changing what we are testing (company), a site or answer-engine audit (web-measure)."
compatibility: "Requires uv (Python 3.11+). Reads the pulled data files; the pulls themselves need PLAUSIBLE_API_KEY, Search Console credentials and BUFFER_API_KEY, and degrade to a missing-data line without them."
metadata:
  author: eusholli
  version: "1.0.0"
---

# performance

Manually invoked, or run by the `performance` agent: `review-week` on Friday, `brief` each
weekday morning. It replaced the `cmo` skill's
Review and Week modes in the 2026-11 areas refactor. It reads the same files the panel's
Performance page reads, so the summary and the page never disagree.

Ground rules:

- Every figure names its source file and the days it covers, on the same line. Missing data is
  reported as missing, with the pull that would produce it.
- One week is not a trend. A figure that moved once says so. A GEO citation trend needs at least
  three runs of the frozen query spine.
- Silence is data: a channel with no posts or no visitors is reported empty, never filled from
  sentiment.
- This skill decides nothing. A result that argues a change names the agent that would act
  (`campaigns` for the plan, `company` for what we are testing) as a next step; the user decides.
- It writes only `research/<slug>/reports/` and, on the user's word, `kpi-targets.json`.

## review-week

1. **Read what we are testing.** `uv run .cline/shared/scripts/gtm.py spec --sections "What we are
   testing now" --file company.md`: each objective, its measure, target, date and kill criterion.
2. **Read the campaigns.** Every `research/<slug>/campaigns/*/campaign.md` with `status: live`,
   the plan's Calendar for what was due this week, and `research/<slug>/campaigns/budget.md` for
   what each campaign has spent against its cap.
3. **Read the numbers**, script-first:

   ```bash
   uv run .cline/skills/web-measure/site_ops.py report      # Plausible visitors, sources, pages; Search Console
   uv run .cline/skills/social-ops/social_ops.py report     # each post's results, by campaign
   uv run .cline/shared/scripts/gtm.py funnel               # outbound pipeline, when gtm-os has data
   ```

   Visitors by `utm_campaign` join a campaign to its traffic. A post published outside Buffer
   is invisible to the pull: say so when a campaign's posts look short.
4. **Write `research/<slug>/reports/<date>-week.md`**, four short sections:
   - **What moved.** Each objective with a measured figure this week, against its baseline and target.
   - **What did not.** Each objective with no movement or no data, and why.
   - **Each live campaign.** Posts, reactions, clicks and visitors, and whether the calendar's
     pieces shipped on their date.
   - **Near a stop rule.** Any kill criterion in `company.md`'s "What we are testing now" or a campaign's `stop`
     that this week's figures bring within reach, with its date.
5. **Gate.** `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/reports/<date>-week.md`.
6. **Summarise** in the run's closing message, for Slack: at most six lines, plain words, no
   tags (a source is named, never `[S#]`), ending with the one thing the user might decide.
7. **Next steps for `campaigns`.** This skill writes no campaign file. In the report, name a next
   step for `campaigns` for each live or ended campaign whose Results this week's figures should
   update, with this week's report as its source, and one for any campaign whose spend in
   `budget.md` has passed its cap. The user decides whether `campaigns` runs them.

## brief

The executive summary the console's Home page opens with. Home shows the newest
`research/<slug>/reports/<date>-brief.md` as written, with evidence tags removed, so every line is
for a CEO reading it cold: plain words, no file names, no campaign ids, no agent ids.

1. **Read** what `review-week` reads in its steps 1 to 3, plus the newest `<date>-week.md` and the
   date of the newest market radar (`research/<slug>/intel/radar/latest/findings.md`). Do not
   re-pull: read what the last pulls left.
2. **Write `research/<slug>/reports/<date>-brief.md`**, today's date, replacing a brief already
   written today:

   ```markdown
   ---
   type: brief
   date: <YYYY-MM-DD>
   ---

   # <One sentence: where marketing stands today.>

   ## Summary

   - <What moved, with its figure and the days it covers.>
   - <What is at risk: a stop rule within reach, an objective off its target, a channel gone quiet.>
   - <What ships next, and when.>

   ## For you

   <The one decision the user might take today, naming the area that would act on it, or "Nothing today.">
   ```

   At most five Summary lines, each one sentence. A campaign is named by its plan name, an
   objective by its name. Each number keeps its tag on the same line, as everywhere
   (`[Inferred]` for a figure read from a pulled data file). The page strips the tags. Missing
   data is one line saying what is not counted yet, never a filled-in guess.
3. **Gate.** `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/reports/<date>-brief.md`.
4. **Close** with the headline sentence alone. The brief is read on Home, not posted in full.

## Targets mode

When the user agrees a target: show the diff to `kpi-targets.json`, write it in the same turn,
and set `"objective": "O<n>"` on each target an objective in "What we are testing now" measures. The panel's flags
change the moment the file does, so it is never edited without the user's word.
