# SEO and GEO rules for a live-site audit

Loaded by `web-measure` Audit mode before it writes a report. Each rule names what `gtm.py site-audit` checks,
why it earns a place, and where the evidence comes from. A rule backed only by vendor or secondary
coverage says so. A report that leans on such a rule tags the claim `[Inferred]`.

The schema and metadata rules for a site built in this repo are
`website-builder/references/geo-seo-and-analytics.md`. This file does not repeat them. It covers
what any live site can be held to from the outside.

## The starting point

Google says AI Overviews and AI Mode have no extra requirements beyond ordinary search
fundamentals, and that their traffic is counted in Search Console's Performance report under
"Web" ([Google, AI features and your website](https://developers.google.com/search/docs/appearance/ai-features)).
So an audit spends its effort on being crawlable, indexable and worth citing. A tactic sold as
special AI optimisation needs its own evidence before it makes a fix list.

## Crawler access

| Token | Controls | A disallow means |
|---|---|---|
| `Googlebot` | Google Search, including AI Overviews and AI Mode | FAIL: the site leaves Google |
| `Bingbot` | Bing, and Copilot answers built on it | FAIL |
| `Google-Extended` | Gemini training and grounding in other Google systems, not Search ([Google](https://developers.google.com/search/docs/appearance/ai-features)) | WARN: a choice, keep it if it was decided |
| `OAI-SearchBot` | ChatGPT search results | WARN: the site cannot be cited there |
| `ChatGPT-User` | pages a ChatGPT user asks for | WARN |
| `GPTBot` | OpenAI model training | WARN: a training choice, not a citation block |
| `ClaudeBot`, `Claude-SearchBot` | Anthropic training, and Claude search results | WARN |
| `PerplexityBot` | Perplexity search results | WARN |

The audit also fetches the home page and one deep page as GPTBot, OAI-SearchBot, ClaudeBot and
PerplexityBot. Anything but a 200 fails, because CDN bot rules block by user agent far more often
than robots.txt does. The fetch uses a spoofed agent, and a CDN that verifies crawler IP ranges can
treat the real crawler differently, so the finding says where to look rather than claiming proof.

`nosnippet` and `max-snippet:0` keep a page's text out of AI features as well as out of snippets, and
`noindex` keeps it out of both ([Google](https://developers.google.com/search/docs/appearance/ai-features)).
A page in the sitemap that says `noindex` fails: the two contradict each other.

## Page rules

The served rules come from `seo-check` and are applied unchanged, so the two checks never drift:
one H1, a paragraph after it that an answer engine can lift (roughly 40 to 60 words, warned outside
25 to 120), JSON-LD present, a canonical link, OpenGraph tags, and the status-sentence scan. The
status-sentence scan was written for our own marketing copy. On a directory or reference site, a
phrase such as "has not published" may be accurate description, so weigh it before listing it.

Live-only additions: a `<title>` and meta description on every page, no title shared by two pages,
and a canonical that points at the page itself.

## Schema by page type

| Page | Expect | Level |
|---|---|---|
| Home | `Organization` or `WebSite` | WARN |
| Blog post | `Article` or `BlogPosting`, with an `author` that resolves to a `Person` carrying `sameAs` links | WARN |
| Any page two segments deep | `BreadcrumbList` | WARN, one line per family |
| Any | JSON-LD that parses | FAIL: an engine ignores a block it cannot parse |
| Any | `FAQPage` | information only |

`FAQPage` and `HowTo` are not levers. Google cut FAQ rich results back to well-known government and
health sites and removed HowTo results in 2023 ([Google Search Central blog](https://developers.google.com/search/blog/2023/08/howto-faq-changes)),
and later coverage reports FAQ results gone altogether (secondary sources only). Keep markup that
describes the page truthfully. Never add it for a rich result.

## Trust pages

The audit looks in the home page footer, or the whole page when there is no footer, for links whose
path or text names an about page, a contact or legal page, and a privacy page. It also checks that
every blog post names an author a reader or crawler can find. These are the cheapest signals that a
real organisation stands behind a site. The ChatSEO article argues that engines check them first
because they are cheap to read. That is vendor reasoning from two operators with no control group,
so treat it as `[Inferred]`. The check stays because each page costs an afternoon and helps every
human reader whether or not an engine reads it. An About page must carry only true facts: one with
invented history is worse than none.

## Generated pages

A family is every sitemap URL under one first path segment (`/tools/*`), when it has at least five
pages. For each family:

| Constant | Value | Meaning |
|---|---|---|
| `SA_SHINGLE` | 5 | words per shingle |
| `SA_TEMPLATE_SHARE` | 0.8 | a shingle on more than 80% of the family's pages is template and removed |
| `SA_THIN_MEDIAN` | 150 | a family whose median page keeps fewer unique words than this warns |
| `SA_THIN_PAGE` | 50 | a page with fewer unique words than this is named |
| `SA_DUP_JACCARD` | 0.8 | two pages sharing more than 80% of their unique shingles warn as near-duplicates |

The text is the page's `<main>` element without nav, header and footer. "Unique words" counts
shingles that survive template removal, so it is an approximation. It overstates pages built from
recombined fixed phrases ("not covered" across a phase grid), because each combination makes new
shingles. A low number is a reason to read the page; a high one is not proof of value.

Why it matters: Google defines scaled content abuse as "many pages generated for the primary
purpose of manipulating search rankings", unoriginal and of little value "no matter how it's
created", and doorway abuse as pages "created to rank for specific, similar search queries" that
are less useful than the final destination ([Google spam policies](https://developers.google.com/search/docs/essentials/spam-policies)).
Volume is not the violation. Unoriginal pages at volume are.

Two questions decide whether a flagged page stays, and a person answers them, never the check:
would a searcher who landed here read it, and is it more useful than the nine results beside it.

**Pace on a young domain.** When a domain under a year old publishes many pages a week, say so in
the report. The ChatSEO article suggests three or four a week until Google sends clicks on its own.
That is one operator's ceiling and goes in a report as opinion, not as a rule.

## Split queries

From Operate mode's Search Console pulls of the last 28 days: every query where two or more of our
URLs drew impressions, with each URL's impressions and average position. Two pages splitting one
query usually rank worse than one would. The fix is to pick the page that should answer it, sharpen
it, and point the other at it with an internal link. A merge or redirect is a site change and goes
through the hand-off like any other. On a site with a few dozen impressions a week, an empty list
means too little data.

## What we leave out, and why

- **llms.txt.** Served or absent is printed and never listed as a fix. Crawler logs show almost no
  requests for it and no measured effect on citation (secondary sources only). Keep it if the site
  has it; do not build one to rank.
- **Special AI-answer tactics.** Google says there are none for its AI features (above). A tactic
  without a measured result stays out.
- **Earned mentions.** Mentions on other sites track AI visibility more closely than backlinks do in
  vendor studies, which show correlation only. They are PR work, so they go to `comms`, not to the
  site.
- **Bulk resubmission.** `.cline/shared/references/marketing-loop.md` records why it stays rejected.
- **Self-ranking lists.** A "best tools" page that ranks us first is a page an answer engine cites
  for everyone on it except us, by the ChatSEO operators' account. Neutral order on our own pages;
  praise belongs on other people's.
