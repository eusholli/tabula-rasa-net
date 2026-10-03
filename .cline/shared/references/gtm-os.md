# The outbound loop: what the engine owns, what it rents, and the lines it does not cross

Loaded by the `outbound` skill every session, by `cmo` Review mode when `pipeline.json` exists,
and by anyone wiring Clay, a CRM or a sequencer to the engine. The skill's `SKILL.md` is the
phase-by-phase detail; this file is the doctrine and the wiring.

## The split

Most of an outbound stack is rented, and it should be. A CRM, a sequencer and an ad account are
commodities that cost less to buy than to build. What no vendor sells is a versioned ICP with
evidence behind every weight, a scorer every tool shares, and a reading of pipeline back against
the version that chose each account. The engine owns those three things.

It also owns a default enrichment, `gtm.py enrich`. A per-row enrichment API is a paid tier at
every vendor (Clay's HTTP API column needs its Growth plan), and a step a person fills by hand
does not scale, so the engine fills the contract's columns itself and holds every value to a
checked source. A vendor can replace it at any time: its export is the same CSV, and nothing
downstream changes.

| Layer | Who does it | The engine's part |
|---|---|---|
| Signal | `gtm.py signal-run` for a `run: engine` signal; a person or a vendor for the rest | `signals.yaml`, the registry every `source_signal` must resolve to, and the CSV every signal hands to enrich |
| Enrich | `gtm.py enrich` by default; Clay or a data vendor when one is bought | the field questions in `enrich.yaml`, and a quote check on every value |
| Score | the engine | `icp-rules.yaml` compiled to `icp-contract.json`; one function behind `gtm.py score` and `POST /score` |
| Cockpit | the CRM for records; the control panel for aggregates; `gtm.py accounts` for every company seen before the CRM | the attribution fields (`pipeline-pull --setup`) and `pipeline.json` |
| Execute | a sequencer for email; a person for LinkedIn and X; an ad account for audiences | messaging blocks and batch review sheets; a company-list audience export |
| Response | the sequencer's CRM sync, with reply categories set in the CRM | counts per category, through the pull |
| Context loop | an `outbound` or `strategy` session | a new contract version and a decision record, made by hand on evidence |

## Five rules

1. **No personal data in the repo, and none through the scorer.** People live in the CRM and
   nowhere else. `score` and `/score` refuse a row carrying a person field rather than cleaning
   it. Raw CRM pulls and batch review sheets live under `research/<slug>/gtm-os/raw/`, ignored by
   both `.gitignore` files. The tracked `pipeline.json` holds counts; every free-text value is
   mapped onto a closed set or counted as `other`, and the pull refuses to write a file that
   looks like it holds an email, a URL or a domain.
2. **A person releases every batch.** The engine drafts and queues. Sending anything is class C
   in `marketing-loop.md`: a person imports an approved batch into the sequencer or sends a
   LinkedIn or X touch by hand. No reply goes out unread. The engine never holds a sending
   credential.
3. **Cold email never leaves from the statement-of-record domain.** Use a separate sending
   domain, warmed before the first batch, with SPF, DKIM and DMARC set. A burned sending domain
   costs a week; a burned company domain costs the site's mail and its standing with every
   inbox provider.
4. **Every scored record carries its attribution.** The account and the deal each hold
   `icp_contract_version`, `icp_segment`, `source_signal` and `outbound_channel`. A deal opened
   without them is counted as unattributed in the pull, and an unattributed deal cannot re-tune
   anything.
5. **The scorer is rules, not a model.** Deterministic, no LLM call, no key apart from its own
   inbound bearer token. A weight is a claim about who buys, so it carries a `[S#]`, `[A#]`,
   `[Inferred]` or `[Assumption]` tag, and `icp-contract --check` fails without one.

## Compliance: US first, GDPR-ready

US first means CAN-SPAM: a truthful sender and subject, a physical postal address in every
email, a working opt-out honoured within ten business days, and a suppression list the sequencer
checks before every send. Keep the suppression list in the sequencer and the CRM, never in the
repo.

EU and UK contacts are out until someone decides otherwise. Two fields already exist on the
person record so they can come in without a migration: `lawful_basis` (legitimate interest needs a
written balancing test per segment) and `contact_source` (where the address came from, which a
data subject can ask for). The third control, erasure, is a CRM delete plus a suppression entry,
and then the ignored `raw/` folder: `pipeline-pull` keeps only the last pull of companies and
deals there, overwritten each run, and never stores people, so what is left to reach is any batch
sheet under `raw/batches/` naming that person. Delete batch sheets once the batch is imported.

## Wiring

**Signals, and the handoff to enrichment.** `signals.yaml` registers every source. `run: engine`
marks one the engine runs: `gtm.py signal-run <id>` prints the brief and spends nothing, and
`--go` sends it as one Manus list task. The brief's `{field}` slots are filled from the signal's
segment in the compiled contract, so a re-tune changes what is sourced with no second edit. Every
row returned is checked as enrich checks a value, the event's quote on its page and the date on
it too, and a row the rules would already fail (a round older than the window) is dropped there,
before it costs a task. The output, `raw/signals/<stamp>-<id>.csv`, is the handoff every signal
uses, whoever builds it: `company_name`, `domain`, `source_signal`, `signal_date`,
`signal_detail`, and any contract field the signal found with `<field>_url` and `<field>_quote`
beside it. A `run: manual` or `vendor` signal is built into the same shape by hand or by the
vendor. `signal_detail` describes the event and names no person; the person guard reads column
names, not values, so that rule is the brief's and the reviewer's. A signal marked
`outreach: never` writes no detail at all. `kind: refires` marks a signal that re-surfaces an
account already held; when enrich ran on it within the reuse window, that costs a page check
rather than a task.

**Enrichment, the default.** `gtm.py enrich --csv <accounts.csv>` takes a list with a `Domain`
column and writes `<name>.enriched.csv`, one column per contract field. For each account one
Manus task (`MANUS_API_KEY`, profile `ENRICH_PROFILE`) proposes every value with the
page that states it and a verbatim quote. The engine then fetches that page itself and keeps the
value only when the quote is on it, the same corroboration `deep-research` applies. A date or an
age is held to more: the page must state the date, or the founding year the age implies. A rejected
value is left blank, and the scorer reports it in `missing`. The questions come from
`research/<slug>/gtm-os/enrich.yaml`, one per field. `skip:` leaves a field out where no public
source states it in a checkable form, such as revenue for a private company. URLs and quotes go
to `raw/enrich/`, which is ignored; the CSV holds account values only. It prints fill and
verification per field and the seconds and Manus credits per task, the numbers to watch as a list
grows.

Enrich reads the handoff in three passes, and asks Manus only for what is left. A value the
signal brought is checked first, through the same check, never trusted on the signal's word; a
value with no `_url` and `_quote` beside it is dropped and counted. Then a field answered in the
last `ENRICH_REUSE_DAYS` (30) under the same question is reused from `raw/enrich/`; a reworded
`ask` or a new word in the rules' vocabulary is a new question and is asked again, and `--fresh`
asks everything. Every column that is not a contract field passes through to the enriched CSV,
and `score` passes it on, so `source_signal` reaches the CRM. One domain from two signals keeps
the freshest as `source_signal` and names the others in the evidence file.

**Fields the engine measures.** A field marked `measure: jobs` in `enrich.yaml` is never asked
of a researcher. `gtm.py hiring` counts open engineering roles on each account's public job
board (Greenhouse, Lever, Ashby or Gem) for free, and enrich measures it the same way on each
run. A board counts only when the company's own site links to or embeds it, read from the raw
HTML, because a slug guessed from a name such as "atlas" finds someone else's board. No board is
a blank and reads as `missing`, never 0. Each run is kept beside enrich's evidence, so the count
is a level today and a change once there are two runs; read it as growth only then.

**A yes has to say the thing.** A quote on its page proves the page, not that the quote states
the value: a true quote about a funding round can carry an invented "yes, revenue doubled".
`quote_states: <regex>` on a field in `enrich.yaml` makes the quote itself match, or the value is
rejected as "quote does not state it". A signal's `returns` field carries its own
`<field>_quote` for the same reason; only a date may lean on the event's quote, since the date
must be on the page too. A returned value drops a row only when it fails a required gate.

**Where every company stands, before the CRM.** `gtm.py accounts` rebuilds one line per company
from `raw/signals/` and `raw/enrich/`: the signal that found it or the reason a signal rejected
it, when it was enriched, how many asked fields hold a verified value, and a score computed now,
against the current contract, from the newest verified value of each field. A re-tuned contract
re-ranks every company with no rerun. Each company sits at one stage: qualifies, to enrich,
below bar (with the gate it fails or the field it lacks), disqualified, or rejected.
`--domain` prints one company with each value's source page; `--stage` and `--json` filter and
export. It names companies, so it prints and writes nothing; the panel stays on `pipeline.json`.

A segment marked `parked: true` in `icp-rules.yaml` keeps its rules, because strategy still
names it, and does nothing else: it never qualifies an account, enrich does not ask a field only
it reads, and `signal-run` refuses its signals. Unparking it is a rules edit with a decision
record, like any other.

Enrichment finds facts about a named account; it does not find accounts. A segment defined
by a relationship, such as a named client of a third party, needs its list built from that third
party's pages first, through the signal registry.

**Clay, when bought.** Add an HTTP API column per table: `POST https://<host>/score`, header
`Authorization: Bearer <SCORE_API_TOKEN>`, body the account columns the contract names (run
`gtm.py icp-contract` and read the `field` of each criterion). Account columns only: a person's
name, email or profile URL gets the row refused with HTTP 422. Map `segment`, `score`,
`qualified`, `disqualified`, `contract_version` and `missing` back to columns, and push
`icp_segment`, `icp_score`, `icp_contract_version` and `source_signal` to the CRM company. Clay
calls once per row, so a 1,000-row table is 1,000 calls; the endpoint is cheap, the Clay credits
are not. The per-row HTTP API column needs Clay's Growth plan; on the free plan, export the
table and run `gtm.py score --csv` on the file.

**The CRM.** Attio is the adapter built first, on its free plan. `gtm.py pipeline-pull --setup`
creates the attribution attributes on companies, deals and people. Set a CRM workflow to copy the
four attribution fields from the company to a new deal, or set them on the deal by hand; the
pull reports deals without them. A HubSpot adapter implements the same three calls in
`CRMAdapter`.

**The sequencer.** Choose one whose replies sync natively to the CRM, or the response loop has a
gap a person must fill by hand. Set `reply_category` on the person from the fixed list:
interested, not_now, not_fit, unsubscribe, out_of_office, referral, bounce.

**Ads.** LinkedIn Matched Audiences takes a company list (name and domain), which the `outbound`
skill exports from a scored list. Google Customer Match needs emails or phone numbers, so if it is
used at all the audience is built inside the CRM or sequencer, never by the engine.

**Hosting.** `gtm.py score-serve` binds to loopback; Caddy exposes `/score` with TLS. The
systemd units are in `control-panel/docs/deployment-hetzner.md`.

## What runs on a timer

One job: `pipeline-pull --publish`, daily. It is deterministic, makes no model call, and qualifies
on the same grounds as `wiki-scan` and the transcript collector. It commits `pipeline.json` to a
`pipeline-data` branch with git plumbing against a private index, so HEAD, the working tree and
the operator's index never move, and the branch only ever changes that one file. A `cmo` or
`outbound` session merges the branch when it reads the numbers. On a host running the timer, do
not also run the pull by hand on `main`: two writers of one file is a merge conflict waiting.

`pipeline-digest --slack` is not on the timer. The 2026-08-08 decision against scheduled report
generation stands; the digest runs from `cmo` Review mode or by hand.

## Re-tuning the ICP

The loop that makes this worth building, and the one an eager session skips. `cmo` Review reads
`pipeline.json` and flags a segment or signal whose conversion runs away from what the weights
predicted. Re-tuning then happens in an `outbound` session (weights inside a committed segment) or
a `strategy` session (a segment added, dropped or redefined), and always produces three things: an
edited `icp-rules.yaml`, a new contract version from `icp-contract`, and a decision record whose
id the rules' `decision` key names. Compare conversion only within one contract version; a
version change restarts the count, the same way a spine change restarts `geo-audit`'s trend.
