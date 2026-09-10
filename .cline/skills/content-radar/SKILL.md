---
name: content-radar
description: "Sweep earned media, press, community discussion and competitor/own activity against company_specification.md to find content gaps and draft category-owning content. Use when the user asks for content strategy, competitive content gaps, \"what should we publish\", press/media monitoring, or an earned-media sweep. DO NOT USE FOR: writing one finished piece from a chosen topic (content-writer), positioning or messaging decisions (strategy), or reviewing and committing drafts (content-review)."
compatibility: "Requires uv (Python 3.11+), outbound network access, and a web search/fetch tool for press and video gap-fill."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Content radar

Reads `company_specification.md` as the single source of company truth, sweeps for earned media,
press releases, community discussion and competitor + own activity, and drafts findings plus
content to help own the category. **Every invocation is a fresh sweep** — manually triggered, no
bootstrap/revisit branching, no cron. If `company_specification.md` doesn't exist yet, stop and
point the user at the `company-spec` skill first; there is nothing to sweep against without it.

Run everything with `uv run` (deps auto-install; no venv, no setup):

```bash
G=".cline/shared/scripts/gtm.py"
uv run $G <command>
```

## Phase 1 — Load context

Read the spec's frontmatter block (company/website/category — a few lines) directly, then print
exact sections instead of the whole file (day-1000 retention policy — a bounded read, not a
scoped-down analysis):

```bash
uv run .cline/shared/scripts/gtm.py spec --sections 4 5 6 7 8 "source ledger"
```

This is deliberately the same section set Phase 1 has always named below, mechanized rather than
read whole. It excludes §1/§2/§9, Open Questions, Quarantine and Review History — none of which
this phase's own guidance below ever cites. If a sweep's findings ever seem to need one of those
(a company-overview fact, a friction point), pull it explicitly: `gtm.py spec --sections 1` (or
`2`, `9`). Never fall back to reading the whole file by default — an absent section is a gap to
name in the findings, not a reason to widen the read every session.

If `strategy.md` exists at repo root, read it first: it is
the committed category POV, positioning and message house that every draft must speak from — judge
gaps against its §1 category decision and §3 message house, and treat its §4 GEO/SEO targets as the
query list that matters. The spec remains the evidence base for citations and proof. If it doesn't
exist yet, note in the final report that content was drafted against the spec's uncommitted §6
derivation. Also load `.cline/shared/references/writing-style.md`: every draft this skill
produces is public-facing prose, and Phase 5 drafts in the company voice it defines. If a
research wiki exists at `research/<slug>/wiki/index.md`, read the index and drill into
pages relevant to this sweep: theme pages hold the current state of each discussion, and
the people/companies pages hold the voices already tracked — including recent X-derived
sources (posts from the user's curated X Lists, ingested via the wiki sweep), which often
carry positioning and pricing chatter days before it reaches trade press. The wiki is
internal research:
claims that make it into drafts cite the original source recorded on the wiki's source
page, appended to the spec's Source Ledger per the coupling rule — never the wiki page
itself. Spec sections to mine, with particular attention to:

- **§7 Competitive Landscape** — who to watch, and where each one is genuinely strong (a content
  gap analysis that ignores a competitor's real strengths produces content that gets laughed at)
- **§5 Ecosystem & Communities** — where to watch, including which forums are a known dead end; if
  the spec already recorded the community channel as empty, don't re-spend a sweep's worth of
  effort rediscovering that
- **§6 Positioning & Messaging** — our voice, the three pillars, and what to stop saying
- **§8 Strategic Growth Vectors & GTM Motion** — the category and channels we're trying to dominate
- **§4 ICP Search Behaviors** — the queries content should be findable for, including answer-engine
  (AEO) queries

## Phase 2 — Sweep

```bash
uv run $G harvest --pages 10 --competitors 8
uv run $G voices
uv run $G diff
```

`harvest` refreshes competitor pages **and** the focus company's own site automatically — no
separate step needed. `voices` mines HN/Reddit; if §5 already found the community channel empty,
still worth a periodic recheck (a new subreddit or a shifted regulatory climate can open a
previously empty channel), but don't expect signal — and don't manufacture sentiment from adjacent
noise if it stays empty. `diff` reports exactly which pages changed since the last sweep —
competitor pricing pages, new customer logos, a repositioned homepage. **Re-analyse only what
changed.**

## Phase 3 — Gap-fill (targeted, not exhaustive)

`gtm.py`'s harvest is httpx+trafilatura text-page extraction — it has **no video/audio transcript
ingestion**. Press releases, conference talks, interviews and video content always need manual
web search/fetch gap-fill (whatever web fetch/search and browser tools the client provides —
Cline: `fetch_web_content`; Claude Code: `WebFetch`; other clients: their equivalent, whatever it
is named); the scripts cannot reach them.
Grade every source per `.cline/shared/references/evidence-rules.md` — Tier D SEO mills (wiseguyreports,
marketresearchfuture, giiresearch, "Top 10 X in 2026" listicles) fabricate "recent developments" and
are never citable.

If a gap needs more digging than a few targeted fetches can do, say so and offer the user
`/deep-research`, which sends one brief to an external research agent and re-fetches everything it
returns. Offer it, never dispatch it: each run costs the user real money.

## Phase 4 — Analyze

Cross-reference what's new or changed against:

- the positioning pillars (§6) — is a competitor claiming ground we own, or ground we've conceded?
- the target category (§8) — is anyone else trying to define this category, and are we visible in
  the conversation?
- anticipated search queries (§4) — is there a buyer question with no answer anywhere on the web,
  ours or a competitor's? An answer engine cannot cite a page that doesn't exist.

The output of this phase is a short list of **concrete** content gaps — specific enough to draft
against — not a general summary of "what's happening."

## Phase 5 — Draft

Write a findings digest and draft content pieces to `research/content/<date>/`, and update a
`latest` symlink pointing at it. Any source discovered mid-sweep that isn't already in
`company_specification.md`'s Source Ledger gets appended there **before** it's cited in a draft —
the same coupling discipline as everywhere else in this repo. Drafts don't carry their own embedded
ledger; citations resolve against the spec's ledger.

A gap that deserves a full piece now, not just a sweep-level draft, is handed to `content-writer` as
a brief: this skill names the gap, that skill writes the finished, verify-gated piece in the same
company voice. The sweep-level drafts stay here and are gated in Phase 6.

Draft in the company voice per `writing-style.md`: `strategy.md` §3 decides what we say,
`research/<slug>/brand-kit/brand-kit.json` `voice.descriptors` decides how it sounds and its
`voice.lexicon` decides which words (when a brand-kit exists), and the craft rules keep the prose
clean. Load `desire-mechanism.md` for sweep-level drafts: five-sentence scaffold before drafting,
mechanism present per draft, cost-of-inaction claims tagged with falsifiers. The lexicon matters more here than anywhere: a radar draft is written against a competitor's
language, which is exactly the moment their frame gets borrowed by accident. No em-dash splices, no AI-tell
vocabulary, no unnamed actors (rule 10). Run the two-pass edit audit before the gate: edit,
name up to three remaining tells, revise once. Phase 6's gate enforces the mechanical subset.

## Phase 6 — Gate

Every factual claim in every draft — the findings digest included — carries `[S#]`, `[Inferred]`,
or `[Assumption]`. Run, per substantive draft:

```bash
uv run $G verify --file research/content/<date>/<piece>.md --links
```

Fix what it reports before presenting anything. Do not route around it.

## Phase 7 — Present

Summarize: what changed since the last sweep, the sharpest content gap found, the drafts produced,
and whether each passed `verify`. Give file paths. Flag any verify failures that still need fixing
rather than silently omitting the piece.

---

## Reporting back

Report the measured token saving from the harvest stderr, not an estimate. Be explicit about which
findings came from the scripted sweep vs. manual gap-fill web search/fetch — the user should
be able to tell which parts are cheap and repeatable versus which required a judgment call.
