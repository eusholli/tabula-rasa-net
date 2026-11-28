# Metrics (web-measure, Operate mode): what each number means and where it comes from

Every number the weekly report shows is defined here once. A report that describes a metric in
other words, or computes it a second way, creates a second number to reconcile, which is the
failure `marketing-loop.md` rejects. Change a definition here, in the script, and nowhere else.

## The two goals

1. **Search and AI reach.** Whether search engines and AI assistants find the site, index it and
   send people to it.
2. **The number and quality of unique visitors.** How many people came, and whether they did more
   than glance.

## Visitors (Plausible Stats API v2, owner: web-measure Operate mode)

| Metric | Definition | Window |
|---|---|---|
| Unique visitors | Plausible `visitors` for the range. Plausible counts a visitor from a daily-rotating hash of IP and user agent, so one person on two days counts twice across a week of daily sums. The report therefore reads the rolling-week block, queried as one range, never a sum of days | Rolling 7 days ending yesterday, against the 7 days before |
| By channel | `visitors` by `visit:channel`: Organic Search, AI Assistants, Organic Social, Referral, Direct and the rest of Plausible's set | Same |
| By campaign | `visitors` by `visit:utm_source` and by `visit:utm_campaign`. Every own-domain link `social-ops` pushes carries `utm_medium=social`, its network as `utm_source` and the post's campaign, so this is the count of visitors each post sent. Buffer's impressions and clicks stay in `social-ops`; never add them to this | Same |
| Bounce rate | Plausible `bounce_rate`: the share of visits with a single pageview | Same |
| Visit duration | Plausible `visit_duration`, in seconds, averaged per visit | Same |
| Views per visit | Plausible `views_per_visit` | Same |
| Scroll depth | Plausible `scroll_depth` by `event:page`, the average deepest point reached on a page | Same |
| **Engaged visitors** | Visitors who triggered the `Engaged` goal. The browser fires it after a second pageview or 60 seconds with a page visible, holding its state in memory and writing nothing to the device (`templates/engaged.tsx`). **Engaged share** is engaged visitors divided by unique visitors, and it is the headline quality number | Same |
| Signups by source | Visitors who fired the goal named in `site.json`'s optional `signup_goal` (the signup form's success event), by `visit:source` and by `visit:utm_campaign`, beside each row's visitors. Conversion is signups over visitors; a source with visits and no signups reads 0%, and one with no visit figure is named with no rate. With no `signup_goal`, `pull` logs a skip and the report says how to add one | Rolling 30 days ending yesterday |
| AI-assistant referrals | `visitors` filtered to `visit:channel` AI Assistants, by source and entry page. Answers mode reads this block rather than querying Plausible | Rolling 30 days ending yesterday |

**Limits, stated in every report that leans on them.** A cookieless tool cannot tell a returning
visitor from a new one, or identify a person, and that is the price of having no consent banner.
Nothing in this data says who a visitor is: LinkedIn referrals and country are proxies for the
target buyer, and the report names them as proxies. AI referrals are a lower bound, because most
answers end without a click and some assistants send no referrer.

## Search (owner: web-measure Operate mode)

| Metric | Source | Definition |
|---|---|---|
| Google clicks, impressions | Search Analytics API, `dataState: all` | Property totals per day, which keep the anonymised queries that the query-by-page rows drop. Final data trails by two to three days, so the window ends three days ago and the last five days are re-pulled daily |
| Striking-distance queries | Same | Queries with an impression-weighted average position from 8 to 20 and at least 10 impressions over 28 days |
| Low-CTR pages | Same | Pages with 100 or more impressions and a click-through rate under 1% over 28 days |
| Decaying pages | Same | Pages whose clicks over the last 28 days fell below 70% of the 28 days before, from at least 10 |
| Index coverage | URL Inspection API | The latest verdict and coverage state per sitemap URL. Up to `inspect_per_day` URLs a day (default 200, quota 2,000), new and longest-unchecked first, so a site of a few hundred pages is fully re-read every day or two |
| Bing clicks, impressions | `GetRankAndTrafficStats` | Daily rows, last 7 days against the 7 before |
| Bing queries, crawl issues | `GetQueryStats`, `GetCrawlIssues` | The latest snapshot |
| AI citations | Manual exports in `inbox/` | Bing AI Performance and the Search Console generative-AI report have no API. The report shows the newest files' rows and says when there are none |

## From numbers to changes

An improvement-plan item earns its place when the digest shows one of these, and only then:

| Pattern in the digest | Change to propose | Metric that should move |
|---|---|---|
| An entry page with bounce above 70% on real volume | The first screen answers the visitor's question; links to the next page a visitor from that channel needs | That page's bounce rate, engaged share |
| A channel with volume and a low engaged share | Check what that channel's visitors land on; fix the landing page or the post that sends them | Engaged share for the channel |
| A striking-distance query | Title, description and H1 that state the query's answer; internal links from related pages | Position, then clicks |
| A low-CTR page | A title and description that make the click worth it, true to the page | CTR |
| A page discovered or crawled but not indexed | More internal links to it, and content that earns indexing; never a resubmission | Coverage state |
| A crawl issue | Fix the URL, or redirect it in the same commit | Crawl issue count |
| A decaying page | Refresh before writing anything new | Clicks back to the earlier level |
| Lost clicks, position fell | A ranking drop: compare the page with what now outranks it, and fix the content or the internal links, never the title alone | Position, then clicks |
| Lost clicks, position held, CTR fell | A click-through drop. If the query shows an AI Overview and the page holds positions 1 to 3, note it and change nothing: the answer is being read on Google. Otherwise test a title and description | CTR |
| Any pattern on a page edited in the last 60 days | Wait. Google has not finished re-reading the last change, and a second one makes both unreadable | The first change's metric, at day 60 |

Each item names the result that would make us stop: "if bounce on /tools/x has not fallen
a fortnight after the change, revert and try a different first screen". A week of a few dozen
visitors is noise, and the report says so instead of acting on it.

The edit date comes from the last commit touching the page in `site.json`'s `repo`, when that path
resolves on this machine, and from the page's sitemap `lastmod` when it does not. A ranking drop and
a click-through drop look the same in a clicks chart and take opposite fixes, so the report never
proposes one without saying which it is.
