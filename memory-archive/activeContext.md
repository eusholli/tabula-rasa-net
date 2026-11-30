# Active Context — tabula-rasa-net (Tabula Rasa company instance)

## Current work focus

**This working copy became the Tabula Rasa company instance on 2026-08-10.** Cloned from the
template to `/Users/eusholli/dev/tabula-rasa-net`; `origin` renamed to `upstream` (template at
github.com/eusholli/tabula-rasa); `.gitignore` switched to instance mode. The template's own
clean clone continues at `/Users/eusholli/dev/tabula-rasa`; the ng-voice instance at
`/Users/eusholli/dev/ng-voice`. Company: Tabula Rasa (https://tabula-rasa.net, not yet built),
an AI-native marketing operations platform ("marketing organization of one"). The living spec is
`company_specification.md`, bootstrapped 2026-08-10 and passing `verify --links`.

- Repo renamed 2026-07-26: `/Users/eusholli/dev/mkt-agents` → `/Users/eusholli/dev/tabula-rasa`.
- Remotes: `origin` → https://github.com/eusholli/tabula-rasa.git. Never fetch from an instance
  into the template except transiently for cherry-pick, per README §"Contribute improvements
  back".
- The ng-voice instance has `upstream` → this repo (local path, re-pointed after the rename).
- Pre-split safety backup of the old working copy (incl. all company data):
  `/Users/eusholli/dev/mkt-agents.safety-backup` — user deletes it when confident.
- The old website-dev repo ("ng-voice.com clone" project) was moved aside by the user to
  `~/Downloads/ng-voice`; an errant clone of it sits in `/tmp/mkt-agents-ERRANT-website-clone`.

## Recent changes
- **Upstream merge — engine-wide overhaul (2026-08-30, `d5c3ece`):** merged `upstream/main` (23
  commits, `55e6c65`→`cf00210`). Brought: `wiki-digest` replaced by `wiki-signals` (+ the
  `signal-report` artifact); X Lists as a fourth `wiki-sweep` channel (needs
  `X_API_BEARER_TOKEN` + `X_LIST_IDS`; either missing skips just that channel, contract:
  `post.fields`, `pagination_token`, no `start_time`); a blocked-queue recording every fetch
  that could not complete; a two-tier slop gate in `verify` that now fails the build; geo-audit
  provider calibration against the chat UIs; a Reddit HTML-search fallback for `wiki-sweep`
  without OAuth; brand-kit v2 (two specifications, three modes, new `contrast.py`, mechanical
  site audit); cmo briefings opening with a state-of-belief read + Executive Summary;
  website-builder's v0-method reference and hardened verification; `.clinerules/01` gains the
  "website is the master" rule and blocked-queue documentation. Merged conflict-free (the
  `.gitignore`/`memory-bank` merge=ours hardening held; upstream memory-bank notes ported by
  hand into techContext). Verified: `validate` green, `verify --links` green (exit 0),
  control-panel build + lint clean, agent tests 40/40 + typecheck clean, website build green,
  live smoke — `/api/dashboard` 200 with real KPI payload, `/api/sync` 200, Playwright pass over
  the overview (Tabula Rasa Console brand; only a dev-only favicon 404). `migrate` dry-run:
  already current. Findings to weigh: (a) validate's repo-wide scan reports S17/S18 dangling —
  cited only in the untracked in-flight piece `research/content/2026-08-17/not-normal-software.md`,
  whose proof file defines them locally but the spec's Source Ledger has no such rows; resolve
  before that piece goes through content-review. (b) `.env` lacks the new X keys (the channel
  skips gracefully) plus the long-absent search/Reddit keys. Merge commit is local-only so far.

- **Upstream merge — the client console (2026-08-18, `70722bc`):** merged `upstream/main` (3
  commits, `ffeaa2b`→`55e6c65`) bringing the template's approved client console: a standalone
  `control-panel/agent/` process (Claude Agent SDK, its own npm package, loopback only on
  `127.0.0.1:8787`, the only thing here holding `ANTHROPIC_API_KEY`), a `/chat` surface in the
  Next.js app reached through the `app/api/agent/[...path]` proxy route (the app itself never
  imports a provider SDK), a PreToolUse permissions hook denying `Write`/`Edit`/every `git`
  call/any mutating shell command (`permissionMode: "auto"`, never `bypassPermissions`; 40/40
  policy tests), exactly one file written per conversation — the transcript, by the server, to
  `research/<slug>/strategy/interviews/console/` — and an hourly `collect-chats.ts` job that
  collapses them onto a `new-chat` branch via git plumbing (never moving the working tree). The
  chat is strategy-only: `console-mode.md` is appended to its system prompt. `.clinerules/01`
  and `04` were rewritten by the merge: this instance's old "no chat without an explicit user
  decision" rule is superseded by the template's design, which keeps the Next.js app read-only
  and isolates the model behind loopback + proxy (invariants 4-7). The chat reads the repo and
  searches the web; it cannot change a file. Docs: `control-panel/docs/console-guide.md`,
  `deployment-hetzner.md`. Merged conflict-free (the `.gitattributes` merge=ours hardening held).
  Verified here: `gtm.py validate` + `verify` green; control-panel `build` + `lint` clean; agent
  tests 40/40 + typecheck clean; website build green; live smoke — dashboard KPI payload real,
  `/api/sync` runs, Playwright pass over the overview (Tabula Rasa Console brand) and `/chat`
  (onboarding renders, zero console errors), agent boots reading the repo-root `.env`, Next →
  agent proxy hop confirmed. `ANTHROPIC_API_KEY` is already in this instance's `.env`, so `/chat`
  is usable as-is. The merge commit is local-only so far (not pushed to origin).
- **Upstream merge + day-1000 migration (2026-08-17):** merged `upstream/main` (9 commits,
  `7cc3dbb`→`ffeaa2b`). Brought: the day-1000 context-rot plan (a `verify` retention gate on the
  spec: 6000-word budget, 120-day `last_reviewed`, 365-day cited sources, 180-day assumption
  renewal; new `gtm.py` subcommands `migrate`, `spec`, `wiki-index`, `wiki-find`; `validate` now
  writes `research/<slug>/work/spec-health.json`, which the control panel imports as `spec.*`
  KPIs), the thirteenth skill `client-update` (client-facing Axios Smart Brevity assumption
  reports under `research/<slug>/client-update/`, the repo's only writing-rule carve-out, recorded
  in `.clinerules/03-writing.md`), tracked `.agents/skills/` symlinks plus a root `AGENTS.md`, a
  repo-wide citation scoping fix (documents with their own ledger, and `.cline/`, are no longer
  scanned against the spec's ID space), and control-panel fixes (`no_target` flag, percent
  formatting for ratio units only, `watchBand` read from kpi-targets.json). The merge was
  conflict-free: new `.gitattributes` (`e44bfe8`) sets `merge=ours` on `.gitignore` and
  `memory-bank/**`, the README's optional hardening, now active in this instance.
- **Spec migrated to the new storage approach (2026-08-17, `13e3179`):** `gtm.py migrate --apply`
  stamped `policy_version: 2` and scaffolded `research/tabula-rasa/kpi-targets.json` (12 default
  targets; seeded the rebuilt control-panel DB from it). By hand: created the spec's
  `## Assumption Ledger` (15 rows A1-A15, promoted from the 20 bare-`[Assumption]` candidates
  migrate listed, 5 of them folded into A6, the section-wide buyer-language row) and an empty
  `## Decision Log`; evidence key now documents `[A#]`; `last_reviewed` bumped. `verify --links`
  and `validate` both green. Control panel verified end to end after its upstream changes:
  `npm run build` + `lint` clean, `data/` deleted and rebuilt from artifacts (migrate + seed +
  sync), dashboard smoke with a Playwright pass shows six `spec.*` KPI cards, all target_met.
  Housekeeping lesson: a days-old `next dev` process was still holding port 3100 and served
  stale KPI numbers until killed; if the panel ever contradicts `spec-health.json`, check for a
  stale dev server first.
- **Upstream merge (2026-08-14):** pulled two new review skills and the `gtm.py changes`
  subcommand from the template (`0159e24`). `website-review` reviews the uncommitted changes under
  `website/` in plain, non-developer language, gets approval, and optionally commits only the
  reviewed site paths. `content-review` does the same for `company_specification.md`, `strategy.md`,
  and `research/` (verify + proof-gap flags). Both read `gtm.py changes` as a bounded digest. Ready
  to try here: run `website-review` before committing website work and `content-review` before
  committing spec/strategy/research changes.
- **Roster updated to twelve roles (2026-08-15):** the strategy skill and the marketing site now count
  twelve named roles, adding the content reviewer (content-review) and the website reviewer
  (website-review) to the published roster; `strategy.md` D12 records the decision; verify passes and
  the site builds. Strategy half committed same day as `ed30a4b` via content-review (strategy.md +
  the 2026-08-15 interview archive); the website half committed the same day via website-review as
  `f9331de`, after the proof-ledger and brand-kit sync landed as `bb32e27`.
- **Writing-style audit of an external "nine AI tells" list (2026-08-13, from template
- **Writing-style audit of an external "nine AI tells" list (2026-08-13, from template
  upstream):** evaluated a circulating nine-pattern list (binary contrasts, fragment doublets,
  "less X, more Y", self-applause, "the Excel of X", throat-clearing, rule-of-three, number
  ranges, recap endings) plus its "Use ASD-STE100" punchline against writing-style.md. Seven of
  nine were already covered, four of them hard-gated in STYLE. Two rejects: "a range means you
  never measured" (conflicts with the evidence rules: honest ranges are data, fake precision is
  fabrication, and the untagged-statistic gate already kills invented ranges) and ASD-STE100 (a
  controlled maintenance-manual vocabulary would flatten the voice layer and the keep-list's
  sentence-variety signal). Added one rule-9 pattern, "Comparisons that never name the shared
  property", and sharpened two examples (Dramatic fragmentation gains the "Fast. Simple."
  doublet; Importance puffery gains sentence-scale "And that matters."). No STYLE regex change:
  these are constructions, not phrases, and the gate stays conservative by design.
- **Template merge (2026-08-13):** merged `upstream/main` (7 commits, `56fb2fd`→`dd71e59`): Next.js
  aligned to 16.3 stable across `.clinerules/01-project.md` and the website-builder verification
  checklist; verification checklist items 3/5c/6 gained explicit "(browser required)" tags;
  website-builder's Keystatic GitHub App made optional in production with a content-tracing fix;
  a Playwright-install fix for non-Cline clients. Conflicts in `.cline/skills/website-builder/
  references/verification.md` and `.clinerules/01-project.md` resolved by taking upstream's more
  precise wording; conflicts in this file and `progress.md` resolved by keeping this instance's
  entries (per README: memory-bank conflicts keep the instance's version).
- **Instance remote added (2026-08-10):** `origin` → https://github.com/eusholli/tabula-rasa-net.git;
  `main` pushed and tracking `origin/main`. Remote held only template history + the Claude adapter
  commit at push time; company data still uncommitted locally (user commits).
- **Claude Code dual-client adapter (2026-08-10):** `.claude/skills/` now holds ten relative
  symlinks (`../../.cline/skills/<name>`) exposing every project skill to Claude Code, and a
  thin root `CLAUDE.md` `@`-imports all five `.clinerules/` files so both clients follow the
  identical rule set. Rules stay in `.clinerules/` as the single source of truth; `CLAUDE.md`
  is an adapter, never edited directly. Generic change, clean cherry-pick candidate for the
  template.
- **Strategy bootstrap (2026-08-10):** first `strategy` session produced `strategy.md` (draft,
  verify green) and the interview archive at `research/tabula-rasa/strategy/interviews/
  2026-08-10.md`. Committed decisions: hybrid category verdict (win "AI marketing agents" on the
  whole-function axis, coin language now); roof "The Marketing Department of One" + "own your
  market"; M-FDE (Marketing Forward Deployed Engineer) as the named mechanism riding the FDE
  trend (new spec source S12, The New Stack); design-partner motion = human FDE advisory +
  agents, engagement-priced, bridge to standalone platform; ICP = founder of new B2B company
  scaling faster than a marketing org can be hired; six-page site IA with the Manifesto first;
  five validation tests + monthly geo-audit loop. **Finalized by the user same day: status
  committed.** Phase 8 spec edits queued for the next company-spec session (no explicit assent).
  Upstream candidate: strategy skill's template headings carry em dashes that fail the style
  gate; fixed locally in the document, template itself not touched.
- **Instance cutover + company-spec bootstrap (2026-08-10):** this clone became the Tabula Rasa
  instance (remote rename, `cp .gitignore.company .gitignore`). First `company-spec` session:
  founder interview (identity, founding narrative, name origin), agent-proposed ICP hypotheses
  (H1 founder-CEO, H2 solo CMO, H3 fractional CMO/agency) and a tiered competitor seed. No
  search key: discovery queries ran via Bing in a Playwright browser (DuckDuckGo and Mojeek
  captcha-walled the fetch tool; Bing's plain fetch returns junk), candidates hand-written to
  `work/discover.json` per the rules. First harvest: 80/89 pages ok, ~97.2K raw tokens on disk,
  ~2.7K into context. NEW find: Tofu (tofuhq.com), added to Tier 2; Blaze, Gumloop, Lyzr,
  6sense queued in Quarantine. Gartner "AI Agents for Marketing" and G2 "AI Marketing Agents"
  category pages seen but bot-blocked (quarantined). `voices`: community signal empty, recorded
  as a finding. `verify --links` green with one expected warning (own domain unresolvable).
  Entries below this one describe the template's history; keep them for engine context.
  User to commit.
- **gtm.py ledger parser tolerates autolinks (2026-08-09):** `extract_ledger` now accepts
  `<https://...>`-wrapped URLs in Source Ledger rows. Trigger: ezra's markdown formatter rewrapped
  bare URLs (`dfae1fc`), silently breaking citation resolution (`verify` parsed 0 ledger entries,
  every citation dangling). No other parser in gtm.py touches spec markdown. Tested standalone plus
  end-to-end from the ezra instance (the template carries no spec): re-wrapped ezra ledger, a mixed
  bare/autolink doc, and both live specs all pass.
- **content-writer, tenth skill (2026-08-09):** new `.cline/skills/content-writer/` writes one
  publication-ready, `verify`-gated content piece from a topic the user chooses, in brand voice,
  against the spec's evidence. Composes with `content-radar`: the radar runs the sweep and names
  the gap, the writer produces the full piece. No new `gtm.py` commands; reuses `verify --file`,
  the content cache and the wiki path. Docs updated: `.clinerules/01-project.md`, README,
  memory-bank (projectbrief, systemPatterns, progress), `model-selection.md`, and the cmo skill's
  artifact inventory. User to commit as its own atomic engine commit.
- **Writing system hardened (2026-08-09):** audited the writing rules against the
  avoid-slop best-practice directory (humanizer's 33 patterns, stop-slop's phrase and
  structure lists, unslop's empirical note, impeccable's distinctiveness test) and
  introduced first-principles thinking from the James Clear article
  (`First-Principles-Elon-Musk.pdf` at repo root, left **untracked** per user).
  `writing-style.md` gained a first-principles foundation section, rule 10 (name the
  actor; false agency), a "signs of human writing" keep-list, a compulsory two-pass
  edit audit, and extended lists (adverbs, lazy extremes, sentence openers,
  authority tropes, pull-quote test). New shared reference `first-principles.md`;
  `.clinerules/03-writing.md` mirrors rule 10; all six prose-producing skills
  (company-spec, strategy, content-radar, website-builder, brand-kit, wiki) now run
  the two-pass audit; `gtm.py` STYLE gained three hard patterns ("in a world where",
  "let's dive in", "the reality is") and SLOP warnings gained unlock/harness/elevate.
  Deliberate rejects: no second vendored skill (drift surface), no all-adverbs ban,
  no Wh-opener ban. Atompick candidate for the template upstream.

- **Wiki digest + questions layers (2026-08-08):** audited the wiki skill against the user's
  `obsidian-research-instructions.pdf` (an Obsidian + LLM research-system guide) and external
  best practice (Matuschak evergreen notes, Zettelkasten, BASB). Verdict: the implementation
  matched or exceeded everything except two gaps, now closed. (1) No weekly digest: added
  `digests/` pages, a deterministic `gtm.py wiki-digest` collector (log.md + page frontmatter
  only, never raw/; ~400-token bounded bundle written to `work/digest-bundle.md`), and Phase 6
  in the wiki skill for the interactive synthesis. (2) No first-class open questions: added
  `questions/` pages (`status: open|resolved`, `resolved_by:`) with `overview.md` as the ranked
  view, the same pattern as watchlist.md vs entity pages. User decisions: the digest stays
  interactive (a scheduled headless digest was explicitly rejected; the no-cron doctrine is
  intact) and questions get both the folder and the ranked overview section. Schema, SKILL.md,
  gtm.py, README, 01-project.md and model-selection.md updated; validated against a fabricated
  vault in /tmp (window filtering, question status, theme activity, contradiction dating, the
  empty-window path, and a wiki-scan regression all verified). User to commit; port to the
  ng-voice instance via upstream merge.
- **Memory-bank instructions synced with upstream Cline docs (2026-07-27):** verified the
  memory-bank block in `.clinerules/05-custom-instructions.md` is a copy-paste snippet, not a
  Cline built-in (extension 4.0.10/4.0.11 ships none of the text; docs page is the only
  upstream; pasted copies never auto-update). Decision: keep the block in the repo (Cline's own
  docs recommend repo rules files), adopt the current upstream version (drops the three mermaid
  blocks, the Core Workflows section and the old Note line; ~40 lines lighter), and preserve the
  two load-bearing local disciplines as a marked "Local additions" section (plan/act workflow,
  review-every-file on update). `update-check` now watches the docs page: new `doc-page` entry
  type in `dependencies.json` (`cline-memory-bank-snippet`) plus Phase 2/Phase 4 handling in the
  skill. README rules table now lists all five `.clinerules` files. Same day: caveman skill
  evaluated and rejected; the chat-concision rule in 05 is the adopted alternative. Propagated
  to the ng-voice instance via upstream merge.
- **Ninth skill `wiki` built (2026-07-26):** the research knowledge base, implementing the
  Karpathy LLM-wiki pattern (user's `llm-wiki.md` brief) as an Obsidian vault at
  `research/<slug>/wiki/` per company instance. New: `gtm.py` commands `wiki-scan` (hash +
  extract raw/ into `wiki/work/` queue; `--notify` for launchd), `wiki-sweep` (HN/Reddit/
  competitor-change candidates, lens-ranked, approval-gated via `raw/inbox/`), `wiki-inbox`;
  `.cline/shared/references/wiki-schema.md` (vault conventions, templates, lint checklist);
  `.cline/skills/wiki/SKILL.md` (bootstrap/ingest/sweep/query/lint phases, interest lens
  derived from spec + strategy); `install-wiki-scan.sh` (per-instance 0700 launchd job —
  the repo's one scheduled exception, deterministic only, no API calls, no page writes).
  Design decisions from the user: per-instance vault; Tier-1 automation now (queue + notify),
  Tier-2 headless ingest deferred ~10 supervised ingests; corpus + approval-inbox sourcing;
  md/txt/HTML/PDF/images; wiki-native wikilink citations, lint instead of verify-gate;
  gated docs cite the source page's original URL via the spec ledger. Other skills read the
  vault index-first from their Phase 1 (company-spec, content-radar, strategy, cmo updated).
  `pypdf>=4` added to PEP 723 + dependencies.json; `.gitignore.company` gains
  `research/*/wiki/work/`. README/rules/model-selection/memory-bank updated to nine skills.
- **Cline global custom instructions moved into the repo (2026-07-26):** new
  `.clinerules/05-custom-instructions.md` holds the three blocks that lived in
  `~/Documents/Cline/Rules/custom_instructions.md` (machine-global): the "ignore line-too-long
  formatting errors" rule, a new chat-concision rule (added same day; protects plans, analyses,
  debates, memory-bank updates and all file contents from compression, defers to repo writing
  rules and `verify`), and the verbatim memory-bank workflow block. The global file is now a
  one-line pointer. Motivation: any fresh clone on any machine now reproduces the full working
  system; these behaviors no longer apply to the user's other repos. Also same day: evaluated
  the caveman skill (github.com/JuliusBrussee/caveman) for token savings and recommended
  against it; the concision rule is the adopted alternative. User to commit the new rules file.
- **README gained a skills-usage guide (2026-07-25):** new section "Using the skills: order,
  dependencies, and the iteration loop" (between instance creation and commit discipline):
  dependency table (who reads/writes what), first-run order on a fresh instance
  (company-spec → strategy → brand-kit → website-builder, with geo-audit/content-radar/cmo after),
  and a trigger-based iteration table (weekly/monthly/quarterly cadences + event-driven reruns).
  Content verified against all eight SKILL.md files.
- **Model/effort advisory ported (2026-07-25):** `model-selection.md` at repo root, from the
  ng-voice instance (its data-residency rule generalized to "the managed company"; no other
  diff). Per-skill Cline model + `--thinking` guidance: Sonnet 5 medium default, Opus 5 high
  for strategy/spec debates, DeepSeek v4-flash low for mechanical runs, Kimi K3 as
  website-builder escalation (its effort defaults to max; set explicitly), Qwen3.7-Max as
  cross-vendor challenger. Prices verified 2026-07-25; recheck 2026-08-31 (Sonnet 5 intro rate
  ends). `verify --file` green instance-side; cannot run in the template (no spec in working
  tree).

- **website-builder proof-ledger doctrine ported (2026-07-20):** cherry-pick `d7011e5`→`6810a42`
  from the ng-voice instance. Proof points are now recorded in
  `research/<slug>/website/proof-points.md` (internal, refreshed in place each run, gated with
  `gtm.py verify --file`) and **never rendered** on the public site; the visible proof apparatus
  (Pillars `note` fields, `Testimonial.evidenceTier`, /customers grading) is removed from the
  skill's schema/mapping guidance; open risk #4 rewritten (the ledger IS gated, rendered copy is
  not); Verification gains the ledger gate + a rendered-HTML leak check. `.clinerules` data flow
  records the artifact. User decision instance-side, generic part flowed back same-day.
- **First inbound port from the instance (2026-07-20):** the `strategy` skill (built in ng-voice)
  arrived via cherry-pick (`ec17e11`→`1e20733`, `07c5d66`→`8fa4588`) — six skills now. Also ported
  with it: `category-design.md` shared reference and the strategy.md-aware Phase-1 updates to
  company-spec/content-radar/geo-audit/website-builder. Template `.gitignore` gained
  `strategy.{md,pdf}` (company decision docs never enter template history).
- Split executed and verified: template = 25 tracked generic files, zero company paths in
  history; instance = initial company commit (86 files: spec, research tree, website).
- Prior: README template/instance lifecycle guide + ignore hardening (`c7d8598`), memory-bank
  bootstrap, Claude Code → Cline migration (tag `final-claude-code`).

## Next steps

- Finalize `strategy.md` (user confirms; flip status to committed) and commit: `.gitignore`,
  `company_specification.md`, `strategy.md`, interview archive, memory-bank updates (user
  commits; README step 5). Optionally add a per-company `origin` remote.
- Apply the Phase 8 spec edits once the user assents (§1 "what it replaces", §3 H1 primary,
  §9 advisory-vs-outsourcing, OQ5/OQ6 directional answers).
- `website-builder` next: builds tabula-rasa.net from strategy.md §2-§4 (Manifesto first, per
  the fix-first list; the M-FDE coinage is unclaimed as of 2026-08-10). `brand-kit` follows once
  a site exists to extract from; brand direction comes from strategy.md + the founder until then.
- Founder answers remaining Open Questions (1 identity, 2 HQ, 3 founded, 4 seed ratification,
  7 name-collision appetite; 5 and 6 directionally answered by strategy).
- Engine improvements flow in via `git fetch upstream && git merge upstream/main` (the
  `.gitattributes` hardening makes the two recurring conflicts auto-resolve).
- First `client-update` run is now possible: the Assumption Ledger it reads as its spine exists.
  Rot canary (`research/<slug>/canary/`) deliberately not set up yet: the skill itself advises
  waiting until the anti-ICP, concessions and kill criteria stop changing every session.
- Console first use: a colleague opens `/chat`; the transcript lands in
  `research/<slug>/strategy/interviews/console/` and the next `strategy` Phase 0 weighs it.
- Push `main` to origin once the merge review passes (`70722bc` and `d5c3ece` are local-only so
  far; two upstream merges not yet published).
- Keep this memory bank current after significant work.

## Important notes

- This working copy IS a company instance: `company_specification.md` and `research/` are real
  company data and get committed here; they must never flow back to the template (cherry-pick
  or format-patch generic engine improvements only, per README).
- `website/` exists and is live-in-progress (six pages, built 2026-08-11; roster update
  2026-08-15). It deliberately still says twelve roles: `client-update` is internal to the
  engine and never promoted on the public site (recorded in proof-points.md).
- `.env` exists with the geo-audit provider keys (ANTHROPIC, OPENAI, GOOGLE, PERPLEXITY) and
  PLAUSIBLE; no search keys, so `discover` uses the browser-search fallback and Reddit rate
  limits apply to `voices`. `ANTHROPIC_API_KEY` doubles as the console key (read by
  `control-panel/agent/` at startup).
