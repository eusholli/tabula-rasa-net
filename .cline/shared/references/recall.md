# `recall` — one index-first search across every artifact

`gtm.py recall <terms...>` answers "where does this repo already say something about X" without
loading candidates to find out. It returns a path, a line number, a heading and one excerpt line.
The session then reads the named lines. It never returns a paragraph a document could cite, because
a citation resolves against the Source Ledger and a search result is not evidence.

Loaded when a session needs to know how the ranking works or why something did not come back.
`AGENTS.md` carries the one-line pointer and the invocation.

## Why it exists, and why it is not a vector store

The pain this repo has is context cost and documents that grow, not failure to recall. `recall`
exists because Phases 1 and 4 of the 2026-09-27 split stopped skills from reading documents whole:
once a session reads `spec --sections Positioning Buyers` instead of the file, something has to answer where
the rest is. Without that, a session that guesses the wrong section reads three more and the split
costs more than it saved.

It is deliberately the same ranker `wiki-find` uses, widened past the vault. Substring hit count,
plus the lens boost, plus a heading bonus, sorted inside a precedence group. No embeddings, no
index to rebuild, no key, no daemon, no new dependency. Two reasons, and either is sufficient:

- **Similarity ranking erases precedence.** `data-flow.md` runs website → `company.md` →
  brand contract → campaign plan, and a chunk pulled from a frozen brand-kit archive would score the
  same as one from the live document. `recall` groups before it sorts, so an archive can never
  outrank the live company document.
- **Every result has to resolve to a path and a heading**, so the session reads the tracked source
  and cites the ledger row. A retrieval layer that returns rewritten assertions with no `[S#]`
  produces text that fails `verify` and has no row to append.

`wiki/SKILL.md` already records when that changes: real search once the vault outgrows index-first
retrieval at several hundred pages.

## Scoring

Per section, where a section is the text under the nearest `#`, `##` or `###` heading above the
hit, so a `### Pricing signals` inside `company.md`'s Proven and unproven attributes is reported as
its own result:

| component | weight |
|---|---|
| substring hits across all terms | 1 each |
| a frontmatter tag matching a `work/lens.json` term or theme | 2 each |
| a term in the section heading | 3 each |
| each distinct term matched beyond the first | 2 each |

The distinct-term bonus is what makes a two-term query mean "both of these", without a query
language. Ties break on path then line, so the output is stable across runs.

Terms are matched case-insensitively as **substrings, not phrases**. `recall "stealth launch"`
looks for that exact string and finds nothing where the document says "stealth first" and "launch
bar" three lines apart. Pass words: `recall stealth launch`.

## Precedence groups, in output order

1. the company document and its ledgers (`company.md` and `research/<slug>/company/`)
2. the market map and competitors (`intel/market-map.md`, `intel/competitors.md`)
3. the brand contract and its decision records
4. the campaign plan, its decisions and its campaigns
5. the research wiki
6. the battlecards
7. dated working files under `research/`
8. the wiki's raw ingest queue
9. frozen archives

The wiki's `raw/` and `inbox/` rank below the vault's own pages because a clipping is not yet a
page anyone has read. Frozen archives rank last because each one says in its own text that nothing
reads it.

## What it does not search

- **`website/`.** The site is the statement of record and answers to nothing; it is read with
  `gtm.py site-read --site website`, about 3KB, which is what the site says in public rather than
  what its source contains. `control-panel/` is an app, not an artifact.
- **`work/` trees and `wiki/work/chatter/`**, which are gitignored intermediates.
- **`memory/` and `memory-archive/`.** `memory/` is how to work with the user, not what the company
  knows, and its index loads at session start already. The archive is frozen.
- **`AGENTS.md`, `CLAUDE.md`, `README.md`, `MEMORY.md`, `model-selection.md`**, each of which is
  either always on or a map rather than a finding.
- **`.git`, `node_modules`, `.next`, `dist`, `build` and the other build trees**, pruned during the
  walk rather than filtered after it. Pruning is what makes this cheap: in the instance it was
  measured on, an unpruned `rglob` reached 2,888 Markdown files and took 0.877s, and the pruned walk
  takes 0.500s.

## Flags

`--scope <dir>` limits the walk to one subtree. `--limit N` caps the results shown, default 20; the
header always prints how many matched, so a truncated result says so. `--json` prints the same rows
as objects for a script.
