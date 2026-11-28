# The outbound loop: what the engine owns, what it rents, and the lines it does not cross

Loaded by the `outbound` skill every session, by `campaigns` Review mode when `pipeline.json` exists,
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
| Cockpit | the CRM for records; the control panel's `/campaigns/outbound` page for signals, enrichment and pipeline | `accounts --push` (every company past the signal check, with its stage), the count-only `runs.json`, the attribution fields and `pipeline.json` |
| Warm paths | `gtm.py warm-paths`, from connectors' LinkedIn exports or The Swarm; a founder asks the connector | `raw/network/` and `raw/warm/` (ignored), the `warm_*` counts on the CRM company, and the intro sheet |
| Execute | a sequencer for email; a person for LinkedIn and X; an ad account for audiences | messaging blocks and batch review sheets; a company-list audience export |
| Response | the sequencer's CRM sync, with reply categories set in the CRM | counts per category, through the pull |
| Context loop | an `outbound` or `company` session | a new contract version and a decision record, made by hand on evidence |

## Five rules

1. **No personal data in the repo, and none through the scorer.** People live in the CRM and
   nowhere else, and so do named companies once `accounts --push` sends them. `score` and `/score` refuse a row carrying a person field rather than cleaning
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
export.

**Pushing to the CRM, and the run log.** `accounts --push` sends every company past the signal
check to the CRM, upserted on its domain, so a second push updates rather than duplicates. Each
record carries `outbound_stage`, `icp_score`, `icp_segment`, `icp_contract_version`, the signal
that found it (`source_signal`, `signal_date`, `signal_detail`, `signal_url`), what fails or is
missing (`outbound_fails`), a one-liner from the homepage's meta description
(`outbound_summary`, cached in `raw/summaries.json`), and one `fit_<field>` per contract value
the score read. The engine sets the first four stages (`to_enrich`, `below_bar`, `qualifies`,
`disqualified`); a stage from `batched` on belongs to the sequencer's sync or a person, and a push
never moves it back. A company a signal rejected is never pushed: it stays a count. The CRM holds
a snapshot, so push again after a re-tune; the panel marks a score set under an older contract as
stale. `--dry-run` prints the first payload and writes nothing.

The same push rebuilds `runs.json`, tracked, from `raw/`: one line per signal, enrich and hiring
run, with counts, reject reasons cut to their closed prefix, per-field proposed and verified
counts, credits and seconds, and where those companies stand now. It names no company and passes
the same leak guard as `pipeline.json`. An enrich run over a list named `*-test` or `holdout*` is
marked `calibration`: the panel tables it and keeps it out of every rate and trend. Commit
`runs.json` so the host can read it; the panel reads it from `origin/main` and from the working
tree, whichever is newer.

**The panel.** `/campaigns/outbound` has three tabs. Signals: runs, pass rate, reject reasons, and a grid of
every company a signal found. Enrichment: field quality, runs, and every company scored now with
its `fit_` values. Pipeline: the funnel from qualified to deal, rates against contacted companies
only, and replies split by segment, signal and block. The grid reads the ignored
`raw/last-companies.json`, so names reach the host's panel and never git; that is why the console
sits behind basic auth. Targets for the rates are `outbound.*` keys in `kpi-targets.json`.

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
systemd units are in `control-panel/docs/deployment.md`.

## Newsletter subscribers: persona by rules, kept out of outbound

`lifecycle.py audience` enriches each new newsletter subscriber through a person-enrichment
vendor (`PERSON_ENRICH_PROVIDER`: Apollo's match endpoint, or a Clay webhook that writes the CRM
itself) and upserts the person into the CRM with `persona`, `seniority`, `newsletter_status` and
`contact_source = newsletter`. Rule 1 holds unchanged: the address, name and title live in the
vendor and the CRM, and the repo keeps counts by persona under `lifecycle/data/audience/`.

The persona is rules, like the scorer (rule 5). `gtm.py persona-contract` writes
`gtm-os/persona-rules.yaml` with one entry per buyer in `company.md`'s Buyers section and
compiles it to `persona-contract.json`; a title no pattern matches is `other`, and no title is
`unknown`, never a guess. The patterns are a decision of record, agreed with the user like the
ICP weights. `persona-contract --check` fails on a buyer with no rule.

**A subscriber is never an outbound contact.** They asked for the newsletter, not a sequence.
A person record with `contact_source = newsletter` is never added to an outbound batch or a
sequencer list, and the Clay table that builds batches filters it out. A subscriber who later
replies to outbound, or asks for a call, becomes a contact by their own act, recorded by a person.

## Warm paths: who can introduce us, kept apart from the score

A connector is someone who will introduce us: a founder, an employee, an investor, an advisor.
`gtm.py warm-paths` runs the accounts we hold against the people those connectors know, and
counts per account how many paths land on a buyer (a title that matches a persona in
`persona-contract.json`) and how many are hops (someone at the company who can pass us on).
Strength is a separate column. It never enters `icp_score`, because the score is a claim about
who buys (rule 5), and who we know says nothing about that. `accounts --sort warm` puts both
side by side.

Two backends feed one output:

- **csv (default, free).** Each connector exports their own LinkedIn connections and sends the
  file. A person places it at `raw/network/<group>/<connector>.csv`, `<group>` one of
  employees, investors, advisors, customers, portfolio or others. Companies match by name, then
  by domain stem; an ambiguous match is listed, never guessed. Strength is blank unless a person
  writes `raw/network/strength.csv` (connector, profile URL, 1 to 3).
- **swarm (when bought).** The Swarm maps connectors' networks from their mail, calendar and
  LinkedIn, and scores each path. Its relationships endpoint spends no credits; the engine
  calls only that, filters by company domain, caches each page under `raw/warm/swarm/` and
  reads the connector's group from `raw/network/groups.csv`. The free plan has no API.

Attio scores the team's own connection to each company from synced mail and calendar
(`strongest_connection_strength`). The pull already carries it, and the panel's pipeline grid
shows it beside the warm-path count. It covers only the people who connected their mailbox.

Rule 1 holds as for any list of people. Connection lists stay in `raw/`, are deleted when a
connector asks, and are never pushed to the CRM in bulk. The printed digest and `runs.json` hold
counts only. A target becomes a CRM person only once a connector agrees to ask them, with
`contact_source = warm_intro`. `intro_status` (asked, introduced, meeting, declined, no_reply)
and `intro_group` are set by a person in the CRM; the pull counts them into `pipeline.json` and
the panel's `outbound.intros_asked` and `outbound.intros_made` tiles.

`--finds` turns buyer paths at companies we do not hold into a signal handoff, the one way a
network finds accounts rather than ranking them. Ranked by buyer paths alone, a founder's network
puts their former employers and the incumbents of their old industry first, so the list is cut
before it is kept: connectors' own employers (`<connector>.positions.csv`), `exclude.txt`, an
optional size proxy (`--max-connections`), then the top N. `--resolve` finds each domain by web
search and keeps a guess only when the domain's label carries the company's name; a company name
is the only thing the query sends. `--sheet` and `--merge` build the intro
request in two files, so a session writes the account-specific ideas without reading any name:
the outbound skill's intros mode has the order.

**MCP is optional and not the integration.** The Swarm also publishes a remote MCP server. A
person may add it to their own client for a one-off lookup in a local session; the repo commits
no MCP configuration. Every lookup through it puts people into the model's context and the
transcript, which rule 1 and invariant 1 keep out, and team runs carry only their own `team`
server. The command works the same under every agent client because it is a shell command.

## What runs on a timer

Two jobs. Hourly, `pipeline-pull --raw-only` refreshes the ignored `raw/last-*.json` the panel's
grid reads (companies, deals, replies per company, and where the CRM's records live) and writes no
tracked file; the same timer runs `git fetch origin` so the panel sees the latest `runs.json` and
`pipeline.json` on their refs without the checkout moving. Daily, `pipeline-pull --publish`. It is deterministic, makes no model call, and qualifies
on the same grounds as `wiki-scan` and the transcript collector. It commits `pipeline.json` to a
`pipeline-data` branch with git plumbing against a private index, so HEAD, the working tree and
the operator's index never move, and the branch only ever changes that one file. A `campaigns` or
`outbound` session merges the branch when it reads the numbers. On a host running the timer, do
not also run the pull by hand on `main`: two writers of one file is a merge conflict waiting.

`pipeline-digest --slack` is not on the timer. The 2026-08-08 decision against scheduled report
generation stands; the digest runs from `campaigns` Review mode or by hand.

## Re-tuning the ICP

The loop that makes this worth building, and the one an eager session skips. `campaigns` Review reads
`pipeline.json` and flags a segment or signal whose conversion runs away from what the weights
predicted. A rate divides by `accounts_contacted`, never by `accounts_attributed`, which since
the push also counts companies nobody has written to. Re-tuning then happens in an `outbound` session (weights inside a committed segment) or
a `company` session (a segment added, dropped or redefined), and always produces three things: an
edited `icp-rules.yaml`, a new contract version from `icp-contract`, and a decision record whose
id the rules' `decision` key names. Compare conversion only within one contract version; a
version change restarts the count, the same way a spine change restarts the `web-measure` Answers trend.
