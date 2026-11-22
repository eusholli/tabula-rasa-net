---
name: update-check
description: "Check every external dependency of this repo's engine and skills for upstream drift — the vendored no-ai-slop writing rules and HyperFrames video references (pinned GitHub commits), npm packages (Next.js, React, Tailwind, Vercel Speed Insights), Python PEP 723 floors (httpx, trafilatura, selectolax, pyyaml, Pillow), the provider model IDs web-measure's Answers mode pins, and the template upstream git remote — then print a digest table and propose follow-up actions, never auto-upgrading. Use when the user asks to check for updates, refresh dependencies, pull updated writing rules, or run the periodic (weekly) update pass. DO NOT USE FOR: applying the upgrades (this skill only reports), or reviewing uncommitted work (review)."
compatibility: "Requires curl, git, and outbound network access (GitHub, npm, and PyPI APIs)."
metadata:
  author: eusholli
  version: "1.0.0"
---

# update-check

Manually invoked, like every skill in this repo: cadence is a judgment call (weekly while
the vendored no-ai-slop repo is young and fast-moving, monthly once things settle), and a
script cannot hold that judgment. This skill makes each check a cheap, bounded routine: a
handful of API calls, one digest table, concrete proposals. It **never auto-upgrades
anything** — drift becomes a proposal the user approves or defers.

## Phase 1 — Load the manifest

Read `.cline/shared/dependencies.json`. It lists every dependency with its current pin
(or floor), the check to run, and the `on_drift` action. If something exists in the real
world but not in the manifest — a new package in `website/package.json`, a new vendored
directory under `.cline/shared/vendor/`, a new PEP 723 dependency in a script header —
add a manifest row for it first and say so in the digest.

## Phase 2 — Check each dependency

Work through the manifest. Keep raw API responses out of context; fetch with `curl` (or a
web fetch tool) and record only name, current, latest, drift yes/no.

- **github-files:** `curl -s https://api.github.com/repos/<repo>/commits?per_page=1` on
  the recorded branch. Compare the first commit's `sha` against `pinned_sha`.
- **npm:** `curl -s https://registry.npmjs.org/<package>/latest` (URL-encode scoped names
  as `%2f`, e.g. `@vercel%2fspeed-insights`). Compare `version` against the manifest,
  resolving any semver range against `website/package.json` first.
- **pypi:** `curl -s https://pypi.org/pypi/<package>/json`, read `info.version`.
- **git remote:** `git fetch upstream && git log --oneline HEAD..upstream/main`
  (read-only; never merge here).
- **provider-models:** for each provider whose key is set in `.env`, list what the API
  offers and confirm the id `run_audit.py`'s `ENGINES` table pins still resolves. A
  provider with no key is "not installed", not drift. This one is easy to skip and
  expensive to skip: a retired id makes that engine fail at run time while the others
  still answer, so a `web-measure` Answers run looks partial rather than broken.
- **doc-page:** fetch the recorded `url` with a web fetch tool, extract the block named in
  the entry's `check` field, and diff it against the upstream section of `local_copy`.

A network failure marks the row "unreachable" and the run continues — a failed check is
not drift.

## Phase 3 — Report the digest

One table: dependency | current | latest | status (`current` / `DRIFT` / `unreachable` /
`not installed`). Below it, one line per drifted dependency quoting its `on_drift` action
as a concrete proposal. Mention the passive backup for no-ai-slop: the repo publishes no
releases, so `https://github.com/petergyang/no-ai-slop/commits/main.atom` in any RSS
reader gives a zero-effort drift signal between runs.

## Phase 4 — Act only with approval

Present the proposals and stop. On user approval, execute each `on_drift` action as its
own unit of work:

- **Vendored rules (no-ai-slop):** re-vendor the upstream files at the new SHA, refresh
  `.cline/shared/references/writing-style.md` rule 9 and the `gtm.py` STYLE gate against
  the new text, re-run `verify` on every gated document (and fix what the extended gate
  newly catches), bump `pinned_sha` in both `PIN.json` and `dependencies.json`. One
  atomic commit. These files are generic, so the change is a cherry-pick candidate for
  the template upstream per the README lifecycle.
- **Vendored references (hyperframes):** follow the manifest row's `on_drift`. A newer CLI
  is reported, never adopted into a film: each film keeps its own pin until the user moves it.
- **npm bumps:** go through a full website build (and lint) before reporting success.
  Next.js major-line changes require reading `website/node_modules/next/dist/docs/`
  migration material first (`.clinerules/02-website.md`) and are their own planned
  website-builder run, never a drive-by in this skill.
- **Python floors:** report only unless a security fix or breaking API change forces a
  floor bump in the script's PEP 723 header.
- **provider models:** report only. On approval, bump the id in `run_audit.py`'s
  `ENGINES` table and its dated comment, then `geo-audit --plan-only` to confirm every
  keyed engine resolves. Note the change in the citation report: a model swap breaks
  trend comparability, and a trend line nobody flagged is worse than a gap.
- **template-upstream:** merge per the README lifecycle, outside this skill unless the
  user asks.

Finally set `last_checked` in `.cline/shared/dependencies.json` to today's date.

Then run the memory gate: `uv run .cline/shared/scripts/gtm.py memory-check`. It exits non-zero
when `memory/` has drifted from what reads it, and warns when a memory stores something a command
answers. Report its findings in the digest like any other line item. The gate replaced the memory
bank's byte budgets on 2026-09-27: there is nothing to prune or roll to an archive any more, because
the admission test in `.cline/shared/references/memory-contract.md` keeps derivable state out in the
first place rather than shuffling it between files once it is in.

This skill also owns the always-on instruction-file budget `AGENTS.md` states under
"The always-on budget": run `wc -c AGENTS.md` and report the count against its
28,000-byte budget in the digest. That ceiling is Codex's `project_doc_max_bytes`, 32 KiB
by default, which truncates in silence, so an overage is a rule quietly going missing. Raising
`project_doc_max_bytes` in `~/.codex/config.toml` is per-machine and does not travel with a clone, so
it is the fallback, not the fix. Report-only, same as every other
line item here — an overage is a proposal for a later session to extract the offending
section to a `.cline/shared/references/<name>.md` file, never an automatic edit by this
skill.
