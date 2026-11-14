# Evidence rules — read this before writing a single section

This is the file that decides whether the output is a strategy document or an
expensive-looking hallucination. `gtm.py verify` enforces much of it mechanically
and **exits non-zero** on failure. Do not route around the gate.

## The four tags. Every claim carries exactly one.

| Tag | Means | Requirement |
|---|---|---|
| `[S#]` | **Sourced.** Taken from a page or thread we actually fetched. | Must resolve to a Source Ledger row with a live URL and a retrieval date. Quote or closely paraphrase; never embellish. |
| `[Inferred]` | **Reasoned** from sourced facts. | Must state the chain: *"X [S3] and Y [S7], therefore Z."* If you cannot show the chain, it is not an inference — it is an assumption. |
| `[Assumption]` | **No evidence.** | Must be followed by **how to validate it cheaply** — the specific call, query, or test that would settle it. |
| `[B#]` | **A bet.** A deliberate claim about a world that does not exist yet. | Must resolve to a row of the document's own bets table: the signal we watch for, the date by which it should appear, and what we change if it never does. |

An untagged sentence containing a statistic **fails the build**. That is deliberate:
unsourced numbers are the single most common way these reports mislead.

An assumption worth revisiting on a cadence, rather than restated once and forgotten,
gets an ID instead of a bare `[Assumption]`: add a row to the spec's `## Assumption
Ledger` and cite it as `[A1]`, `[A2]`, etc. (day-1000 retention policy, step 5).
`verify` treats `[A#]` exactly like `[S#]`: it must resolve to a ledger row or the
build fails. Use the bare `[Assumption]` tag for a one-off claim that doesn't need
tracking; use `[A#]` for anything you expect to check again later — an ICP hypothesis,
a market-growth guess, a buyer-language claim. Renew a row's `Renewed` date when you
re-confirm it still holds instead of adding a duplicate row for the same claim.

## A bet is judged by a signal, not by proof

Some claims cannot be proven because the world they describe has not arrived: "the cost of
AI-written change surfaces across the industry in 2027". Writing one as `[Assumption]` asks for a
test nobody can run yet, and reads as a gap in the evidence when it is a choice we made. Write it
as a bet instead. A bet lives in the decision document that makes it, never in the spec, which
holds evidence; `strategy.md` keeps its table in Validation & Measurement:

| ID | Bet | Signal to watch | By | If it never appears |
| --- | --- | --- | --- | --- |
| B1 | the claim, in a line | what we would see if it is coming true | YYYY-MM-DD | the decision that changes if it does not |

`verify` fails a `[B#]` with no row, a row missing its signal or its change, and a `By` that is not
a date. It warns once the date passes: the bet is then due a decision, either a source that shows
the signal (the claim becomes `[S#]`) or the change the row named. A bet whose signal is already
visible was never a bet; cite the source.

## Tags are the machine form; readers get named links

`[S#]` and `[A#]` exist so `verify` can resolve a claim to a ledger row. The reader cannot see
the ledger, so a bare tag tells them nothing. Every ledger row therefore carries a trailing
`Short` cell, two to four words a reader recognises (`HN post`, `crt repo`, `Product Mindset`):
`| ID | Source | URL | Retrieved | Short |`. It is last on purpose: `extract_ledger` reads the
first four cells by position, and an older ledger without it still parses. A row without one
falls back to a trimmed title, which reads badly, so write it when you append the row.

`gtm.py render-refs <file>` writes `<name>.reader.md` with each `[S#]` as `[Short](url)`, a run
like `[S1][S2]` as `([Short1](u1), [Short2](u2))`, and each `[A#]` as "unvalidated assumption:
<claim>", and each `[B#]` as "our bet, watched for by <date>: <signal>". `[Inferred]` and
`[Assumption]` describe themselves and pass through. The copy is
generated, untracked (`*.reader.md` is gitignored) and skipped by `verify`; the source file stays
canonical. Because the copy never travels through git, a pull that brings a newer source (a remote
team run, say) leaves it behind: `render-refs --stale` re-renders every copy whose source is newer,
and `.githooks/post-merge` runs it after each pull once `git config core.hooksPath .githooks` is
set. An `audience: external` document is refused: it keeps its numbered References table.

## Hard bans

- **No invented statistics.** Not "typically 20–30%", not "studies show", not "industry
  average". If you did not fetch it, you do not have it.
- **No invented customers, quotes, logos, or case-study results.** If the customers page
  is a placeholder (it happens — check), *say so*, and grade the reference base honestly.
- **No top-down TAM.** "$47B market growing at 12% CAGR" from an SEO market-research page is
  worthless and probably fabricated. Build **bottom-up** — *number of addressable accounts ×
  realistic ACV* — and show the arithmetic, or mark the whole thing `[Assumption]`.
- **No recommendation without an owner, a cost, a success metric, and a kill criterion.**
  "Invest in content marketing" is not a recommendation. It is a mood.
- **No slop vocabulary.** `verify` greps for these: *leverage synergies, best-in-class,
  game-changing, paradigm shift, seamlessly integrate, world-class, revolutionise,
  cutting-edge, in today's fast-paced.* They are filler that survives because it cannot be
  falsified. Delete them and state the actual claim.
- **No hedge-everything prose.** "It may be worth potentially considering exploring…" is a
  way of never being wrong. Take a position; label your confidence.

## Sources are not equal. Grade them.

| Tier | Examples | Use |
|---|---|---|
| **A — primary** | Vendor's own site, filings, docs, pricing page, the founder's talk | Facts about the vendor. Note that vendor claims are *claims*, not truths — attribute them: "ACME Corp states…" |
| **B — reputable secondary** | Established trade press, named analyst reports, conference proceedings | Corroboration; competitive events |
| **C — aggregators** | Crunchbase, Tracxn, PitchBook, getlatka, Owler | **Estimates.** Label them as such. getlatka revenue figures in particular are modelled, not reported. |
| **D — SEO market-research mills** | wiseguyreports, marketresearchfuture, giiresearch, "Top 10 X in 2026" listicles | **Do not cite.** These routinely fabricate "recent developments" and market sizes. Their output is machine-generated. If a fact appears *only* here, it is not a fact. |

**Corroboration rule.** A material competitive claim (an acquisition, a partnership, a big
customer win) needs a **Tier A or B** source. If you only have Tier C/D, write:
*"Reported by [aggregator], unverified — do not act on this without confirmation."*

**X posts.** A post from your curated X Lists grades by who wrote it: a named founder,
practitioner or vendor account speaking to their own product/pricing/roadmap is Tier A —
as an attributed claim ("ACME's CEO states…"), exactly like a vendor site; journalists,
analysts and independent experts grade B; anonymous or unverified accounts are context
only and are never cited. A post is also never the sole source for a load-bearing number:
corroborate against the primary it links, if any, before citing it at all.

**Secondary reports of a study.** A Tier A or B public report of a study, survey or dataset is
citable on its own: it is public record, and we take the publisher at its word. Attribute the
figure to the reporter and the study together ("Ars Technica reports a Harvard study of 700
firms found…"). The primary paper is an upgrade when someone finds it, never a gate before
citing, and no skill or wiki page adds a stricter bar than this file sets.

## Confidence, stated plainly

Attach to any judgement that drives a decision:

- **High** — multiple Tier A/B sources agree; or directly observed.
- **Medium** — one good source, or a clean inference from several.
- **Low** — single weak source, or reasoning from analogy. Say what would raise it.

## The sections people skip, which are the ones that matter

1. **Proof gaps.** For every claim the company makes publicly, ask: *what artifact backs
   this?* List the claims with **no** proof behind them. This is usually the highest-value
   page in the document, and it is always missing from AI-generated reports.
2. **What we don't know.** The open questions that would most change the strategy, ranked
   by decision-impact, each with the cheapest way to close it.
3. **What would change our mind.** State the evidence that would falsify the recommendation.
   A strategy that nothing could falsify is not a strategy.
4. **Where to concede.** Name the competitor strengths that are real. A battlecard that
   claims you win on everything gets a seller laughed out of the room.

## When the data is absent, say so

The most valuable thing this tool does is distinguish *"we looked and found nothing"* from
*"we found nothing because we didn't look."* If `voices` reports the community channel is
empty for the market, that is a **finding** — the buyers are elsewhere — and the report must
say that plainly rather than manufacture sentiment from adjacent noise.

Silence is data. Report it.
