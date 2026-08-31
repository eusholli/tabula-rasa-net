# Active Context — tabula-rasa (template, formerly mkt-agents)

## Current work focus

**ng-voice instance split off (2026-07-20).** The former working copy (which held ng-voice's
gitignored data) is now `/Users/eusholli/dev/ng-voice` — the first real company instance. THIS
repo is a clean re-clone at the original path: the generic template again, no company data in its
working tree.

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

- **Prose-scoped retention budgets + strategy.md gate (2026-08-31, cherry-picked from the ezra
  instance).** The 6,000-word spec retention budget counted the whole file with
  `len(doc.split())`, so Source Ledger rows and Review History ate the budget and company-spec
  sessions shaved a few words of analysis per pass. `prose_words()` now counts prose only
  (tables, fenced code, frontmatter, URLs and evidence tags excluded; headings and list text
  count). `strategy.md` gained its own gates: the same 6,000-word prose budget, a 24-row
  Decision Log window (`migrate --apply` archives overflow to
  `research/<slug>/strategy/decision-log-archive.md`, never deletes), and a warning when
  `derived_from` predates the spec's `last_reviewed`. `validate` prints a per-section
  prose/table breakdown; both skills' Retire steps require an explicit in-session "what leaves
  for the wiki" decision rather than silent shaving. migrate's windowing steps now run even on
  a policy-current spec so verify's "run migrate --apply" direction cannot no-op.
  `MIGRATE_POLICY_VERSION` 3. Control panel: `strategy.*` metrics flow from spec-health.json,
  and `computeKpis`/`kpiDetail` learned the `strategy.` prefix.

- **Fourteenth skill, `deep-research` (2026-08-31).** Built in a company instance and ported here
  by cherry-pick. One brief goes to an external research agent (Manus, key-gated on
  `MANUS_API_KEY`); the agent returns claims carrying a URL and a verbatim quote, and
  `gtm.py deep-research` then drops the Tier D mills, re-fetches every remaining URL through the
  same `fetch_one` path `harvest` uses, and checks the quote against our own extraction. Only a
  finding that fetched and matched can be cited, and it cites the publisher, never the agent. Two
  gates guard the money: no key prints the cheaper fallback and exits 0, and without `--go` the
  command prints the assembled prompt with a credit estimate and spends nothing. Nothing in the
  engine dispatches it. The evidence for the split, including the evaluation that ranks this agent
  first on factual accuracy and eighth of nine on report quality, and the production test where it
  reported a clean pass over 104 of 180 files, is `.cline/shared/references/deep-research.md`. The
  instance's own first run reproduced that failure: one finding, its URL an internal
  `manus-webdev://` handle, its quote empty, its notes claiming sources verified, scored
  unreachable with nothing corroborated.

- **X Lists as a wiki-sweep channel (2026-08-26):** `gtm.py wiki-sweep` gained a fourth channel
  pulling the user's curated X Lists through the X Developer API v2 (app-only Bearer; public lists —
  private ones need user-context OAuth). Gated on `.env`'s `X_API_BEARER_TOKEN`/`X_LIST_IDS`, either
  missing skipping just the channel with a notice. Posts from the last 3 days only (client-side
  window — see below); article-linked posts propose the linked article as candidate with the tweet
  as context, text-only posts must clear the lens-term bar, dedup via the sweep's seen-set plus
  in-run suppression, per-run cap ~300 posts/list. Validated end to end live against the user's
  ai-native-sdlc-engineer list: 191 posts fetched, 18 article-linked proposed, and one article taken
  through wiki-inbox fetch+cache. **Live API contract diverges from both the older docs and pasted
  guidance:** request params are `post.fields` (not `tweet.fields`) and `pagination_token`; there is
  NO `start_time`. Response shape unchanged (`meta.next_token`, `includes.users`,
  `entities.urls[].expanded_url`). Errors can arrive in-band inside HTTP 200 (`{"errors": [...]}`) —
  surfacing that detail was needed twice during testing. Docs wired: wiki SKILL.md Phase 3 + the new
  Phase 6 "Agreement & disagreement" digest section, wiki-schema.md X-bundle convention (one source
  page per list per day), evidence-rules.md X-post tiering (named practitioner/vendor = Tier A
  attributed; journalists/analysts = B; anonymous never cited), consumer pointers in content-radar,
  cmo and strategy Phase 0/1, rosters in .clinerules/01-project.md and README, keys in .env.example.
  Mocked end-to-end test suite (/tmp/test_x_sweep.py, not committed) asserts classification, dedup
  and pagination under httpx MockTransport.

- **Client-update skill added (2026-08-16):** a thirteenth skill, `client-update`, writes the
  client-facing executive summary of assumption status and what changed since the last report, in
  Axios Smart Brevity. The spec's `## Assumption Ledger` is the spine: the report embeds a full
  snapshot table in the spec's own six-column shape, below a `<!-- internal -->` sentinel, so the
  next run diffs it with the existing `extract_assumption_ledger()` rather than new code and no new
  state file or `gtm.py` subcommand was needed. Two artifacts per run because the constraints
  conflict: the `.md` is hard-wrapped and evidence-tagged for `verify`, and `render_email.py`
  strips tags and unwraps paragraphs into the `.txt` the user pastes into email. That script
  refuses to write when markdown, a tag, an em dash or a dangling conjunction survives, the last of
  which catches a real trap (`closing both [A3] and [A4]` renders as `closing both and`). Smart
  Brevity's bolded signposts needed an explicit carve-out from writing rule 8, recorded in
  `.clinerules/03-writing.md` and scoped to this skill's output only. The skill is deliberately
  unpublished: counts moved twelve to thirteen across the repo's rosters, but the tabula-rasa-net
  website's twelve-role grid is unchanged, with a note in that instance's `proof-points.md` saying
  why.

- **`.agents/` distribution fixed (2026-08-16):** the README's claim that agents.md-convention
  clients read the same skills was false. `.gitignore` ignores `.agents/` and `.claude/` wholesale
  and only `.claude/skills/*` had been force-added, so `.agents/` never reached a clone (ezra-ai
  had no `.agents/` directory at all). Force-added all thirteen symlinks, rewrote the `.gitignore`
  comment so the exception reads as deliberate, and added a root `AGENTS.md` — the convention does
  not expand imports, so unlike `CLAUDE.md` it names the five `.clinerules/*.md` files to read.
  Note the earlier claim in this file that `.agents/skills/` was "untracked" was accurate, and the
  separate claim that `.agents/skills/wiki` was missing was not: all twelve links existed locally.

- **Pre-commit review skills added (2026-08-14):** two new skills, `website-review` and
  `content-review`, review uncommitted changes in plain, non-developer language, get approval, and
  commit only the reviewed paths on request. `website-review` covers `website/`; `content-review`
  covers `company_specification.md`, `strategy.md`, and `research/`. Both read a new `gtm.py
  changes` subcommand (bounded digest of uncommitted tracked changes, optional `--path` filters),
  and both keep the repo's no-em-dash / no-slop writing rules. The plan dropped the earlier
  "extend a code-diff explainer to prose" idea in favor of these two focused skills; `gtm.py changes`
  honored the bounded-digest invariant instead of pulling full diffs into context. Counts moved ten
  to twelve across `.clinerules/01-project.md`, `README.md`, `projectbrief.md`, `progress.md`,
  `systemPatterns.md`, `techContext.md`, and `model-selection.md`; symlinks added in `.claude/skills/`
  (tracked) and `.agents/skills/` (untracked).

- **Writing-style audit of an external "nine AI tells" list (2026-08-13):** evaluated a
  circulating nine-pattern list (binary contrasts, fragment doublets, "less X, more Y",
  self-applause, "the Excel of X", throat-clearing, rule-of-three, number ranges, recap
  endings) plus its "Use ASD-STE100" punchline against writing-style.md. Seven of nine
  were already covered, four of them hard-gated in STYLE. Two rejects: "a range means you
  never measured" (conflicts with the evidence rules: honest ranges are data, fake
  precision is fabrication, and the untagged-statistic gate already kills invented
  ranges) and ASD-STE100 (a controlled maintenance-manual vocabulary would flatten the
  voice layer and the keep-list's sentence-variety signal). Added one rule-9 pattern,
  "Comparisons that never name the shared property", and sharpened two examples
  (Dramatic fragmentation gains the "Fast. Simple." doublet; Importance puffery gains
  sentence-scale "And that matters."). No STYLE regex change: these are constructions,
  not phrases, and the gate stays conservative by design. Also fixed the stale
  "all ten rules" / "rules 8, 9 and 10" counts missed when rule 11 arrived. User to
  commit.

- **Browser lane decision + cross-client setup (2026-08-13):** evaluated two agent-browser
  alternatives (an agentic SDK layer that drives Chromium over CDP; a lightweight headless
  browser written from scratch) as Playwright replacements after Playwright install failures on
  a company-instance machine running Claude Code (which ships no browser tooling; Cline ships it
  built in). Rejected both, and the user asked that alternatives not be named in the repo: the
  SDK layer still needs a Chromium browser underneath and its AI primitives add LLM-key spend
  and non-determinism to a verification path that must stay deterministic; the lightweight
  browser has no rendering engine, so no screenshots and no responsive-layout checks, which
  website-builder's visual audit requires. Decision: Playwright stays the only browser lane; the
  fix is onboarding, not tooling. README gained "Verify the agent browser (every client)"
  (per-client setup for Cline / Claude Code / Cursor / generic MCP, `--browser chrome` to skip
  the Chromium download, a three-step example.com probe as the gate); website-builder's
  verification checklist gained item 0 (browser preflight; items 3, 5, 5b, 5c, 6 tagged
  "(browser required)"); SKILL.md compatibility line + Phase 5 and the control-panel rule point
  at it. A `gtm.py doctor` preflight command was proposed and rejected by the user. User to
  commit as one engine commit.


- **Upstream sync + Next.js 16.3 alignment (2026-08-13):** fast-forwarded `main` five commits
  (`1a76851`→`56fb2fd`): root `CLAUDE.md` importing `.clinerules/` plus tracked `.claude/skills/`
  symlinks (byte-identical to the untracked set already here; backup of those at
  `/tmp/tabula-rasa-claude-skills-backup`), writing-style rule 11 (CTA copy states a payoff),
  brand-kit Phase 5.5 type/spacing scale, website-builder whitespace tokens, plain-English
  proof-gap grep, mobile + tablet nav checks, Keystatic GitHub App optional in prod with an
  output-file-tracing check. Then the 16.3 pass: npm `latest` = 16.3.0 (verified today;
  control-panel was already pinned `^16.3.0` but its README said 16.2.10) —
  `.clinerules/01-project.md`, projectbrief, techContext and the website-builder scaffold line now
  name Next.js 16.3, with a dated Keystatic peer-range note (`@keystatic/next@5.0.4`, `next
  >=14`). progress.md's "no git remote" line corrected: `origin` exists on GitHub and ng-voice's
  `upstream` already targets it. User to commit the doc edits as one atomic commit; the pull
  itself was a fast-forward.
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

- Port the wiki digest + questions change to the ng-voice instance via upstream merge, then run
  one real Phase 6 digest there against live vault data.
- Receive generic improvements from the ng-voice instance via cherry-pick/format-patch (README).
- Keep this memory bank current after significant work.

## Important notes

- This working copy contains NO company data — `gtm.py init` would scaffold a fresh placeholder
  spec here; do that only if testing template behavior, never commit the result.
- `website/` no longer exists here; website work happens in the instance clones.
