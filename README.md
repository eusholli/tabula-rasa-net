# tabula-rasa

An agentic marketing team for a single tech company, built as seventeen agent skills, plus two
parked, sharing one engine (`.cline/shared/scripts/gtm.py`). The skills sit in seven areas, one
agent each:

- **Company**: `company` keeps `company.md`, the one company document: positioning, messaging and
  the Terms we own, pricing and the stop rule, the ICP, the buyers and the queries we must win,
  and what we are testing now.
- **Intelligence**: `wiki` (the research vault and its signal report), `content-radar` (ranked
  content gaps and earned-media openings) and `deep-research` (one external research brief, every
  quote re-checked before it can be cited).
- **Brand**: `brand-kit` owns the brand contract and the token contract the site is built from.
- **Web**: `website-builder` builds the site, the company's statement of record; `web-measure`
  measures any live site in search and in AI answers, and never edits it.
- **Campaigns**: `campaigns` agrees the campaign plan and writes each campaign as one bundle;
  `social-ops`, `comms`, `lifecycle` and `outbound` run its channels. `paid-media` and
  `enablement` are parked.
- **Content**: `content` writes one publication-ready piece, as company copy or from an author's
  own spoken answers; `video` produces a code-rendered film.
- **Performance**: `performance` says how the work is doing, in numbers with dates, every Friday,
  and writes the short brief the console's Home page opens with.

Two core skills serve every area: `review` explains uncommitted changes in plain language and
commits on request, and `update-check` reports dependency drift. `.cline/skills/README.md` is the
roster: what each skill owns and where its output lands.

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
| `company.{md,pdf}` | ignored | **tracked** — the one company document |
| `research/` findings, brand kit, web-measure reports | ignored | **tracked** |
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
uv run .cline/shared/scripts/gtm.py init   # scaffold company.md
git config core.hooksPath .githooks        # post-merge re-renders stale *.reader.md copies

# Optional: the control panel and the agent team (see "Control panel" below):
cd control-panel && npm install && cd team && npm install && cd ../..

# fill in company.md (the /company skill drives this), then:
git add -A
git commit -m "Initial company.md"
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

Every skill is manually invoked (skill matching in your client, or `/skill-name`), or run by its
area's agent on the schedule in the roster (`research/<slug>/team/roster.yaml`), whose jobs and
defaults are listed in `.cline/shared/references/agent-team.md`, "Cadence". The deterministic jobs
that call no model (the wiki scan, the pipeline pull, `web-measure`'s, `social-ops`' and
`lifecycle`'s daily pulls) are listed in `.cline/skills/README.md`. Synthesis stays in sessions.

### What depends on what

`company.md` comes first: every other skill reads its sections and stops or warns without it.
The wiki is the sensing layer the others read. `campaigns` turns `company.md`'s What we are
testing now into a plan and campaigns. brand-kit, website-builder, content and the channel
skills execute them, `web-measure` measures the site, and `performance` reports the week against
it. `review` is the commit gate for all of them, and `update-check` maintains the engine
itself. `.cline/shared/references/data-flow.md` names every path each skill reads and writes.

### First run and the standing loop

The loop, stage by stage, lives in `.cline/shared/references/marketing-loop.md`. The short version:

1. **First run**, after the clone setup above: `company` (the bootstrap interview; everything else
   waits for it), `wiki` (bootstrap the vault and a first signal report), a `web-measure` Answers
   baseline against the public domain as it stands, then `campaigns` in Plan mode to agree the
   first plan. brand-kit, website-builder and content run its workstreams.
2. **The standing loop:** sense (wiki, content-radar), decide (company), plan (campaigns), express
   (brand-kit), execute (website-builder, content, the channel skills), measure (web-measure and
   the control panel's Performance page) and review (performance, every Friday). The review's
   findings feed the next round.

Three rules of thumb, argued in full in that file:

- **Never execute against stale decisions.** When `company.md` changes, `verify` flags every
  document pinned to the old version; amend the plan and rerun the execution skills before
  measuring again.
- **The Performance page and the Friday review never diverge by construction.** Both read the
  same pulled data and `kpi-targets.json`.
- **Sensing belongs to the wiki.** The other skills read its signal report rather than re-mining
  the same channels.

## Working in an instance: commit discipline

- **Company data** (`company.md`, `research/`, `website/`, content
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

A conflict in any *company* path (`company.md`, `research/`, `website/`) means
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

git check-ignore -v company.md research website .env
#   -> each must print a matching .gitignore rule

git log --all --oneline -- company.md company.pdf company_specification.md strategy.md research/ website/ .env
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
  if git diff --cached --name-only | grep -qE '^(company\.(md|pdf)|company_specification\.(md|pdf)|strategy\.(md|pdf)|research/|website/|\.env$)'; then
    echo "refusing to commit company data to the template repo" >&2
    exit 1
  fi
  ```

## Where everything lives

| What | Where |
|---|---|
| Agent rules (architecture, evidence rules, prose rules, memory, gotchas) | `AGENTS.md` (the one always-on file), plus two scoped and loaded on demand: `.clinerules/02-website.md` (website work) and `.clinerules/04-control-panel.md` (control panel work) |
| How each client reaches them | `AGENTS.md` directly (Cline, Codex) or through `CLAUDE.md`'s single `@AGENTS.md` import (Claude Code). One file, tracked, updated in the same commit as any change to the shape of the rules or skills |
| The skills | `.cline/skills/<name>/SKILL.md` (+ on-demand per-skill `references/`), symlinked into `.claude/skills/` and `.agents/skills/` |
| Shared engine + references | `.cline/shared/` — engine + on-demand `references/` (`writing-style.md`, `evidence-rules.md`, `competitive-analysis.md`, `wiki-schema.md`, `blocked-surfaces.md`, `design-floor.md`, `design-system.md`, `site-architecture.md`, `marketing-loop.md`, `data-flow.md`) |
| Per-skill model + effort advisory | `model-selection.md` |
| The console and the agent team | `control-panel/` (see the section below), `control-panel/team/` (the runtime), `control-panel/docs/` (console guide, team guide, deployment) |
| API keys (all optional, degrade gracefully) | `.env.example` → copy to `.env` per clone |
| Outside accounts: which a company may share, where each setting lives, the setup order | `.cline/shared/references/accounts.md` |
| Project memory (instance-only; every client reads it, because the loading rule is in `AGENTS.md`) | `memory/` (one fact per file, `MEMORY.md` as the index), contract in `.cline/shared/references/memory-contract.md`, gated by `gtm.py memory-check` |

## Control panel

`control-panel/` ships one Next.js app for the CEO and their colleagues, in six pages: Home (the
performance brief, what waits on you, the live campaigns), Performance, Campaigns, Documents, Team
(which talks to the agent team the way Slack `#hq` does) and Admin (spend, budgets, the runtime
switches).

The status pages read `research/<slug>/` and the shared `research/<slug>/kpi-targets.json`, the
same sources the `performance` skill reads, so the pages and the Friday review never diverge. It runs locally in an
instance (`npm run dev` inside `control-panel/`), keeps a rebuildable SQLite projection of the
artifacts in a gitignored file, makes no LLM calls itself, and never touches the public
marketing site.

The Team page (`/team`) works like Slack `#hq`: a person writes to the team, the router picks
the agent, and the answer, any question buttons and any document offers come back in the same
conversation. The Next.js app still holds no key and calls no model. It drops each message in an
inbox under `control-panel/data/team/web/` and reads the conversation the team runtime
(`control-panel/team/`) writes beside it. Web conversations stay on the web and Slack ones in
Slack. A decision is a card in Slack `#approvals`, and an approver can also decide it beside the
conversation on the Team page; whichever comes first decides it. Each person is known by the email
they log in with. Saying "save it" lands a routine change at once, whoever says it; a change to a
protected file waits for an approver. The list of protected files is the save gate in
`.cline/shared/references/agent-team.md`, "Conversations: the user approves in the thread".

This split is a deliberate architecture invariant, not an implementation detail. See
`.clinerules/04-control-panel.md` for the full list of what must not be undone. A clone that only
wants the dashboard can run the panel without the team runtime; the Team page then takes messages
that nobody answers. See `control-panel/README.md`, `control-panel/docs/console-guide.md` (the
panel's pages, day to day), `control-panel/docs/team-guide.md` (the team) and
`control-panel/docs/deployment.md` (running it on a shared host) for the rest.
