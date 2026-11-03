---
name: site-audit
description: "Audit any live site for search and answer-engine readiness, by domain: served page rules, AI crawler access, schema types, trust pages, thin or near-duplicate page families and queries split across two URLs, then write a ranked fix list and hand each chosen fix to whoever changes the site. Works the same on a site built in this repo and on one managed in its own repository (site_repo). Optional keyword data (volume, difficulty, top results) from DataForSEO when its keys are set. Use when the user asks for an SEO or GEO audit, asks why a site is not ranking or not cited, asks which pages to fix, or asks for keyword or competitor-ranking data. DO NOT USE FOR: the weekly traffic and indexing report (site-ops), the monthly answer-engine citation sweep (geo-audit), building or editing pages (website-builder, or the site repo's own skills), the in-repo publish gate (gtm.py seo-check)."
compatibility: "Requires uv (Python 3.11+) and outbound network access. Keyword data needs DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD and spends money per call; without them every volume is n/a."
metadata:
  author: eusholli
  version: "1.0.0"
---

# site-audit

`site-ops` says how the site is doing and `geo-audit` says whether answer engines cite it. This skill
says what on the site stands in the way, page by page, and turns that into a short list of changes
the user chooses from. It reads the live site the way a crawler does, so it never needs the site's
source and never writes to it.

All fetching happens in `gtm.py` (invariant 1). The model reads the digest, never the HTML.

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G site-audit [--domain example.org] [--sitemap URL] [--limit N] [--json]   # exits 1 on any FAIL
uv run $G keywords --from gsc|strategy|file [--file q.txt] [--serp] [--max-calls N]
```

`site-audit` takes its URL list from the newest `site-ops` sitemap snapshot for the domain. When
there is none it reads the sitemaps `robots.txt` declares, then `/sitemap.xml`; `--sitemap <url>`
overrides all three. It reads `research/<slug>/site-ops/<domain>/data/gsc/` for
the split-query check, so a site `site-ops` measures gets that check for free. Each page is cached
in `research/.cache/site-audit/` and re-fetched with a conditional request, so a second run on an
unchanged site costs one 304 per page. Output lands in `research/<slug>/site-audit/`:

| Path | What |
|---|---|
| `<date>.json` | the full audit result `site-audit` writes |
| `keywords/<date>.json` | what `keywords` writes, `n/a` where the provider gave nothing |
| `reports/<date>-audit.md` | the ranked fix list this skill writes |
| `requests/<date>-<page-slug>.md` | one change request per chosen fix, when the site lives elsewhere |

The rules each check applies, the thresholds, and the evidence for what this skill deliberately
leaves out are `references/seo-rules.md`. Load it before writing a report.

## Audit mode

1. Run `site-audit`. If the site-ops data for the domain is more than two days old, say so: the
   split-query section reads it.
2. Load `references/seo-rules.md`. Read each FAIL, then each WARN family, against it. A finding that
   the rules mark as low weight (llms.txt, FAQ schema) never makes the list.
3. Write `reports/<YYYY-MM-DD>-audit.md` with three sections:
   - **What the crawler sees.** A table: URLs, 200s, AI crawler access, schema types, trust pages,
     template families with their median unique words. Numbers sit in the table, which the
     untagged-statistic check skips.
   - **What stands in the way.** Each claim names the rule and the pages. Say plainly when a
     finding is a heuristic that may be wrong for this site, as the thin-page and status-sentence
     checks can be.
   - **Fix list.** At most seven items, ranked by expected effect on being found and being cited.
     Each names the page or page family, the change, the metric that should move (from
     `site-ops/references/metrics.md`), and the result by which we would call it a failure.
     A page edited in the last 60 days gets "wait" rather than a second change.
4. Show the user the list. The user decides which items to do.
5. Hand each chosen item off (below), then run `uv run $G verify --file <report>`.

## Gap mode (needs the DataForSEO keys)

1. `keywords --from strategy` for the queries `strategy.md` says we must win, or `--from gsc` for
   the queries where we already sit at positions 4 to 20. Add `--serp` only when the user wants to
   see who ranks, since it costs one call per query. `--max-calls` refuses a run that would spend
   more; raising it is the user's decision, so ask before you do (Class C).
2. For each query, decide create or optimise. **If any of our URLs already drew impressions for the
   query, propose changing that URL, never a new page.** A new page is proposed only where no URL of
   ours shows up, and it goes to `content` as a brief rather than to the site.
3. Without the keys, `keywords` writes `n/a` and the report says the volumes are unknown. Never
   estimate one, and never borrow a figure from a vendor blog.

## Hand-off

Every fix is made by whoever owns the site, under that repository's own rules.

- **Site built here** (`website/`, no `site_repo`): in a team run, end with a next step to `web`
  in the `report` tool, naming the report as `source`. In a person's session, the user runs `website-builder` on it.
- **Site in its own repository** (`site_repo` set): write one file per chosen fix at
  `requests/<YYYY-MM-DD>-<page-slug>.md` and name it in one line. The file carries the page, the
  change, the evidence (rule, numbers, date of the audit), the metric and the failure result, in
  the site repository's own words for its pages. It is written for that repository's next session
  to pick up, and nothing here edits that repository. `verify --file` gates it.
- **A fix that is not a page change**: an earned mention or a placement on someone else's list goes
  to `comms`; a missing piece of content goes to `content`.

## Rules

- **Never invent a number.** Every recommendation names its data: the source, the date range and
  the figures. A view the data does not show is labelled as opinion.
- **Never write under `website/` or the site repository.** This skill reports and hands off.
- **One owner per number.** Search and visitor figures come from `site-ops`' pulls, citation rates
  from `geo-audit`. This skill reads them and never pulls them again.
- **Report emptiness as a finding.** No split queries on a young site means too little data, not a
  clean bill.
- **Say when a check is a guess.** A spoofed crawler user agent is not the real crawler, and a CDN
  may treat them differently. The thin-page count measures text, not usefulness.
