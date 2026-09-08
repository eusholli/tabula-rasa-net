# tabula-rasa

An agentic marketing team for a single tech company, built as fourteen agent skills sharing one
engine (`.cline/shared/scripts/gtm.py`):

- **company-spec** — maintains `company_specification.md`, the living strategic digital twin
- **strategy** — turns the spec's evidence into `strategy.md`, the committed category/positioning/
  messaging/website strategy, via an interview that challenges your assumptions
- **content-radar** — sweeps press/community/competitors against the spec; drafts content
- **content-writer** — writes one publication-ready piece from a topic you choose (blog post,
  thought-leadership article, buyer-question answer, comparison): brand voice, every claim
  evidence-tagged, `verify`-gated
- **content-review** — the same plain-language, approve-then-commit review over your uncommitted
  spec/strategy/research/content changes, with verify + proof-gap flags, before you commit
- **geo-audit** — checks whether AI search engines cite your domain for buyer queries
- **brand-kit** — owns the brand and site-design specifications a website gets built from, by
  adversarial interview (`init`), from an existing site or repo (`import`), or by scraping the live
  site for evidence (`extract`)
- **website-builder** — builds/iterates the real Next.js marketing site from those two
  specifications
- **website-review** — explains the uncommitted changes under `website/` in plain, non-developer
  language, gets your approval, and commits them only on request (the greenlight step before you
  commit site work)
- **update-check** — checks all external dependencies (vendored rules, npm, PyPI, upstream docs
  and remotes) for drift and proposes follow-ups; run it weekly or whenever
- **cmo** — advises what to do next from the same status the control panel displays (shared
  artifacts + `kpi-targets.json`); debates it with you, then writes a dated verified briefing
- **client-update** — writes the client-facing executive summary of where your assumptions stand
  and what changed since the last one, in Axios Smart Brevity: a verified dated record plus a
  paste-ready plain-text copy for email. Internal to the engine; never promoted on a managed
  company's public site
- **wiki** — maintains the research knowledge base: an Obsidian vault at
  `research/<slug>/wiki/` you clip sources into; the skill ingests, cross-references and keeps
  current who to follow and what the category is discussing, all driven by the spec's lens.
  Open questions are first-class pages, and the vault's one output is the **signal report**
  (`signal-report.md`): what the market is saying now, whether that changed direction since
  the last one, and what it implies for strategy. `/wiki expert` runs the whole loop
  unattended in one session
- **deep-research** — sends one brief to an external research agent (Manus), then re-fetches every
  URL it returns and checks every quote against our own extraction, so only what corroborates can
  be cited. Optional and key-gated (`MANUS_API_KEY`), invoked by you and nothing else, and it
  spends nothing until you approve the plan

The skills are client-agnostic. `.cline/skills/` is the single source of truth; `.claude/skills/`
and `.agents/skills/` hold only symlinks into it, so [Cline](https://cline.bot), Claude Code and
any client that follows the `.agents/skills/` convention all read the same files. Both symlink
registries are tracked (force-added past the `.gitignore` rule that keeps tool-generated
scaffolding out), so a clone gets them from `upstream` like the rest of the engine. The three
entry points match too: `.clinerules/` for Cline, `CLAUDE.md` for Claude Code, `AGENTS.md` for
agents.md-convention tools, all pointing at the same `.clinerules/*.md`. Each `SKILL.md`
carries `compatibility:` and `metadata:` frontmatter; bulky checklists live in a skill's
`references/` directory, loaded on demand; tool references name the client's equivalent (Cline:
`fetch_web_content`; Claude Code: `WebFetch`).

**This repo is the generic template.** It is cloned once per managed company; each clone becomes
that company's own repo. Company data never enters this template's history — the `.gitignore`
mode switch below is what keeps that true, and this README documents how the template and its
clones are managed, including how engine improvements flow in both directions.

## The two modes

| Path | Template mode (this repo) | Instance mode (company clone) |
|---|---|---|
| `.cline/`, `.claude/`, `.agents/`, `.clinerules/`, `CLAUDE.md`, `AGENTS.md`, `control-panel/`, `README.md`, `model-selection.md`, `.env.example` | tracked | tracked (the shared engine) |
| `memory-bank/` | ignored | **tracked** — project memory, per-company state. New clones bootstrap an empty bank; existing clones keep theirs (tracked beats the template ignore) |
| `.gitignore` | template rules (ignore all company data) | replaced by a copy of `.gitignore.company` |
| `.gitignore.company` | tracked | **kept tracked** — upstream ignore improvements land here |
| `company_specification.{md,pdf}` | ignored | **tracked** — the living strategy doc |
| `strategy.{md,pdf}` | ignored | **tracked** — the committed market-strategy doc |
| `research/` findings, brand kit, geo-audit reports | ignored | **tracked** |
| `research/.cache/`, `research/*/work/` | ignored | ignored (regenerable intermediates) |
| `website/` | ignored | **tracked** — the real site, minus `node_modules/`, `.next/`, env files |
| `.env` | ignored | ignored — never commit keys, in either mode |

Because the template never tracks company paths, upstream history never touches them — which is
why merging template improvements into a clone is almost always conflict-free. The only two files
that diverge by design are `.gitignore` (every clone rewrites it once) and `memory-bank/` (both
sides keep it current). Both conflicts are expected; resolutions are below.

## One-time: put the template on a remote

So clones can reference it as `upstream`:

```bash
cd /path/to/tabula-rasa
git remote add origin <template-repo-url>
git push -u origin main --tags
```

(Cloning straight from the local path also works — a remote just makes life easier.)

## Create a company instance

```bash
git clone <template-repo-url-or-path> <company-slug>
cd <company-slug>

git remote rename origin upstream          # template = the source of engine improvements
git remote add origin <company-repo-url>   # this company's own repo

cp .gitignore.company .gitignore           # switch to instance mode — cp, NOT mv
git add .gitignore
git commit -m "Switch to instance mode"

cp .env.example .env                       # fill in whatever keys you have; all are optional
uv run .cline/shared/scripts/gtm.py init   # scaffold company_specification.md

# Optional: to run the control-panel's remote chat (see "Control panel" below),
# also install its agent process separately — it is not part of the npm workspace above:
cd control-panel && npm install && cd agent && npm install && cd ../..

# fill in the spec (the /company-spec skill drives this), then:
git add -A
git commit -m "Initial company specification"
git push -u origin main
```

Notes:

- **`cp`, not `mv`.** Keeping `.gitignore.company` tracked in the clone is what lets upstream
  improvements to the instance-mode ignore rules merge cleanly later — you then re-apply them
  with another `cp`.
- The first `uv run` auto-installs `gtm.py`'s dependencies (PEP 723 inline metadata; needs uv and
  Python 3.12+). No venv, no `pip install`.

### Verify the agent browser (every client)

A few workflows need a real browser, not just fetch tools: website-builder's visual audit items
(screenshots, responsive breakpoints, and the live Keystatic edit on the clones that opted into that
CMS layer) and the control-panel smoke pass.
Everything else verifies with `curl` and scripts. The browser is always Playwright driving
Chrome/Chromium, but how it arrives depends on the client:

| Client | Setup |
|---|---|
| Cline | Nothing to install; the browser tool is built in. If a launch fails, check Cline's browser settings (Chrome path, headless toggle). |
| Claude Code | `claude mcp add playwright npx @playwright/mcp@latest` |
| Cursor, VS Code, other MCP clients | Add to the client's MCP config: `{"mcpServers": {"playwright": {"command": "npx", "args": ["@playwright/mcp@latest"]}}}` |

Without this step, clients other than Cline have no browser at all, and a skill run either stalls
or tries to install Playwright (plus its Chromium download) mid-session. Under Claude Code, you
normally never have to run the `claude mcp add` command by hand: website-builder's browser
preflight (verification.md item 0) checks `claude mcp list` for a `playwright` entry on first
failure, adds it if missing, and retries once. Cursor and other generic MCP clients still need the
manual config edit below. Two notes keep the install painless:

- **Skip the Chromium download** (the step that fails behind proxies and on minimal machines):
  point the server at an installed Chrome instead:
  `"args": ["@playwright/mcp@latest", "--browser", "chrome"]`. Other channels: `msedge`,
  `firefox`, `webkit`. Use `--executable-path <path>` for a browser in a non-standard location,
  and `--headless` on machines without a display. Requires Node.js 18+.
- Only if no system browser exists at all: `npx playwright install chromium`.

Then verify once, before the first website-builder or control-panel run. Ask the agent to:

1. navigate to `https://example.com`,
2. confirm the page shows the "Example Domain" heading,
3. take a screenshot.

All three succeeding means the browser lane works, and it works identically across clients. If it
fails, fix the setup before running any skill that needs it: website-builder enforces this probe
at item 0 of its verification checklist and will not sign off layout changes without it.

## Using the skills: order, dependencies, and the iteration loop

All fourteen skills are manually invoked (skill matching in your client, or `/skill-name`); nothing
runs on a timer. The one scheduled exception is the wiki's 0700 `wiki-scan` launchd job: deterministic
local preprocessing (no API calls, no page writes), never a skill run — synthesis stays in
sessions. The order below is not arbitrary — each skill reads what the earlier ones wrote.

### What depends on what

| Skill | Reads (**bold** = hard requirement) | Produces |
|---|---|---|
| company-spec | nothing: the bootstrap interviews you | `company_specification.md` + its Source Ledger |
| strategy | **`company_specification.md`** (stops without it) | `strategy.md`, interview archive under `research/<slug>/strategy/` |
| brand-kit | `extract`: **a live website URL** (explicit, or the spec's `website:` frontmatter). `init`/`import`: **`company_specification.md`** (stops without it) and `strategy.md`; `import` also takes a git URL or a website URL | `research/<slug>/brand-kit/`: `brand-kit.md` + `site-design.md` (the specs), `brand-kit.json`, extraction evidence |
| website-builder | **both specs from brand-kit** on a new site (stops without them), **`company_specification.md`**, `strategy.md` when present (direction of record) | `website/`, `research/<slug>/website/proof-points.md`, `research/<slug>/website/site-manifest.json` |
| content-radar | **`company_specification.md`**, `strategy.md` first when present | dated findings + drafts under `research/content/<date>/` |
| content-writer | **`company_specification.md`**, `strategy.md` first when present, `brand-kit.json` voice when present | dated, `verify`-gated pieces under `research/content/<date>/` + claims-and-proof table |
| geo-audit | `company_specification.md` (real runs; a MOCK mode exists for testing), `strategy.md` §4 query targets when present | `research/<slug>/geo-audit/` reports (append-only) |
| cmo | every artifact above, plus `research/<slug>/kpi-targets.json` | dated briefing under `research/<slug>/cmo/` |
| client-update | **`company_specification.md`**'s Assumption Ledger and Decision Log, the previous report's snapshot, `strategy.md`, visitor-visible `website/` commits, `proof-points.md` | dated `verify`-gated record + paste-ready `.txt` under `research/<slug>/client-update/` |
| wiki | **`company_specification.md`** (drives the interest lens), `strategy.md` when present, sources the user drops into `research/<slug>/wiki/raw/`, plus the user's curated X Lists via the wiki sweep (`X_API_BEARER_TOKEN`/`X_LIST_IDS`) | the vault: `research/<slug>/wiki/` (index, log, watchlist, source/entity/theme/question pages) plus its one gated output, `signal-report.md` |
| deep-research | the brief you write with it, `company_specification.md` sections it needs for context; requires `MANUS_API_KEY` | dated `findings.json` + `findings.md` under `research/<slug>/deep-research/`, each finding marked `ok`, `unquoted` or `unreachable` |
| update-check | `.cline/shared/dependencies.json` only: no company data | a drift digest with proposals (never auto-upgrades) |
| website-review | uncommitted changes under `website/` only; reads `gtm.py changes --path website` | plain-language review + approval; optional commit of the reviewed `website/` paths |
| content-review | uncommitted changes to `company_specification.md`, `strategy.md`, `research/`; reads `gtm.py changes` | plain-language review + verify/proof-gap flags; optional commit of the reviewed content |

The short version: **company-spec and strategy are the foundation** (evidence first, then
decisions). brand-kit, website-builder, content-radar, content-writer and geo-audit are the **execution layer**
that consumes both. cmo is the **advisory layer** that reads everything once it exists, and client-update is the
**reporting layer** that tells the client what all of it adds up to.
wiki is the **research layer** the other skills read: your clipped sources become a
maintained, cross-referenced knowledge base. update-check maintains the engine itself and
is independent of company data.

### First run on a fresh instance

After the clone setup above (instance mode committed, spec scaffolded):

1. **company-spec** — the bootstrap interview fills in the spec. This is the long session; it ends
   with `gtm.py verify` green and the "Initial company specification" commit. Everything else is
   blocked until this exists.
2. **strategy** — commits the category, positioning, message house, website direction and the §4
   GEO/SEO target queries the measurement skills use. Requires step 1.
3. **brand-kit** — writes the two specifications the site is built from. Start with `extract`
   against your current live site to gather evidence, then `init` to argue the brand out (or
   `import` if you have a site or a repo to start from). These are long, deliberately adversarial
   interviews: run them on Opus at high effort. They produce `brand-kit.md` and `site-design.md`.
4. **website-builder** — builds and iterates the new site locally from those two specifications,
   plus strategy and spec. It will not scaffold a new site without them.
5. **geo-audit** — first citation sweep. It audits the *public* domain, so it can run as early as
   step 2 to baseline current visibility before the new site ships. One run is a snapshot; trend
   claims need 3+ runs of the same frozen query spine.
6. **content-radar** — first sweep and drafts against the committed message house; pick a gap from
   it and run **content-writer** to produce the first full, verified piece.
7. **cmo** — first briefing, once the artifacts above exist. If `kpi-targets.json` is missing it
   says so and treats metrics as informational (no flags); create it then — the briefing proposes
   targets — so the control panel and cmo compute flags from the same file.
8. **client-update** — the first client report, once the spec has an Assumption Ledger worth
   reporting on. It is the only skill that produces something you send outside the team, so it runs
   last and only on your approval.

Steps 3, 5 and 6 depend only on steps 1–2, not on each other — order them as you like. But run
brand-kit before website-builder (which requires its two specifications for a new site) and before
content-writer (which wants the voice), and run geo-audit before the
new site ships if you want a before/after baseline. update-check has no company dependency: run it
weekly from day one. wiki has only a spec dependency: bootstrap the vault any time after step 1
and it starts compounding from the sources you clip.

### Iterating: the standing loop

Steady state is a cycle: **spec** (what is true) → **strategy** (what we commit to) →
**execution** (website-builder, content-radar) → **measurement** (geo-audit, control panel) →
**priorities** (cmo) → and the briefing's findings feed the next **spec** debate.

| Trigger | What to rerun, in order |
|---|---|
| Weekly, while the category is young | company-spec revisit (one debated section); update-check; a wiki run to produce a fresh signal report if sources were ingested |
| `gtm.py diff` shows competitor pages changed | company-spec §7 touch-up; strategy revisit if an assumption broke; content-radar to sweep, then content-writer to write the gap into a full piece |
| A harvest or sweep reports pages it could not fetch | `gtm.py blocked` to see the queue grouped by host. Incumbents that 403 every scraper are expected and get sourced from trade press instead; say so in the document rather than leaving the gap silent |
| `strategy.md` revised | website-builder, content-radar and content-writer execute the new direction; if §4 query targets changed, geo-audit's spine changes too (trend continuity restarts) |
| New site ships or a redesign lands | geo-audit to measure citation movement. The specifications stay current through website-builder's own reconciliation, so no brand-kit re-run is needed unless the brand itself changed |
| Someone edited the site by hand | nothing: the next website-builder run reads the drift with `gtm.py site-audit` and reconciles the specifications to it |
| Monthly | geo-audit sweep (the automated "ten-minute monthly check"); cmo briefing on the trend |
| Occasionally, and never in the trend spine | geo-audit calibration: `--calibrate-sheet` writes a capture sheet, you ask the four chat UIs by hand, `--calibrate-score <date>` scores the answer against the newest API rows. It measures how far the provider APIs sit from what a buyer is actually shown |
| On your client-reporting cadence | client-update: what the assumptions say now, what changed, what shipped |
| Quarterly, once the category settles | full company-spec + strategy revisit |
| Daily 07:00 (automatic) + whenever you clip sources | wiki: the launchd `wiki-scan` queues new `raw/` drops; say "ingest" in a session to synthesize; lint every few ingests |
| Before committing a session's work | content-review (spec/strategy/research) and website-review (site): plain-language review, approve or revise, then optional commit |

Two rules of thumb:

- **Never execute against stale decisions.** When `strategy.md` changes, rerun the execution
  skills before measuring again, or geo-audit measures a site and content that no longer say what
  you committed to.
- **The dashboard and cmo never diverge by construction** — both read the same artifacts and
  `kpi-targets.json`. Use the control panel for a glance between sessions; use cmo for the debate
  about what to do next.

## Working in an instance: commit discipline

- **Company data** (`company_specification.md`, `strategy.md`, `research/`, `website/`, content
  drafts): commit freely, at any granularity.
- **Engine improvements** (anything under `.cline/` or `.clinerules/`, plus `CLAUDE.md`,
  `AGENTS.md`, `README.md`, `.env.example`, `.gitignore.company`): make them their **own atomic
  commits**, never mixed with company data in the same commit. These commits are the candidates to
  send back upstream — a mixed commit can't be cherry-picked without dragging company data with it.
- **Entry points travel with the change.** `CLAUDE.md` and `AGENTS.md` hold no rules, only a map
  of where the rules and skills live. Whenever a change to the instructions or the skills moves,
  renames, adds or removes something that map names, both files are updated **in the same commit**
  and stay identical to each other. A commit that changes a rule or a skill and leaves the map
  stale is incomplete: an agent that can't find a directory doesn't read it. Both are tracked in
  the template, ignored by nothing, and reach every clone through the merge below. The rule and
  its two check commands are in `.clinerules/01-project.md`, "Keeping the entry points in step".
- **Instance ignore-rule improvements:** edit `.gitignore.company` (that's the file that flows
  back to the template and out to the other clones), then `cp .gitignore.company .gitignore` to
  apply it locally.

## Pull template improvements into an instance

```bash
git fetch upstream
git merge upstream/main
```

This is almost always clean — upstream history never touches company paths. The two expected
exceptions:

- **`.gitignore`** — conflicts only when the template changed its own (template-mode) ignore
  file. Keep the instance version, then hand-port any new universal lines (the `.DS_Store`
  class):
  ```bash
  git checkout --ours .gitignore && git add .gitignore && git merge --continue
  ```
  Template changes to *instance-mode* ignore rules arrive via `.gitignore.company` instead, which
  merges cleanly — apply them with `cp .gitignore.company .gitignore` and commit.
- **`memory-bank/`** — per-company state, ignored by the template's `.gitignore`. Existing
  clones keep their tracked bank (a tracked file beats the ignore rule), so an upstream merge
  never touches it. New clones start with no bank and bootstrap one per
  `.clinerules/05-custom-instructions.md`. If a pre-2026-09-08 clone (whose bank is still
  tracked and shared with the template) conflicts, keep the instance version and skim the
  template's side for anything worth porting by hand:
  ```bash
  git checkout --ours memory-bank && git add memory-bank && git merge --continue
  ```

A conflict in any *company* path (`company_specification.md`, `research/`, `website/`) means
company data has leaked into template history — stop and investigate (see Guardrails) before
resolving.

## Contribute improvements back to the template

Rule zero: **never `git merge` an instance branch into the template, and never push instance
refs to the template remote.** Instance history contains company data; merging or pushing it in
destroys the clean-template property permanently — for every clone made afterwards.

Cherry-pick the generic commits instead, driven from the template side:

```bash
cd /path/to/tabula-rasa
git remote add <company-slug> <instance-path-or-url>
git fetch <company-slug>
git log --oneline main..<company-slug>/main     # find the generic-improvement commits
git show <sha> --stat                           # VERIFY: generic paths only, zero company data
git cherry-pick -x <sha>                        # one per commit, oldest first
git remote remove <company-slug>                # drops the fetched refs; objects get gc'd
git push
```

The fetch pulls instance objects into the local object store temporarily, but cherry-pick creates
fresh commits containing only the generic changes — only those are ever pushed.

Zero-footprint alternative (nothing is fetched at all) — patches:

```bash
# in the instance:
git format-patch -1 <sha>          # one .patch file per generic commit
# in the template:
git am 0001-*.patch
```

Other clones then receive the improvement via their normal `git fetch upstream && git merge
upstream/main`.

## Guardrails: keeping company data out of the template

The mode switch is enforced by `.gitignore`, not by discipline. Two habits keep it airtight:

1. In the template, never `git add -f` / `--force` a company path — force-add defeats the ignore.
2. After any history surgery, re-run the audit (from the template root):

```bash
git status --ignored --short
#   -> ignored set must be only: company data, .env, caches, OS junk

git check-ignore -v company_specification.md research website .env
#   -> each must print a matching .gitignore rule

git log --all --oneline -- company_specification.md company_specification.pdf research/ website/ .env
#   -> must print NOTHING (company data has never entered history)
```

If company data ever does land in template history: it is in the object store of every clone made
since. Rotate any leaked secrets first; then either rewrite history (`git filter-repo`) and
re-clone everywhere, or — for non-sensitive data — delete it going forward and accept the
historical trace.

## Optional hardening

- **Auto-resolve the two recurring merge conflicts in a clone** (one-time, per instance):

  ```bash
  printf '.gitignore merge=ours\nmemory-bank/** merge=ours\n' >> .gitattributes
  git config merge.ours.driver true
  git add .gitattributes && git commit -m "Auto-resolve instance-mode merge conflicts"
  ```

  Upstream merges then never conflict on `.gitignore` or the memory bank — the instance's version
  always wins — and ignore-rule updates still arrive cleanly via `.gitignore.company`.

- **Pre-commit hook in each template working copy** (hooks are not cloned, so per machine) —
  `.git/hooks/pre-commit`:

  ```bash
  #!/bin/sh
  if git diff --cached --name-only | grep -qE '^(company_specification\.(md|pdf)|research/|website/|\.env$)'; then
    echo "refusing to commit company data to the template repo" >&2
    exit 1
  fi
  ```

## Where everything lives

| What | Where |
|---|---|
| Agent rules (architecture, evidence rules, gotchas) | `.clinerules/01-project.md` (always-on), `.clinerules/02-website.md` (website work), `.clinerules/03-writing.md` (prose rules), `.clinerules/04-control-panel.md` (control panel work), `.clinerules/05-custom-instructions.md` (chat concision + memory-bank workflow, tracks Cline's docs snippet) |
| Per-client entry points into those rules | `CLAUDE.md` (Claude Code, `@`-imports), `AGENTS.md` (agents.md convention, no import expansion so it names the five files to read), `.clinerules/` itself (Cline, native). Both files are pointers only, both are tracked, and both get updated in the same commit as any change to the shape of the rules or skills |
| The fourteen skills | `.cline/skills/<name>/SKILL.md` (+ on-demand per-skill `references/`), symlinked into `.claude/skills/` and `.agents/skills/` |
| Shared engine + references | `.cline/shared/` — engine + on-demand `references/` (`writing-style.md`, `evidence-rules.md`, `first-principles.md`, `category-design.md`, `positioning.md`, `buyer-questions.md`, `icp-and-channels.md`, `competitive-analysis.md`, `wiki-schema.md`, `blocked-surfaces.md`, `console-mode.md`, `rot-canary.md`) |
| Per-skill model + effort advisory | `model-selection.md` |
| Status dashboard + remote console | `control-panel/` (see the section below), `control-panel/docs/` (console guide, deployment) |
| API keys (all optional, degrade gracefully) | `.env.example` → copy to `.env` per clone |
| Cline's continuity docs | `memory-bank/` |

## Control panel

`control-panel/` ships two things in one Next.js app: a status dashboard and, optionally, a
remote strategy-collaborator chat.

The dashboard is read-only: KPI performance flags and per-artifact freshness, computed from
`research/<slug>/` and the shared `research/<slug>/kpi-targets.json` — the same sources the
`/cmo` skill reads, so the dashboard and the advice never diverge. It runs locally in an
instance (`npm run dev` inside `control-panel/`), keeps a rebuildable SQLite projection of the
artifacts in a gitignored file, makes no LLM calls itself, and never touches the public
marketing site.

The optional `/chat` surface adds a second, separate process, `control-panel/agent/`, that
hosts the Claude Agent SDK behind loopback (`127.0.0.1`, not reachable from outside the host).
It is the only thing in this app that holds `ANTHROPIC_API_KEY`; the Next.js app reaches it
only through a proxy route and never imports a provider SDK itself. Colleagues without repo
access can debate strategy through this chat from a browser; the model can read the repo but
cannot write, edit, or run `git` or any mutating shell command, and every conversation is
recorded to `research/<slug>/strategy/interviews/console/` for `strategy` Phase 0 to read
later — the conversation itself never edits `strategy.md` or `company_specification.md`
directly. A separate hourly job, `control-panel/agent/collect-chats.ts`, collapses those
transcripts onto a `new-chat` branch for the operator to merge; it holds no API key and makes
no model calls.

This split is a deliberate architecture invariant, not an implementation detail — see
`.clinerules/04-control-panel.md` for the full list of what must not be undone. Running the
console is optional: a clone that only wants the dashboard can skip `control-panel/agent/`
entirely and ignore the console-specific env vars below. See `control-panel/README.md`,
`control-panel/docs/console-guide.md` (what the chat can and can't do, day to day), and
`control-panel/docs/deployment-hetzner.md` (running it on a shared host) for the rest.
