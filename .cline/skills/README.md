# The skills: what each one owns, and where its output lands

`mkt-agents` hosts seventeen live skills and two parked ones that share one engine, grouped
into seven areas since the 2026-11 areas refactor. Each skill's `SKILL.md`
(`.cline/skills/<name>/SKILL.md`) is the canonical detail: phases, flags, gates, output shape.
This file is only the map: what each skill owns and where its output lands. Read it when you
need to know which skill to reach for; a session already inside a skill does not need it.

Paths below are under `research/<slug>/` unless they say otherwise.

## 1. Company

- **`company`** keeps `company.md`, the one company document: positioning, messaging and the
  Terms we own, pricing and the stop rule, the ICP and anti-ICP, the buyers and the queries we
  must win, and what we are testing now. Edited in place with git as the history; its
  ledgers, decision log, open questions and decks are in `company/`.

## 2. Intelligence

- **`wiki`** maintains the research knowledge base: an Obsidian vault at `wiki/` ingesting
  curated sources into interlinked pages, and producing the one verify-gated output,
  `wiki/signal-report.md`: what the market is saying and what it implies for `company.md`. The
  wiki is the one sensing stage and owns the community and X channels.
- **`content-radar`** sweeps press, earned media and competitor and own-site changes against
  `company.md` and the signal report, and writes one ranked findings file,
  `intel/radar/<date>/findings.md`, with `intel/radar/latest` pointing at the newest: each gap is
  a brief for `content` or an earned-media action for `campaigns`. It drafts nothing.
- **`deep-research`** commissions one research brief from an external agent (Manus, key-gated)
  and verifies everything it returns: every claim's URL is fetched and its quote checked before
  it can be cited; the agent is never a Source Ledger row. Two gates sit in front of the cost: no
  key means a free fallback, and no `--go` means a dry-run prompt preview. See
  `.cline/shared/references/deep-research.md`.

The market map, `competitors.md` and the battlecards live in `intel/`.

## 3. Brand

- **`brand-kit`** owns `brand-kit/brand-contract.md` (voice, lexicon, visual direction) and the
  token contract in `website/src/app/globals.css`, via `extract`, `init`, `import` and
  `reference` modes. It decides nothing about a page.

## 4. Web

- **`website-builder`** builds and iterates the real marketing site in `website/` (Next.js App
  Router, Tailwind 4, shadcn/ui). The user decides: a request is the approval, and a session
  flags concerns rather than gating them. The site is the statement of record, so a document that
  disagrees with it is the thing that gets corrected (`.clinerules/02-website.md`), except
  `company.md`, which the site executes. It records the page choices worth a reason in
  `website/decisions/`.
- **`web-measure`** measures any live site in search and in AI answers, by domain, and never
  edits it. Operate mode pulls Search Console, Bing, Plausible and sitemap data daily
  (`site_ops.py`) into `site-ops/<domain>/`; Audit mode writes a ranked fix list to
  `site-audit/reports/`; Answers mode runs the buyer queries against answer engines
  (`run_audit.py`) into `geo-audit/`; Claims mode measures the site against `company.md` and what
  competitors say. It replaced `site-ops`, `site-audit`, `geo-audit` and `cmo`'s site audit.

## 5. Campaigns

- **`campaigns`** agrees the campaign plan, `campaigns/plan.md`, with the user section by section,
  and writes each campaign as one bundle in `campaigns/<id>/campaign.md`: theme, pieces, channels,
  schedule, the objectives it serves, target and stop rule. It keeps `campaigns/budget.md` and
  `campaigns/decision-log.md`. The campaign `id` is the join key between posts, links and results.
- **`social-ops`** drafts a site's social posts through Buffer, by domain, gates each with
  `verify` and the network's length limit, UTM-tags the site's links with the campaign `id`, and
  creates them as Buffer drafts a person approves. It never publishes. Its daily pull also records
  each post's figures and a weekly follower snapshot per channel, and `report --score` ranks posts
  against their channel's normal. Output: `social-ops/<domain>/`.
- **`comms`** keeps the media and analyst list and the calendar of calls for speakers and
  awards, and drafts pitches, releases and briefing packs from `company.md`'s Messaging. It acts
  on the earned-media actions `campaigns` takes up, logs coverage won into the Source Ledger, and
  sends nothing. Output: `comms/`.
- **`lifecycle`** writes and stages email through Resend: newsletters from published pieces, and
  nurture and onboarding sequences from `company.md`'s Messaging, each created as an unsent
  broadcast or unpublished template a person sends. `audience` enriches new subscribers through a
  person-enrichment vendor into the CRM and keeps only counts by persona in the repo. Output:
  `lifecycle/`.
- **`outbound`** owns the engine's half of lead generation: the ICP as scoring rules
  (`gtm-os/icp-rules.yaml`, compiled by `gtm.py icp-contract`), the signal registry, messaging
  blocks, batch review sheets a person approves, warm-intro paths through connectors' networks
  (`gtm.py warm-paths`, from LinkedIn exports or The Swarm), and a company-list export for ad
  audiences. It
  sources, enriches, scores (`gtm.py score`, `POST /score`) and reads results back
  (`pipeline-pull`), and sends nothing. See `.cline/shared/references/gtm-os.md`.
- **`paid-media`** (parked) writes LinkedIn and Google Search advertising as files, every ad
  paused, and reads spend back. Idle until the plan's Channels table admits paid media. Output:
  `paid-media/`.
- **`enablement`** (parked) turns `company.md`'s Buyers and Messaging and the battlecards into
  sales material: one-pagers, talk tracks, objection guides, case studies, launch kits. Output:
  `enablement/`, with decks in `enablement/decks/`.

## 6. Content

- **`content`** writes one publication-ready piece. Write mode is unsigned company copy, in
  `company.md`'s voice and evidenced against the Source Ledger, to `research/content/<date>/`.
  Interview mode builds a piece published under a person's name from their own spoken answers,
  with `interview.py gates` beside `verify`; interviews and the answer bank land in
  `authors/<author>/`. It replaced `content-writer` and `content-interviewer`.
- **`video`** is the user's producer and director for a code-rendered film (HyperFrames, with
  Blender for 3D hero shots), written to `video/<film>/`. It interviews the user, builds the story
  and script with them draft by draft, proves the signature moments as test clips, and delivers
  the MP4. `review_film.py` writes the review sheets. The message comes from `company.md`, the
  colours and type from `brand-kit`.

## 7. Performance

- **`performance`** says how the work is doing, in numbers with dates. `review-week` reads the
  week's visitors and sources, search impressions and clicks, followers and subscribers by channel
  and persona, each post against its channel's median, and each campaign's posts and the
  visitors they sent, against `company.md`'s "What we are testing now", writes `reports/<date>-week.md`,
  its actions file and `reports/growth.json`, and one plain Slack summary. `brief` writes `reports/<date>-brief.md`, the few lines the console's
  Home page opens with. Targets mode changes `kpi-targets.json` on the user's word.

## Core

- **`review`** explains uncommitted changes in plain language and commits on request: Content
  scope for documents and research, Site scope for `website/` with the decision records behind
  it. It is the pre-commit gate for every writing skill. It replaced `content-review` and
  `website-review`.
- **`update-check`** checks every external dependency (vendored writing rules, npm packages,
  PEP 723 floors, the template upstream remote) for drift and reports proposals, never
  auto-upgrading.

## Retired skills

The 2026-11 areas refactor removed `cmo`, `company-spec`, `strategy`, `content-writer`,
`content-interviewer`, `content-review`, `website-review`, `site-ops`, `site-audit`, `geo-audit` and
`client-update`. Each entry above names the skill that took its work.

## What runs on a schedule

The agent team runs Class A and B work on a schedule and brings Class C work to Slack for
approval; the rules, and which agent runs which skill, are
`.cline/shared/references/agent-team.md`. A session a person starts is manually invoked, as
every skill was before the team. These scheduled jobs are not skill runs and call no model:

- `wiki`'s `install-wiki-scan.sh` fires `gtm.py wiki-scan --notify` at 07:00 local: hash and
  extract into the ingest queue, no page writes. The synthesis is still a `wiki` session.
- `gtm.py pipeline-pull --publish`, daily on the host that holds the CRM key, commits PII-free
  counts to `gtm-os/pipeline.json` on a `pipeline-data` branch only it writes; `--raw-only`,
  hourly, refreshes the ignored `gtm-os/raw/last-*.json` the console's `/campaigns/outbound` grid reads.
- `web-measure`'s `install-schedule.sh` fires `site_ops.py pull` at 06:30 local, writing the
  day's Search Console, URL Inspection, Bing, Plausible and sitemap files.
- `social-ops`' `install-schedule.sh` fires `social_ops.py run`, then `pull`, at 07:15 local, pushing new
  feed entries to Buffer as drafts, then reading each post's figures and the follower counts.
  Nothing is published.
- `lifecycle`'s `install-schedule.sh` fires `lifecycle.py pull` at 07:30 local, reading the
  status and metrics of what this repo pushed to Resend, then running `audience` within its daily
  enrichment cap. Nothing is created or sent.

## Adding a skill

Create it under `.cline/skills/<name>/` with a `SKILL.md`, then symlink that directory into both
registries, `.claude/skills/` and `.agents/skills/`. The entry-point maps point at the skills
directory rather than at each skill, so a skill that follows the pattern needs no map edit.
