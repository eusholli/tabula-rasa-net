# Console user guide

The console is the status dashboard plus one conversation at `/chat`. This guide covers day-to-day
use. For running it on a server, see `deployment.md` in this folder.

## The pages

Since 2026-11-03 the console is built for a reader who never sees the system behind it. Home shows
what waits on you, the plan's figures and one tile per area of the team. Each area has a page with
its latest report, what it recommends next, its documents and what is coming up. Scorecard is the
agreed plan, its campaigns and the work behind it. Documents is the library: every document the
team sent, by version, as Word or PDF, and an upload box for an edited copy, which goes back to the
agent that owns it. Strategy is the conversation below.

The team runtime writes everything these pages show, already in plain words, so the pages work
only on a machine where the team runs. The operator's pages (sync, metric keys, outbound, pipeline)
are under Operations, linked only when the console starts with `CONSOLE_OPERATOR=1`, which also
shows what a conversation has cost.

## What the conversation is for

`/chat` is the strategy conversation. Ask what `strategy.md` says and why, argue with it, and offer
what you know that the documents do not. The console reads the strategy, the company specification
and the rest of the repository, searches the web, and argues the case back at you against the
evidence.

It is not a general assistant. It reaches one skill, `strategy`, and it cannot run the website
build, a competitor harvest or a geo audit. Those are operator jobs and they stay in a terminal
session.

## What it cannot do

Nothing said in the chat changes any file. Not `strategy.md`, not `company_specification.md`, not
the website, not a research document.

That is a guarantee rather than an instruction. The permission policy
(`control-panel/agent/permissions.ts`) refuses every write tool, every shell command that could
write, and every `git` call, before any of them run. The console has no way to edit the repository
even if it decided to try.

One file does get written: the transcript of your conversation. The server writes it, not the
model, so the record is complete whatever the conversation does.

## Why it asks who you are

Before the first message you give a name and a role. They go into the transcript's frontmatter, so
the next strategy session knows whose view it is weighing. A head of sales saying the category name
does not land in deals is a different input from a new joiner saying the same thing, and the
strategy session should be able to tell.

Your browser remembers both, so you are asked once.

## Links are the most useful thing you can offer

Every URL you mention is collected into a `## References offered` table at the end of the
transcript, with the sentence you said it in. At the next strategy session those URLs are offered to
the research wiki and, where they become cited evidence, appended to the company specification's
Source Ledger.

This is the difference between an opinion and a fact in this repository. A claim with a source
behind it can become evidence. A claim without one is recorded as an assumption and weighed as an
assumption, however senior the person making it. So paste the link: the customer email, the
competitor's own page, the trade-press piece, the analyst note.

## What happens to the conversation

1. Every turn is written to `research/<slug>/strategy/interviews/console/<date>-<time>-<id>.md` and
   committed on a git branch named for the conversation. Nothing else in the repository is touched,
   which is why several colleagues can talk to the console at the same time on different machines
   without anything colliding.
2. Once an hour, a collector gathers the finished conversations into one commit and pushes it to the
   `new-chat` branch. It skips conversations that are still open or were written in the last few
   minutes.
3. The operator merges that branch and runs `/strategy`. Phase 0 reads every pending transcript,
   summarizes who said what, and weighs each point against the evidence.
4. Phase 8 reports back what happened to each one: adopted, deferred with the evidence that would
   settle it, or declined with the reason.

So a point made here does not change anything by itself, and it does not disappear either.

## Approvals

Routine work resolves without asking you. Reading a document, searching the repository, running the
`verify` gate: none of that produces a card, because a question you cannot meaningfully judge is
just an interruption.

Two things can appear in the transcript instead:

- **Not allowed here.** The console tried something the policy refuses, and the refusal is shown
  rather than hidden, so you can see it hit a wall rather than watch it quietly change the subject.
  Writes, `git` and anything reaching outside the project all land here.
- **An approval card.** Rare by design. If one appears it is a real decision, so read the reason
  before answering. The composer stays disabled until you do, which is the `Waiting for you` status.

## Cost

The header shows a running dollar figure and the tokens behind it. Read it as the SDK's own estimate
for this conversation, not a billing statement: it is what the Agent SDK reports as the cumulative
cost of the session so far, including cached reads, which are far cheaper than fresh input.

If the figure looks wrong, it is worth knowing it once was. Until this rewrite the console added
each turn's running total to the last, which made the displayed number grow roughly as the square of
the turn count: three times reality by turn five, ten times by turn twenty. It now reads the latest
total rather than summing.

## Limits worth knowing

- Tool results are truncated to 4,000 characters before they cross the wire
  (`MAX_TOOL_RESULT_CHARS` in `agent/config.ts`), so a long document comes back as an excerpt. This
  is not a substitute for reading the documents.
- One message at a time per conversation. A second send while one is in flight gets a "busy"
  response rather than queuing silently. Separate conversations run in parallel.
- The model is pinned: `claude-opus-5-5` at `medium` effort, the team's quality tier, the same for everyone. There is no
  per-session model choice, because picking one would mean picking a spend level on someone else's
  behalf. An operator can override it with `CONSOLE_MODEL` and `CONSOLE_EFFORT` in the repo-root
  `.env`, which applies to the host, not to a request.
- This lane is Anthropic-only by design, a deliberate departure from the multi-vendor tiering the
  rest of the repo's skills use for GEO auditing and similar.

## Two processes, one reason

The console is deliberately split:

- `control-panel/`: the Next.js app. It renders the dashboard and the chat page, and holds no API
  key. It never talks to an AI provider directly.
- `control-panel/agent/`: a small standalone service. It is the only process that holds
  `ANTHROPIC_API_KEY` and the only one that runs the Claude Agent SDK against the repo. The Next.js
  app reaches it over one proxy route (`/api/agent/...`), which forwards to `http://127.0.0.1:8787`
  and streams the response back.

Keep those two facts together: the dashboard stays safe to expose because the process facing the
browser never holds a secret, and the process that does hold the secret never faces the browser
directly.

## Running it locally

Both processes need to be running for chat to work. The dashboard pages (overview, `/cmo`,
`/kpis/[key]`, `/artifacts/[id]`) work with only the Next.js app running; `/chat` does not.

```bash
# terminal 1: the console app
cd control-panel
npm run dev                # http://localhost:3100

# terminal 2: the agent service
cd control-panel/agent
npm run dev                # http://127.0.0.1:8787, loopback only
```

The agent reads `ANTHROPIC_API_KEY` from the repo-root `.env` on startup (via
`process.loadEnvFile`), so that file has to exist and hold a valid key before the agent will answer
anything. If it's missing, chat surfaces an error rather than the dashboard failing to load.

The collector is the third piece, and it is a scheduled job rather than a running process:

```bash
cd control-panel/agent
npm run collect -- --dry-run   # list what would be published
npm run collect                # collapse and push to origin/new-chat
```

It needs no API key. It makes no model calls at all.

## Troubleshooting

- **Status stuck on "Reconnecting"**: the agent process (port 8787) isn't running, or just
  restarted. Check its terminal or log output; the console app itself doesn't need a restart.
- **"This conversation was closed after it sat idle"**: a conversation nobody has had open or used
  for 30 minutes is closed, and its transcript is saved for the collector. The page goes back to the
  name form, and submitting it starts a fresh conversation. The operator can change the 30 minutes
  with `CONSOLE_SESSION_IDLE_MINUTES` in the agent's `.env`.
- **"busy" / 409 on send**: this conversation is already working on something, or another tab is
  pointed at the same session. Wait for it, or press Stop.
- **Chat errors immediately on load**: usually a missing or invalid `ANTHROPIC_API_KEY` in the
  repo-root `.env`. The agent loads it once at startup, so restart the agent after fixing the key.
- **"Not allowed here" on something that looks harmless**: read the reason, which names the command
  or path. Reads inside the project are allowed, so a refusal usually means the command would have
  written something or left the project folder. If it looks wrong rather than merely unfamiliar,
  that is a bug in `agent/permissions.ts`, not something to work around.
- **An approval card you didn't expect**: same advice, and worth reporting. Under this policy cards
  should be rare; a card that appears often means the case belongs in the policy.
- **Your points never came back**: the transcript reaches the operator only after the hourly
  collector runs and they merge `new-chat`. Ask them whether the strategy session has happened yet.
