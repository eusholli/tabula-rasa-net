# The skills: what each one owns, and where its output lands

`mkt-agents` is a host for twenty-four skills that share one engine. Each skill's `SKILL.md`
(`.cline/skills/<name>/SKILL.md`) is the canonical detail: phases, flags, gates, output shape.
This file is only the map: what each skill owns and where its output lands. Read it when you
need to know which skill to reach for; a session already inside a skill does not need it.

- **`company-spec`** maintains `company_specification.md`, the living strategic digital twin,
  debated with the user session over session and never regenerated from scratch.
- **`strategy`** turns the spec's evidence into `strategy.md`, nine decision sections built on the
  Play Bigger category framework (the disease, the false cures, the category, the cure, positioning,
  messaging, the stakes, the buyers, validation), plus a tenth since 2026-11-03 listing the plays,
  each with the competitors it is fought against, that `cmo` plans against and
  `website-builder`, `content-radar`, `content-writer` and `geo-audit` execute against. It records
  decisions only, never their history; a later session re-opens only what the user names.
- **`content-radar`** sweeps press, earned media and competitor and own-site changes against
  the spec, `strategy.md` and the wiki's signal report, and writes one ranked findings file:
  each gap is a brief for `content-writer` or an earned-media action for `cmo`. It drafts
  nothing, and leaves community and X listening to the `wiki`.
- **`content-writer`** writes one publication-ready piece from a chosen topic, in
  `strategy.md`'s voice and evidenced against the spec's Source Ledger, to
  `research/content/<date>/`. Unsigned company copy only.
- **`content-interviewer`** (experimental) builds a piece published under a person's name from
  that person's own spoken answers: a series map, an interview briefed from the company's own
  knowledge, assembly under a measured model-word budget, and `interview.py gates` beside
  `verify`. Interviews and the answer bank land in `research/<slug>/authors/<author>/`, the
  piece in `research/content/<date>/`, and the venues come from the operating plan's Channels.
- **`content-review`** explains uncommitted changes to the spec, strategy and research content
  in plain language, gets approval, and commits on request (all but the site's own decision
  records, which go with `website-review`). It is the pre-commit gate for the
  writing skills (`company-spec`, `strategy`, `content-radar`, `content-writer`,
  `content-interviewer`, `wiki`, `brand-kit`, `geo-audit`, `site-ops`, `site-audit`, `social-ops`, `lifecycle`, `paid-media`, `enablement`, `comms`, `cmo`, `outbound`, `video`).
- **`geo-audit`** automates the spec's §4 "ten-minute monthly check": runs buyer queries
  against provider search APIs, scores citations and brand/competitor mentions, and logs to
  `research/<slug>/geo-audit/citation-report.json`, with optional belief probes, a Plausible
  referral pull, a trend summarizer, and a manual calibration mode. Where `site-ops` runs the
  domain, the referral layer reads its pull instead of calling Plausible.
- **`site-ops`** measures a live public site, in any repo, by domain. Launch mode sets up Search
  Console and Bing API access, cookieless analytics with an `Engaged` quality event, and
  IndexNow on deploy; operate mode pulls search, coverage and visitor data daily and writes
  `research/<slug>/site-ops/<domain>/reports/<date>-weekly.md`, a report with a ranked
  improvement plan the user picks from.
- **`site-audit`** audits any live site by domain, built here or in its own repository: served
  page rules, AI crawler access, schema types, trust pages, thin or near-duplicate page families
  and queries split across two URLs (`gtm.py site-audit`), with optional DataForSEO keyword data
  (`gtm.py keywords`). It writes `research/<slug>/site-audit/reports/<date>-audit.md`, a ranked fix
  list, and hands each chosen fix to `web` or, under `site_repo`, to a change-request file in
  `research/<slug>/site-audit/requests/`. It never edits the site.
- **`social-ops`** drafts a site's social posts through Buffer, by domain. It turns new feed
  entries and session-written posts into one post per channel, gates each with `verify` and the
  network's length limit, UTM-tags the site's own links, and creates them in Buffer as drafts a
  person approves there. It never publishes, likes, reshares or comments. Output lands in
  `research/<slug>/social-ops/<domain>/`.
- **`lifecycle`** writes and stages a company's email through Resend: newsletters built from
  published pieces, and nurture and onboarding sequences from `strategy.md`'s Messaging. It gates
  each email with `verify`, subject limits, an unsubscribe link and a postal address, and creates
  it in Resend as an unsent broadcast or unpublished templates a person sends there. It stays idle
  until the operating plan's Channels table admits email. Output lands in
  `research/<slug>/lifecycle/`.
- **`paid-media`** writes a company's LinkedIn and Google Search advertising as files: a brief per
  campaign with its budget and kill criterion, ad copy gated by `verify` and each platform's limits,
  and upload files with every ad paused. It reads spend back from the platforms' campaign reports
  and flags a campaign past its kill criterion. It has no network code, creates nothing in a
  platform and stays idle until the operating plan admits paid media. Output lands in
  `research/<slug>/paid-media/`.
- **`enablement`** turns `strategy.md`'s Buyers and Messaging, the battlecards and the launch
  plans into what a seller or a buyer's champion uses: one-pagers, talk tracks, an objection guide,
  battlecard summaries, case studies packaged from interview-built pieces, launch kits and decks.
  It keeps the reference tracker, with each customer's permission on record before anything names
  them, and decides nothing the strategy has not. Output lands in `research/<slug>/enablement/`
  and `research/<slug>/cmo/decks/`.
- **`comms`** keeps the media and analyst list, the calendar of calls for speakers and awards, and
  drafts pitches, releases and analyst briefing packs from `strategy.md`'s Messaging, under any
  embargo the operating plan sets. It acts on the earned-media actions `content-radar` finds and
  `cmo` approves, logs coverage won into the Source Ledger, and sends nothing. Output lands in
  `research/<slug>/comms/`.
- **`brand-kit`** owns `research/<slug>/brand-kit/brand-contract.md` (voice, lexicon, visual
  direction) and the token contract in `website/src/app/globals.css`, via `extract` (scrape
  evidence), `init` (adversarial interview), `import` (start from an existing site or repo) and
  `reference` (read a site we admire and do not own, and write what to carry across and what to
  change) modes. It decides nothing about a page.
- **`website-builder`** builds and iterates the real marketing site in `website/` (Next.js App
  Router, Tailwind 4, shadcn/ui). The user decides: a request is the approval, and a session flags
  concerns rather than gating them. The site is the statement of record, so a document that
  disagrees with it is the thing that gets corrected (`.clinerules/02-website.md`), except
  `strategy.md`, which the site executes. It decides every page choice and records the ones worth a
  reason in `research/<slug>/website/decisions/`.
- **`website-review`** explains uncommitted `website/` changes, with the decision records behind
  them, in plain language and commits on request, the sister review skill to `website-builder`.
- **`update-check`** checks every external dependency (vendored writing rules, npm packages,
  PEP 723 floors, the template upstream remote) for drift and reports proposals, never
  auto-upgrading.
- **`cmo`** owns the marketing operating plan and every launch or campaign plan, each agreed
  with the user section by section before it is written to `research/<slug>/cmo/`. A campaign
  plan names the strategy play it carries; in the agent team the Campaigns agent writes it. It then runs
  the loop against the plan: reviews GEO metrics, spec/strategy freshness, content/brand
  artifacts and competitor changes, writes a dated, verify-gated briefing, keeps an action
  ledger it closes on evidence, and offers to run the next session in place, queuing what the user defers. Its site audit mode writes
  one dated `research/<slug>/website/<date>-site-audit.md` measuring the site against what we
  intend and what competitors say. The loop doctrine is
  `.cline/shared/references/marketing-loop.md`.
- **`client-update`** writes the client-facing executive summary of assumption and decision
  status, in Axios Smart Brevity form, to `research/<slug>/client-update/<date>.{md,txt}`.
  **Internal to the engine, never promoted on a managed company's public website.**
- **`wiki`** maintains the research knowledge base: an Obsidian vault at
  `research/<slug>/wiki/` ingesting curated sources into interlinked pages, and producing the
  one verify-gated output, `research/<slug>/wiki/signal-report.md`: what the market is
  saying and what it implies for `strategy.md` and the spec, read by `cmo`, `strategy`,
  `company-spec` and `content-radar`. The wiki is the loop's one sensing stage and owns the
  community and X channels.
- **`deep-research`** commissions one research brief from an external agent (Manus,
  key-gated) and verifies everything it returns: every claim's URL is fetched and its quote
  checked before it can be cited; the agent is never a Source Ledger row. Two gates sit in
  front of the cost (hundreds of credits, 15-90 minutes): no key means a free fallback, and no
  `--go` means a dry-run prompt preview. See `.cline/shared/references/deep-research.md`.

- **`outbound`** owns the engine's half of lead generation: the ICP as scoring rules
  (`research/<slug>/gtm-os/icp-rules.yaml`, compiled by `gtm.py icp-contract`), the signal
  registry, messaging blocks per segment and channel, batch review sheets a person approves, and
  a company-list export for ad audiences. The engine sources accounts from the registered
  signals (`gtm.py signal-run`), enriches them by default (`gtm.py enrich`, each value checked
  against its source page), scores them (`gtm.py score`,
  `POST /score`) and reads results back (`pipeline-pull`); the CRM and the sequencer are rented,
  and Clay or a data vendor can replace the enrichment. It sends
  nothing. See `.cline/shared/references/gtm-os.md`.
- **`video`** is the user's producer and director for a code-rendered film (HyperFrames, with Blender for 3D hero shots), written to
  `research/<slug>/video/<film>/`. It interviews the user, pitches concepts, builds the story on the
  Play Bigger arc from `strategy.md`, and writes the script with them draft by draft, offering new
  ideas each round. It proves the signature moments as test clips, then builds the full cut with
  sound and delivers the MP4. `review_film.py` writes the review sheets, including a side-by-side
  against an earlier draft. It fails a film whose lines land on a moving picture or whose captions
  fail `verify`. The message comes from `strategy`, the colours and type from `brand-kit`.
  `blender_kit.py` is the shared kit for a film's Blender shots, and `final_render.py` renders
  the Blender plates in Cycles and then the film, in one unattended run. Films made before version 3 stay
  in Remotion.

## Nothing here runs on a schedule

Amended 2026-10-31: the user adopted an agent team that runs Class A and B work on a schedule and
brings Class C work to Slack for approval. The rules for those runs are
`.cline/shared/references/agent-team.md`, which also maps each skill to the agent that runs it
(eight specialists since 2026-11-03, with four cards parked). What follows still holds for every
session a person starts, and records the doctrine as it stood before.

All twenty-four are **manually invoked**. There is no cron automation, because review cadence is a
judgment call that shifts as the company and category mature, and a scripted run cannot hold the
"we debate, we update" conversation `company-spec` depends on. These scheduled jobs exist, and
none is a skill run:

- `wiki`'s `install-wiki-scan.sh` sets a per-instance launchd job firing
  `gtm.py wiki-scan --notify` at 07:00 local. That command is deterministic preprocessing (hash
  + extract into the ingest queue; zero API calls, zero page writes); the wiki synthesis itself
  still happens interactively in a `wiki` session.
- the console's transcript collector (`control-panel/agent/collect-chats.ts`) runs hourly on the
  host serving `/chat`. It collapses the per-conversation git refs the console writes into one
  commit and pushes it to a `new-chat` branch only it writes. It qualifies on the same grounds:
  deterministic, zero API calls, zero model calls, no judgment. The reading of those transcripts
  happens interactively, in `strategy` Phase 0. See `.clinerules/04-control-panel.md`.
- `gtm.py pipeline-pull --publish`, daily on the host that holds the CRM key, reads the CRM and
  commits PII-free counts to `research/<slug>/gtm-os/pipeline.json` on a `pipeline-data` branch
  only it writes. Deterministic, no model call; `cmo` and `outbound` read and merge it. See
  `.cline/shared/references/gtm-os.md`.
- `gtm.py pipeline-pull --raw-only`, hourly on the same host, refreshes the ignored
  `gtm-os/raw/last-*.json` that the console's `/outbound` grid reads, and runs `git fetch origin`
  so the console sees the latest tracked counts. It commits nothing.
- `site-ops`' `install-schedule.sh` sets a per-site launchd job firing `site_ops.py pull` at
  06:30 local. It writes the day's Search Console, URL Inspection, Bing, Plausible and sitemap
  files and nothing else: no model call, no report. The weekly report and its improvement plan
  stay a `site-ops` session.
- `social-ops`' `install-schedule.sh` sets a per-site launchd job firing `social_ops.py run` at
  07:15 local. It writes post files from new feed entries through the site's templates and
  pushes them to Buffer as drafts: no model call, and nothing published. Each draft waits in
  Buffer for a person to approve, edit or delete it.
- `lifecycle`'s `install-schedule.sh` sets a launchd job firing `lifecycle.py pull` at 07:30
  local. It reads the status and metrics of what this repo pushed to Resend and counts each
  segment's contacts: no model call, no addresses kept, and nothing created or sent.

## Adding a skill

Create it under `.cline/skills/<name>/` with a `SKILL.md`, then symlink that directory into both
registries, `.claude/skills/` and `.agents/skills/`. The entry-point maps point at the skills
directory rather than at each skill, so a skill that follows the pattern needs no map edit.
