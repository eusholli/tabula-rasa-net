# tabula-rasa

An agentic marketing team for a single tech company, built as twenty-four agent skills sharing one
engine (`.cline/shared/scripts/gtm.py`):

- **company-spec** — maintains `company_specification.md`, the living strategic digital twin
- **strategy** — turns the spec's evidence into `strategy.md`, the committed category/positioning/
  messaging strategy and the buyers it targets, via an interview that challenges your assumptions
- **content-radar** — sweeps press and competitors against the spec and the wiki's signal
  report; writes ranked content gaps as briefs for content-writer and earned-media actions for cmo
- **content-writer** — writes one publication-ready piece from a topic you choose (blog post,
  thought-leadership article, buyer-question answer, comparison): brand voice, every claim
  evidence-tagged, `verify`-gated
- **content-interviewer** — (experimental) builds a bylined piece (founder post, LinkedIn or X
  article, contributed article, a series) from the author's own spoken answers, so it reads as
  theirs to readers and AI detectors; picks the venues the operating plan names
- **content-review** — the same plain-language, approve-then-commit review over your uncommitted
  spec/strategy/research/content changes, with verify + proof-gap flags, before you commit
- **geo-audit** — checks whether AI search engines cite your domain for buyer queries
- **brand-kit** — owns the brand contract and the token contract a website gets built from, by
  adversarial interview (`init`), from an existing site or repo (`import`), or by scraping the live
  site for evidence (`extract`)
- **website-builder** — builds and iterates the real Next.js marketing site, which is the
  company's statement of record: what the company says in public is what the site says
- **website-review** — explains the uncommitted changes under `website/`, and the decision records
  behind them, in plain, non-developer
  language, gets your approval, and commits them only on request (the greenlight step before you
  commit site work)
- **update-check** — checks all external dependencies (vendored rules, npm, PyPI, upstream docs
  and remotes) for drift and proposes follow-ups; run it weekly or whenever
- **cmo** — owns the marketing operating plan and every launch or campaign plan, agreed with you
  section by section; then reviews the same status the control panel displays (shared artifacts +
  `kpi-targets.json`) against that plan, debates what to do next, writes a dated verified
  briefing, keeps an action ledger, and offers to run the next session in place, queuing what you defer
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
scaffolding out), so a clone gets them from `upstream` like the rest of the engine. The rules match
too, because every client now reads one file: `AGENTS.md`, directly for Cline and Codex, through
`CLAUDE.md`'s single `@AGENTS.md` import for Claude Code. Two scoped rule files stay in
`.clinerules/` and load on demand, `02-website.md` for website work and `04-control-panel.md` for
the control panel. Each `SKILL.md` carries `compatibility:` and `metadata:` frontmatter; bulky
checklists live in a skill's `references/` directory, loaded on demand; tool references name the
client's equivalent (Cline: `fetch_web_content`; Claude Code: `WebFetch`).

**This repo is the generic template.** It is cloned once per managed company; each clone becomes
that company's own repo. Company data never enters this template's history — the `.gitignore`
mode switch below is what keeps that true, and this README documents how the template and its
clones are managed, including how engine improvements flow in both directions.

## The two modes

| Path | Template mode (this repo) | Instance mode (company clone) |
|---|---|---|
| `.cline/`, `.claude/`, `.agents/`, `.clinerules/`, `CLAUDE.md`, `AGENTS.md`, `control-panel/`, `README.md`, `QUICKSTART.md`, `model-selection.md`, `.env.example` | tracked | tracked (the shared engine) |
| `memory/`, `memory-archive/` | never committed here — memory does not travel | **tracked** — the clone's own memory, one fact per file, per `.cline/shared/references/memory-contract.md`; `memory-archive/` is the frozen Cline memory bank if the clone had one |
| `.gitignore` | template rules (ignore all company data) | replaced by a copy of `.gitignore.company` |
| `.gitignore.company` | tracked | **kept tracked** — upstream ignore improvements land here |
| `company_specification.{md,pdf}` | ignored | **tracked** — the living strategy doc |
| `strategy.{md,pdf}` | ignored | **tracked** — the committed market-strategy doc |
| `research/` findings, brand kit, geo-audit reports | ignored | **tracked** |
| `research/.cache/`, `research/*/work/` | ignored | ignored (regenerable intermediates) |
| `website/` | ignored | **tracked** — the real site, minus `node_modules/`, `.next/`, env files |
| `.env` | ignored | ignored — never commit keys, in either mode |

Because the template never tracks company paths, upstream history never touches them — which is
why merging template improvements into a clone is almost always conflict-free. One file diverges by
design: `.gitignore`, which every clone rewrites once. Memory used to be the second and no longer is:
memory does not travel, so nothing in a clone's `memory/` is ever cherry-picked back. The template's
own stale bank was the last loose end and it is closed; the merge it causes once is below.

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
git config core.hooksPath .githooks        # post-merge re-renders stale *.reader.md copies

# Optional: to run the control-panel's remote chat (see "Control panel" below),
# also install its agent process separately — it is not part of the npm workspace above:
cd control-panel && npm install && cd agent && npm install && cd ../..

# fill in the spec (the /company-spec skill drives this), then:
git add -A
git commit -m "Initial company specification"
git push -u origin main
```

`QUICKSTART.md` is the short path through the agent team: setup, the first week in order, and daily use.
To run the agent team for this company (Slack approvals, scheduled runs), follow
`control-panel/docs/team-guide.md`, "Setup, once per company", after the spec is committed. It needs
the control-panel install above, which is then no longer optional, and a Slack app of its own.

Notes:

- **`cp`, not `mv`.** Keeping `.gitignore.company` tracked in the clone is what lets upstream
  improvements to the instance-mode ignore rules merge cleanly later — you then re-apply them
  with another `cp`.
- **A site that lives in its own repository** (a community project, or a public site beside this
  private repo) is declared, not copied in. Add `site_repo: <https-url>` to the spec frontmatter and
  `/website` to `.gitignore` (no trailing slash, so it also catches a symlink, and re-add it after
  any later `cp .gitignore.company .gitignore`). Then run `uv run .cline/shared/scripts/gtm.py
  site-sync`, or `ln -s ../<site> website` where the site is already cloned beside this repo. This
  repo then reads the site and never writes it: `.cline/shared/references/site-repo.md`.
- The first `uv run` auto-installs `gtm.py`'s dependencies (PEP 723 inline metadata; needs uv and
  Python 3.12+). No venv, no `pip install`.
- **Point Claude Code's memory at the clone**, per machine, in `.claude/settings.local.json`, which
  is untracked by design:
  ```json
  { "autoMemoryDirectory": "/absolute/path/to/<company-slug>/memory", "autoDreamEnabled": false }
  ```
  The path is absolute because Claude Code normalises a relative one without joining a base
  directory, so `./memory` would follow whatever directory the session was launched from. It cannot
  be committed either way: the key is ignored in a checked-in `.claude/settings.json` for security.
  `autoDreamEnabled: false` keeps background memory consolidation off, so nothing rewrites gated,
  git-tracked files at a moment nobody chose. Cline and Codex read `memory/` without any of this;
  only Claude Code's writes need the pointer. `uv run .cline/shared/scripts/gtm.py memory-check`
  warns when the setting is missing and fails when it points somewhere else.

### Verify the agent browser (every client)

A few workflows need a real browser, not just fetch tools: website-builder's visual audit items
(screenshots and responsive breakpoints) and the control-panel smoke pass.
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

All twenty-four skills are manually invoked (skill matching in your client, or `/skill-name`); nothing
runs on a timer. The scheduled exceptions are deterministic jobs, never a skill run: the wiki's 0700
`wiki-scan` launchd job, the console's hourly transcript collector, the daily
`pipeline-pull`, `site-ops`' daily data pull, `social-ops`' daily drafting run, which publishes nothing, and `lifecycle`'s daily pull, which sends nothing (see `.cline/skills/README.md`). Synthesis stays in sessions. The order below is not arbitrary — each skill reads what the earlier ones wrote.

### What depends on what

| Skill | Reads (**bold** = hard requirement) | Produces |
|---|---|---|
| company-spec | nothing: the bootstrap interviews you | `company_specification.md` + its Source Ledger in `research/<slug>/spec/` |
| strategy | **`company_specification.md`** (stops without it) | `strategy.md`, interview archive under `research/<slug>/strategy/` |
| brand-kit | `extract`: **a live website URL** (explicit, or the spec's `website:` frontmatter). `init`/`import`: **`company_specification.md`** (stops without it) and `strategy.md`; `import` also takes a git URL or a website URL | `research/<slug>/brand-kit/brand-contract.md` (voice, lexicon, visual direction), the token contract in `website/src/app/globals.css`, `brand-kit.json`, extraction evidence |
| website-builder | the `.tsx` files it is changing, `brand-contract.md`, `design-floor.md`, `site-architecture.md`; anything further only when the change demands it | `website/`, the company's statement of record; `public/llms.txt` and `llms-full.txt`, regenerated from it |
| content-radar | **`company_specification.md`**, `strategy.md` first when present, the wiki's `signal-report.md` when present | a dated `findings.md` under `research/content/<date>/`: ranked gaps, each a content-writer brief or an earned-media action |
| content-writer | **`company_specification.md`**, `strategy.md` first when present, `brand-kit.json` voice when present | dated, `verify`-gated pieces under `research/content/<date>/` + claims-and-proof table |
| content-interviewer | **`company_specification.md`**, **`strategy.md`**, the author's profile, the wiki and Source Ledger, the operating plan's Channels | interviews and the answer bank under `research/<slug>/authors/<author>/`; gated bylined pieces under `research/content/<date>/` + metrics records |
| geo-audit | `company_specification.md` (real runs; a MOCK mode exists for testing), the queries we must win in `strategy.md`'s Buyers section when present | `research/<slug>/geo-audit/` reports (append-only) |
| cmo | **`strategy.md`** for a plan (stops without it), every artifact above, plus `research/<slug>/kpi-targets.json` | under `research/<slug>/cmo/`: the approved `operating-plan.md`, launch and campaign plans in `plans/`, dated briefings, the `actions.md` ledger |
| client-update | **`company_specification.md`** plus its Assumption Ledger and Decision Log under `research/<slug>/spec/`, the previous report's snapshot, `strategy.md`, visitor-visible `website/` commits, `gtm.py site-read --site website` | dated `verify`-gated record + paste-ready `.txt` under `research/<slug>/client-update/` |
| wiki | **`company_specification.md`** (drives the interest lens), `strategy.md` when present, sources the user drops into `research/<slug>/wiki/raw/`, plus the user's curated X Lists via the wiki sweep (`X_API_BEARER_TOKEN`/`X_LIST_IDS`) | the vault: `research/<slug>/wiki/` (index, log, watchlist, source/entity/theme/question pages) plus its one gated output, `signal-report.md` |
| deep-research | the brief you write with it, `company_specification.md` sections it needs for context; requires `MANUS_API_KEY` | dated `findings.json` + `findings.md` under `research/<slug>/deep-research/`, each finding marked `ok`, `unquoted` or `unreachable` |
| update-check | `.cline/shared/dependencies.json` only: no company data | a drift digest with proposals (never auto-upgrades) |
| website-review | uncommitted changes under `website/` and `research/<slug>/website/`; reads `gtm.py changes --path website research/<slug>/website` | plain-language review + approval; optional commit of the reviewed paths, decision records with the page change |
| content-review | uncommitted changes to `company_specification.md`, `strategy.md`, `research/` except `research/<slug>/website/`; reads `gtm.py changes` | plain-language review + verify/proof-gap flags; optional commit of the reviewed content |

The short version: **company-spec and strategy are the foundation** (evidence first, then
decisions). wiki is the **sensing layer** the others read: your clipped sources and its sweeps
become a maintained, cross-referenced knowledge base and a signal report on what the market is
saying. cmo is the **planning and review layer**: it agrees the operating plan with you, then
measures everything against it. brand-kit, website-builder, content-radar and content-writer are
the **execution layer** that runs the plan, geo-audit measures it, and client-update is the
**reporting layer** that tells the client what all of it adds up to. update-check maintains the
engine itself and is independent of company data.

### First run and the standing loop

The loop, stage by stage, lives in `.cline/shared/references/marketing-loop.md`: who owns each
stage, how cmo tells a fresh stage from a stale one, the full trigger table, and what cmo may run
inside a session without you starting it. The short version:

1. **First run**, after the clone setup above: company-spec (the bootstrap interview; everything
   else waits for it), wiki (bootstrap the vault and produce a first signal report), strategy, a
   geo-audit baseline against the public domain as it stands, then **cmo in Plan mode** to agree
   the first operating plan. brand-kit, website-builder, content-radar and content-writer then run
   the plan's workstreams, cmo reviews the result, and client-update reports it on your approval.
2. **The standing loop:** sense (wiki), adjudicate (company-spec), decide (strategy), plan (cmo),
   express (brand-kit), execute (website-builder, content-radar, content-writer), measure
   (geo-audit and the control panel), review (cmo), and the review's findings feed the next round.
   Every cmo review, monthly by default, ends with an ordered queue of the sessions to run next, so
   you rarely need the trigger table yourself.

Three rules of thumb, argued in full in that file:

- **Never execute against stale decisions.** When `strategy.md` changes, amend the plan and rerun
  the execution skills before measuring again.
- **The dashboard and cmo never diverge by construction.** Both read the same artifacts and
  `kpi-targets.json`.
- **Sensing belongs to the wiki.** The other skills read its signal report rather than re-mining
  the same channels.

## Working in an instance: commit discipline

- **Company data** (`company_specification.md`, `strategy.md`, `research/`, `website/`, content
  drafts): commit freely, at any granularity.
- **Engine improvements** (anything under `.cline/` or `.clinerules/`, plus `CLAUDE.md`,
  `AGENTS.md`, `README.md`, `.env.example`, `.gitignore.company`): make them their **own atomic
  commits**, never mixed with company data in the same commit. These commits are the candidates to
  send back upstream — a mixed commit can't be cherry-picked without dragging company data with it.
- **The map travels with the change.** `AGENTS.md` holds the rules and the map of where the skills
  and the two scoped rule files live. `CLAUDE.md` is a single `@AGENTS.md` import and holds nothing,
  so there is no second copy to keep in step. Whenever a change to the instructions or the skills
  moves, renames, adds or removes something that map names, `AGENTS.md` is updated **in the same
  commit**. A commit that changes a rule or a skill and leaves the map stale is incomplete: an agent
  that can't find a directory doesn't read it. Both files are tracked in the template, ignored by
  nothing, and reach every clone through the merge below. The rule, the standing map check and the
  always-on byte budget are in `AGENTS.md`, "Maintaining this file".
- **Instance ignore-rule improvements:** edit `.gitignore.company` (that's the file that flows
  back to the template and out to the other clones), then `cp .gitignore.company .gitignore` to
  apply it locally.

## Pull template improvements into an instance

```bash
git fetch upstream
git merge upstream/main
```

An instance that runs the agent team then follows `control-panel/docs/team-guide.md`, "After a
template update": new Slack scopes, new tools to install, new or parked agent cards to reflect in
the roster, and the restart.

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
- **`memory-bank/`** — the retired Cline memory bank, a merge that happens once rather than a
  recurring conflict. The template's `.gitignore` named the directory, but six files under it were
  committed before that rule existed and tracked beats ignored, so every clone inherited a bank last
  touched on 31 August 2026: stale by definition, since it described the engine as it stood before the
  clones reading it existed. Template commit `d423d6e`, 2026-09-27, untracked all six and added
  `memory/` and `memory-archive/` to the ignore rules.

  Merging that commit into a clone that has already renamed its own bank raises two conflicts in the
  one merge. Measured in a throwaway clone, not predicted:
  ```
  CONFLICT (content): Merge conflict in .gitignore
  CONFLICT (rename/delete): memory-bank/activeContext.md renamed to memory-archive/... in HEAD,
                            but deleted in d423d6e
  ```
  Git pairs each deleted template file with whichever archived file still resembles it, which is not
  necessarily the clone's rename of the same name — here `activeContext.md` paired with a dated
  template-history file inside the archive. That pairing depends on the clone's own history, so read
  the paths the merge prints rather than expecting these. Both conflicts are resolved together and
  `--continue` runs once, or it fails with the other path still unresolved:
  ```bash
  git checkout --ours .gitignore && git add .gitignore memory-archive && git merge --continue
  ```
  Then check four things, because two of the ways this goes wrong are silent: no `memory-bank/`
  anywhere, `.gitignore` byte-identical to the pre-merge version, the archived files unchanged, and
  `git check-ignore -q memory/probe.md` exiting 1. That last one is the trap. Resolve `.gitignore` the
  template's way and every *new* memory file is ignored, while the files already tracked keep working
  and `memory-check` keeps passing, so nothing announces it except a `git status` that has gone quiet.

  One thing to do before that merge rather than after. A clone that still has a live bank at
  `memory-bank/` does not keep it, whatever the ignore rule says: ignoring governs untracked files and
  this is a merge deleting tracked ones. Measured on a clone reset to before the untracking, with one
  bank file edited and committed locally, the merge deleted the other five without asking and raised a
  modify/delete only on the edited one. So retire a live bank first, `git mv memory-bank
  memory-archive` and commit, which is also the state the two conflicts above were measured in.

  A clone's `memory/` is never in this picture: the template commits none and nothing in it is ever
  cherry-picked back.

A conflict in any *company* path (`company_specification.md`, `research/`, `website/`) means
company data has leaked into template history — stop and investigate (see Guardrails) before
resolving.

## Contribute improvements back to the template

Rule zero: **never `git merge` an instance branch into the template, and never push instance
refs to the template remote.** Instance history contains company data; merging or pushing it in
destroys the clean-template property permanently — for every clone made afterwards.

Cherry-pick the generic commits onto an `engine/*` branch, driven from the template side, and land
them through a pull request. The template's `main` only ever moves by merging a PR; never push to it
directly.

```bash
cd /path/to/tabula-rasa
git switch main && git pull --ff-only
git switch -c engine/<short-name>               # one branch per improvement
git remote add <company-slug> <instance-path-or-url>
git fetch <company-slug>
git log --oneline main..<company-slug>/main     # find the generic-improvement commits
git show <sha> --stat                           # VERIFY: generic paths only, zero company data
git cherry-pick -x <sha>                        # one per commit, oldest first
git remote remove <company-slug>                # drops the fetched refs; objects get gc'd
git push -u origin engine/<short-name>
gh pr create --fill                             # review and merge there
```

The fetch pulls instance objects into the local object store temporarily, but cherry-pick creates
fresh commits containing only the generic changes, and only those are ever pushed.

Zero-footprint alternative (nothing is fetched at all), with patches:

```bash
# in the instance:
git format-patch -1 <sha>          # one .patch file per generic commit
# in the template, on a fresh engine/<short-name> branch cut from an up-to-date main:
git am 0001-*.patch
git push -u origin engine/<short-name>
gh pr create --fill
```

Once the PR merges, other clones receive the improvement via their normal `git fetch upstream && git merge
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

- **Auto-resolve the recurring `.gitignore` merge conflict in a clone** (one-time, per instance):

  ```bash
  printf '.gitignore merge=ours\n' >> .gitattributes
  git config merge.ours.driver true
  git add .gitattributes && git commit -m "Auto-resolve the instance-mode .gitignore conflict"
  ```

  Upstream merges then never conflict on `.gitignore` — the instance's version always wins — and
  ignore-rule updates still arrive cleanly via `.gitignore.company`. Memory needs no entry here: the
  template tracks none, and the one merge that touches the archive is resolved by hand, per the record
  above. Note that a `merge=ours` driver on `.gitignore` also resolves that merge's first conflict, so
  the checks after it still have to be run.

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
| Agent rules (architecture, evidence rules, prose rules, memory, gotchas) | `AGENTS.md` (the one always-on file), plus two scoped and loaded on demand: `.clinerules/02-website.md` (website work) and `.clinerules/04-control-panel.md` (control panel work) |
| How each client reaches them | `AGENTS.md` directly (Cline, Codex) or through `CLAUDE.md`'s single `@AGENTS.md` import (Claude Code). One file, tracked, updated in the same commit as any change to the shape of the rules or skills |
| The twenty-four skills | `.cline/skills/<name>/SKILL.md` (+ on-demand per-skill `references/`), symlinked into `.claude/skills/` and `.agents/skills/` |
| Shared engine + references | `.cline/shared/` — engine + on-demand `references/` (`writing-style.md`, `evidence-rules.md`, `first-principles.md`, `category-design.md`, `positioning.md`, `buyer-questions.md`, `icp-and-channels.md`, `competitive-analysis.md`, `wiki-schema.md`, `blocked-surfaces.md`, `console-mode.md`, `design-floor.md`, `design-composition.md`, `design-system.md`, `site-architecture.md`, `marketing-loop.md`, `data-flow.md`) |
| Per-skill model + effort advisory | `model-selection.md` |
| Status dashboard + remote console | `control-panel/` (see the section below), `control-panel/docs/` (console guide, deployment) |
| API keys (all optional, degrade gracefully) | `.env.example` → copy to `.env` per clone |
| Project memory (instance-only; every client reads it, because the loading rule is in `AGENTS.md`) | `memory/` (one fact per file, `MEMORY.md` as the index), contract in `.cline/shared/references/memory-contract.md`, gated by `gtm.py memory-check` |

## Control panel

`control-panel/` ships one Next.js app for the CEO and their colleagues: a status dashboard, the
document library, and the Team page, which talks to the agent team the way Slack `#hq` does.

The dashboard is read-only: KPI performance flags and per-artifact freshness, computed from
`research/<slug>/` and the shared `research/<slug>/kpi-targets.json` — the same sources the
`/cmo` skill reads, so the dashboard and the advice never diverge. It runs locally in an
instance (`npm run dev` inside `control-panel/`), keeps a rebuildable SQLite projection of the
artifacts in a gitignored file, makes no LLM calls itself, and never touches the public
marketing site.

The Team page (`/team`) works like Slack `#hq`: a person writes to the team, the router picks
the agent, and the answer, any question buttons and any document offers come back in the same
conversation. The Next.js app still holds no key and calls no model. It drops each message in an
inbox under `control-panel/data/team/web/` and reads the conversation the team runtime
(`control-panel/team/`) writes beside it. Web conversations stay on the web and Slack ones in
Slack, every decision is made in Slack `#approvals`, and each person is known by the email they log
in with. Only an approver can land work by saying "save it"; anyone else's request goes to a card.

This split is a deliberate architecture invariant, not an implementation detail. See
`.clinerules/04-control-panel.md` for the full list of what must not be undone. A clone that only
wants the dashboard can run the panel without the team runtime; the Team page then takes messages
that nobody answers. See `control-panel/README.md`, `control-panel/docs/console-guide.md` (the
panel's pages, day to day), `control-panel/docs/team-guide.md` (the team) and
`control-panel/docs/deployment.md` (running it on a shared host) for the rest.
