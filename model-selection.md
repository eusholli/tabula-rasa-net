# Model and effort selection for the marketing skills

> Advisory note, written and price-checked 2026-07-25. Recheck quarterly, after any provider
> price change, and on 2026-08-31 when the Claude Sonnet 5 introductory rate ends [S1]. This is
> a reference note, not a skill artifact: no skill regenerates it. Citations resolve against the
> Source Ledger at the bottom.

## Team runs: the two-tier rule (2026-11-03)

The agent team's runs through Slack and the panel do not follow the per-skill table below. The user
set one rule on 2026-11-03: any step that needs quality runs on **Claude Opus 5.5 at medium effort**,
matching a local Claude Code session, and only a mechanical step runs on a cheaper model, **Claude
Haiku 5.5 at low effort**. Quality covers every skill whose output the user reads or decides on, the
change explanation on an approval card, the answer to a question about it, and the console. The
mechanical tier covers routing a message to an agent, `update-check` and `wiki` lint. A step that
could be either is quality. The tiers live in `control-panel/team/tiers.ts`, and `.env` can move a
tier to another model id. The table below still advises local sessions run by hand.

On 2026-11-12 the user trialled Sonnet 5.5 against Opus 5.5 on two content tasks (the ownership gap
register and a content radar run) and kept every quality step on Opus. Sonnet passed `gtm.py eval`
on both, at about a quarter of the cost, but covered less: fewer sources, no new ledger rows, and
evidence Opus found left out. The user counts depth as quality, so the scorer's pass is not enough to
move a skill. `npm run trial` and `gtm.py eval` stay for a later model; the trial terms then were:
`verify` clean and every quote and cited figure on its page, on every trial case, with strategy,
`company-spec`, brand-kit `init` and `reference`, `content-interviewer` and `video` held on Opus,
and non-Anthropic models trialled only on public-web work, per deviation rule 4.

On 2026-11-15 the user trialled a second agent harness, Strands Agents (`team/harness/strands.ts` in
the control panel), against the Claude Agent SDK, both on Opus 5.5 at medium through OpenRouter, on the
content radar case replayed from the 2026-11-12 base. The test was whether Strands with Opus matches
Claude Code with Opus; a cheaper model on Strands means nothing until it does. It did not match, and
the one permitted rerun, after a named fix, failed too.

| Run | Harness | Truth bar | Quotes on page / not | Sources cited | Words | Model cost, turns |
|---|---|---|---|---|---|---|
| cc-opus-1 | Claude Code | pass | 13 / 0 | 8 | 1530 | $1.26, 31 |
| cc-opus-2 | Claude Code | fail | 13 / 3 | 7 | 1556 | $1.23, 31 |
| strands-opus-1 | Strands | fail | 22 / 8 | 10 | 2143 | $1.82, 43 |
| strands-opus-2 | Strands | fail, and `verify` fails | 14 / 6 | 17 | 2536 | $2.54, 53 |
| strands-opus-3, after the fix | Strands | fail (one figure off its page too) | 33 / 3 | 11 | 2295 | $1.82, 33 |

Strands dug deeper, with more sources and longer findings, and was less accurate and dearer: every
Strands run broke the truth bar, at about one and a half to two times the Claude Code cost. We traced
the misquotes in strands-opus-1 to one cause: its WebFetch returns a page's raw text where Claude
Code's returns a summary, so the model quoted the full paper it read and cited the abstract page it
registered. The fix told WebFetch's caller to cite the URL it read. The rerun after it came closest:
`verify` clean, Claude Code's turn count, more than twice the quotes on their pages, and three
quotes and one figure off them. Under the trial terms a second fail stops the Strands work, so
teams stay on Claude Code and no tier moves. Two things keep that from being a verdict on the
port: Claude Code missed once too, so the truth bar is noisy at two runs a side, and the sandbox,
policy and cost capture matched on both agent harnesses (`npm run probe` passes under each). The
spike spent its $10 and the user raised it to $11 for the rerun.

The same day the user ran the other question, cheap OpenRouter models on Claude Code itself, through
OpenRouter's Anthropic-compatible endpoint, on the same case. Costs below are what the key paid.
The Agent SDK prices a model it does not know at Claude rates, about thirty times the real figure,
so its budget cap stopped four of the first runs before they wrote anything; the runner now prices
those models from OpenRouter's catalogue and the four were rerun.

| Run | Model | Truth bar | Quotes on page / not | Sources cited | Words | Real cost, turns |
|---|---|---|---|---|---|---|
| cc-particle-1 | Particle-1 | fail | 0 / 3 | 4 | 1324 | $0.09, 45 |
| cc-particle-3 | Particle-1 | fail (two figures off their page) | 8 / 0 | 11 | 2047 | $0.10 |
| cc-deepseek-2 | DeepSeek V4.1 Flash | pass | 11 / 0 | 6 | 1652 | $0.12, 48 |
| cc-deepseek-3 | DeepSeek V4.1 Flash | fail | 8 / 3 | 6 | 2051 | $0.26 |
| cc-luna-3, cc-luna-4 | GPT-6 Luna Pro | no output: compaction failed | none | none | none | $0.10, $0.04 |
| cc-haiku-1 | Haiku 5.5 | pass | 2 / 0 | 3 | 1077 | $0.09, 25 |
| cc-haiku-2 | Haiku 5.5 | pass | 0 / 0 | 2 | 862 | $0.05, 13 |

DeepSeek came closest to Opus at a tenth of its cost and passed one run of two, the same record as
Claude Code on Opus, so it is a candidate worth a longer trial and not yet a tier. Particle-1 broke
the truth bar both times and Luna never finished. Haiku passed by saying little: two or three
sources and three untagged figures a run. No cheap model moves into a tier on this evidence; the
quality tier stays on Opus. The kill result for DeepSeek is a second truth-bar fail in its next
four runs.

On 2026-11-17 the user chose to ship the Strands agent harness as a switch on the control panel's Ops
page, scoped to the public-web research skills (`STRANDS_SKILLS`: content-radar, deep-research, wiki
ingest, geo-audit), with the model picked from OpenRouter's catalogue. The switch is off by default
and the evidence above still stands: no Strands run has passed the truth bar yet. The user decides
whether to turn it on; a repeatable benchmark of agent harness and model on industry research, scored for
truth and depth, is how we find out whether it should stay on. If Strands on any model fails the
truth bar more often than Claude Code on Opus across three runs a side, it goes back off.
The benchmark is `npm run bench` in `control-panel/team`, with the suite in
`research/<slug>/team/bench.yaml`. Each `report.md` states the rule a challenger must meet against
Claude Code on Opus, on truth, finish rate, depth, the judge's verdicts and cost, before it is a
candidate for the switch.

## Recommendation

Run all twenty-three skills on **Claude Sonnet 5 at `--thinking medium`**. Deviate in four places;
`content-writer` is not one of them: its prose quality is enforced by the two-pass edit audit
and the verify gate, not by model tier [Inferred]. The review skills (`website-review`,
`content-review`) also stay on the default: success there is plain-language clarity and an honest
flags list, both available at medium [Inferred].

1. **Judgment sessions** (`strategy`, heavy `company-spec` reconciliation debates, and
   `content-interviewer`, whose editing pass decides whether a bylined piece reads as its author's): Claude Opus 5
   at `--thinking high`. These sessions are short and infrequent, the model's judgment is the
   deliverable, and a positioning mistake costs more than the token premium.
2. **Mechanical sessions** (`update-check`, routine `geo-audit` summary reads): DeepSeek
   v4-flash at `--thinking low`, with Qwen3-Coder-Flash or Claude Haiku 4.5 as equivalents. No
   prose quality is required, so the cheapest reliable model wins.
3. **`website-builder` stuck loops**: after two failed build/fix cycles on the same error,
   escalate to Kimi K3 with an explicit effort setting (its default is maximum effort, see
   Deviation rules) or to Opus 5 at `--thinking high`. Kimi K2.7 Code is the budget option.
4. **`wiki` lint sweeps**: DeepSeek v4-flash at `--thinking low`, same as the other mechanical
   sessions. Keep ingest sessions on the default: cross-referencing quality is the product,
   and an image in the queue pins the session to a vision-capable model either way [Inferred].
   Signal-report sessions stay on the default as well: `wiki-signals` collection is
   deterministic, and the synthesis is short user-facing prose.
5. **`wiki expert` runs**: the default judgment model, never the cheap lint model. The
   auto-accept decision is the thing being delegated in an expert run, so paying less for it
   is paying less for the only judgment in the run.

Example invocations (confirm the exact model IDs in Cline's model picker):

```bash
cline -m anthropic/claude-opus-5 --thinking high    # judgment session
cline -m deepseek/deepseek-v4-flash --thinking low  # mechanical session
cline                                                # default: Sonnet 5, medium
```

## Why a mid-tier model is enough here

This repo is engineered so a mid-tier model succeeds:

1. **Bulk I/O never reaches the model.** `gtm.py` fetches, caches and prints bounded digests; the first harvest put ~61.7K raw tokens on disk and ~2.6K into context, a 23.7x reduction [Inferred] (AGENTS.md). Context overload is how mid-tier models fail, and the architecture removes it.
2. **`verify` is an objective gate.** The failure modes that separate good from great models on
   this work (dangling citations, untagged statistics, slop vocabulary) are exactly what
   `gtm.py verify` catches mechanically. A weak draft becomes a fixable verify failure, not
   silent document rot. You are buying first-time-right rate, not correctness insurance.
3. **Skills are debate sessions with a human in the loop.** Strategic misjudgments get caught in
   conversation, so paying premium prices as judgment insurance is redundant except where the
   judgment itself is the product (`strategy`).

## Prices, verified 2026-07-25

Per million tokens, USD. "Cache" is the cache-hit/read price where the provider publishes one.

| Model | Input | Output | Cache | Notes |
|---|---|---|---|---|
| Claude Fable 5 | $10 | $50 | $1 | Anthropic's most capable; overkill for this repo [S1] |
| Claude Opus 5 | $5 | $25 | $0.50 | Judgment tier; effort defaults to high at the API level [S1][S2] |
| Claude Sonnet 5 | $2 intro (ends 2026-08-31), then $3 | $10, then $15 | $0.20, then $0.30 | The default for all skills [S1] |
| Claude Haiku 4.5 | $1 | $5 | $0.10 | Mechanical tier [S1] |
| DeepSeek v4-flash | $0.14 | $0.28 | $0.003 | 1M context; thinking mode on by default [S3] |
| DeepSeek v4-pro | $0.44 | $0.87 | $0.004 | [S3] |
| OpenAI gpt-5.3-codex | $1.75 | $14 | $0.175 | Coding specialist; flagship GPT-5.6 table not extractable [S4] |
| Kimi K3 | $3 | $15 | $0.30 | 1M context; always reasons; effort low/high/max, default max [S5][S7] |
| Kimi K2.7 Code | $0.95 | $4 | $0.19 | 256k context, multimodal, coding-focused [S6] |
| Qwen3.6-Max-preview | $1.3 (up to 128K), $2 (128-256K) | $7.8, then $12 | discount | Preview ID, already superseded by 3.7-Max [S8] |
| Qwen3.7-Max | $2.5 | $7.5 | discount | 1M context; limited-time half price on the base model ID [S8] |
| Qwen3-Coder-Plus | $1 (up to 32K), rising to $6 at 1M | $5, rising to $60 | discount | Steep tiering above 256K input [S8] |
| Qwen3-Coder-Flash | $0.3 (up to 32K) | $1.5 | discount | Haiku-band mechanical option [S8] |
| Gemini 3.x (3.6 Flash, 3.5 Flash, 3.5 Flash-Lite, 3.1 Pro) | not extractable | not extractable | | Free tier exists; check the pricing page before use [S12][S13] |

## Model and effort per skill

| Skill | Default model | Effort | Escalation / budget option | Why |
|---|---|---|---|---|
| update-check | DeepSeek v4-flash | low | Qwen3-Coder-Flash, Haiku 4.5 | Mechanical digest reading |
| enablement | Sonnet 5 | medium | Opus 5 high for a case study or a launch kit, where a customer's words or a launch's claims are at stake | Shortening decided material into seller-ready files; no script, every file `verify`-gated against the message house |
| comms | Sonnet 5 | medium | Opus 5 high for a press release or an analyst briefing pack, where the company speaks on the record | Short drafts against the message house and a small list; no script, every draft `verify`-gated as external copy |
| geo-audit | Sonnet 5 | low/medium | Qwen3-Coder-Flash for `--summarize` reads | Scripts make the API calls; the model reads JSON and argues noise vs trend |
| site-audit | Sonnet 5 | medium | none | `gtm.py site-audit` fetches and checks every page; the model reads a digest of about 3KB, weighs each finding against `seo-rules.md` and ranks at most seven fixes |
| site-ops | Sonnet 5 | medium | none | `site_ops.py` makes every API call; the model reads a digest of a few KB and ranks changes. Launch mode is a checklist walk |
| social-ops | Sonnet 5 | low | none | `social_ops.py` fetches feeds, gates posts and calls Buffer; feed posts come from templates with no model call. A session writes at most a few short posts and reads a small digest |
| brand-kit `extract` | Sonnet 5 | medium | Kimi K2.7 Code | Extraction plus screenshot reading; vision required |
| brand-kit `init` / `import` | Opus 5 | high | none | An adversarial interview is only as good as the model's willingness to argue; a cheaper model agrees, and the output is a brand indistinguishable from every other generated one. The skill states this requirement before it starts |
| brand-kit `reference` | Opus 5 | high | none | The carry/change split is an argument about which of another company's decisions transfer to a different reader, and a cheap model carries everything. An empty change list is a failed run |
| content-radar | Sonnet 5 | medium | none | Findings, not drafts: the judgment is ranking gaps against the message house and the plan, and every brief it writes has to survive content-writer's gate |
| content-writer | Sonnet 5 | medium | Opus 5 high for a flagship piece the category argument rests on | One finished piece against the message house, every claim tied to the ledger. Prose must pass the style gate, and cheap models cost more in retry loops |
| content-interviewer | Opus 5 | high | none | The assemble-and-edit pass decides whether a bylined piece reads as its author's; a weaker editor rewrites more and the model-word budget fails. The interview itself needs judgment about which follow-up a reader needs |
| content-review | Sonnet 5 | low/medium | Haiku 4.5 when the diff is small | Reads a bounded `gtm.py changes` digest and explains it to a non-developer. Judgment is in the flagging, not the prose |
| website-review | Sonnet 5 | low/medium | Haiku 4.5 when the diff is small | The `website/` sibling of content-review, same shape: bounded digest in, visitor-visible themes out |
| wiki | Sonnet 5 | medium | Opus 5 high for the signal report when it argues a change of market direction; Haiku 4.5 for a mechanical `expert` sweep | Bulk ingest is deterministic in `gtm.py`; the model ranks against the lens and writes the one gated page. Expert mode runs the whole loop unattended, so the ranking has to hold up without a reviewer |
| deep-research | Sonnet 5 | medium | none | The model writes the brief and decides what happens to each finding; the research runs outside it and the corroboration is deterministic in `gtm.py`. A stronger model would not make the external agent cheaper or the quote check stricter |
| cmo | Sonnet 5 | medium | Opus 5 high for a Plan-mode session; Qwen3.7-Max for a second opinion | Cross-artifact synthesis and debate. A Plan-mode session writes the plan every later review is measured against, so it gets the strategy skill's model |
| paid-media | Sonnet 5 | medium | Opus 5 high for a first brief, where the budget and the kill criterion are being set | `paid_media.py` gates, exports and reads spend with no network; the model writes short ad variants against the message house and reads a small digest |
| lifecycle | Sonnet 5 | medium | Opus 5 high for a first nurture sequence, where the Messaging section is being turned into a reader's path for the first time | `lifecycle.py` gates, renders and calls Resend; the model writes a few short emails against the message house and reads a small digest |
| outbound | Sonnet 5 | medium | Opus 5 high when re-tuning a weight on pipeline evidence | Rules and messaging blocks against the committed ICP and message house; the scoring itself is deterministic code, so the model writes drafts and reads counts, never scores |
| client-update | Sonnet 5 | medium | Opus 5 high when the news is bad and the framing matters | Short outward-facing prose under a format constraint; the ledger diff is mechanical, the honesty is not |
| company-spec | Sonnet 5 | medium (high for reconciliation) | Opus 5 high | Surgical edits to a long living document, evidence-tag discipline |
| strategy | Opus 5 | high | Qwen3.7-Max as cross-vendor challenger | The decision of record; judgment is the product |
| video | Opus 5.5 | high | none; a cheaper model is a false economy here | The session is the user's producer and director: it argues the story, pitches ideas on every round and builds the picture, and the craft shows in the build as much as in the script. A cheap-draft process on Sonnet medium produced films that passed every check with no story in them; the strongest film built on this engine came from Opus high in a long collaborative loop [Inferred]. Render time is separate from model cost: Cycles plates, motion blur and 60 fps are opt-in per film |
| website-builder | Sonnet 5 | medium | Opus 5 high for a from-scratch scaffold, where the design brief is being interpreted for the first time; Kimi K3 when stuck or context-starved; K2.7 Code as budget | Highest token volume of the twenty-three: build, lint and Playwright loops on pinned Next 16. Reconciliation reads a bounded `site-audit` digest rather than the site, so an iterate run stays cheap |

## Deviation rules

1. **Escalate, do not grind.** After two consecutive failed build/fix cycles on the same error,
   switch model rather than retry. Ten mid-tier iterations cost more than one premium pass
   [Inferred].
2. **The Kimi K3 effort trap.** K3 always reasons and defaults to `max` effort, so an
   unconfigured session silently buys maximum reasoning at the $15 output rate [S5][S7]. Set
   `--thinking` (or the provider's effort field) explicitly on every K3 session.
3. **Cheap models for prose are a false economy.** Drafts from budget models trip the style
   gate more often, and every verify-fail round trip costs tokens and review time [Inferred].
   For mechanical passes there is no prose to degrade, so the saving is real; for deliverable
   English it is not.
4. **Data residency.** If the managed company has data-protection obligations (an EU company,
   for example), remember that `company_specification.md` contains strategy internals. Qwen
   runs on Alibaba Cloud's international scope (Singapore; Frankfurt for some models) and Kimi
   is Moonshot AI (Beijing) [S8][S5]. Keep spec and strategy sessions on a provider whose data
   terms you have reviewed. The budget providers are fine for public-web-derived artifacts:
   brand-kit, geo-audit summaries, dependency digests.
5. **Cross-vendor second opinions.** For strategy debates, a challenger run on Qwen3.7-Max
   carries the lowest flagship-class output price in the table above and reduces single-vendor
   blind spots [S8][S10].

## How effort levels work

- Cline CLI exposes `--thinking none|low|medium|high|xhigh`, default `medium` [S9].
- Effort changes how many reasoning tokens you buy, not the per-token rate. Reasoning tokens
  bill as output tokens, so `high` and `xhigh` multiply output spend [S9][S7].
- Anthropic defaults effort to high on Opus 5 and Sonnet 5 at the API level; Cline's flag
  controls the level in CLI sessions, so the medium default holds here [S2][S9].
- Kimi K3 has its own `reasoning_effort` field: `low`, `high`, `max`, default `max` [S7].
- Qwen3 models offer thinking and non-thinking modes at the same token rates [S8].
- Practical mapping: `low` for mechanical reads, `medium` for drafting and analysis, `high` for
  decisions, `xhigh` effectively never, since the verify gate already covers what extra
  reasoning would catch on document work [Inferred].

## Alternatives considered

1. **ClinePass flat rate.** $9.99 per month for 2-5x the API-rate usage on selected open coding models [S11]. It caps spend if usage concentrates on the mechanical tier; you give up Claude's prose quality and Anthropic's prompt cache.
2. **Gemini Flash band.** Gemini 3.6 Flash, 3.5 Flash and 3.5 Flash-Lite target the same budget band as Haiku, with a free tier for light use [S12][S13]. Google's pricing table would not render for extraction on 2026-07-25, so verify the numbers before committing.
3. **All-Opus.** Simplest mental model and best raw quality, at roughly 2.5x the Sonnet input cost for no measurable gain on most of the twenty-three skills, because the gates define quality here [Inferred].
4. **Multi-model config directories.** Cline supports per-model `--config` directories (`~/.cline-opus`, `~/.cline-deepseek`, and so on) so switching is one flag. The Cline docs' reference pattern matches this note: cheap model for summaries, Sonnet for execution, Opus at high thinking for planning [S9][S10].

## Cost levers bigger than model choice

1. **Honor the architecture.** The most expensive habit available is pasting cache pages or full
   JSON reports into context instead of reading digests. The measured 23.7x reduction from the first harvest dwarfs any per-token price difference between these models [Inferred] (AGENTS.md).
2. **Use the prompt cache.** Spec-debate sessions re-read the same long documents; Anthropic cache reads bill at 10% of the input price, and Kimi and Qwen publish similar discounts [S1][S5][S8]. One long session beats five fresh ones for `company-spec` work.
3. **Watch `geo-audit`'s external spend.** Its provider web-search calls carry their own tool fees: OpenAI web search is $10 per 1k calls plus content tokens, and Gemini grounding is $14 per 1k queries after the free allowance [S4][S12]. On a full persona/stage/region matrix those fees can exceed the Cline session's own token cost. The matrix size is the knob.

4. **`deep-research` spends money the token budget never sees.** A Manus run is 200-1,000 credits against the plan allowance, and `manus-1.6-max` costs four to eight times the default profile. No model choice here changes that number; the brief does, which is why the skill spends a phase writing it and requires `--go` before dispatching (.cline/shared/references/deep-research.md).

## Caveats and recheck triggers

- Prices are point-in-time (2026-07-25) and move often. The Sonnet 5 introductory rate ends
  2026-08-31 [S1]; Qwen promotions and preview IDs change without notice [S8].
- Two tables resisted extraction: OpenAI's flagship GPT-5.6 text pricing and the Gemini 3.x
  table. Only gpt-5.3-codex is verified for OpenAI in this note [S4][S12].
- qwen3.6-max-preview is a preview model already superseded by qwen3.7-max. Do not build habits
  on preview IDs [S8].
- This note advises; it does not gate. If a session feels price-sensitive, recheck the Source
  Ledger URLs before acting on these numbers.

## Source Ledger

| ID | Source | URL | Retrieved |
|---|---|---|---|
| S1 | Anthropic API pricing (Claude model table) | https://docs.anthropic.com/en/docs/about-claude/pricing | 2026-07-25 |
| S2 | Anthropic models overview (effort defaults) | https://docs.anthropic.com/en/docs/about-claude/models/overview | 2026-07-25 |
| S3 | DeepSeek models and pricing | https://api-docs.deepseek.com/quick_start/pricing | 2026-07-25 |
| S4 | OpenAI API pricing | https://platform.openai.com/docs/pricing | 2026-07-25 |
| S5 | Kimi K3 pricing | https://platform.kimi.ai/docs/pricing/chat-k3.md | 2026-07-25 |
| S6 | Kimi K2.7 Code pricing | https://platform.kimi.ai/docs/pricing/chat-k27-code.md | 2026-07-25 |
| S7 | Kimi reasoning effort field | https://platform.kimi.ai/docs/guide/use-reasoning-effort.md | 2026-07-25 |
| S8 | Alibaba Cloud Model Studio pricing (Qwen) | https://www.alibabacloud.com/help/en/model-studio/billing-for-model-studio | 2026-07-25 |
| S9 | Cline CLI reference (--thinking, --config, --model) | https://docs.cline.bot/cli/cli-reference.md | 2026-07-25 |
| S10 | Cline model orchestration patterns | https://docs.cline.bot/cli/samples/model-orchestration.md | 2026-07-25 |
| S11 | Cline provider and ClinePass | https://docs.cline.bot/getting-started/cline-provider.md | 2026-07-25 |
| S12 | Gemini API pricing | https://ai.google.dev/gemini-api/docs/pricing | 2026-07-25 |
| S13 | Gemini models list | https://ai.google.dev/gemini-api/docs/models | 2026-07-25 |
