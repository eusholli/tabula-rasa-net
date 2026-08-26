---
name: wiki
description: "Build and maintain the research knowledge base — an Obsidian vault at research/<slug>/wiki/ that the user fills with clipped sources (articles, PDFs, images) and that this skill ingests, cross-references and keeps current: source pages, people and companies to follow, theme pages tracking the latest discussions, all ranked against the focus company's interest lens. Use when the user wants to ingest sources into the research vault/wiki/knowledge base, sweep for new candidate sources, ask questions against the vault, generate the weekly research digest, lint it, or asks who to follow or what is being discussed in the category. DO NOT USE FOR: earned-media or competitor content sweeps (content-radar), AI-search citation checks (geo-audit)."
compatibility: "Requires uv (Python 3.11+); outbound network access for sweeps. The optional 07:00 scan job is macOS-only (launchd). Obsidian optional — the vault is plain Markdown."
metadata:
  author: eusholli
  version: "1.0.0"
---

# wiki — the research knowledge base

Implements the Karpathy LLM-wiki pattern: the user curates sources into `raw/`, and the
skill incrementally builds and maintains a persistent, interlinked wiki so knowledge
compounds instead of being re-derived on every query. The vault lives at
`research/<slug>/wiki/` and opens directly as an Obsidian vault. Three layers:

- **raw/** — the user's curated drops (markdown, text, HTML, PDFs, images). Immutable: the
  skill reads, never modifies. `raw/inbox/` is the approval queue: candidates land there
  and enter the wiki only when the user approves them into `raw/` proper.
- **The wiki pages** — `sources/`, `people/`, `companies/`, `themes/`, `concepts/`,
  `analyses/`, `questions/`, `digests/`, plus `index.md`, `log.md`, `overview.md`,
  `watchlist.md`. The skill owns these entirely.
- **The schema** — `.cline/shared/references/wiki-schema.md`. **Load it before writing any
  page.** It co-evolves with use; propose changes when a convention fights the work.

Two repo invariants apply with a wiki accent:

1. **Bulk I/O lives in `gtm.py`.** `wiki-scan` hashes and extracts `raw/`; `wiki-sweep`
   and `wiki-inbox` handle external fetching. Never read raw files wholesale: read the
   scan digest, then the per-source `work/extracted/<hash>.md` for the one source you are
   ingesting. Images are the exception: read the image file itself, one at a time.
2. **The vault is not `verify`-gated; the lint operation (Phase 5) is its health check.**
   But wiki-derived claims entering a gated document (spec, strategy, drafts, briefings)
   follow the full regime there: take the original URL from the wiki's source page,
   append it to the spec's Source Ledger, then cite `[S#]`. Never cite a wiki page from a
   gated document.

**The 0700 job.** `.cline/skills/wiki/install-wiki-scan.sh` installs a per-instance
launchd agent that runs `gtm.py wiki-scan --notify` at 07:00 local. It is deterministic
preprocessing only: no API calls, no page writes. The user wakes to a notification that N
sources are queued, and the synthesis happens here, interactively. This is the repo's one
scheduled job and it is deliberately not a skill run; the no-cron doctrine otherwise
stands. Tier-2 unattended LLM ingest is a roadmap item (bottom of this file), not built.

Requires `company_specification.md` at the repo root: the interest lens is derived from
it. If it is missing, stop and point the user at the `company-spec` skill first.

Run everything with `uv run` (deps auto-install; no venv, no setup):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## Phase 0 — Locate, then branch

The slug comes from the spec's `slug:` frontmatter; the vault is `research/<slug>/wiki/`.

### Bootstrap (vault does not exist — first run)

1. Read `company_specification.md` in full, plus `strategy.md` if present.
2. Load `.cline/shared/references/wiki-schema.md` and create the skeleton it defines:
   `raw/`, `raw/inbox/`, `raw/assets/`, `sources/`, `people/`, `companies/`, `themes/`,
   `concepts/`, `analyses/`, `questions/`, `digests/`, `work/`; seed `index.md`, `log.md`,
   `overview.md`, `watchlist.md` from its templates; write `.obsidian/app.json`.
3. **Derive the interest lens** from spec §1 (category), §4 (ICP queries), §5
   (communities, media, analysts), §7 (competitors), §8 (vectors), and `strategy.md`
   §1/§3 when present. Write `work/lens.json` (schema: wiki-schema.md) and render the
   human version into `overview.md`'s Interest lens section. The lens is what makes the
   wiki this company's research base rather than a generic clip dump.
4. Seed `companies/` with a stub page per §7 competitor, and `watchlist.md` from §5's
   media/analysts plus §7's set. Stubs are thin by design; ingests flesh them out.
5. Append the `bootstrap` entry to `log.md`, then tell the user: open
   `research/<slug>/wiki/` as an Obsidian vault, drop sources into `raw/` (the Obsidian
   Web Clipper browser extension is the fast path), and say "ingest" when ready. Offer to
   install the 0700 job: `bash .cline/skills/wiki/install-wiki-scan.sh`.

### Steady state (vault exists)

- **Lens staleness.** Compare the spec's `last_reviewed` against `work/lens.json`'s
  `generated`. If the spec is newer, propose a lens refresh first: new competitors, new
  positioning, and pivots should change what the wiki surfaces and sweeps for.
- **Unfinished business.** If `work/pending.json` shows an unprocessed queue, that is the
  session's first job unless the user says otherwise. If `raw/inbox/` is non-empty, run
  Phase 1 before Phase 2.
- **Digest due?** If `log.md` shows a week or more of ingest activity since the newest
  `digests/` page (or no digest exists yet at all), offer a digest (Phase 6) as the
  session's scope.
- **Ask what the session is for** if the user gave no instruction: ingest the queue, a
  sweep, a query, a digest, or a lint. Never silently pick a scope.

## Phase 1 — Inbox approval (when `raw/inbox/` is non-empty)

List each candidate with its `proposed_by` and a one-line gist (read the file's
frontmatter and first paragraph, not the whole body). Ask the user: approve, reject, or
skip each (or all). Approved: move the file from `raw/inbox/` to `raw/` (the user may do
this in Obsidian instead). Rejected: delete the file, saying you are doing so. Skipped:
leave it. Tier-D sources (SEO mills, listicles per `evidence-rules.md`) are recommended
for rejection by default; say why. Then re-run `uv run $G wiki-scan` so approved items
enter the ingest queue.

## Phase 2 — Ingest

```bash
uv run $G wiki-scan
```

Read **the digest only**. Then process the queue one source at a time by default; switch
to batch processing only when the user asks. Per source:

1. Read the extracted file named in the digest (`work/extracted/<hash>.md`). For an image,
   read the image file itself for the vision pass, plus any markdown in `raw/` that
   references it.
2. Give the user a three-to-five sentence take: what it says, why it matters against the
   interest lens, what it contradicts or strengthens in the existing wiki. Let the user
   steer emphasis. The user directs; the skill files.
3. Write and update per `wiki-schema.md`:
   - `sources/<date>-<slug>.md`: summary, key claims, entities, URL + evidence tier.
   - `people/` and `companies/`: create or update pages for the actors that matter;
     record follow-worthiness against the lens.
   - `themes/`: the discussions this source speaks to; update state, momentum, key
     voices, latest developments.
   - `concepts/`: ideas that recur across sources.
   - `questions/`: a source that raises a question the vault cannot answer from its own
     pages gets a question page (status: open). Never guess at the answer elsewhere.
   - `watchlist.md`: rerank who to follow.
   - `log.md`: **every ingest, no exceptions.** `index.md` is generated (day-1000 plan
     step 2), not hand-maintained: run `uv run $G wiki-index` at the end of the ingest
     batch to regenerate it from page frontmatter — no separate manual index edit.
4. One source may touch 10-15 pages. That is normal: cross-referencing is the product.
   A claim that contradicts an existing page never silently overwrites it (schema rule 4).
5. If a source has no honest lens relevance, do not file a page. Log the skip
   (`ingest | SKIPPED`) and tell the user why.

Page prose follows `.cline/shared/references/writing-style.md` by convention (load it
before your first ingest of a session): the vault is read by the user and quoted into
gated documents, so keep it quotable. Run the two-pass edit audit on pages you write;
never run it on verbatim source quotes.

## Phase 3 — Sweep (manual; it is external traffic)

```bash
uv run $G wiki-sweep                  # HN + Reddit + X Lists + competitor-page changes, lens-ranked
uv run $G wiki-inbox --pick 2 5       # materialize approved candidates into raw/inbox/
uv run $G wiki-inbox --urls <url...>  # or explicit URLs the user pastes
```

The sweep proposes; nothing enters the vault without Phase 1 approval. It uses the free
APIs (HN needs no key; Reddit public JSON works, creds raise the limit), the user's
curated **X Lists** (`GET /2/lists/:id/tweets`, Developer API v2), and reads the harvest
diff state for changed competitor pages, but it IS external traffic, which is why
it runs only when the user asks and never on the 0700 job. An empty sweep is a finding,
not a failure (same doctrine as `voices`): report the quiet channels plainly.

**The X channel.** Gated twice on `.env`: without `X_API_BEARER_TOKEN` or `X_LIST_IDS`
it prints a one-line skip notice and the other channels run unchanged. It pulls only
posts from the last 3 days (older is out of date), per list capped at ~300 posts per
run. Posts carrying an external article link propose the *article* as the candidate
(the tweet is context; `wiki-inbox` fetches the article through the normal page cache);
text-only posts must clear the same lens-term bar as HN/Reddit hits, and everything
below that bar is counted in the digest rather than proposed. Multiple list members
linking the same article produce one candidate. Posts surface in digests and theme
pages like any other source, which makes the weekly **agreement map** possible: where
the voices on these lists converge, split, and why (Phase 6).

## Phase 4 — Query

Read `index.md` first: it is generated by `gtm.py wiki-index` (day-1000 plan step 2),
so it is always complete and needs no manual maintenance to trust. If the query names
terms rather than a topic you can place from the index's one-liners, run
`uv run $G wiki-find <terms...>` instead — a lens-ranked, full-text search across every
page's frontmatter and body that surfaces pages the index's one-line summaries might not
name. Either way, drill into the relevant pages and answer with `[[wikilink]]` citations
back to the source pages. When an answer is worth keeping (a comparison, an analysis, a
discovered connection), offer to file it as `analyses/<slug>.md` and log it: explorations
should compound in the wiki just like ingested sources do. If the answer closes an open
`questions/` page, flip it to `status: resolved` with `resolved_by:` pointing at the
analysis or source page that closed it, and date the resolution entry. Filing a new page
means the index is stale until the next `wiki-index` run — the next Phase 2 or Phase 5
session regenerates it; run it immediately if the session ends here.

## Phase 5 — Lint

On request, or roughly every fifth ingest, health-check the vault per the checklist in
`wiki-schema.md`: contradictions, stale claims, orphans, missing entity pages, watchlist
drift, theme momentum accuracy, and gaps worth hunting sources for. Present findings and
fix on approval. Append one `lint` entry to `log.md`.

## Phase 6 — Digest (the weekly review)

```bash
uv run $G wiki-digest                      # bounded bundle of the last 7 days' vault activity
uv run $G wiki-digest --since 14d          # or an ISO start date: --since 2026-08-01
```

The collector reads `log.md` and page frontmatter only: never `raw/`, no API calls, no
page writes. The window is mechanical, so the digest cannot degrade into a whole-vault
re-summary. Then, in-session:

1. Read the bundle. If the window is empty, say so in one line and stop: emptiness is a
   finding, and a manufactured digest is worse than none.
2. Draft `digests/<today>.md` per the schema template: the 3-5 most significant findings
   with `[[wikilinks]]` to the full pages, contradictions recorded in the window, open
   questions added in the window and still unresolved, and one line on any theme with
   unusually heavy activity. Under 500 words: a pointer to the pages, not a replacement
   for reading them. When the window's ingests include X-derived sources, add an
   **Agreement & disagreement** summary: where the list members' positions converge,
   where they split, and why, each point linked back to the bundled source pages. Name
   the dissenters; a split among tracked experts is usually worth more than another
   convergence.
3. Present the draft before filing. Contradictions get the user's direct attention:
   surface them, never auto-resolve.
4. File the digest, append a `digest` entry to `log.md`, then run `uv run $G wiki-index`
   to pick it up (`index.md` is generated, not hand-edited).

Weekly is the intent but cadence is the user's call, and the digest stays interactive: a
scheduled headless digest was considered and rejected (2026-08-08). The 0700 job remains
deterministic preprocessing only.

---

## Reporting back

Tell the user concretely: what was ingested (or skipped, and why), which entity/theme
pages moved, what the watchlist now says (who rose, who dropped), the inbox state, and
the one page they should open first in Obsidian. Report the measured token figures from
the `wiki-scan` stderr, not an estimate.

## Roadmap (not built — do not improvise these)

- **Tier-2 unattended ingest**: a headless agent script doing Phase 2 at 0700 against an
  LLM API, key-gated like geo-audit's engines, loading `wiki-schema.md` as its prompt
  contract. Revisit after roughly ten supervised ingests, once the schema has settled.
- **Scheduled digest generation**: considered and rejected 2026-08-08 (user decision);
  digests stay interactive Phase 6 sessions. Revisit only on explicit request.
- **Write-back from other skills**: content-radar findings filed as `analyses/` pages,
  so sweep learnings persist in the vault.
- **Real search** (qmd or equivalent) once the vault outgrows index-first retrieval at
  several hundred pages.
- **Git LFS** if `raw/` accumulates large binaries (same note as website media).

