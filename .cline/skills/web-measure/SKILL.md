---
name: web-measure
description: "Measure any live site in search and in AI answers, by domain, in three modes. Operate: launch the measurement (Search Console, Bing Webmaster Tools, cookieless analytics, IndexNow-on-deploy), pull search, index-coverage and visitor data daily, and write a weekly report with a ranked improvement plan. Audit: served page rules, AI crawler access, schema, trust pages, thin or near-duplicate pages and split queries, written as a ranked fix list, with optional DataForSEO keyword data. Answers: whether the company gets cited and how it is described in answer-engine responses across personas, stages and regions, logged to citation-report.json, with belief probes and the Plausible AI-referral pull. Works on a site built here and on one in its own repository. Use when the user launches a site, asks for traffic, visitors, rankings, indexing or search-console data, an SEO or GEO audit, why the site is not ranking or cited, keyword data, or an AI-visibility check. DO NOT USE FOR: building or editing pages (website-builder), the in-repo publish gate (gtm.py seo-check), per-campaign results (performance)."
compatibility: "Requires uv (Python 3.11+) and outbound network access. Every source is key-gated and skipped with a notice when its key is absent: GSC_SERVICE_ACCOUNT_FILE, BING_WEBMASTER_API_KEY, PLAUSIBLE_API_KEY; DATAFORSEO_LOGIN and DATAFORSEO_PASSWORD for keyword data, which spends money per call; at least one of ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_API_KEY, PERPLEXITY_API_KEY for the answers sweep. The daily pull runs on the server as the mkt-site-pull@ timer, which commits to main; the launchd job is for a company with no server."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Web measure

How the site is found, read and cited, and what on it stands in the way. This skill never changes
the site: a fix goes to whoever changes it, `website-builder` here or the site's own repository when
`company.md` declares `site_repo` (`.cline/shared/references/site-repo.md`). It merges `site-ops`,
`site-audit` and `geo-audit` (2026-11-22); each became a mode, and each mode's full method is its
reference file, unchanged.

## Pick the mode

| The user asks for | Mode | Load |
|---|---|---|
| a launch, traffic, visitors, rankings, indexing, search-console data, the weekly report, what to improve | Operate | `references/site-ops.md` (with `launch-checklist.md`, `metrics.md`) |
| an SEO or GEO audit, why a page is not ranking or cited, which pages to fix, keyword or competitor-ranking data | Audit | `references/site-audit.md` (with `seo-rules.md`) |
| AI-search visibility, whether answer engines cite or describe us correctly, the monthly check | Answers | `references/geo-audit.md` |
| how strong or weak the site reads against what we intend and what competitors say | Claims | `references/claims-audit.md` |

Load the one reference the request needs, follow it, and load another only when the request spans
two. The scripts sit beside this file:

```bash
uv run .cline/skills/web-measure/site_ops.py --help        # operate: init, check, pull, report
uv run .cline/shared/scripts/gtm.py site-audit --help       # audit
uv run .cline/skills/web-measure/run_audit.py --help        # answers
bash .cline/skills/web-measure/install-schedule.sh install <domain>   # daily pull on a Mac, only with no server
# on a server the daily pull is the mkt-site-pull@ timer: site_ops.py pull --publish, committed to main
```

## What every mode shares

- Data stays where each mode always wrote it: `research/<slug>/site-ops/<domain>/`,
  `research/<slug>/site-audit/` and `research/<slug>/geo-audit/`. The Performance page and the
  `performance` skill read the site-ops pulls.
- Plausible is pulled once, by Operate. Answers reads the AI-referral block from Operate's newest
  pull when the site has a `site.json`.
- Never invent a volume, a position or a citation rate. Every recommendation names its data (source,
  date range, figures) or is labelled as opinion.
- A page change on a site built here is a next step for `web`; on a site in its own repository it is
  a change-request file under `research/<slug>/site-audit/requests/`, as Audit describes.
- The keyword pull and the answers sweep call paid APIs: in an agent-team run they are Class C,
  so the run calls `request_external` with the command and the user approves it on a card.
