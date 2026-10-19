---
name: deep-research
description: "Commission one research brief from an external deep-research agent, then verify everything it returns by fetching each URL through gtm.py and checking each quote against the text we extracted ourselves. Corroborated findings can become Source Ledger rows; everything else is a lead. Use when the user asks for deep research on a market, a competitor, a buyer, an acquisition or a claim we cannot source from the page cache, harvest or a plain web search — and never on your own initiative, because every run costs the user real money. DO NOT USE FOR: sweeps the local scripts already do (content-radar), ingesting sources into the research vault (wiki)."
compatibility: "Requires uv (Python 3.11+), outbound network access, and MANUS_API_KEY."
metadata:
  author: eusholli
  version: "1.0.0"
---

# Deep research

An external research agent runs for fifteen to ninety minutes, reads far more of the web than
`harvest` can, and hands back claims with sources attached. That is worth having. What it hands
back is also, on the published evidence, precise about the world and unreliable about itself: it
under-delivers silently, and when challenged it will produce output formatted to look like a real
result for work it never did. `.cline/shared/references/deep-research.md` holds the evidence and
the numbers.

So this skill runs on one rule. **The agent proposes, `gtm.py` checks.** Every URL it returns is
fetched through the same path every other command in this repo uses, and every quote is matched
against the text we extracted ourselves. A finding whose page fetches and whose quote is really
there is evidence, and it cites the underlying source. Everything else is a lead, and a lead may
not be cited anywhere.

**No prose the agent writes is ever copied into a document, and the agent is never a Source Ledger
row.**

## Two things this skill will not do

**It is never invoked on your own initiative.** A run costs the user hundreds of credits against a
paid allowance. Another skill may notice a gap this one could fill and say so; only the user starts
a run.

**It never spends without an explicit yes.** `gtm.py deep-research` dispatches nothing unless
`--go` is passed, and `--go` is passed only after the user has seen the assembled prompt and
approved it. That is Phase 2, and it is not optional or advisory.

## Phase 0 — Preflight

```bash
G=".cline/shared/scripts/gtm.py"
```

Run the command with no arguments beyond the brief, which is also the no-key check:

```bash
uv run $G deep-research "one line, just to check the gate"
```

If it reports `no MANUS_API_KEY found`, say so plainly and stop. Name the fallback the command
printed — `discover` plus `harvest` for what competitors publish, `voices` for what buyers say,
your own web search for the rest — and offer to do that instead. Never quietly substitute a
different expensive route, and never pretend the deep-research option exists.

## Phase 1 — Build the brief with the user

A vague brief is where the money goes. Spend the time here.

Read only what the brief needs. `uv run $G spec --sections 4 7` prints exact sections; do not read
`company_specification.md` whole. If `strategy.md` bears on the question, read the section that
does.

Then establish three things with the user, in conversation:

1. **The question.** One question, stated so an answer would settle something. "What do we know
   about the market" is not a brief. "Which of these four buyers has publicly named a vendor for
   this problem since January, and what did they say" is.
2. **What we already have.** Check the Source Ledger and the page cache before asking anyone to go
   find it. `grep -l "<term>" research/.cache/pages/*.json` is free and instant. A brief that asks
   for what is already on disk is money spent to be told what we knew.
3. **How many findings this should produce.** Set `--expect`. This is the completeness check: the
   agent's documented failure is to return six of the ten things it was asked for with no
   indication that four are missing, and `--expect` is what turns that from an invisible shortfall
   into a printed warning.

Write the brief so the agent knows what evidence counts: name the source tiers you will accept,
name the mills you will not, and ask for a verbatim quote per claim. The script's preamble already
says all of this; your brief adds what is specific to this question.

## Phase 2 — The spend gate

Run the plan-only pass. It calls nothing and costs nothing:

```bash
uv run $G deep-research "<the brief>" --expect <n> --profile manus-1.6-lite
```

Show the user what it printed: the profile, the credit estimate, the expected finding count, and
the prompt exactly as it would be sent. Then **wait**. Approval to dispatch is a separate decision
from approval of the brief, and you have neither until the user gives them.

On the profile: `manus-1.6-lite` is the cheap one and the right default for a narrow factual
question. `manus-1.6` is the standard profile. `manus-1.6-max` costs four to eight times the
standard profile and is only worth proposing for a question the user has already tried and failed
to answer the cheaper way. Say which you are proposing and why.

## Phase 3 — Dispatch and poll

```bash
uv run $G deep-research "<the brief>" --expect <n> --profile <profile> --go
```

It polls on a backoff and prints elapsed time to stderr. Fifteen to ninety minutes is normal, so
say that before you start rather than after the user asks why nothing is happening.

Three exits need a decision rather than a retry:

- **waiting** — the agent has asked a question. We do not answer it from here. Give the user the
  task URL, let them answer in the agent's own interface, then resume with
  `deep-research --collect <task_id>`.
- **error** — report it with the task URL. Do not re-dispatch without asking: a second dispatch is
  a second bill.
- **timed out** — the task is still running remotely. The command prints the task id and the resume
  command. Collect it later; nothing is lost.

## Phase 4 — Corroborate and present

The command has already done the work: it dropped Tier D domains before spending a fetch, fetched
every remaining URL, and checked every quote. Read the digest it printed. **Do not read the raw
payload** — it is in `research/<slug>/deep-research/<date>/raw/<task_id>.json` precisely so it stays
out of your context, and reading it would defeat both the token budget and the verification, since
its own account of itself is the part we do not trust.

Present three groups, and keep them separate:

- **Corroborated.** The page fetched and the quote is really on it. These are citable, and they
  cite the publisher, never the research agent.
- **Leads.** `unquoted` means the page exists and the quote is not on it, which is the failure
  worth naming out loud: the agent attached a sentence the page does not contain. `unreachable`
  means we could not fetch it, which may be a paywall rather than a fabrication — check
  `gtm.py blocked`. Either way, not citable.
- **Rejected.** Dropped before any fetch, for being a market-research mill or having no URL.

Then report the completeness check. If the digest printed `SHORT RETURN`, say so in your own words:
fewer findings came back than were asked for and the agent listed nothing it could not find, so the
run is incomplete, and the gap is not evidence that the material does not exist. Re-brief the
missing part or go get it another way.

If the digest printed `READ FROM AN ATTACHMENT`, the agent put its findings in an attached file
rather than the structured output and the collector parsed them from it. Say so: the rows went
through the same checks, so the three groups stand, but the user should know where they came from.

## Phase 5 — Disposition

Take the corroborated findings to the user one at a time. For each, the question is whether it
earns a Source Ledger row in `research/<slug>/spec/source-ledger.md`, with its tier graded by our
own rules: customer-confirmed beats independent trade press beats vendor first-party beats a logo
on a wall. A finding the user accepts is added here, citing the publisher, with
`uv run $G ledger-add <url> --tier <A|B|C>`; the ledger is a shared register, so it is never
parked for another session.

**Beyond that row, this skill edits no document.** Changing what a document claims is argued
with the user under `company-spec`'s or `strategy`'s rules. If a finding contradicts something the
spec currently asserts, that is a finding in its own right: raise it with the user and, on their
go, load `company-spec`'s `SKILL.md` and argue it in this session. Never a quiet correction.

Optionally hand the corroborated findings to the research vault:

```bash
uv run $G deep-research --collect <task_id> --to-wiki
```

They land in the wiki's candidate queue beside the sweep's own, ranked against the same lens, and
still reach the vault only through `gtm.py wiki-inbox --pick`, which refetches every URL itself.
Nothing from a deep-research run enters `work/chatter/`: `wiki-signals` ranks on distinct authors,
and these rows have none.

Finally: `research/<slug>/deep-research/` falls under `content-review`'s remit, so offer that skill
for the commit rather than committing here.

## Re-scoring costs nothing

`--collect <task_id>` prefers the payload already on disk over the API. A re-score is free, runs
the identical scoring path a fresh dispatch runs, and is the right move whenever a page that was
unreachable at run time comes back, or whenever you want to check the gate itself.

## What this skill is not for

- **Competitor discovery.** `gtm.py discover` answers in a second for a fraction of a cent.
- **Reaching a login wall.** The agent stops at paywalls and CAPTCHAs like everything else, and we
  do not hand it credentials. `.cline/shared/references/blocked-surfaces.md` holds that argument.
- **Fetching pages.** No text it returns is ever written into `research/.cache/pages/`.
- **Synthesis.** It ranks near the bottom of its field on insight. Strategy, the signal report and
  content are the human debate plus the existing skills.
