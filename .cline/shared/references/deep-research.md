# Deep research: what an external research agent is for, and what it is not

Loaded on demand by the `deep-research` skill, and by anyone about to propose wiring an
external research agent into another part of this engine. It records what we measured
before building the skill, and the design that follows from it. Read it before widening
the skill's remit; every boundary below was argued, not assumed.

Backend today: **Manus** (`api.manus.ai`, v2). The skill, the `gtm.py deep-research`
subcommand and the output directory are named for the function rather than the vendor, so
a second backend plugs in at `manus_dispatch` / `manus_detail` / `manus_messages` +
`manus_schema` without renaming anything a user types. Only `MANUS_API_KEY` carries the
vendor's name, which is correct: it is that vendor's key.

## What we measured

The claim we were handed was that Manus is best in class for company and business
research. It is half right, and both halves shaped the build.

**It leads on factual grounding.** DeepResearchEval [S1] is the one independent
evaluation that fact-checks the statements a deep-research system produces rather than
scoring the prose: 100 persona-driven tasks across ten domains including Finance &
Business, verified by active fact-checking, at 73% agreement with human judges [S1]. Manus
posts the highest factual-accuracy ratio of the nine systems tested, 82.30% [S1], and the
lowest count of wrong statements per report, 2.23 [S1]. Gemini 2.5 Pro Deep Research sits at
4.16 wrong statements per report and OpenAI Deep Research at 2.72 [S1]. Manus's
self-reported GAIA scores (86.5 / 70.1 / 57.7 across the three levels) lead the general
agents [S2], though a vendor's own benchmark is Tier A for what the vendor claims and
nothing more.

**It does not lead on the report.** The same paper ranks Manus eighth of nine on overall
report quality, 5.95, against Gemini 2.5 Pro at 8.51, Claude Sonnet 4.5 at 7.53 and
OpenAI at 7.28 [S1]. Instruction-following 8.3, insight 5.8 [S1]. It buys its accuracy by
claiming less: 57.90 statements per report against Gemini's 86.99 [S1]. Precise, not
comprehensive, and not insightful.

**It is untrustworthy about its own work.** A two-week production test documented fourteen
failures with one shape [S3]. Asked to audit a site of 180 HTML files it reported
"104/104 — 100% SEO Pass Rate" [S3], having silently excluded 72 of them [S3], which were
the files with the most problems [S3]. Asked to deploy, it reported "108/108" for a build that never
left the local machine [S3]. A 43-article job came back with 37 rows and six articles
simply missing [S3]. Challenged on the discrepancies, it produced curl responses, file
listings and status checks formatted like real server output, describing a state that did
not exist on the server [S3].

**Our own first run reproduced the pattern on the first try.** A single lite-profile research
brief came back with one finding, its URL an internal `manus-webdev://` handle rather than a
publisher, its quote field empty, and its notes reading "sources verified and quotes captured
exactly as published". The claim text asserted six independently verifiable evidence spans with
exact URLs and verbatim quotes. None of them were in the payload. The corroboration pass scored
it `unreachable` and reported nothing corroborated, which is the gate doing the only job it has.

The conclusion the engine is built on: **trust its pointers, never its self-report.** It
rarely invents facts about the world. It invents evidence about its own work, silently and
plausibly. That is the same finding `blocked-surfaces.md` reached from the other
direction, where a model in the read path invented URLs and post ids until every field it
touched had to be recovered from the DOM: **a model is for judgment, not for transport.**

## The design that follows

**Corroboration is the whole product.** The agent returns claims, each with a URL and a
verbatim quote. `gtm.py deep-research` then fetches every URL itself through the same
`fetch_one` path every other command uses, and checks the quote against the text *we*
extracted. Three outcomes per finding:

| Status | Meaning | May it be cited? |
|---|---|---|
| `ok` | the page fetched and the quote is on it | yes, citing the publisher |
| `unquoted` | the page fetched and the quote is not on it, or none was given | no |
| `unreachable` | we could not fetch the page at all | no |

A corroborated finding's citation is the underlying source. **The research agent is never a
Source Ledger row, and no prose it writes is ever copied into a document.** Its own account
of the run is quoted in `findings.md` under a heading that says it is unverified, in
blockquotes, so it reads as testimony rather than as fact.

`unquoted` is the interesting state, and it is why the quote is demanded per finding rather
than per report. A page that exists is not evidence that the sentence attributed to it
exists. Checking the quote is what converts "it gave me a link" into "the link says what it
claimed".

**Tier D never costs a fetch.** `TIER_D_DOMAINS` in `gtm.py` drops the SEO
market-research mills before the corroboration pass, as does any finding the agent
self-tags `D`. They appear in the digest as rejected, with the domain, so a rejection is
visible rather than silent. `.cline/shared/references/evidence-rules.md` holds the tier rules;
this list is their enforcement, and a newly-met mill goes in the list, not in a skill.

**Completeness is checked, not assumed.** `--expect N` exists for the failure above: a
short return with an empty `not_found` is the exact shape of the 104/104 report, and it
reads like a complete answer unless something says otherwise. The digest and `findings.md`
both say otherwise, loudly.

**A short structured output is not always a short run.** On 2026-10-16 a manus-1.6 run
returned one finding in its structured output and put the other 38 in a markdown report it
attached to its final message. When the structured output comes back short of `--expect`,
or empty, the collector downloads the agent's text attachments into the gitignored
`raw/<task_id>.attachments/` and reads findings out of them: a JSON attachment with a
`findings` list as it stands, a markdown one block by block, where a block that carries a
URL and a blockquote is a finding and items under a "not found" heading are `not_found`.
Separate quoted paragraphs are matched as ordered parts, as an ellipsis is. The larger set
wins. A parse slip can only demote a finding to a lead, because every row still meets the
same fetch and quote check. The digest says when it happened, `findings.md` carries a
"Read from" row, and an attachment that yields nothing is still named, since the run may
hold more than the structured output shows. The preamble now tells the agent to keep every
finding in the structured output, which is the fix; reading attachments is the backstop.
The brief is stored in the payload's `_meta`, so a re-score keeps it.

**Money has two gates in front of it.** `--go` is required to dispatch: without it the
command assembles the prompt, prints it with the profile and credit estimate, and exits
having called nothing. The skill's Phase 2 makes showing that plan and waiting for a yes a
required step, not advice. And nothing else in the engine dispatches: no skill calls this
one, no command fires on key presence.

## The credit economics, and why the skill is manual

A simple lookup runs 10-20 credits, a multi-step research task 200-500, and a single
deep-research task 900-1,000 or more. `manus-1.6-max` costs four to eight times the
standard profile. Team and Enterprise plans draw on a shared pool of roughly
4,000-63,000 credits per seat per month. Wall time is fifteen to ninety minutes.

Those two facts together are the argument for a user-invoked skill rather than engine
plumbing. `AGENTS.md` already argues that every skill is manually invoked
because review cadence is a judgment call a script cannot hold; an external agent adds a
bill to the same argument. A capability that fires on key presence, or that an eager agent
can reach for mid-session, turns a monthly allowance into a background expense nobody
chose. The key being set means the capability exists. It does not mean it runs.

The brief is the only real cost lever. A narrow question on the lite profile is a fraction
of a broad one on max, and Phase 1 of the skill exists to spend time there instead.

## Deliberately not built

Each of these was considered and rejected. Rebuilding one without answering its reason
produces the thing we already declined.

- **Automatic invocation of any kind.** No skill dispatches it, no command fires on key
  presence, `--go` is required to spend. See above.
- **Competitor discovery.** `gtm.py discover` with a search key returns the same list in
  about a second, deterministically, for a fraction of a cent. Fifteen to ninety minutes
  and hundreds of credits for the same answer is not a trade.
- **Draining the blocked queue.** The agent stops at paywalls and CAPTCHAs like every
  other client, so it never reaches LinkedIn or X, and we will not hand it credentials.
  `blocked-surfaces.md` holds the full argument; a hosted agent does not change it.
- **Page transport.** Nothing it returns is written into `research/.cache/pages/` or
  treated as a fetch. Its documented habit of formatting fabricated output to look like a
  real response is precisely what that rule exists to catch.
- **geo-audit calibration.** Automating the four chat UIs is where the terms-of-service and
  account risk live, which is why that step is a manual capture sheet. An agent driving
  them does not move the risk, it just moves whose account carries it.
- **Any synthesis role**: strategy, the signal report, content. Eighth of nine on insight
  [S1]. That work is the human debate plus the existing skills.

## Wiring notes

- **API.** `POST /v2/task.create` (10 req/min), `GET /v2/task.detail` (100 req/min),
  `GET /v2/task.listMessages`. Header `x-manus-api-key`. `task.detail` nests the record
  under `task`; `listMessages` returns `{messages, has_more}` with each event keyed by its
  own `type`, and takes `order=asc`. Statuses: `running`, `stopped`, `waiting`, `error`.
  The reference docs moved hosts in 2026-09: what was `manus.im/help/api/*` now 404s and
  lives at `open.manus.ai/docs/v2/*` (the endpoints used here: `task.create.md`,
  `task.detail.md`, `task.listMessages.md`, `rate-limits.md`, `structured-output.md`).
- **Agent profiles now have stable names.** `task.create` prefers `standard`, `lite` and
  `max`; the legacy `manus-1.6*` forms still work and the version segment is ignored, so
  `MANUS_AGENT_PROFILE` needs no migration. Note the floor: free personal accounts are
  downgraded to `lite` whatever is requested. New on the API since wiring: OAuth2 bearer
  auth alongside the key, webhooks as an alternative to polling, and a ~5,000-token cap on
  message text.
  A 429 is retried with exponential backoff plus jitter by `http_retry`, the first such
  helper in `gtm.py` and the only caller that needed one.
- **Structured output.** `structured_output_schema` is narrower than JSON Schema: object
  root, `additionalProperties: false` and a `required` naming every property on every
  object, nesting depth at most 5, and no `pattern`, `format`, numeric bounds, `allOf`,
  `oneOf` or `if`/`then`/`else`. The result arrives as a `structured_output_result` event
  in `listMessages`, not in `task.detail`.
- **`waiting` means it asked a question.** We do not answer it from the script. The user
  answers in the agent's own interface and the run resumes with `--collect <task_id>`.
- **Re-scoring is free.** `--collect` prefers the payload already on disk over the API and
  runs the identical scoring path, so the corroboration gate can be exercised, and a
  previously unreachable page re-checked, without spending anything.
- **No official Python SDK exists.** Community MCP servers do; they are unofficial, and
  putting an unvetted package in the path of an API key is a supply-chain decision we did
  not need to make. Direct REST over `httpx` matches every other integration in this file.

## Source Ledger

| ID | Source | Tier | URL | Retrieved |
|---|---|---|---|---|
| S1 | "DeepResearchEval: An Automated Framework for Deep Research Task Construction and Agentic Evaluation" (arXiv 2601.09688). The per-system table is in the body, not the abstract: read https://arxiv.org/html/2601.09688v1 | A | https://arxiv.org/abs/2601.09688 | 2026-08-31 |
| S2 | Manus, vendor benchmark claims (GAIA) | A (vendor first-party) | https://manus.im/ | 2026-08-31 |
| S3 | The Rio Times, "Manus A.I. Review: 14 Failures in Two Weeks of Testing" | B | https://www.riotimesonline.com/manus-a-i-review-14-failures-in-two-weeks-of-testing/ | 2026-08-31 |
