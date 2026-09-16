# The data flow — where every artifact lands, and the coupling that will bite you

Loaded when a session needs to know what writes a path, what reads it, or why two documents
have to agree. Each path's full detail lives in the `SKILL.md` of the skill that owns it; this
is the map, not the specification.

## The shape

```
company_specification.md     ← the living digital twin — permanent, root-level, hand-debated
        │  slug: <slug> ────────────────────────► routes every command's output
        ▼
strategy.md                  ← strategy skill: committed category/positioning/messaging, and a
        │                      website recommendation the site is free to disagree with
        ▼
research/<slug>/work/        ← intermediates (gitignored): facts.json, discover.json,
                               harvest-index.json, blocked.jsonl, spec-health.json
research/content/<date>/     ← content-radar findings + content-writer pieces; latest/ symlinks it
research/<slug>/battlecards/ ← company-spec: <competitor>.md, one concede-first dossier per
                               challenger, pinned to the spec with spec_ref and citing its ledger
research/<slug>/strategy/    ← interviews/<date>.md, the only narrative record of a decision,
                               plus decision-log-archive.md, frozen and read by nothing
research/<slug>/brand-kit/   ← brand-contract.md, brand-kit.json, references/, compositions/,
                               interviews/<date>.md, and the frozen archives
research/<slug>/geo-audit/   ← citation-report.json, calibration/<date>/
research/<slug>/website/     ← dated notes and dated <date>-site-audit.md reports. Nothing here
                               describes the site: the site describes itself
research/<slug>/deep-research/<date>/  ← findings.{json,md}, every claim re-fetched by us
research/<slug>/cmo/         ← operating-plan.md, plans/<date>-<name>.md, <date>.md, actions.md
research/<slug>/client-update/<date>.{md,txt}    ← the gated record + paste-ready client copy
research/<slug>/wiki/        ← Obsidian vault; signal-report.md is THE output, read by cmo/
                               strategy/company-spec/content-radar
research/<slug>/kpi-targets.json  ← shared targets: control-panel seed + `cmo` flags
        │
        ▼
website/                     ← the company's statement of record. Next.js App Router + Tailwind 4
                               + shadcn/ui, git-native content, no DB. What it says is read out
                               of it with `gtm.py site-read`, never transcribed into a document
control-panel/               ← status dashboard over the artifacts (Next.js, rebuildable SQLite
                               projection) plus one read-only strategy chat, whose agent process is
                               the only thing here that calls a model. See 04-control-panel.md
```

There is no `work/sections/*.md` + assemble step and no dated `gtm-strategy.md`/
`competitive-snapshot.md`/`battlecards.md` output — that pattern belonged to the retired one-shot
report pipeline. The per-competitor files under `battlecards/` are not that pattern: each is a
living document `company-spec` debates and edits in place, split out so a session that reads the
spec whole does not pay for every dossier. `company-spec` edits `company_specification.md` **in place**; `strategy` edits
`strategy.md` **in place** the same way, every section debated with the user first; `content-radar`
writes dated findings and briefs and `content-writer` writes finished, verify-gated pieces to
`research/content/<date>/`, all citing back into the spec's ledger.

## The first coupling: every citation resolves against a Source Ledger

`company_specification.md` carries its own embedded `## Source Ledger` table, and `verify` reads
it directly from the file being checked. A `content-radar` findings file, a `content-writer`
piece, or `strategy.md` normally has no embedded ledger of its own, so its citations fall back to
resolving against `company_specification.md`'s ledger. Either way: **when you discover a new
source mid-session, append it to the relevant Source Ledger before citing it anywhere else** — an
`[S#]` with no ledger row is a dangling citation and `verify` fails the whole document.

## The second coupling: precedence, and which way it runs

`company_specification.md` holds the evidence. `strategy.md` decides from it, and it is the one
place claims are tracked: what the company claims, where, and each claim's proof status, cited to
the spec's Assumption or Source Ledger row rather than restated.
`brand-contract.md` decides how that sounds and looks. Each one wins over the next, and each
skill writes only the document it owns. That split is what stops a brand session from quietly
rewriting a strategic position, and it is why a session that finds a problem in a neighbouring
document raises it rather than fixing it. `cmo`'s operating plan sits below `strategy.md` on the
same terms: it executes the strategy, and a plan that needs a strategic change says so rather
than making the change.

One arrow runs the other way, and since 2026-09-14 it runs first. `website/` is the master:
rule 2 of `.clinerules/02-website.md` gives it the words and the claims alike. A document that
disagrees with the shipped site is the document that gets corrected, in the session that finds
the disagreement, with no approval cycle and no queue in between. Nothing transcribes the site,
so nothing has to be kept in step with it: what the site says is read out of the site, with
`uv run .cline/shared/scripts/gtm.py site-read --site website`, which costs about 3KB and cannot
go stale.

What `verify` contributes is the warning tier: a stale `derived_from`, `spec_ref` or
`strategy_ref` pin tells you a downstream document was written against a version of an upstream
one that has since moved, which is the cheap mechanical signal that an edit is owed.
