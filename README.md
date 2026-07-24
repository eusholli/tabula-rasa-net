# mkt-agents

An agentic marketing team for a single tech company, built as eight [Cline](https://cline.bot)
skills sharing one engine (`.cline/shared/scripts/gtm.py`):

- **company-spec** — maintains `company_specification.md`, the living strategic digital twin
- **strategy** — turns the spec's evidence into `strategy.md`, the committed category/positioning/
  messaging/website strategy, via an interview that challenges your assumptions
- **content-radar** — sweeps press/community/competitors against the spec; drafts content
- **geo-audit** — checks whether AI search engines cite your domain for buyer queries
- **brand-kit** — extracts visual identity + tone of voice from the live site
- **website-builder** — builds/iterates the real Next.js + Keystatic marketing site
- **update-check** — checks all external dependencies (vendored rules, npm, PyPI, upstream)
  for drift and proposes follow-ups; run it weekly or whenever
- **cmo** — advises what to do next from the same status the control panel displays (shared
  artifacts + `kpi-targets.json`); debates it with you, then writes a dated verified briefing

**This repo is the generic template.** It is cloned once per managed company; each clone becomes
that company's own repo. Company data never enters this template's history — the `.gitignore`
mode switch below is what keeps that true, and this README documents how the template and its
clones are managed, including how engine improvements flow in both directions.

## The two modes

| Path | Template mode (this repo) | Instance mode (company clone) |
|---|---|---|
| `.cline/`, `.clinerules/`, `memory-bank/`, `README.md`, `.env.example` | tracked | tracked (the shared engine) |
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
cd /path/to/mkt-agents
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

## Working in an instance: commit discipline

- **Company data** (`company_specification.md`, `strategy.md`, `research/`, `website/`, content
  drafts): commit freely, at any granularity.
- **Engine improvements** (anything under `.cline/` or `.clinerules/`, plus `README.md`,
  `.env.example`, `.gitignore.company`): make them their **own atomic commits**, never mixed with
  company data in the same commit. These commits are the candidates to send back upstream — a
  mixed commit can't be cherry-picked without dragging company data with it.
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
- **`memory-bank/`** — both sides update it. Keep the instance version (it describes this
  company), and skim the template's side for anything worth porting by hand:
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
cd /path/to/mkt-agents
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
| Agent rules (architecture, evidence rules, gotchas) | `.clinerules/01-project.md` (always-on), `.clinerules/02-website.md` (website work), `.clinerules/04-control-panel.md` (control panel work) |
| The eight skills | `.cline/skills/<name>/SKILL.md` |
| Shared engine + references | `.cline/shared/` |
| API keys (all optional, degrade gracefully) | `.env.example` → copy to `.env` per clone |
| Cline's continuity docs | `memory-bank/` |

## Control panel

`control-panel/` is a read-only status dashboard that ships with the repo: KPI performance
flags and per-artifact freshness, computed from `research/<slug>/` and the shared
`research/<slug>/kpi-targets.json` — the same sources the `/cmo` skill reads, so the
dashboard and the advice never diverge. It runs locally in an instance (`npm run dev` inside
`control-panel/`), keeps a rebuildable SQLite projection of the artifacts in a gitignored
file, makes no LLM calls, and never touches the public marketing site. All interaction and
execution happen in Cline sessions. See `control-panel/README.md` and
`.clinerules/04-control-panel.md`.
