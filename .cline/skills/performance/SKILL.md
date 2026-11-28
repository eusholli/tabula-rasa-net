---
name: performance
description: "Say how the work is doing, in numbers with dates. review-week reads the week's site visitors and sources, search impressions and clicks, followers and new subscribers by channel, who is subscribing by persona, each post scored against its channel's normal, and each campaign's posts and the visitors they sent, against company.md's What we are testing now, writes one dated report with next week's actions and one plain Slack summary. brief writes the few lines the console's Home page opens with, each weekday or when the user asks. Targets mode changes kpi-targets.json on the user's word. Use when the user asks how the week went, for today's brief or summary, how a campaign is doing, whether an objective is on track, or to set a target. DO NOT USE FOR: changing the campaign plan (campaigns), changing what we are testing (company), a site or answer-engine audit (web-measure)."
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
- A median from fewer than five posts is not a norm. Below five, a post's ratio to its channel's
  median is reported as a reading, never as a finding; a format or topic needs three posts behind
  it before it is called better or worse.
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
   uv run .cline/shared/scripts/gtm.py growth --write       # weekly rows: followers, reach, newsletter, site
   uv run .cline/skills/social-ops/social_ops.py report --score --json   # each post against its channel's median
   uv run .cline/skills/lifecycle/lifecycle.py report       # newsletter metrics and the audience line
   ```

   Visitors by `utm_campaign` join a campaign to its traffic. A post published outside Buffer
   is invisible to the pull: say so when a campaign's posts look short. `growth` writes
   `reports/growth.json`, which the console's Growth page reads; every null in it carries a
   note naming the pull or the file that would fill it.
4. **Write `research/<slug>/reports/<date>-week.md`**, eight short sections:
   - **What moved.** Each objective with a measured figure this week, against its baseline and target.
   - **What did not.** Each objective with no movement or no data, and why.
   - **Each live campaign.** Posts, reactions, clicks and visitors, and whether the calendar's
     pieces shipped on their date.
   - **Near a stop rule.** Any kill criterion in `company.md`'s "What we are testing now" or a campaign's `stop`
     that this week's figures bring within reach, with its date.
   - **Audience.** A `|` table, one row per channel: followers, new this week, posts, impressions
     and engagements, each against last week, and the file it came from. A channel with no count
     this week says what is missing (no LinkedIn export in the inbox, no X token) and gets no
     number.
   - **Newsletter audience.** New subscribers by persona this week against the last four weeks,
     the share in a target persona, signups and conversion by source over 30 days, and the source
     that brings the most target-persona subscribers. A source with visits and no signup is 0%; a
     source with no visit data is named and given no rate. An `unknown` or `other` persona is
     reported as such.
   - **What's working.** The top three and bottom three posts by ratio to their channel's median,
     each with one line on why (format, topic, the opening line), and the format and topic
     medians where three or more posts sit behind them. Posts under a day old or under the
     channel's `min_reach` are listed as not scored.
   - **Next week.** Two or three things to do more of, and three post ideas, each written as a
     next step for the agent that would act (`content` drafts, `campaigns` schedules), never as
     started work.
5. **Write the actions beside it**, `research/<slug>/reports/<date>-week.json`, so the console shows
   them as cards without parsing prose:

   ```json
   {"week": "2026-W48", "actions": [
     {"id": "a1", "kind": "do-more", "agent": "campaigns",
      "text": "<the Next week line, word for word>",
      "evidence": {"metric": "audience.x.engagements"},
      "prefill": "<the request the user sends to that agent, ready to edit>"}
   ]}
   ```

   `kind` is `do-more`, `post-idea`, `fix-data`, `target` or `stop-rule`; `evidence` names a
   `metric` key, a `post` id from `growth.json` or a `chart`. A `do-more` or `post-idea` text
   is copied from the Next week section; the others from wherever in the report they appear.
   The prefill names the agent's task and the figures it rests on. Nothing in it starts work:
   the console sends it only when the user presses Send.
6. **Gate.** `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/reports/<date>-week.md`.
   It also checks the actions file: each text in the report, each agent a real card.
7. **Summarise** in the run's closing message, for Slack: at most six lines, plain words, no
   tags (a source is named, never `[S#]`), one of them the audience line (followers and
   subscribers this week, and the target-persona share) with a pointer to the console's Growth
   page, ending with the one thing the user might decide.
8. **Next steps for `campaigns`.** This skill writes no campaign file. In the report, name a next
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
   - <When the audience moved this week: followers or subscribers gained, and who they were.>
   - <What ships next, and when.>

   ## For you

   <The one decision the user might take today, naming the area that would act on it, or "Nothing today.">
   ```

   At most five Summary lines, each one sentence; the audience line only when a count moved. A campaign is named by its plan name, an
   objective by its name. Each number keeps its tag on the same line, as everywhere
   (`[Inferred]` for a figure read from a pulled data file). The page strips the tags. Missing
   data is one line saying what is not counted yet, never a filled-in guess.
3. **Gate.** `uv run .cline/shared/scripts/gtm.py verify --file research/<slug>/reports/<date>-brief.md`.
4. **Close** with the headline sentence alone. The brief is read on Home, not posted in full.

## Targets mode

When the user agrees a target: show the diff to `kpi-targets.json`, write it in the same turn,
and set `"objective": "O<n>"` on each target an objective in "What we are testing now" measures. The panel's flags
change the moment the file does, so it is never edited without the user's word.

The audience keys the console's Growth page flags, each set only on the user's word with the
direction and date they give: `audience.<channel>.followers` (the channel key in social-ops
`site.json`), `audience.newsletter.subscribers`, `audience.newsletter.new_per_week` and
`audience.newsletter.target_share` (a share between 0 and 1).
