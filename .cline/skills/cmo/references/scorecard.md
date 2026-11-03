# The scorecard file

`research/<slug>/cmo/scorecard.json` is what the control panel's Scorecard page and Home page
show the user: the plan's objectives, where each stands, and the workstreams that move them. The
user reads it in plain words and never sees the operating plan's machine form, so this file
carries the reader's wording and the panel adds nothing to it but the measured figures.

Plan mode writes it when a plan is approved or amended, in the same approval as the plan. Every
briefing in Review mode rewrites `date` and any `manual` counts that changed. Nothing else writes
it.

## Shape

```json
{
  "date": "2026-11-03",
  "plan": { "version": 1, "approved": "2026-11-02", "horizon": "2027-01-31", "nextReview": "2026-12-21" },
  "objectives": [
    {
      "id": "O1",
      "name": "Grow the audience the weekly update reaches",
      "measure": "Unique visitors to the site, four-week average",
      "source": "site-visitors",
      "baseline": "59 visitors in the week to 1 November 2026",
      "target": "Growth in the four-week average. The figure is set at the review on 21 December 2026.",
      "by": "2027-01-31"
    }
  ],
  "campaigns": [
    {
      "id": "2026-11-17-launch-week",
      "name": "Launch week for the weekly update",
      "play": "Win the practitioner who searches first",
      "owner": "Campaigns",
      "from": "2026-11-17",
      "to": "2026-12-12",
      "serves": ["O1"],
      "status": "live",
      "result": "Not measured yet: the first piece ships on 17 November 2026."
    }
  ],
  "workstreams": [
    {
      "id": "W2",
      "name": "Measurement loop and campaign tagging: the weekly website report, campaign tags on every post link",
      "serves": ["O1", "O2"],
      "owner": "Search",
      "from": "2026-11-03",
      "to": "2027-01-31",
      "stop": "Stop and reopen positioning if the four-week visitor average grows in none of 8 weeks in a row."
    }
  ]
}
```

`id` values are the plan's own codes. They key the file and never reach the page.

`campaigns` lists each campaign plan under `cmo/plans/` that is approved and not yet past its end
date, plus any ended inside the last 28 days, with `status` one of `planned`, `live` or `ended`.
`play` is the play's heading in `strategy.md` section 10, as written there, never the slug the
plan's `play:` field carries. `result` is one
plain sentence with its date, rewritten at each review from the plan's Results section. The list
is optional, and an empty or missing one shows "No campaign is running" on the page.

## Where each figure comes from

`source` names how the panel measures an objective, so the figure is read from data and never
typed in:

| `source` | What the panel shows |
|---|---|
| `site-visitors` | the four-week average of weekly unique visitors, from the site report's analytics files |
| `search-impressions` | the latest complete week of search impressions, with the indexed share |
| `metric:<key>` | the latest value of a metric the console imports, such as `metric:geo.citation_rate.overall` |
| `manual` | the `manual` block: `{ "value", "counted", "note" }`, a count someone keeps by hand |

A `manual` objective is updated at each briefing from the count its owner keeps; `counted` is the
date of that count. An objective the panel cannot yet measure says so on the page; it never shows
an invented figure.

## Wording

Every string here is read by the user as written, so the reader rules apply: display names
("Search", "PR"), never agent ids; no paths, codes, skill names or tags. A workstream name keeps
the plan's agreed wording, with skill names turned into what they do ("the weekly website
report"). When that changes wording the user agreed, say so in one line when presenting the plan.

`kpi-targets.json` stays the flag contract for metric keys. An objective appears in both only when
its source is a `metric:` key, and the target there is the number the flag computes against.
