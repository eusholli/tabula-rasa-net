# The data flow: where every artifact lands, and the coupling that will bite you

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
research/<slug>/spec/        ← the spec's append-only tail, tracked: source-ledger.md,
                               assumption-ledger.md, decision-log.md, quarantine.md,
                               review-history.md. Split out 2026-09-27; `verify` resolves
                               against them and `gtm.py spec --sections "<name>"` prints one
research/<slug>/work/        ← intermediates (gitignored): facts.json, discover.json,
                               harvest-index.json, blocked.jsonl, spec-health.json
research/content/<date>/     ← content-radar findings + content-writer and content-interviewer
                               pieces, <slug>.metrics.json once published; latest/ symlinks it
research/<slug>/authors/<author>/ ← content-interviewer: profile.md, and interviews/<date>-<subject>/
                               (brief.json, map.md, answers.jsonl append-only, draft.md, edit.md,
                               gates.json). Every answers.jsonl under one author is their bank
research/<slug>/battlecards/ ← company-spec: <competitor>.md, one concede-first dossier per
                               challenger, pinned to the spec with spec_ref and citing its ledger
research/<slug>/strategy/    ← strategy: market-map.md, every company the wiki follows placed
                               against strategy.md (rival, benchmark, adjacent, ignore);
                               open-questions.md, a short live list by topic; archive/, the
                               decision records, interviews and decision log frozen 2026-11-09
research/<slug>/brand-kit/   ← brand-contract.md, brand-kit.json, references/, compositions/,
                               interviews/<date>.md, and the frozen archives;
                               decisions/<id>.md from 2026-09-27, the records §2 and §5 render
                               from
research/<slug>/geo-audit/   ← citation-report.json, calibration/<date>/
research/<slug>/site-ops/<domain>/  ← site-ops, one per live site: site.json, data/<source>/<date>.json
                               from the daily pull, inbox/ for hand exports, reports/<date>-weekly.md
research/<slug>/social-ops/<domain>/  ← social-ops, one per site: site.json, templates/, posts/,
                               data/posts/<date>.json, state.json (feed entries drafted, Buffer
                               ids, tracked), work/ (run.log, ignored)
research/<slug>/website/     ← dated notes and dated <date>-site-audit.md reports. Nothing here
                               describes the site: the site describes itself.
                               decisions/<id>.md from 2026-10-17, written by website-builder:
                               why a page is built as it is (fold, order, ask), one per choice
research/<slug>/deep-research/<date>/  ← findings.{json,md}, every claim re-fetched by us
research/<slug>/cmo/         ← operating-plan.md, plans/<date>-<name>.md, <date>.md, actions.md,
                               queue.json (the team's task board), budget.md, weeks/<date>-plan.md
                               and weeks/<date>-review.md (Week mode);
                               decisions/<id>.md from 2026-09-27, keyed by heading slug rather
                               than by number, since the plan's sections carry no numbers
research/<slug>/gtm-os/       ← outbound: icp-rules.yaml (the ICP as rules) compiled to
                               icp-contract.json, signals.yaml, enrich.yaml (the questions
                               `gtm.py enrich` asks per field), messaging/<segment>-<channel>.md,
                               pipeline.json (PII-free CRM counts, from `pipeline-pull`),
                               funnel.json (counts by owner from site-ops, social-ops,
                               lifecycle, paid-media and pipeline.json, never summed, from
                               `gtm.py funnel --write`, which the ops agent owns),
                               runs.json (count-only signal, enrich and hiring runs, from
                               `accounts --push`), and raw/, gitignored, which holds anything
                               naming a person or a target company: account lists, raw/signals/
                               (signal-run's lists, the CSV enrich reads), enriched CSVs,
                               raw/enrich/ evidence, raw/summaries.json (homepage one-liners),
                               and the pull's last-companies, last-deals, last-engagement and
                               last-meta files, which the console's /outbound grid reads
research/<slug>/lifecycle/    ← lifecycle: config.json (sender, domain, postal address, segment
                               ids), emails/ and sequences/ (the gated sources), out/ (rendered
                               HTML), data/<date>.json (counts from the daily pull, no addresses),
                               pushed.json (Resend ids, tracked), work/ (run.log, ignored)
research/<slug>/paid-media/   ← paid-media: briefs/ (budget and kill criterion per campaign),
                               ads/ (the gated copy), out/<campaign>-<platform>.csv (upload
                               files, every ad paused, tracked), spend.json (campaign totals per
                               period, no people), raw/ (dropped-in platform reports, ignored),
                               work/ (verify probes, ignored)
research/<slug>/enablement/   ← enablement: one-pagers/, talk-tracks/, objections.md, battlecards/
                               (sales summaries of research/<slug>/battlecards/), case-studies/,
                               launch-kits/, references.md (permission per customer, no contact
                               details); each file pins strategy.md with derived_from. The decks in
                               cmo/decks/ belong to enablement too
research/<slug>/comms/        ← comms: list.md (media and analyst list, no contact details),
                               calendar.md (calls for speakers, awards), pitches/, releases/,
                               briefings/, coverage.md (each row's Source Ledger ID); drafts pin
                               strategy.md with derived_from and are audience: external
research/<slug>/client-update/<date>.{md,txt}    ← the gated record + paste-ready client copy
research/<slug>/video/<film>/ ← video: notebook.md, script/draft-<n>.md, brief.md, shotlist.md,
                               captions.json, storyboard.html, delivery.md, the HyperFrames
                               source (index.html, compositions/, assets/), blender/<shot>.py;
                               reviews/ and out/ renders ignored
research/<slug>/wiki/        ← Obsidian vault; signal-report.md is THE output, read by cmo/
                               strategy/company-spec/content-radar
<any doc>.reader.md            ← generated by `gtm.py render-refs`: [S#] as named links, untracked,
                               never edited or gated; the source file stays canonical;
                               `render-refs --stale` (the post-merge hook) refreshes them after a pull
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
`competitive-snapshot.md`/`battlecards.md` output. That pattern belonged to the retired one-shot
report pipeline. The per-competitor files under `battlecards/` are not that pattern: each is a
living document `company-spec` debates and edits in place, split out so a session that reads the
spec whole does not pay for every dossier. `company-spec` edits `company_specification.md` **in place**; `strategy` edits
`strategy.md` **in place** the same way, every section debated with the user first; `content-radar`
writes dated findings and briefs and `content-writer` writes finished, verify-gated pieces to
`research/content/<date>/`, all citing back into the spec's ledger.

## The first coupling: every citation resolves against a Source Ledger

The spec's ledger is `research/<slug>/spec/source-ledger.md`, and its assumption register is
`research/<slug>/spec/assumption-ledger.md`. Both used to sit inside
`company_specification.md` and were split out on 2026-09-27, with the Decision Log, the
Quarantine and the Review History, because all five only ever grow and five skills read the
spec whole. `verify` reads the document plus that tail as one record, so nothing about
resolution changed: `parse_spec_md` unions the rows in, and `render-refs` still names every
source. The directory is derived from the slug like every other output path, so it follows a
rename: `gtm.py validate` moves it and rewrites the Appendices table when the frontmatter slug
stops matching, which is what the bootstrap does immediately after `init`, and `migrate` does
the same for a repo that has already drifted. A document with its own embedded `## Source Ledger` (a signal report, a client update)
still resolves against that table and numbers from S1 independently. A `content-radar` findings
file, a `content-writer` piece, a battlecard or `strategy.md` has no ledger of its own, so its
citations fall back to the spec's.

**When you discover a new source mid-session, add it to the ledger before citing it
anywhere else.** An `[S#]` with no ledger row is a dangling citation and `verify` fails the
whole document. The command does the bookkeeping, so the model never copies a row by hand:

```bash
uv run .cline/shared/scripts/gtm.py ledger-add research/<slug>/wiki/sources/<page>.md   # url, tier, date from the page
uv run .cline/shared/scripts/gtm.py ledger-add <url> --tier B --kind "trade press"
uv run .cline/shared/scripts/gtm.py ledger-add --assumption "<claim>" --validation "<test>"
```

It dedupes by URL (a source already there prints its existing `S#`), refuses Tier D, assigns
the next ID and prints it. **The two ledgers are shared registers, not documents one skill
owns.** Any skill writing a gated document adds the row it needs in its own session and cites
it there; a missing row is never a reason to hand the evidence to a `company-spec` session.
`company-spec` owns the spec's analysis and the ledgers' hygiene: retiring a row, re-fetching a
stale one, settling a disputed tier. A new row moves no `version` and stales no pin.
The append goes to the sidecar file, never back into `company_specification.md`: a ledger row or one of the five headings reappearing in the document
is a `verify` FAIL, and `gtm.py migrate --apply` moves a whole section back out. To read a tail
section without opening the file, ask for it:
`uv run .cline/shared/scripts/gtm.py spec --sections "Source Ledger"`.

## The second coupling: precedence, and which way it runs

`company_specification.md` holds the evidence and no decisions. `strategy.md` decides from it,
wins on every decision, and is the one place claims are tracked: what the company claims, where,
and each claim's proof status, cited to the spec's Assumption or Source Ledger row rather than
restated. The wording of each claim lives once, in its §6 Terms we own table, with the forms it
has retired beside it; `gtm.py claims-sweep` finds any live copy of a retired figure.
`brand-contract.md` decides how that sounds and looks. Information runs one way, from
evidence to decision to expression, and each document is written only under the rules of the
skill that owns it, by whichever session finds the edit. Two
exceptions: every skill appends to the ledgers (the first coupling, above), and a strategy
session makes the mechanical spec edits its Phase H spec sync names (below).

Nothing flows back up. A strategy decision is never copied into the spec, so changing one never
owes the spec an edit; where the spec's analysis touches a decision, it carries a one-line pointer
to the `strategy.md` section that holds it. A strategy session that needs a fact
the spec lacks adds the source with `ledger-add` and cites it; what it can owe the spec is
analysis, a spec section the new evidence should change, raised in one line and made in the same
session under `company-spec`'s rules on the user's go. The spec in turn pins nothing. Before 2026-10-04 both arrows existed, and
each strategy change produced a spec edit that staled the strategy's own pin, every time.
The strategy skill's Phase H spec sync is the second exception, and it does not bring that loop
back. It makes only mechanical edits (a restated decision cut to a pointer, a moved pointer
fixed, a figure swapped for one a source it ledgered that session reports), and it makes them
before it re-pins `derived_from`, so the pin lands on the synced version in the same session.
Before 2026-10-15 each of those edits waited for a `company-spec` session that only copied it. That split is what stops a brand session from quietly
rewriting a strategic position, and it is why a session that finds a problem in a neighbouring
document raises it with the user before fixing it under that document's own rules, never quietly
under its own. `cmo`'s operating plan sits below `strategy.md` on the
same terms: it executes the strategy, and a plan that needs a strategic change says so rather
than making the change. `gtm-os/icp-rules.yaml` sits below `strategy.md` too: it turns the ICP
table into weights, and a segment it adds or redefines is a `strategy` decision first.

One arrow runs the other way, and since 2026-09-14 it runs first. `website/` is the master:
rule 2 of `.clinerules/02-website.md` gives it the words and the claims alike. A document that
disagrees with the shipped site is the document that gets corrected, in the session that finds
the disagreement, with no approval cycle and no queue in between. Since 2026-10-17 `strategy.md`
is the exception: the site executes its story and buyers rather than restating them, so a page
corrects it only by leaving its claims, pillars, terms or buyers, and then as a question. Nothing transcribes the site,
so nothing has to be kept in step with it: what the site says is read out of the site, with
`uv run .cline/shared/scripts/gtm.py site-read --site website`, which costs about 3KB and cannot
go stale.

What `verify` contributes is the warning tier: a stale `derived_from`, `spec_ref` or
`strategy_ref` pin tells you a downstream document was written against a version of an upstream
one that has since moved, which is the cheap mechanical signal that an edit is owed. Pins name a
version, and an upstream session bumps `version` only when something downstream documents rely
on changed: a decision, a figure, what a ledger row says. A reword or a new source row moves
`last_reviewed` alone and stales nothing.

This order is also what `gtm.py recall` groups its results by, rather than by score, so a hit in a
frozen archive can never come back above the live spec. That is the property no similarity ranking
has, and it is why searching these artifacts stayed a grep. The mechanics are
`.cline/shared/references/recall.md`.
