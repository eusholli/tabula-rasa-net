---
paths:
  - "control-panel/**"
---

# Control panel work (Next.js): read before editing `control-panel/`

Same Next.js warning as `website/`: the pinned Next 16 has breaking changes versus training data.
Read `control-panel/node_modules/next/dist/docs/` (or `website/node_modules/next/dist/docs/`, same
version) before writing Next code. Heed deprecation notices.

The control panel's Next.js app is a **read-only status dashboard that never holds a secret or
calls an LLM itself**. The console adds one deliberate, isolated exception: `control-panel/agent/`
is a separate process running the Claude Agent SDK, reachable from the browser only through the
Next.js app's proxy route (`app/api/agent/[...path]/route.ts`) to `http://127.0.0.1:8787`. It is
the only thing in this app that holds `ANTHROPIC_API_KEY`, is never reachable from outside the
host, and the Next.js app itself never imports it or any provider SDK. Do not reintroduce a run
queue or bypass this split (e.g. giving the Next.js app its own API key, or exposing the agent's
port) without an explicit user decision. A third piece, `agent/collect-chats.ts`, runs hourly on
the host rather than as a service: it collapses the conversation transcripts onto a `new-chat`
branch for the operator to merge. It holds no API key and makes no model calls. See
`docs/console-guide.md` and `docs/deployment.md` for how it's used and deployed.

Architecture invariants (do not undo):

1. **Artifacts are the source of truth; the DB is a rebuildable projection.** `metrics` and
   `targets` derive from `research/<slug>/` and `research/<slug>/kpi-targets.json`. Deleting
   `data/control.db` and re-running migrate + seed + sync must reproduce the whole dashboard.
   `npm run dev` and `npm run start` run migrate and seed first (`db:setup`, the `predev` and
   `prestart` hooks), so both must stay idempotent; the sync runs on the first dashboard poll.
   Never write anything to the DB that cannot be recomputed from the repo.
2. **The sync is the only writer.** `server/skills/import.ts` (artifact → metrics) runs
   idempotently via a file-signature gate, from `POST /api/sync` and from the dashboard GET.
   No other code path writes state.
3. **Shared definitions live in `research/<slug>/kpi-targets.json`.** The dashboard (seed,
   `flagFor`, freshness bands) and the cmo skill read the same file, so displayed flags and
   advised flags are identical by construction. Never hardcode targets or bands in app code
   (the fallbacks in `server/state/targetsFile.ts` and the seed exist only to keep a fresh
   template bootable). `cmo` may write an `objective` key on a target, naming the operating-plan
   objective it measures; the panel ignores the key until it groups by it. The operating plan
   under `research/<slug>/cmo/` is displayed here, never edited: it changes only in a `cmo`
   Plan-mode session.
4. **No LLM calls, no secrets, in the Next.js app.** It needs no API keys and must not add a
   dependency on the repo-root `.env` or on any provider SDK. This holds precisely because the
   sibling `agent/` process is the one place that does both, isolated behind loopback and the
   proxy route. The invariant is about the console app, not a claim that no process in this
   directory ever touches an LLM.
5. **The chat reads the repo and writes exactly one file.** That file is the transcript of the
   conversation, under `research/<slug>/strategy/interviews/console/`, and the server writes it
   (`agent/transcript.ts`), never the model. `agent/permissions.ts` denies `Write`, `Edit`,
   `NotebookEdit`, every `git` call and every mutating shell command in a `PreToolUse` hook, which
   resolves before any permission mode can soften it. Several colleagues talk to the console at
   once from different machines; a model editing `strategy.md` or `company_specification.md` from
   one of those sessions would be both a correctness risk and a guaranteed merge conflict. The
   conversation's points reach the documents through `strategy` Phase 0, argued and adopted or
   declined there, never by direct edit.
6. **Never `git checkout` in the agent's cwd.** It is one working tree shared by the dashboard
   sync, the operator's own session and every live conversation. `agent/git.ts` and
   `agent/collect-chats.ts` build commits with plumbing against a private `GIT_INDEX_FILE`
   (`hash-object` → `read-tree` → `update-index` → `write-tree` → `commit-tree` → `update-ref`),
   so `HEAD`, the working tree and the operator's index never move. Anything added later does the
   same. On a server two things do move the tree, both under the checkout's lock
   (`.git/mkt-tree.lock`) and both staying on `main`: `deploy/sync-company.sh`'s `reset --hard` to
   GitHub's `main`, and the team's `git merge --ff-only` after a publish. Neither ever checks out.
7. **`permissionMode: "auto"`, never `bypassPermissions`.** The console runs the model classifier
   rather than the shipped `"default"`, deliberately: invariant 5 makes the destructive surface
   empty, so the remaining decisions are ones a client cannot meaningfully judge, and a prompt
   they cannot judge is an interruption rather than a control. `canUseTool` stays wired as the
   escalation surface for whatever the classifier declines to settle; a card appearing often is a
   signal to move the case into the hook, not to widen the mode. `bypassPermissions` disables the
   hook layer as well and is never used here.

8. **The team runtime is a sibling, not a loosened console.** `control-panel/team/` runs the agent
   team (`.cline/shared/references/agent-team.md`): scheduled runs, a Slack gateway and approval
   cards. It writes, so each run works in its own git worktree, and its commits land with plumbing
   on the bot-only `team-approved` branch (Class C only after Approve), never on `main`, which the
   operator merges. The one exception is `publish: main` (a server sets `TEAM_PUBLISH=main`): the
   runtime then merges `team-approved` into GitHub's `main` with plumbing and pushes it, never with
   force, and a clash goes to a `team-conflict/<run-id>` branch for the operator (`team/git.ts`,
   `publish`). Its shell commands run in the SDK's OS sandbox (`team/sandbox.ts`): writes
   confined to the worktree, credential files unreadable, and the hosts that spend or send denied.
   Class C work goes through the `request_external` tool, which runs a command outside the sandbox
   only after a Slack Approve. A run a person asked for answers in that person's thread whatever
   the outcome, and its `publish_document` tool offers a document there on a card, because the
   person sees nothing of the run but what is posted. The card carries a button per format (Word,
   PDF, both) and uploads only what the person taps, so a phone on cellular downloads nothing
   unasked; it reads the library at the tap (`resolveOffer` in `team/slack.ts`) and never sends a
   rejected version. Every word that reaches the user passes the
   reader gate (`team/reader.ts`), and the runtime's own sentences live in `team/copy.ts`; the two
   layers are `.cline/shared/references/agent-team.md`, "Two layers". Its hook (`team/policy.ts`) decides only what the SDK hands over
   structured (ownership of Write and Edit paths, reads, unknown tools) and answers `allow` or
   `deny`, never `ask`; it does not parse shell. Verify with `npm run typecheck && npm test` in
   `team/`, and `npm run probe` after a change to the policy, the sandbox or the SDK. Setup is `docs/team-guide.md`. Nothing it needs is a
   reason to relax invariants 5 or 7 for the console.
9. **The document library is the team runtime's, and the panel only reads it and drops in the
   inbox.** `team/documents.ts` is the one writer of `data/documents/` (the registry and every
   exported version); `server/state/documents.ts` lists it, and `GET /api/documents/<id>/<v>/<kind>`
   serves a file only by what the registry names, its real path confined to the library, never
   by a path in the request. `POST /api/documents/upload` is the panel's one write outside the
   sync, and a deliberate exception to invariant 2: it writes only `data/team/inbox/` (the file,
   then a JSON sidecar, each by rename), never the DB, the registry or the repo, and calls no
   model. The runtime reads the inbox (`team/returns.ts`) and opens a Slack thread with the
   document's owner. The user never sees a source path, an agent id or a rejected version. The
   library also holds standing documents, ones the user agreed outside a run (the operating plan
   today): `STANDING` in `team/documents.ts`, republished by the runtime hourly when the source
   changes, each version already agreed.
10. **The user's pages speak the user's language; the operator's pages are apart.** From 2026-11-02
   the CEO reads this panel with no access to the system behind it. Home, Areas, Scorecard,
   Documents and the chat are theirs, and they read only what the runtime already put through the
   reader gate: the status store `data/team/status/` (`team.json`, `<agent>.json`, `waiting.json`,
   written by `team/status.ts`, read by `server/state/team.ts`), the library, and
   `research/<slug>/cmo/scorecard.json`, which `cmo` writes in the reader's words
   (`.cline/skills/cmo/references/scorecard.md`). The panel cannot gate text itself (invariant 4),
   so nothing on those pages is computed from a code name, a path or a briefing heading, and an
   empty state says what to ask in Slack, never what to run. The operator's view, `app/ops/` and
   the pages it links (sync, metric keys, outbound, pipeline), is linked from the navigation only
   on a console started with `CONSOLE_OPERATOR` set, which also shows the chat's cost; its pages
   still answer at their URLs. No existing page is deleted to make room. After a change to these
   pages, render them and scan the text for leaks (paths, `[S#]`, plan codes, agent ids).

Runtime state (`data/`) is gitignored. Verify changes with `npm run build && npm run lint`,
then a live smoke: dev server, `GET /api/dashboard`, `POST /api/sync`, and a Playwright pass
over the overview page. The Playwright pass needs the verified browser lane (README.md,
"Verify the agent browser (every client)"): built in under Cline, the Playwright MCP server
under Claude Code/Cursor/other clients. The build, lint and `curl` checks need no browser; if
no browser lane is available on the machine, record the skipped visual pass in the change
summary rather than treating the smoke as complete.
