---
name: wiki
description: "Build and maintain the research knowledge base — an Obsidian vault at research/<slug>/wiki/ that the user fills with clipped sources and that this skill ingests, cross-references and keeps current. Use when the user wants to ingest sources into the research vault/wiki/knowledge base, sweep for new candidate sources, ask questions against the vault, produce or refresh the signal report, run an unattended expert sweep-and-file pass, lint it, or asks who to follow or what is being discussed in the category. Maintains source pages, people and companies to follow, and theme pages tracking the latest discussions, ranked against the focus company's interest lens — and produces the signal report, the vault's one output: what the market is saying now and whether that changed direction. DO NOT USE FOR: earned-media or competitor content sweeps (content-radar), AI-search citation checks (web-measure)."
compatibility: "Requires uv (Python 3.11+); outbound network access for sweeps. The optional 07:00 scan job is macOS-only (launchd). Obsidian optional — the vault is plain Markdown."
metadata:
  author: eusholli
  version: "1.3.0"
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
  `analyses/`, `questions/`, `signals/`, plus `index.md`, `log.md`, `overview.md`,
  `signal-report.md`, `watchlist.md`. The skill owns these entirely.
- **The schema** — `.cline/shared/references/wiki-schema.md`. **Load it before writing any
  page.** It co-evolves with use; propose changes when a convention fights the work.
- **The competitor method** — `.cline/shared/references/competitive-analysis.md`: the five
  tiers, conceding where a rival is better, and the battlecard shape. Load it before writing a
  `companies/` page, `research/<slug>/intel/competitors.md` or a battlecard.

Two repo invariants apply with a wiki accent:

1. **Bulk I/O lives in `gtm.py`.** `wiki-scan` hashes and extracts `raw/`; `wiki-sweep`
   and `wiki-inbox` handle external fetching. Never read raw files wholesale: read the
   scan digest, then the per-source `work/extracted/<hash>.md` for the one source you are
   ingesting. Images are the exception: read the image file itself, one at a time.
2. **The vault is not `verify`-gated; the lint operation (Phase 5) is its health check.**
   One page is the exception: `signal-report.md` carries its own Source Ledger and is
   gated, because it is the page the decision skills read. Everywhere else, wiki-derived
   claims entering a gated document (spec, strategy, drafts, briefings) follow the full
   regime there: `uv run .cline/shared/scripts/gtm.py ledger-add <source page>` reads the
   original URL, tier and date from the page and prints the `S#` to cite. Never cite a wiki page
   from a gated document. A source page records what the source says and, where it reports a
   study, where the primary lives; it never sets a citation bar stricter than
   `evidence-rules.md` (a Tier B report of a study is citable as it stands).

**What the vault is for.** Pages are the working material; the **signal report** is the
product. `research/<slug>/wiki/signal-report.md` is what `company`, `campaigns`,
`content-radar` and `performance` read, and a vault that files sources for a month without
producing one has done no work those skills can use. Phase 6 is not the optional tidy-up at
the end of a session. It is the reason the other phases run.

**The vault is the loop's Sense stage.** In `.cline/shared/references/marketing-loop.md` this
skill owns sensing, and with it the community and X channels. While a vault exists,
`content-radar` and `company` read the signal report and `gtm.py wiki-find` instead of
re-mining `voices`. So a community signal nobody filed here is one the rest of the engine
never sees: sweep for it here.

**The 0700 job.** `.cline/skills/wiki/install-wiki-scan.sh` installs a per-instance
launchd agent that runs `gtm.py wiki-scan --notify` at 07:00 local. It is deterministic
preprocessing only: no API calls, no page writes. The user wakes to a notification that N
sources are queued, and the synthesis happens here. Skills run by hand; the agent team's roster
schedules them (`.cline/shared/references/agent-team.md`, "Cadence"), so an unattended ingest is
an `intel` team run, never this job.

Requires `company.md` at the repo root: the interest lens is derived from
it. If it is missing, stop and point the user at the `company` skill first.

Run everything with `uv run` (deps auto-install; no venv, no setup):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## Phase 0 — Locate, then branch

The slug comes from `company.md`'s `slug:` frontmatter; the vault is `research/<slug>/wiki/`.

### Bootstrap (vault does not exist — first run)

1. Read the `company.md` sections the lens is derived from, not the file whole:
   `uv run .cline/shared/scripts/gtm.py spec --frontmatter --sections 1 2 5 7 --file company.md`:
   `--frontmatter` carries the `slug:` the vault path is keyed on, then Positioning, Messaging,
   ICP segments and Buyers, and nothing else. The vault's job is to watch the outside
   world, so the evidence ledgers are not part of the lens: a source cited from the vault is
   appended to the ledger, never read out of it.
2. Load `.cline/shared/references/wiki-schema.md` and create the skeleton it defines:
   `raw/`, `raw/inbox/`, `raw/assets/`, `sources/`, `people/`, `companies/`, `themes/`,
   `concepts/`, `analyses/`, `questions/`, `signals/`, `work/`; seed `index.md`, `log.md`,
   `overview.md`, `watchlist.md` from its templates; write `.obsidian/app.json`.
3. **Derive the interest lens** from `company.md`'s Positioning (the category), Messaging,
   ICP segments and Buyers (the queries we must win), plus `research/<slug>/intel/competitors.md`:
   its Competitive Landscape, ICP Search Behaviors and Ecosystem & Communities (the
   communities, media and analysts). Write `work/lens.json` (schema: wiki-schema.md) and render the
   human version into `overview.md`'s Interest lens section. The lens is what makes the
   wiki this company's research base rather than a generic clip dump.
4. Seed `companies/` with a stub page per competitor in `competitors.md`'s Competitive Landscape, and
   `watchlist.md` from its Ecosystem & Communities media and analysts plus that set. Stubs are thin by design; ingests flesh them out.
5. Append the `bootstrap` entry to `log.md`, then tell the user: open
   `research/<slug>/wiki/` as an Obsidian vault, drop sources into `raw/` (the Obsidian
   Web Clipper browser extension is the fast path), and say "ingest" when ready. Offer to
   install the 0700 job: `bash .cline/skills/wiki/install-wiki-scan.sh`.

### Steady state (vault exists)

- **Lens staleness.** `wiki-sweep` refuses to run on a stale lens (exit 2) and
  `wiki-signals` prints the check into its bundle, so the answer arrives without being
  asked for: the lens is stale when a source in its
  `derived_from` hashes moved (`company.md`'s four lens sections, the site, the theme pages),
  and the check names which. A lens with no hashes falls back to `company.md`'s
  `last_reviewed` date. `uv run $G wiki-recall --yield` prints the check without sweeping.
  When it is stale, **refresh the lens before anything else runs in the session**,
  re-deriving from the source named. A stale lens skews
  what the sweep proposes, what `wiki-find` ranks and what expert mode auto-files, and
  every one of those failures is silent. Refreshing is a re-derivation from the `company.md`
  sections Phase 0 bootstrap names, not a rewrite from scratch: show the user the diff
  (terms and themes added, dropped, kept) and never drop anything under `pinned` or
  `anchor`. Read `wiki-recall --yield` with the user while refreshing: it names the terms
  searched for a fortnight with nothing to show and the noisy ones worth anchoring, and what each cut costs the
  recall set. Then run `wiki-recall --stamp`, which writes the hashes, `generated` and
  `spec_reviewed`, and update `overview.md`'s Interest lens section to match.
- **The market's words.** A refresh re-derives `terms` from `company.md`, which names the
  market our way. Once a month, or when the user brings a post the sweep should have
  found, run `uv run $G wiki-voice` and show the phrases it mines from the clips. The user
  picks; measure the picks with `uv run $G wiki-recall --try "<phrase>" ...` and write the
  ones that raise recall at an acceptable price into `voice.terms`. A missed post goes into
  the test set with `wiki-recall --add <url>`, never into the lens as its own wording:
  `wiki-schema.md`, "`voice.terms`", has the reasoning. Clips are mostly vendors and
  analysts writing; `wiki-voice --threads` mines the HN comment threads under the vault's
  posts instead, where the buyers write, against the comments under off-lens threads.
- **The judge, offered when it pays.** A phrase gate cannot see a post that argues the lens
  in other words. `uv run $G wiki-judge` prices a model pass over the posts a sweep term
  found and the gate turned away, and spends nothing. Offer it to the user, with its price,
  when `wiki-recall` reports known posts that a term finds and the gate drops, or when the
  sweep's digest shows a large turned-away count after a quiet inbox. Run `--cases --go`
  first if the judge has not been measured on the recall set this month. Only on the
  user's yes run `wiki-judge --go`; its kept list is a proposal, taken in with
  `wiki-inbox --urls`. Never run it unasked, and never on a schedule.
- **Unfinished business.** If `work/pending.json` shows an unprocessed queue, that is the
  session's first job unless the user says otherwise. If `raw/inbox/` is non-empty, run
  Phase 1 before Phase 2.
- **Report due?** If `log.md` shows a week or more of activity since the newest
  `signals/` page, or no report exists at all, say so and offer Phase 6 as the session's
  scope. A vault with ingests and no report is the failure mode this skill is built to
  avoid: name it plainly rather than filing more sources on top of it.
- **Ask what the session is for** if the user gave no instruction: ingest the queue, a
  sweep, a query, a signal report, a lint, or an expert run. Never silently pick a scope.

### Mode: attended or expert

Every phase below runs in one of two modes. The mode decides which gates are a
conversation and which are a rule; it does not change which phases run or what gets
written.

- **Attended** (default, and what `/wiki` alone means). The user approves each inbox
  candidate, steers each ingest, and reads the report draft before it is filed.
- **Expert** (`/wiki expert`). Sweep, auto-accept, batch ingest, lint and report, with no
  prompts. Use it when the queue is large enough that attended ingest would eat the whole
  session, which is most weeks once the sweep is running. The rules it substitutes for the
  user's judgment are written out under "Expert mode" below, and every judgment call it
  makes lands in the report's `## Check these` section. Git is the undo.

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
   - `sources/<date>-<slug>.md`: summary, key claims, entities, URL + evidence tier, and
     `raw:` naming the file in `raw/` it was filed from. That field is what takes the file
     off the ingest queue: `wiki-scan` keeps an entry queued, scan after scan, until a source
     page or a `log.md` entry names its `raw/` path.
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
   (`ingest | SKIPPED: <name> (raw/<file>) | reason`) and tell the user why.

In expert mode: process the queue in one batch, skip step 2's per-source take entirely
(nobody is reading it), and add `ingested_by: auto` to the frontmatter of every page the
run creates. Everything else is identical, step 5 included. `grep -l 'ingested_by: auto'
sources/*.md` is what makes the run auditable after the fact.

Page prose follows `.cline/shared/references/writing-style.md` by convention (load it
before your first ingest of a session): the vault is read by the user and quoted into
gated documents, so keep it quotable. Run the two-pass edit audit on pages you write;
never run it on verbatim source quotes.

## Phase 3 — Sweep (manual; it is external traffic)

```bash
uv run $G wiki-sweep                  # HN + Reddit + X Lists + trade press + competitor-page changes, lens-ranked; exits 2 on a stale lens
uv run $G wiki-inbox --pick 2 5       # materialize approved candidates into raw/inbox/
uv run $G wiki-inbox --urls <url...>  # or explicit URLs the user pastes
```

The sweep proposes; nothing enters the vault without Phase 1 approval. It uses the free
APIs (HN needs no key; Reddit public JSON works, creds raise the limit), the user's
curated **X Lists** and one optional X recent search (Developer API v2), the trade press
through Serper's news search (one credit per query), and reads the harvest diff state for changed competitor pages, but it IS external traffic, which is why
it runs only when the user asks and never on the 0700 job. An empty sweep is a finding,
not a failure (same doctrine as `voices`): report the quiet channels plainly.

**A switched-off channel is not a quiet one.** `SKIP_CHANNELS` in `.env` (comma-separated:
`reddit`, `hn`, `x`, `press`) drops a channel from both `wiki-sweep` and `voices`. The sweep prints a
skip notice and names the switched-off channels in the digest, and a report must not count
one of them as an empty channel or fold it into a channel count. Switch a channel off when
its results are noise rather than when they are thin: thin is the finding, noise is the
reason the finding cannot be read.

**The X channel.** Gated on `X_API_BEARER_TOKEN`, then on `X_LIST_IDS` for the lists and
`X_SEARCH=1` for broad search; a missing piece prints a one-line skip notice and the other
channels run unchanged. X bills every post and user a read returns, so the channel reads
only what it has not seen: list posts newer than the last sweep's newest (kept in
`work/x-state.json`), never older than 3 days, no reposts, and authors named from a cached
member map rather than fetched with every post. It reads lists through recent search's
`list:` operator where the account allows it, without retweets or replies, and falls back to
the list timeline in small pages where it does not, dropping both there too (on 2026-10-23,
182 of 183 list rows failed the gate, most of them replies such as "@x indeed"); the state file records which, and deleting it re-tests. A 402
(no credit left), 401 or 429 stops the X channel for that run with one line saying so.
Posts carrying an external article link propose the *article* as the candidate
(the tweet is context; `wiki-inbox` fetches the article through the normal page cache);
text-only posts must clear the same lens-term bar as HN/Reddit hits. Multiple list
members linking the same article produce one candidate. Posts surface in the signal
report and theme pages like any other source, which makes the weekly **agreement map**
possible: where the voices on these lists converge, split, and why (Phase 6).

**Growing the list.** The curated list stays the signal; broad search only finds people to
propose for it. With `X_SEARCH=1` the sweep makes two recent searches built from the lens:
one over the phrases the gate keeps on their own, one over the anchored phrases ANDed with
the anchor words. Phrases go in by yield, proven first with untried ones rotated in, cut to
fit X's 512-character query, replies and retweets left out (`x.query` in `lens.json`
replaces both; wiki-schema.md, "The interest lens"). Every result already carries
the phrase that found it, so a search post reaches the inbox only with a second, different
lens phrase; with one it goes to chatter and its author into `work/x-authors.json`. One
viral post is not expertise: an author with two on-lens posts, or one and an on-lens bio,
gets one check of their last 10 posts, at most three authors a sweep, and is proposed only
when three of those clear the lens and together cover at least two lens phrases. Breadth is
the test that separates the field from a neighbouring trade that shares one of its phrases. The digest's "X list: proposed changes" section lists them, plus any `@handle` in
the watchlist's "Where they talk" column that is not on the list (no API cost), plus
members with no on-lens post in 90 days. **Nothing is written to X until the user picks.**
On their yes:

```bash
uv run $G x-list --auth                 # once: browser consent, stores X_OAUTH_REFRESH_TOKEN
uv run $G x-list --add @handle ...      # add approved people (first X_LIST_IDS list, or --list)
uv run $G x-list --remove @handle       # drop a quiet member
uv run $G x-list --reject @handle       # never propose them again (local only)
uv run $G x-list --members              # refresh and print who is on the list
```

An added person also earns a `watchlist.md` row at the next ingest that cites them.

**The press channel.** Gated on `SERPER_API_KEY`: without it the channel prints a skip
notice. It runs each query through Serper's news endpoint (Google News) over the last week
by default (`--press-window d|w|m|y`), one credit per query, capped by `--press-max`
(default 30). This is the channel for a market whose buyers never post in public: operators
and vendors announce through press releases and trade titles, and the forum channels were
measured empty for exactly those markets. The queries are the lens's `press.queries` when
the instance curated them, otherwise its pinned terms then its terms. Every result clears
the same lens gate as the other channels, on headline plus snippet; Tier D domains and the
lens's `press.exclude_domains` are dropped before the gate, and what fails the gate is
kept as chatter under the publication's name. Company names and acronyms with a second
meaning are what make a press query noisy, so quote the distinctive part and pair it with
a word from the market: `"<vendor>" <product> <market word>`, not `<vendor> <acronym>`.

**Chatter: the wide end of the funnel.** A single sweep proposes a handful of candidates
and sees several hundred posts. Everything that does not clear the proposal bar is kept,
not counted: `wiki-sweep` appends it to `work/chatter/<date>.jsonl` with author, date,
URL, engagement and matched lens terms. One row per URL per run, however many of the
sweep's ~45 search terms found it. Nothing about that file enters a model context
post by post. `gtm.py wiki-signals` counts it, ranked on distinct authors rather than
post volume, and Phase 6 reads the counts. What two hundred practitioners repeat in a
week is a stronger read on where a market is going than any one long-form article, and it
is worth nothing at all if a single loud account can top the table.

The sweep proposes candidates it has never proposed before plus anything the user
rejected on an earlier run: only URLs `wiki-inbox` actually materialized are marked seen.
A rejected candidate reappearing across runs is correct, not a bug. Twice in one run is
not: a URL is proposed once per sweep whichever search term found it. If the same item
keeps coming back and keeps being wrong, the interest lens is stale, not the sweep.

**The on-lens bar is the lens's own `terms`, matched as phrases.** A post clears it when
one term appears in it in written order, allowing two words of slack between the parts, so
"MCP code context server" still matches a post saying "MCP server for code context".
Words too generic to carry a market (`software`, `platform`, `data`) are stripped first,
and a term left with fewer than two distinctive words matches as the literal phrase, so
"tech debt" passes on "tech debt" and never on "debt". An anchored term (`anchor.terms`)
passes only beside one of `anchor.words`, which keeps "incident response" from admitting
infosec and "onboarding" from admitting hotel sign-up. This is why a lens term worded the way practitioners write
("comprehension debt") earns its place and a category label ("software intelligence")
does not: `.cline/shared/references/wiki-schema.md`, "`terms` are the on-lens gate".
Candidates thin out after a refresh that replaced phrases with labels; that is the lens to
fix, never the bar.

When a run's chatter is worth keeping as a citable page, file it per the schema as
`sources/<date>-chatter-<channel>.md` with `kind: aggregate` and `tier: C`: a count of
what people said estimates sentiment, it never establishes a fact.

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

A gap the sweep channels cannot fill, an open question in `questions/` that no source in the
vault answers, is worth naming to the user with an offer of `/deep-research`: one brief to an
external research agent, every URL it returns re-fetched and quote-checked, and the survivors
handed back to this vault through the same `wiki-inbox` gate as any other candidate. Offer it,
never dispatch it. Each run costs the user real money.

## Phase 6 — The signal report

The vault's one output, and the page every other skill reads. Both modes end here.

```bash
uv run $G wiki-signals                     # bounded bundle: chatter + vault activity, last 7 days
uv run $G wiki-signals --since 14d         # or an ISO start date: --since 2026-08-01
uv run $G wiki-signals --promote           # copy the newest signals/<date>.md to signal-report.md
```

The collector reads `work/chatter/*.jsonl`, `log.md` and page frontmatter: never `raw/`,
no API calls, no page writes. It also pastes the previous report's frontmatter signal
table, so the delta is computed against the record rather than recalled. The window is
mechanical, so the report cannot degrade into a whole-vault re-summary. Then, in-session:

1. **Read the bundle.** If both parts are empty, say so in one line and stop: emptiness is
   a finding, and a manufactured signal is worse than none. If Part 1 says movement is not
   computable, honour that: report this window's counts as a standing picture and make no
   direction claim from the chatter side. A thin prior window makes everything look new,
   which is the most convincing wrong answer this whole command can produce.
2. **Draft `signals/<today>.md`** per the schema template. `## What changed` leads, because
   the delta is the only part of the page that cannot be reconstructed from the vault.
   Three to six signals, no more. Each one needs two independent sources, or N chatter
   posts from M distinct authors with both numbers stated in the page. Below that bar it
   is a candidate and it belongs in `## Check these`. One window of movement is sampling
   noise until a second window agrees: say "N authors this window against M last" and let
   the reader judge, rather than asserting a trend the counts do not carry.
   When the window's sources include X-derived material, put the **agreement map** into
   `## Movers`: where the tracked voices converge, where they split, and why. Name the
   dissenters. A split among tracked experts is usually worth more than another
   convergence.
3. **Fill the frontmatter `signals:` block.** Every `since_last:` value comes from matching
   IDs against the previous table in Part 3 of the bundle. An ID in that table and absent
   from the new one is `dropped`, and the body says why. Keep IDs stable across reports:
   a renamed ID breaks every delta after it.
4. **Write `## Source Ledger`** with the original URLs from the source pages the claims
   came from, never the wiki pages themselves. Then gate the page:

   ```bash
   uv run $G verify --file research/<slug>/wiki/signals/<today>.md
   ```

   `verify`'s repo-wide scan skips `wiki/` by design, so this call is the gate and it is
   not optional. Fix what it reports before filing.

   Give every ledger row a trailing `Short` cell (`| ID | Source | URL | Retrieved | Short |`),
   two to four words a reader recognises. For `signal-report.md`, finish by running
   `uv run $G render-refs research/<slug>/wiki/signal-report.md` and send the reader to the
   `.reader.md` beside it: the tags in the source file mean nothing to them.
5. **Present the draft before filing** in attended mode. Contradictions get the user's
   direct attention: surface them, never auto-resolve. In expert mode, file it and let
   `## Check these` carry what would otherwise have been asked.
6. **Promote and log.** `uv run $G wiki-signals --promote` copies the dated page to
   `signal-report.md` at the vault root, append a `signal-report` entry to `log.md`, and
   run `uv run $G wiki-index` to pick it up (`index.md` is generated, not hand-edited).
   Run `verify --file` once more against the promoted `signal-report.md`: it is the file
   the other skills read, and an unpromoted report is a report nobody sees.

Weekly is the intent; cadence is the user's call.

## Expert mode

`/wiki expert` runs the lens check → Phase 3 → Phase 1 (mechanically) → Phase 2 → Phase 5 →
Phase 6 with no prompts. It is the same skill under the same schema: what changes is that the rules below
stand in for the user's judgment, and every one of them is written here so the run can be
audited rather than trusted.

**Refresh the lens first, if it is stale.** Every rule below ranks against the lens, so
running the unattended pass on a superseded one is the fastest way to fill the vault with
confident noise. Start with `uv run $G wiki-recall --yield`, which prints `Freshness:` and
the sources that moved. When it says stale, re-derive `work/lens.json` from the same spec
sections Phase 0 bootstrap names, stamp it, then run the sweep. `wiki-sweep` exits 2 on a
stale lens until `wiki-recall --stamp` has run, and expert mode never passes `--stale-lens`:
the 2026-10-27 run read the old warning, swept anyway and refreshed afterwards, which is why
the check now stops the run. Three bounds: **never drop a term or theme listed under `pinned`** (that block is
the user's hand-curation and expert mode does not get a vote on it); never add, remove or
change `anchor`; and record the diff (added, dropped, kept) in the report's `## Check these`.
A term `wiki-recall --yield` lists under "Dead, propose dropping" may be dropped
unattended, named there one by one; nothing it lists as quiet or not yet tried is. Finish with `wiki-recall --stamp`. A dropped term is the one lens
edit a user is most likely to disagree with, so it is named rather than counted. If the
lens is missing entirely, do not invent one unattended: stop and say a `/wiki` Phase 0
session has to derive it.

**Reject, without asking:**
- Tier-D domains per `evidence-rules.md`: SEO market-research mills, "Top 10 X in 2026"
  listicles. These fabricate market sizes and recent developments; they are never a source.
- Anything whose fetch failed or extracted to a title only: 403, unreachable, paywall stub.
  Log it, leave the file in `raw/inbox/`, and name it in `## Check these`. Never guess at
  what a page you could not read says.
- Anything with no lens-term match at all.

**Accept everything else**, capped at 15 per run by lens rank. The cap is an assumption
worth revisiting after the first few runs: it exists so a noisy sweep cannot bury a week.

**Every auto-filed page carries `ingested_by: auto`.** A source with no honest lens
relevance still gets `ingest | SKIPPED` in `log.md` with the reason, exactly as in
attended mode. The report's `## Check these` section is mandatory in expert mode: list the
auto-accepts that were marginal, any theme whose momentum moved on one source alone, and
any signal that missed the evidence bar. If nothing was marginal, write that.

**Hard stops, not negotiable.** Expert mode:
- writes nothing outside `research/<slug>/wiki/`;
- never edits `company.md`, and never touches the
  ledgers. The report proposes; those skills dispose, argued with the user under their own
  rules, after the expert run and in the same session if the user says go;
- never resolves a contradiction or closes a question;
- never deletes a page;
- never commits. `review` commits the vault as it does for every writing skill,
  and the working tree plus `## Check these` is what the user reviews.

Report back the same way an attended run does, plus: how many candidates were
auto-rejected and on which rule, how many were accepted against the cap, and the count of
pages now carrying `ingested_by: auto`.

---

## Reporting back

Tell the user concretely: what was ingested (or skipped, and why), which entity/theme
pages moved, what the watchlist now says (who rose, who dropped), the inbox state, and
the one page they should open first in Obsidian. Report the measured token figures from
the `wiki-scan` stderr, not an estimate.

## Roadmap (not built — do not improvise these)

- **Headless unattended ingest**: expert mode (above) is the in-session answer and is
  built. A separate headless script running Phase 2 at 0700 against an LLM API stays
  unbuilt on purpose: it would be a second prompt contract to keep in step with
  `wiki-schema.md`, and expert mode gets the same result without one.
- **Scheduled report generation**: considered and rejected 2026-08-08 (user decision);
  the report stays an interactive Phase 6, attended or expert. Revisit only on explicit
  request. The 0700 job remains deterministic preprocessing only.
- **Write-back from other skills**: content-radar findings filed as `analyses/` pages,
  so sweep learnings persist in the vault.
- **Real search** (qmd or equivalent) once the vault outgrows index-first retrieval at
  several hundred pages.
- **Git LFS** if `raw/` accumulates large binaries (same note as website media).

