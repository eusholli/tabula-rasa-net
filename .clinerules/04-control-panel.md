---
paths:
  - "control-panel/**"
---

# Control panel work (Next.js): read before editing `control-panel/`

Same Next.js warning as `website/`: the pinned Next 16 has breaking changes versus training data.
Read `control-panel/node_modules/next/dist/docs/` (or `website/node_modules/next/dist/docs/`, same
version) before writing Next code. Heed deprecation notices.

The control panel's Next.js app is **the status pages (Home, Performance, Campaigns), a document
library, the Team page and Admin, and it never holds a secret or calls an LLM itself**. The one process in this directory that holds
a key or calls a model is the team runtime, `control-panel/team/`, a sibling service. The two talk
through files only: the panel drops what a person sends in an inbox by rename, and reads what the
runtime writes. Do not give the Next.js app a key, a provider SDK or a loopback channel into the
runtime without an explicit user decision. The read-only Strategy console (`control-panel/agent/`)
was removed on 2026-11-06; its old transcripts stay under
`research/<slug>/strategy/interviews/console/` as history (the path keeps its pre-2026-11-22
name). See `docs/console-guide.md` and
`docs/deployment.md` for how the panel is used and deployed.

Architecture invariants (do not undo):

1. **Artifacts are the source of truth; the DB is a rebuildable projection.** `metrics` and
   `targets` derive from `research/<slug>/` and `research/<slug>/kpi-targets.json`. Deleting
   `data/control.db` and re-running migrate + seed + sync must reproduce the whole dashboard.
   `npm run dev` and `npm run start` run migrate and seed first (`db:setup`, the `predev` and
   `prestart` hooks), so both must stay idempotent; the sync runs on the first Performance read.
   Never write anything to the DB that cannot be recomputed from the repo.
2. **The sync is the only writer.** `server/skills/import.ts` (artifact → metrics) runs
   idempotently via a file-signature gate, from `POST /api/sync` and from each Performance page read.
   No other code path writes state.
3. **Shared definitions live in `research/<slug>/kpi-targets.json`.** The panel (seed,
   `flagFor`, the watch band) and the `performance` skill read the same file, so displayed flags
   and reported flags are identical by construction. Never hardcode targets or bands in app code
   (the fallbacks in `server/state/targetsFile.ts` and the seed exist only to keep a fresh
   template bootable). `campaigns` may write an `objective` key on a target, naming the operating-plan
   objective it measures; the panel ignores the key until it groups by it. The campaign plan,
   `research/<slug>/campaigns/plan.md`, is displayed here, never edited: it changes only in a `campaigns`
   Plan-mode session.
4. **No LLM calls, no secrets, in the Next.js app.** It needs no API keys and must not add a
   dependency on the repo-root `.env` or on any provider SDK. The team runtime is the one process
   that does both. The panel's writes outside the sync are two inboxes, `data/team/inbox/` for a
   document and `data/team/web/inbox/` for a Team page message (the Admin page's agent harness switch and its daily budgets, a `budget`
   message the runtime applies only for an approver, `team.ts` `budgetFromPanel`, and so is an
   approver's inline decision, a `decide` message the runtime applies only for an approver and
   only for a card waiting in that conversation, `slack.ts` `decideFromPanel`), each written by rename and read
   only by the runtime. The panel's own setting, `PANEL_USER_EMAIL`, lives in
   `control-panel/.env.local`, and on a server the console reads its proof secret from the file `PANEL_PROOF_FILE` names
   (`/etc/mkt-agents/<slug>.proof`), never from the environment.
5. **The panel's conversations are the team's, and a person is an email.** The Team page works
   like Slack `#hq`: the same router, agents, thread sessions, hand-offs, question buttons and
   document offers, through `team/web.ts` (the runtime's web surface) and `team/surfaces.ts`, which
   sends each reply to the surface that owns the thread. Web conversations stay on the web and
   Slack conversations stay in Slack; scheduled posts stay in Slack. Every web conversation is
   visible to everyone with panel access. From the web only `status` works; `restart`
   and `run` stay in Slack. Who is speaking comes only from `server/identity.ts`:
   on a server, Caddy's basic-auth login (an email) arrives as `X-Panel-User` beside
   `X-Panel-Proof`, a secret team runs cannot read (`deploy/write-site.sh`), and the panel trusts the
   login only beside that proof, because a team run can reach loopback ports. With
   `CONSOLE_HOST` set and no proven login, the panel refuses every write. On the Mac,
   `PANEL_USER_EMAIL` names the one person who runs it, and it must equal their Slack email for
   the save gate to know them. Never take an identity from the request body or a query string.
   Archive and Reopen are inbox messages like any other: the runtime refuses an archive while the
   team works or a decision waits, and held changes are saved or dropped through the person's own
   "save it" or "drop", never by the panel. Delete is one too: the runtime deletes a conversation,
   archived or in use, that the team is not working in, for its starter or an approver. It withdraws
   any card still waiting there, and keeps the audit log and the commit trailers. The list's bulk
   bar (`POST /api/team/threads`) is that many ordinary inbox messages, each checked as one press.
   The panel lists conversations from the runtime's `web/index.json` and never writes it.
   The result notifier on every page (`components/team/ResultNotifier.tsx`) reads only
   `/api/team/threads` and `/api/team/me`, notifies from the open page with the browser's
   Notification API when a conversation's `answeredAt` moves (the runtime stamps it as a run ends,
   so a slow poll in a hidden tab still catches it), and writes nothing: no service worker, no push key.
   The panel is installable (`app/app.webmanifest/route.ts`, linked with `use-credentials` because
   Caddy's login covers every path), and in the installed window the notifier sets the Dock badge to
   the viewer's unread answers, tracked per browser in localStorage. Its on/off switch is
   the header's `components/team/NotifyToggle.tsx`, on every page.
6. **Never `git checkout` in the panel's or the runtime's cwd.** It is one working tree shared by
   the dashboard sync, the operator's own session and every team run's landing. The runtime builds
   commits with plumbing against a private `GIT_INDEX_FILE` (`hash-object` → `read-tree` →
   `update-index` → `write-tree` → `commit-tree` → `update-ref`), so `HEAD`, the working tree and
   the operator's index never move. Anything added later does the same. On a server two things do
   move the tree, both under the checkout's lock (`.git/mkt-tree.lock`) and both staying on
   `main`: `deploy/sync-company.sh`'s `reset --hard` to GitHub's `main`, and the team's
   `git merge --ff-only` after a publish. Neither ever checks out.
7. **Team runs use `permissionMode: "default"`, never `bypassPermissions`.** `team/runner.ts`,
   `team/routing.ts` and `team/reader-context.ts` all run in the shipped mode, with the
   `team/policy.ts` hook answering `allow` or `deny`, never `ask`. `bypassPermissions` disables
   the hook layer as well and is never used here. The second harness, Strands
   (`team/harness/strands.ts`, OpenRouter key only), has no permission
   mode: its `BeforeToolCallEvent` hook calls the same `decide()` and cancels on `deny`, and its
   tools carry Claude Code's names so the policy reads them the same. An approver switches it on the
   Admin page; the runtime writes `data/team/harness.json`, which wins over `.env`'s `TEAM_HARNESS`
   (`team/harness-setting.ts`). Switched on, it takes only the skills in `STRANDS_SKILLS`
   (`team/tiers.ts`), and only while the OpenRouter key is set and OpenRouter is the paid route;
   every other run stays on Claude Code. A Strands run always uses the `api` credential, and a
   conversation stays on the harness it started on.
8. **The team runtime writes only through worktrees, cards and plumbing.** It runs the agent team
   (`.cline/shared/references/agent-team.md`): scheduled runs, the Slack gateway, the web surface
   and approval cards. Each run works in its own git worktree, and its commits land with plumbing
   on the bot-only `team-approved` branch (Class C only after Approve), never on `main`, which the
   operator merges. Paid runs bill OpenRouter first and `ANTHROPIC_API_KEY` only as the backup,
   once the OpenRouter key's credit is spent or OpenRouter refuses for credit (`team/credit.ts`).
   Each key's limit at its provider holds the company's spending over time. The runtime holds two
   limits: the per-task cap, `caps.api_per_run_usd`, measured on each turn's own cost and never a
   resumed session's total, and each person's daily budget (below).
   The one exception is `publish: main` (a server sets `TEAM_PUBLISH=main`): the
   runtime then merges `team-approved` into GitHub's `main` with plumbing and pushes it, never with
   force, and a clash goes to a `team-conflict/<run-id>` branch for the operator (`team/git.ts`,
   `publish`). Its shell commands run in the OS sandbox (`team/sandbox.ts`), the SDK's under Claude
   Code and `@anthropic-ai/sandbox-runtime` with the same rules under Strands: writes
   confined to the worktree, credential files and `/etc/mkt-agents/` (the console's proof) unreadable, and the hosts that
   spend or send denied. Class C work goes through the `request_external` tool, which runs a
   command outside the sandbox only after an Approve. A person's daily budget is checked before each turn, and over it a budget card asks the approvers
   for more (`team/budget.ts`, agent-team.md "Budgets"). **Approvals happen in Slack
   `#approvals`**, and also on the panel: a card raised from a web conversation can be decided
   inside it by an approver, and a budget request by a grant on Admin. The first decision, on either
   surface, wins and marks the card with who decided and where; all are checked against `roster.approvers`: emails or member ids, one test in `team/approvers.ts`. A card raised from the web stands
   alone: it says it came from the panel, names the requester's email and quotes the request, and
   the web thread shows a pending notice with no link, then the decision, and an approver's view of
   it shows the card's own choices (Approve, Reject, Reject with reason). A reply typed in the
   conversation while its diff card waits revises the change in the same run (`reviseFromThread`),
   an approver's whole-message "save it" there approves it (`approveFromThread`). A card under
   revision has no buttons and refuses every decision until its new version is up, shown below the
   agent's answer (`reviseCard`), and a reply that
   meets a running turn is queued for the next one, never refused. **Only an approver may
   land work by agreement** (`save it`, `b:`), judged by the author of the message that started the
   turn; a web author counts when their email equals an approver email, or an id entry's
   resolved Slack email (`team/people.ts`, the `users:read.email` scope). An email entry Slack
   cannot resolve approves nothing in Slack: a list that is not empty never means everyone. Anyone else saves freely what is not on the
   exception list (`team/exceptions.ts`; `Approved-by: none (within budget)`), and gets a save card only for
   the protected part: the routine part lands first, and the card pins the
   content of its own files, saves only those on Approve and refuses if they changed first, and quotes the requests that made
   the change rather than the "save it". A reason given with Reject reaches the thread and the
   agent as an outcome, never an instruction. Every request and decision appends
   a line to `data/team/audit.jsonl` (`team/audit.ts`), and every landing commit carries
   `Requested-by:` and `Approved-by:` trailers; a Class B landing writes `Approved-by: none
   (class B)`. A run a person asked for answers in that person's thread whatever the outcome, and
   its `publish_document` tool offers a document there with a button per format (Word, PDF, both),
   sending only what the person taps; it reads the library at the tap (`resolveOffer` in
   `team/slack.ts`) and never sends a rejected version. A version goes to a conversation once, an
   unchanged text keeps its number, and a save sends only the documents already offered in that
   conversation (plus those the report lists), never every markdown file it lands. Every word that reaches the user passes the
   reader gate (`team/reader.ts`), and the runtime's own sentences live in `team/copy.ts`; the two
   layers are `.cline/shared/references/agent-team.md`, "Two layers". Its hook (`team/policy.ts`)
   decides only what the SDK hands over structured (ownership of Write and Edit paths, reads,
   unknown tools); it does not parse shell. Verify with `npm run typecheck && npm test` in `team/`,
   and `npm run probe` after a change to the policy, the sandbox or the SDK, plus `npm run parity`
   after an SDK change when `OPENROUTER_API_KEY` serves the paid route. Setup is
   `docs/team-guide.md`.
9. **The document library is the team runtime's, and the panel only reads it and drops in the
   inbox.** `team/documents.ts` is the one writer of `data/documents/` (the registry and every
   exported version); `server/state/documents.ts` lists it, and `GET /api/documents/<id>/<v>/<kind>`
   serves a file only by what the registry names, its real path confined to the library, never
   by a path in the request. `POST /api/documents/upload` writes only `data/team/inbox/` (the file,
   then a JSON sidecar carrying the uploader's email and a new web thread id, each by rename),
   never the DB, the registry or the repo, and calls no model. The runtime reads the inbox
   (`team/returns.ts`) and opens that web thread with the document's owner, and the browser lands
   on it. `GET /api/team/held/<token>` serves a file the team shared in a web thread, confined to
   the runtime's outbox by real path. The user never sees a source path, an agent id or a rejected
   version. The library also holds standing documents, ones the user agreed outside a run (the
   campaign plan today): `STANDING` in `team/documents.ts`, republished by the runtime hourly when
   the source changes, each version already agreed. A version is a draft only while the work that
   made it is undecided: its run is live, or a thread it was made or offered in holds unsaved
   changes. When that work ends (`team/drafts.ts`: at the run's end, a drop, a Delete, and hourly
   as a backstop) the version becomes agreed if its source as saved on the approved branch still
   matches, and rejected, so hidden, otherwise. A trial exports to its own eval directory, never to
   this library. The panel shows the result through each conversation's `drafts` and computes
   nothing from the registry for it.
10. **The user's pages speak the user's language; the operator's pages are apart.** From 2026-11-02
   the CEO reads this panel with no access to the system behind it. Home, Performance, Campaigns,
   Documents and Team (with each area's page under it) are theirs, and they read only what the runtime already put through the
   reader gate: the status store `data/team/status/` (`team.json`, `<agent>.json`, `waiting.json`,
   written by `team/status.ts`, read by `server/state/team.ts`; and `spend.json`, numbers and times
   only, written by `team/credit.ts` and read by `server/state/spend.ts` for the header's spending
   badge, whose words are its own fixed copy; and `budget.json`, written by `team/budget.ts`, of
   which the header's budget chip reads only the viewer's own row through `/api/team/budget/me`; it may name who pays, Subscription, OpenRouter or
   Anthropic, from its own fixed list keyed by the file's `paying` enum, never from a string the
   runtime wrote), the web threads
   `data/team/web/threads/` (read by `server/state/web.ts`, which names an agent by its area and
   drops card ids from the entries; only an approver's view adds the waiting cards' ids and choices,
   `panelCards`, so their buttons can name the card), the library, the numbers site-ops and social-ops pull (`server/state/scorecard.ts`, `server/state/social.ts`; a campaign is named only by its plan name, never its id), the campaign bundles `research/<slug>/campaigns/<id>/campaign.md` and
   `company.md`'s What we are testing now, which `campaigns` and `company` write in the reader's words, and the
   reports `performance` writes for a reader, `reports/<date>-week.md` and the daily
   `reports/<date>-brief.md` Home opens with, shown with their evidence tags removed. The panel cannot gate text
   itself (invariant 4), so nothing on those pages is computed from a code name, a path or a
   briefing heading, and an empty state says what to ask the team, never what to run. Admin,
   `app/ops/` (spend, budgets, the agent harness switch, Sync now), and the outbound view under
   `app/campaigns/outbound/` speak the backend's language, so the plain-words rule does not bind
   them; Admin is always linked, last in the navigation. No page is deleted without the user's word; when one is, its route redirects to its successor, as `/scorecard` does to `/performance` since 2026-11-22. After a change to these pages,
   render them and scan the text and the `/api/team/threads*` JSON for leaks (paths, `[S#]`, plan
   codes, agent ids, Slack links).

Runtime state (`data/`) is gitignored. Verify changes with `npm run build && npm run lint`,
then a live smoke: dev server, `GET /` (Home), `POST /api/sync`, and a Playwright pass
over Home and `/team`. The Playwright pass needs the verified browser lane (README.md,
"Verify the agent browser (every client)"): built in under Cline, the Playwright MCP server
under Claude Code/Cursor/other clients. The build, lint and `curl` checks need no browser; if
no browser lane is available on the machine, record the skipped visual pass in the change
summary rather than treating the smoke as complete.
