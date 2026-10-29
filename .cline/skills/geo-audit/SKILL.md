---
name: geo-audit
description: "Audit whether the company gets cited and how it gets described in AI-search/answer-engine responses (ChatGPT, Gemini, Perplexity-class models) across buyer personas, funnel stages and target regions, logging to a dashboard-ready citation-report.json with brand/competitor mention scoring, optional multi-turn belief probes, an optional Plausible AI-referral pull, and a trend reader. Use when the user asks to check AI-search visibility, run a GEO/AI-citation audit, see if the company shows up in ChatGPT/Perplexity answers, or asks for \"the ten-minute monthly check\" from company_specification.md §4. DO NOT USE FOR: what-to-do-next briefings built from these metrics (cmo), tracking what the market is discussing (wiki)."
compatibility: "Requires uv (Python 3.11+), outbound network access, and at least one of ANTHROPIC_API_KEY, OPENAI_API_KEY, GOOGLE_API_KEY, PERPLEXITY_API_KEY; PLAUSIBLE_API_KEY optional."
metadata:
  author: eusholli
  version: "1.1.0"
---

# GEO audit

Turns the manual "ask ChatGPT/Claude/Perplexity and eyeball it" check that
`company_specification.md` §4 describes into a repeatable, logged sweep: generate a matrix of buyer
queries from the spec, run them directly against native web-search-enabled provider APIs (Anthropic,
OpenAI, Google Gemini, Perplexity Sonar — each independently optional by API key; Microsoft Copilot
has no public API and stays a manual check) with the query's region applied where the engine supports
it, check whether the company's own domain gets cited, and append every result to a growing
`citation-report.json` time series. The sweep captures more than citations: every row also records
whether the brand was named in the answer text, a bounded excerpt of how the model framed it, and
which competitors were mentioned. Two optional layers extend the sweep. Belief probes (matrix
`probes`) run short multi-turn persona conversations whose follow-up turns add the constraints the
strategy says decide the deal, logging which vendor each model routes the buyer to once
constraints land (`belief-report.json`). The Plausible layer (key-gated) pulls real human
click-throughs from AI assistants into `ai-referral-report.json`, closing the loop between what
models say and what buyers click. A `--summarize` mode reads the log back as a trend digest. A
third, occasional mode calibrates the instrument: `--calibrate-sheet` and `--calibrate-score`
compare the provider APIs against what a person is actually shown in the chat UIs, captured by
hand and scored by machine, outside the trend spine.
**Every invocation is a fresh sweep, manually
triggered** — no cron, no bootstrap/revisit branching. The implementation ships with this skill:
`.cline/skills/geo-audit/run_audit.py`, run with `uv run`, and every phase below invokes it by
flag. Never re-implement it. A fresh implementation loses the `--max-calls` cost guard, the
per-engine key gating that lets a keyless provider be skipped instead of failing the run, and the
report shape the control panel reads.

## Phase 1 — Ingest context

**If `company_specification.md` does not exist, stop and route the user to `company-spec`.** An
audit of a company with no spec spends API budget on queries nobody can act on. Only when the user
explicitly asks for a dry run of the pipeline, generate a clearly-labelled mock version with
placeholder data for every input below (mark every value as `MOCK` so a real run is never confused
with test output), use `slug: mock-company`, and skip the command below, which would fail on the
missing file.

Otherwise read the frontmatter and the sections this audit acts on, not the file whole:

```bash
uv run .cline/shared/scripts/gtm.py spec --frontmatter --sections 1 3 4 7
```

`--frontmatter` is what carries the `slug:` field, the same field
`.cline/shared/scripts/gtm.py` keys every other command's output path on. Four sections, which between them
supply every input below: company overview and the brand's own name variants (§1), market and audience for
the regions (§3), ICP search behaviours and the query map for the terms, personas and funnel stages
(§4), and the competitive landscape for the competitor table (§7). Nothing below reads §2, §5, §6,
§8 or §9, and the evidence ledgers now live in `research/<slug>/spec/`, which no part of a citation
audit opens. If an input turns out to be missing,
`uv run .cline/shared/scripts/gtm.py recall <terms>` names the file and line that holds it: read
those lines, not another whole document.

In the instance this was measured on, that is about 15KB against the 63KB the whole file cost before
the 2026-09-27 split, and §7 alone is 6.7KB of it. The competitor table and the query map are what
this audit measures against, so they are not the place to save further bytes.

Extract the four query dimensions (search terms, personas, stages, regions) and the three
scoring inputs (what the site says, brand aliases, competitors). These rules are outcome-based, not a rigid parser tied to one company's
exact headings — a spec revision or a different company's spec will phrase things differently:

- **Search terms.** If `strategy.md` exists at repo root, the "queries we must win" table in its §8
  Buyers (`spec --sections 8 --file strategy.md`)
  supersedes everything below — those are the committed queries to win; pull them verbatim.
  Otherwise prefer an explicit buyer-question / search-behavior table if the spec has one
  (§4's "AI-search query map" and "Tracked metric" sections are exactly this — their verbatim
  questions are hand-authored, higher-signal than anything synthesized, and should be pulled in as-is
  in Phase 2 rather than only used as a seed). If neither exists, derive candidate terms from the
  company's stated product category and core differentiation claims.
- **What the site actually says.** Run `uv run .cline/shared/scripts/gtm.py site-read --site
  website` and read the digest, about 3KB. The site is the company's statement of record, so its
  headings and claims are what an engine has to work from, and a query the site gives an engine
  nothing to answer is a finding in its own right. A page worded differently from `strategy.md`
  is an execution choice and owes nothing. Where a page makes a claim the strategy has not decided,
  or no page answers one of its queries we must win, note it for the digest rather than fixing it
  here.
- **Brand aliases.** The name variants a model might use in prose (e.g. "Acme-Corp", "Acme Corp",
  "AcmeCorp"). They drive mention scoring in Phase 4; if absent, the matrix defaults to the target
  domain.
- **Competitor table.** Name, text aliases and domains per competitor, from the spec's
  competitive section and/or `research/<slug>/work/discover.json`. Powers competitor-mention
  scoring and the share-of-citation digest.
- **ICP personas.** From an ICP/persona/segment table, or the row labels of a persona × funnel-stage
  matrix if present.
- **Pipeline stages.** From the column labels of a persona × funnel-stage matrix if present (e.g.
  Problem-aware / Evaluating / Justifying / Deciding). If no such matrix exists, default to a generic
  Awareness / Evaluation / Decision set — and flag it in the digest as a default, not something
  derived from the spec.
- **Target regions.** From explicit sales-territory, market or customer-geography signals (regional
  sales leadership, named customer countries, a stated market-focus section). Resolve any broad
  multi-country label (APAC, EMEA, CALA, etc.) to a small representative set of ISO 3166-1 alpha-2
  country codes rather than treating it as one opaque string — each engine's localization (where
  supported, see Phase 3) takes a single country per call, so a region label that silently collapses
  to one arbitrary country loses coverage. If the spec has no geographic signal at all, default to
  the company's HQ country plus one generic global fallback, flagged as a default.

## Phase 2 — Generate the query matrix

Combine the four extracted dimensions into natural-language questions, e.g.:
*"What are the best [Search Term] solutions for [ICP Persona] evaluating options in [Region]?"*

Fold in any verbatim spec-authored queries found in Phase 1 alongside the synthesized ones.

Tag every query with its role via an optional `"kind"` field. The **trend spine** is the fixed set
of verbatim tracked queries (the queries we must win in strategy.md's Buyers section plus the spec's own tracked-metric
questions) that runs identically every sweep and is the only legitimate basis for trend claims.
The **exploration set** (the synthesized persona × stage × region matrix) may rotate freely.
Entries without `"kind"` default to `"exploration"`. This split exists because single-run citation
rates are unstable: prompt wording alone can move measured share of voice by double digits (see
"Reading trends" below), so only a stable spine supports run-over-run comparison.

A third kind, **`entity`**, asks about the company by name: a fixed handful of branded queries
such as "What is <brand>?", "Who founded <brand>?", "<brand> vs <top competitor>" and "How much
does <brand> cost?", built from the Phase 1 brand aliases and kept verbatim run to run. They test
whether an engine describes the company correctly, not whether it finds it, so a branded query
always naming the brand would inflate the headline rates: `--summarize` keeps `entity` rows out of
every rate and lists their latest `mention_excerpt` per engine instead. Read each against the About
page's key facts (`website-builder/references/geo-seo-and-analytics.md`, "The About page"). A wrong
founder, category or price is a finding. They are the About page's kill criterion: if the answers
are no more accurate two spine runs after the page goes live, the page gets no more effort.

`matrix.json` may also carry `"brand_aliases"` and `"competitors"` (both from Phase 1) plus
`"probes"`. A probe is a persona, an optional region, and an ordered list of turns: open with the
buyer's category question, then add the constraints the strategy says decide the deal (strategy.md's
doors, its killer objections and the build-vs-buy alternative are the sources). Each probe turn
counts as one call against the budget below, and `--plan-only` reports probe turns separately from
queries.

Write `matrix.json` with an `"engines"` array naming which of `anthropic` / `openai` / `google` /
`perplexity` to dispatch to (plain engine names, not model slugs — model choice is a deployment-time
env var, see Phase 3) and the `"queries"` array.

**Before dispatching anything**, run `run_audit.py --plan-only` and read its stderr summary: it
reports both the raw requested count ((queries + probe turns) × requested engines) and the active
count ((queries + probe turns) × engines that actually have a key configured — see Phase 3's skip
behavior). The **active** count is
what matters for the budget: if it exceeds 40, stop and get explicit confirmation to proceed, or
narrow scope (fewer terms/personas/regions, or restrict to the spec's own verbatim tracked queries)
— these are paid, rate-limited APIs; never fire an unbounded cartesian product silently.

## Phase 3 — Localize and execute via native provider APIs

Dispatch each (query, engine, region) combination directly to that engine's own API — no aggregator.
Four engines have a native web-search-tool API; **Microsoft Copilot does not** (the consumer product
has no public API — the only programmatic approximation, Azure AI Foundry "Grounding with Bing
Search," requires provisioning a paid Azure resource and audits a different product surface than
copilot.microsoft.com, not a drop-in substitute). Copilot is therefore never dispatched by this
script — track it as a permanent manual check against copilot.microsoft.com, same as the original
monthly check this skill automates for the other four.

**Every engine is independently optional, gated on a key in `.env`.** `run_audit.py` resolves this
once per run, before any calls: a requested engine with no key set is skipped with a one-line notice
to stderr (`SKIP <engine>: <KEY_ENV> not set`) and the run proceeds with whatever engines remain — a
missing key never aborts the whole sweep. Only if *zero* requested engines have a key does the run
refuse outright.

| Engine | Endpoint | Auth | Trigger | Region support | Citation extraction |
|---|---|---|---|---|---|
| Anthropic | `POST api.anthropic.com/v1/messages` | `x-api-key` + `anthropic-version` | `web_search_20250305` tool — agentic, model decides whether to search | ✅ `user_location.country` | `content[].citations[].url` on text blocks |
| OpenAI | `POST api.openai.com/v1/responses` | `Authorization: Bearer` | `web_search` tool — agentic | ✅ `user_location` on the tool | `output[]` message → `content[]` output_text → `annotations[]` `url_citation` |
| Google Gemini | `POST generativelanguage.googleapis.com/.../generateContent` | `x-goog-api-key` | `google_search` tool — agentic | ❌ no location parameter exists on this API | `candidates[0].groundingMetadata.groundingChunks[].web.title` (bare domain — see caveat below, **not** `.uri`) |
| Perplexity (Agent API) | `POST api.perplexity.ai/v1/agent` | `Authorization: Bearer` | `web_search` tool — required, and the request carries instructions demanding it, since the model otherwise answers from its own knowledge | ✅ `user_location.country` on the `web_search` tool | `output[]` `search_results` item → `results[].url`, narrowed to the ids the answer's inline `[n]` / `[web:n]` markers name |

**Gemini-specific trap (confirmed by a live test run, undocumented by Google):**
`groundingChunks[].web.uri` is an opaque `vertexaisearch.cloud.google.com/grounding-api-redirect/...`
wrapper, not the cited page's real URL — it never matches any real domain, so extracting from it
silently zeroes out every Google citation. `web.title` is reliably the bare registrable domain
instead (e.g. `"acme.com"`, not a page title) — `parse_google` wraps it as `https://<title>` so
the shared `normalize_domain`/`domain_matches` logic keeps working unchanged. If Google ever starts
returning genuine page titles instead, this will need revisiting.

Model selection is an env var (`ANTHROPIC_MODEL`/`OPENAI_MODEL`/`GOOGLE_MODEL`/`PERPLEXITY_MODEL`),
not something regenerated per run — `run_audit.py` falls back to a built-in current-generation
default per engine when unset. Model IDs drift; if results look stale, check the env var is pointing
at a current model before assuming the citation logic is broken.

`PERPLEXITY_MODEL` takes either shape the Agent API accepts, and the slash is what tells them apart:
a `provider/model` id (the default, `perplexity/sonar`) or a preset name such as `low`. The default
is the frozen id on purpose. Perplexity's presets are the better answer for a general application and
`low` is the documented successor to Sonar Pro, but each preset runs a third-party model underneath
(`low` currently runs `openai/gpt-5.6-luna`), so a preset here would relabel an OpenAI answer with
Perplexity's search index behind it as the perplexity row and partly duplicate the openai engine's
own rows. `GET https://api.perplexity.ai/v1/models` lists the ids the Agent API accepts. Every
perplexity row logs the model the response reports rather than the configured one, so a preset swap
underneath shows up in the log instead of hiding inside the API.

This engine moved from `POST /v1/sonar` to the Agent API on 2026-09-14, because Sonar Chat
Completions and its `sonar-pro` id are retired on 2026-09-27. The rows before and after that date are
not comparable as one trend line without saying so: the surface is still Perplexity's own model and
search index, but the request shape, the citation extraction and the answer's own citation style all
changed in the same step, and the `model` field records which side of the line a row sits on.

**Localization is CRITICAL and must not rely on a local VPN** — every engine's search runs
server-side, so a client-side VPN has no effect. Three of the four engines localize via a
`user_location` country parameter (see table); **Google Gemini has no location parameter at all** —
its results reflect whatever region Google's own infrastructure infers, not the query's target
region. `run_audit.py` tags every output row with `region_localized: true|false` and the digest
lists `region_localization_unsupported` so this gap stays visible rather than silently conflated
with a true regional miss.

**Caveat to design around:** Anthropic, OpenAI, Gemini and now Perplexity's `web_search` tool are
agentic — the model decides autonomously whether a search is needed, so a result with no citations is
ambiguous between "searched, not cited" and "never searched." Phrase generated queries to naturally
invite a live lookup (e.g. include "currently" / "right now" / "today") so invocation is reliable, and
note the ambiguity in the Phase 4 output either way. The perplexity request narrows this on its own
side: Sonar always searched, which is why it used to be the most reliable single signal in the sweep,
and the Agent API does not, so every perplexity call carries instructions requiring the tool call
before the answer. That is our instruction and not an API guarantee, so a perplexity row that returns
no citations is still checked against the raw sidecar's `output` array before it is read as a miss:
no `search_results` item means the model answered from its own knowledge and the row says nothing
about the index.

**Perplexity-specific trap (confirmed by a live test run, undocumented by Perplexity):** on the
Agent API, an answer does not cite its sources unless it is asked to. The same call that returned
three `search_results` blocks returned an answer with no citation markers at all, which left the
parser nothing to narrow the result set by and quietly turned *cited* into *retrieved*. So the
request carries an instruction requiring inline `[n]` markers, and the parser reads the cited subset
those markers name, falling back to the whole result set only when nothing resolves. Ten cited pages
out of fifteen returned is the difference between the two behaviours on a single query. The old
Sonar API did both jobs implicitly, which is why nothing in this file had to say so before.

**Probes run as fresh multi-turn conversations**, one per probe × engine, turns in order.
Anthropic, Gemini and Perplexity take the accumulated history in the request itself, each in its own
item shape; OpenAI's Responses API chains server-side via `previous_response_id` (the search tool and
region parameters are re-sent on every turn). If a turn errors, that probe stops there: a broken
conversation state makes later turns meaningless, and the partial record is kept with the error noted.

**Keep this out of the model's context.** Implement the dispatch loop as a single standalone
script/program invoked as one subprocess call — not as a sequence of individual per-query tool calls
inside the conversation. Only a bounded digest (call counts, citation rate, notable examples, which
engines ran vs. were skipped) should come back into context; raw HTTP request/response payloads stay
in the script's own working files.

## Phase 4 — Extract and verify citations

Each engine's `parse_*` function (Phase 3's table) normalizes its provider-specific response shape
down to a flat `extracted_urls: list[str]` before the shared domain-matching logic runs — the
per-provider parsing differences never leak past that boundary.

Resolve the target company domain and pass it explicitly via `--domain` (or leave it to
`run_audit.py`'s own `GEO_AUDIT_TARGET_DOMAIN` env-var fallback), in this order: a user-supplied
`--domain` argument wins if given; otherwise the env var; otherwise — since the script hard-fails
with neither — resolve it yourself from the most-cited Tier-A (first-party/vendor) domain in the
spec's own Source Ledger and pass it explicitly as `--domain`.

Match citations by normalized registrable domain (strip scheme, `www.`, and path/query) rather than
exact string equality, since a cited URL is almost always a deep link into a subpage, not the bare
domain — this logic is shared and provider-agnostic, applied identically after every engine's
`parse_*` step.

The same pass scores the answer text (schema v3): `brand_mentioned`, a bounded `mention_excerpt`
(the first sentence naming the brand: the framing worth reading run over run), and
`competitors_mentioned` from the Phase 1 table. Schema v4 also commits a bounded `answer_excerpt`
(the first ~500 chars of the answer, whitespace-collapsed) plus `answer_chars` (its full length),
so downstream readers can show what an engine answered without touching the raw sidecar. Full raw
responses never enter the committed report or the model's context: they land in a gitignored
sidecar `<output dir>/raw/<run>.json`, so a later belief-reading pass costs zero re-calls and
zero tokens.

## Phase 5 — Write dashboard-ready output

Append — never overwrite — to `research/<slug>/geo-audit/citation-report.json` (create the file and
its parent directory if absent). This mirrors where every other `gtm.py` command already routes
its output (keyed off the same `slug:` field), keeping it inside this company's data tree rather than
inside the skill's own engine folder — `.cline/` is shared/versioned across every company clone via
`git fetch upstream`, and a growing per-company log doesn't belong there.

Each new entry in the JSON array must match exactly:

```json
{
  "timestamp": "<ISO 8601>",
  "engine": "<anthropic|openai|google|perplexity>",
  "model": "<model slug actually used>",
  "pipeline_stage": "<stage>",
  "region": "<region label>",
  "region_localized": true,
  "persona": "<persona>",
  "query_text": "<the exact query sent>",
  "query_kind": "trend|exploration|entity",
  "citation_success": true,
  "extracted_urls": ["https://..."],
  "brand_mentioned": true,
  "mention_excerpt": "<first sentence naming the brand, bounded>",
  "competitors_mentioned": ["Contoso", "Fabrikam"],
  "answer_excerpt": "<first ~500 chars of the answer text, whitespace-collapsed>",
  "answer_chars": 2317
}
```

**Schema note:** the v2 shape replaced the single `"model_used": "<openrouter slug>"` field with
separate `engine`/`model` fields plus `region_localized`; v3 adds `query_kind`, `brand_mentioned`,
`mention_excerpt` and `competitors_mentioned`; v4 adds `answer_excerpt` and `answer_chars`. This
is an append-only historical log, not
a regenerable intermediate — old rows are never migrated, so a downstream reader (dashboard, script)
needs to handle all four generations coexisting in the same file. Unlike `research/*/work/`, this
file is not gitignored. Two append-only siblings live in the same directory: `belief-report.json`
(one record per probe × engine: persona, region, and per-turn brand/competitor/routing excerpts)
and `ai-referral-report.json` (one Plausible summary row per run). The `raw/` sidecar holding full
provider payloads IS gitignored (`research/*/geo-audit/raw/`).

## Reading trends: `--summarize` and the noise rule

`uv run .cline/skills/geo-audit/run_audit.py --output research/<slug>/geo-audit/citation-report.json --summarize
[--matrix matrix.json]` reads the append-only log and prints a trend digest: per query × engine
cited-runs across runs, overall and brand-mention rates, competitor rankings by cited domain and
by text mention, and a trend flag per query. It handles every schema generation in the file
(passing `--matrix` supplies the competitor table for domain mapping).

The digest also carries `citation_sources_where_absent`: over the trailing three runs, the
third-party domains cited on answers that did not cite us, competitor domains excluded, top ten
by count, each with its number of distinct queries and up to two sample URLs. These are the pages
already answering our buyer queries without us. `content-radar` and `cmo` read the list as
earned-media targets, and the route onto such a page is honest inclusion: contributed data, a
correction, a case put to the author. Paid placement and link exchanges are ruled out, for the
reasons `.cline/shared/references/marketing-loop.md` records. The noise rule below applies here
too: a domain seen in a single run is a lead, not a target.

The noise rule, grounded in measured sampling instability: a single synonym swap in a prompt moved
a brand's measured share of voice by up to ~17 percentage points and changed a third of the
vendors a model recommended (unusual.ai, 2026: https://www.unusual.ai/blog/ai-brand-monitoring and
https://www.unusual.ai/blog/every-aeo-geo-tool-on-the-market). Consequences: read single-run
changes as sampling noise, act only on shifts that hold across two or more consecutive runs (the
digest's SUSTAINED flags), never make trend claims from fewer than three runs, and keep the trend
spine's wording frozen. Cadence stays monthly, or after significant site/content releases,
manually triggered. Calibration output is not part of this: `--summarize` never reads it, and no
trend claim may cite it.

## Calibration: how far the APIs sit from what a person is shown

Occasional, never monthly, and never part of the trend spine. The sweep measures four provider
APIs with web search turned on. Buyers use the chat products, which are a different system with
different retrieval, different ranking and a signed-in history behind it. Nothing in the monthly
numbers shows the size of that gap, so this measures it directly, roughly once a quarter or after
a provider ships a visible change to its search behaviour.

The asking is manual and stays manual. That is where the terms-of-service and account risk live,
and running ten queries across five surfaces costs about twenty minutes. The repo already built
and threw away the automated version; `.cline/shared/references/blocked-surfaces.md` records why,
and anyone proposing to rebuild it reads that first. The scoring is automated, because that is
where the tedium and the mistakes are.

```bash
R=".cline/skills/geo-audit/run_audit.py"
O="research/<slug>/geo-audit/citation-report.json"
uv run $R --matrix research/<slug>/geo-audit/matrix.json --output $O --calibrate-sheet
# fill research/<slug>/geo-audit/calibration/<date>/sheet.md by hand, then:
uv run $R --matrix research/<slug>/geo-audit/matrix.json --output $O \
    --calibrate-score <date> --domain <target-domain>
```

`--calibrate-sheet` writes a blank capture sheet carrying the same frozen queries the sweep asks,
one block per query per surface (ChatGPT, Gemini, Perplexity, Claude, Copilot). Ask each query
verbatim: a reworded question scores against an API row that was asked something else. Use a
logged-out window or a temporary chat wherever the product allows one. Gemini does not, so its
rows are a signed-in session by construction and are not comparable to the rows beside them.
Paste the whole sources list, not a summary, because its domain names are what get scored. Skip
whatever you do not run: an empty block is reported as uncaptured, which is a finding, and is
never scored as a zero.

`--calibrate-score <date>` reads the sheet back through the same functions the API rows use, so a
disagreement is always a difference in what the surfaces said and never a difference in how the
two were read. It writes `calibration-report.json` and `calibration.md` under
`calibration/<date>/`, pairing each surface with the engine standing in for it (ChatGPT/openai,
Gemini/google, Perplexity/perplexity, Claude/anthropic) and reporting agreement on whether the
target domain was cited, agreement on whether the brand was named, the overlap of the two
cited-domain sets, and the domains each side names that the other never does. Copilot pairs with
nothing, so its capture is the only reading of that surface this repo will ever have.

Two hard rules. Nothing from a calibration run enters `citation-report.json` or is read by
`--summarize`: the trend spine is the frozen query set run through the APIs, and mixing a
hand-captured surface into it would make the series mean nothing. And a sheet of ten queries
supports a claim of the form "the API and the UI disagree substantially about where citations
come from"; it does not support a percentage, so do not quote one. `calibration.md` carries both
rules in its own honesty section, which is part of the output and never trimmed when reporting.

## Plausible AI-referral layer

When `PLAUSIBLE_API_KEY` is set, every sweep also pulls the last 30 days of human click-throughs
from AI assistants from the Plausible Stats API (`POST https://plausible.io/api/v2/query`,
filtered to Plausible's "AI Assistants" channel: ChatGPT, Claude, Perplexity, Gemini, Copilot and
others), broken down by source and entry page plus the conversion goal's count from that segment,
and appends a summary row to `ai-referral-report.json`. `--plausible-only` runs just this pull;
`--no-plausible` skips it. This is the real-world counterpart of the synthetic sweep: the sweep
samples what models say, Plausible shows what buyers clicked. The channel also covers Microsoft
Copilot, giving the one engine the sweep can never automate a passive data source.

Hard limits, always repeated when reporting: (1) the referral layer is a lower bound. Much
AI-answer consumption is zero-click and leaves no referral, so absence of referrals is not
absence of visibility; report emptiness as a finding, per house rules. (2) JavaScript analytics
sees no AI crawlers (GPTBot/ClaudeBot never execute it), so "what the models are reading" still
needs server-side logs (Vercel access logs, a manual check). (3) Plausible flags the Stats API
as a Business-plan feature; create the key in account settings under API Keys, and the site entry
plus (for goal attribution) a conversion goal must exist first. `PLAUSIBLE_GOAL` names the goal;
when it is unset, the goal query is skipped. `PLAUSIBLE_SITE_ID` defaults to the target domain. If the API rejects the
`visit:channel` filter, the script falls back to filtering `visit:source` against a built-in list
of known AI referrers and records the fallback in the report row.

When the domain has a `site-ops` configuration (`research/<slug>/site-ops/<domain>/site.json`),
the layer makes no Plausible call. It reads the `ai_30d` block from site-ops' newest daily pull
and records it with `(site-ops <date>)` in `filter_mode`. site-ops owns every Plausible pull for a
site it runs, so the AI-referral number is computed once; the goal attribution query is skipped on
that path.

## Reporting back

Summarize: total queries and probe turns run vs. the matrix size computed in Phase 2 (so a capped
run is visible as capped), which engines actually ran vs. were skipped for a missing key
(`engines_skipped` in the digest — call each one out by name, not just a count), overall citation
rate, brand-mention rate, the sharpest misses (queries where a competitor was cited and the
company wasn't) and any wins worth repeating, the competitor share-of-citation ranking, and the
output file paths. Add the belief-probe routing outcomes per persona (which vendor each engine
hands a constrained buyer to in the final turn, with the framing excerpts worth quoting) and the
Plausible highlights with the lower-bound caveat. Call out explicitly any dimension that fell back
to a default (Phase 1) rather than
being derived from the spec, any query where zero citations is ambiguous per the Phase 3 caveat, and
remind the user that Microsoft Copilot is never included in this automated sweep — it stays a manual
check against copilot.microsoft.com (its referrals do show up passively in the Plausible layer).
Read single-run changes as sampling noise per the Reading trends section: trends come only from the
frozen spine across runs. There is no `gtm.py verify` gate for this output —
`citation-report.json` is structured data, not prose with claims to tag. The report stays
uncommitted; `content-review` commits it.
