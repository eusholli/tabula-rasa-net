# Deploying the console to Hetzner

Covers one VPS running the console for one or more companies. Each company gets its own repo
checkout and its own pair of processes; nothing is shared between companies except the box
itself. See `console-guide.md` in this folder for how the console works once it's running.

## Why not Docker

Each company's instance already differs from any other only by environment variables
(`COMPANY_SLUG`, `MKT_AGENTS_ROOT`, the console port, the agent port) and a separate checkout
path with its own `.env` and SQLite file. That's exactly what systemd template units and
per-company reverse-proxy blocks are for. Containerizing would add a Dockerfile to write and
maintain, an image build step, and a volume mount to keep each company's SQLite database across
container recreation, without buying isolation this setup needs: these are trusted, self-managed
instances on one operator's box, not untrusted multi-tenant workloads. Revisit this decision only
if hard resource or crash isolation between companies becomes a real requirement.

## Server prep

- A Hetzner Cloud VPS, CX-class is enough to start. Ubuntu LTS.
- Node.js 20+.
- A non-root deploy user (these instructions assume `deploy`).
- `ufw`, allowing only 22 (SSH), 80, and 443. No console or agent port is ever opened on the
  firewall: see "What not to expose" below.
- Caddy installed (`apt install caddy` on recent Ubuntu, or the official Caddy apt repo) for
  automatic Let's Encrypt certificates.

## Layout for multiple companies

One checkout per company under `/srv/<company-slug>/`, following the clone-per-company model in
`AGENTS.md`:

```bash
cd /srv
git clone <this-repo-url> acme && cd acme
git remote rename origin upstream
git remote add origin <acme-specific-remote>
cp .gitignore.company .gitignore
# fill in company_specification.md, add .env with ANTHROPIC_API_KEY
```

Repeat per company (`/srv/acme`, `/srv/globex`, ...). Give each one a port pair up front so they
never collide on the same box. The agent port only has to be unique on the host, since it's never
exposed externally:

| Company | Console port | Agent port |
|---|---|---|
| acme | 3101 | 8788 |
| globex | 3102 | 8789 |

Each checkout's `.env` (repo root, already gitignored) holds `ANTHROPIC_API_KEY` and must not be
world-readable: `chmod 600 /srv/<slug>/.env`.

## Install and build, per checkout

`control-panel/agent/` is **not** an npm workspace of the parent app: it has its own
`node_modules` and its own `package-lock.json`. Two installs are needed:

```bash
cd /srv/<slug>/control-panel
npm install                       # also provides node_modules/.bin/tsx, which
                                   # agent/package.json's scripts resolve via ../node_modules/.bin/tsx
cd agent
npm install                       # gets @anthropic-ai/claude-agent-sdk
cd ..
npx drizzle-kit generate          # only if the schema changed
npm run build
```

There is no separate database step. `npm run start`, which the console unit runs, first runs
`db:setup` (migrate, then seed targets from `research/<slug>/kpi-targets.json`), so every restart
applies a pulled schema change and picks up edited targets. Both steps are idempotent. The first
dashboard poll runs the artifact sync.

## systemd: one template pair, instantiated per company

Create two template unit files once; each company then just gets instantiated against them by
slug, no new unit files per company.

`/etc/systemd/system/mkt-agent@.service`:

```ini
[Unit]
Description=mkt-agents console agent (%i)
After=network.target

[Service]
Type=simple
User=deploy
WorkingDirectory=/srv/%i/control-panel/agent
EnvironmentFile=/srv/%i/.env
Environment=AGENT_PORT=__AGENT_PORT__
ExecStart=/usr/bin/npm run start
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/mkt-console@.service`:

```ini
[Unit]
Description=mkt-agents console app (%i)
After=network.target mkt-agent@%i.service
Requires=mkt-agent@%i.service

[Service]
Type=simple
User=deploy
WorkingDirectory=/srv/%i/control-panel
Environment=AGENT_ORIGIN=http://127.0.0.1:__AGENT_PORT__
ExecStart=/usr/bin/npm run start -- -p __CONSOLE_PORT__
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

systemd template units don't support per-instance parameters beyond `%i` (the slug) out of the
box, so the two ports (`__AGENT_PORT__`, `__CONSOLE_PORT__`) go into a small per-company override
instead of the template body:

```bash
sudo systemctl edit mkt-agent@acme
```

```ini
[Service]
Environment=AGENT_PORT=8788
```

```bash
sudo systemctl edit mkt-console@acme
```

```ini
[Service]
Environment=AGENT_ORIGIN=http://127.0.0.1:8788
ExecStart=
ExecStart=/usr/bin/npm run start -- -p 3101
```

(The empty `ExecStart=` clears the template's default before setting the port-specific one, which
is systemd's normal pattern for overriding `ExecStart` in a drop-in.)

The console unit gets no `ANTHROPIC_API_KEY`. That stays on the agent unit only, per
`.clinerules/04-control-panel.md` invariant 4. If `/api/sync` needs to be safe to call on a
non-localhost bind, set `CONTROL_PANEL_TOKEN` in the console unit's environment instead.

Bring a company's pair up:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now mkt-agent@acme mkt-console@acme
```

## systemd: the hourly transcript collector

Each conversation on `/chat` writes a transcript and commits it on a git branch named for that
conversation (`refs/heads/chat/<session-id>`). A third unit collapses the finished ones into a
single commit and pushes it to the `new-chat` branch on the company's remote, where the operator
merges it before running `/strategy`.

It is a timer, not a service: it runs, does its work and exits.

`/etc/systemd/system/mkt-chat-collect@.service`:

```ini
[Unit]
Description=mkt-agents console transcript collector (%i)
After=network.target

[Service]
Type=oneshot
User=deploy
WorkingDirectory=/srv/%i/control-panel/agent
EnvironmentFile=/srv/%i/.env
Environment=AGENT_PORT=__AGENT_PORT__
ExecStart=/usr/bin/npm run collect
```

`/etc/systemd/system/mkt-chat-collect@.timer`:

```ini
[Unit]
Description=Collect mkt-agents console transcripts hourly (%i)

[Timer]
OnCalendar=hourly
RandomizedDelaySec=300
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now mkt-chat-collect@acme.timer
```

`AGENT_PORT` matters here even though the collector serves nothing: it asks the running agent which
conversations are still open, on that port, so it does not publish someone mid-sentence. Set it in a
drop-in the same way as the other two units.

The collector makes no model calls, so it needs no `ANTHROPIC_API_KEY`. It reads the `.env` only
because that is where per-company environment lives; if you would rather it never see the key at
all, drop `EnvironmentFile` and set `COMPANY_SLUG` and `AGENT_PORT` directly in the drop-in.

A second scheduled job in a repo whose rule is that skills are invoked by a person is deliberate,
and it qualifies on the same grounds `wiki-scan` does: deterministic, zero API calls, zero model
calls, no judgment. See `AGENTS.md`.

## Git credentials for the collector

The collector is the only thing on the box that pushes. Give it a deploy key scoped to that one
company's repository, with write access, and nothing else:

```bash
sudo -u deploy ssh-keygen -t ed25519 -f /home/deploy/.ssh/acme_deploy -C "mkt-collect acme"
sudo -u deploy chmod 600 /home/deploy/.ssh/acme_deploy
```

Add the public half as a deploy key with write access on the company's repository (GitHub: Settings
→ Deploy keys → Add, "Allow write access"). Then point that checkout at it:

```bash
cd /srv/acme
git config core.sshCommand "ssh -i /home/deploy/.ssh/acme_deploy -o IdentitiesOnly=yes"
```

Per checkout, not globally: one company's key must never be able to push to another's repository.

The key must not be readable by the agent's tool surface. `~/.ssh` is already a hard deny in
`control-panel/agent/permissions.ts`, refused before any approval can reach it, and the console has
no shell command that can read a file outside the project anyway. Keep the key in `~/.ssh` rather
than anywhere under `/srv/<slug>/`, so both of those protections apply.

## Collecting and merging: the `new-chat` ritual

```bash
cd /srv/acme                       # or your own machine's checkout
git fetch origin
git merge origin/new-chat          # cannot conflict, see below
# run /strategy: Phase 0 reads every pending transcript
git push origin main
git push origin --delete new-chat  # the next hourly run recreates it from main
```

The merge cannot conflict because `new-chat` only ever adds files, each named for the conversation
UUID that produced it, under `research/<slug>/strategy/interviews/console/`. No other branch writes
those paths, and no two conversations write the same one.

Once a transcript is on the remote, the collector removes the console's own working-tree copy. Git
refuses to merge a branch that adds a file already sitting untracked in the tree, even a
byte-identical one, so without that step the merge would abort on the very box that wrote the
transcripts. A file that changed since it was read is kept and collected again next hour.

Deleting the branch after merging is what keeps it small: the next run finds no `origin/new-chat`,
parents its commit on the new `origin/main` instead, and recreates the branch with only what has
happened since. Nothing tracks state between runs, so a deleted branch, a missed hour or a
hand-triggered run all converge on the same result.

## systemd: the scoring endpoint and the daily pipeline pull

Both are optional and belong to the `outbound` skill; `.cline/shared/references/gtm-os.md` is the
doctrine. Neither touches the console. The scorer is a long-running `uv run` process, so the
deploy user needs `uv` on its path.

`/etc/systemd/system/mkt-score@.service`:

```ini
[Unit]
Description=mkt-agents ICP scoring endpoint (%i)
After=network.target

[Service]
Type=simple
User=deploy
WorkingDirectory=/srv/%i
EnvironmentFile=/srv/%i/.env
Environment=SCORE_PORT=__SCORE_PORT__
ExecStart=/usr/local/bin/uv run .cline/shared/scripts/gtm.py score-serve
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

Give each company its own `SCORE_PORT` in a drop-in, the way `AGENT_PORT` is set. The process
reads `research/<slug>/gtm-os/icp-contract.json` and reloads it when the file changes, so a
deploy that brings a new contract needs no restart. It logs counts, never a payload.

`/etc/systemd/system/mkt-pipeline-pull@.service` and its timer:

```ini
[Unit]
Description=mkt-agents CRM pipeline pull (%i)
After=network-online.target

[Service]
Type=oneshot
User=deploy
WorkingDirectory=/srv/%i
EnvironmentFile=/srv/%i/.env
ExecStart=/usr/local/bin/uv run .cline/shared/scripts/gtm.py pipeline-pull --publish
```

```ini
[Unit]
Description=Pull CRM pipeline counts daily (%i)

[Timer]
OnCalendar=*-*-* 06:30
RandomizedDelaySec=600
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now mkt-score@acme.service mkt-pipeline-pull@acme.timer
```

The pull writes raw CRM responses to the ignored `research/<slug>/gtm-os/raw/` on the host and
commits only `pipeline.json` to the `pipeline-data` branch, with git plumbing against a private
index: the checkout never moves, the same guarantee the transcript collector gives. It uses the
collector's git credentials. Merge it the way `new-chat` is merged: `git fetch origin`,
`git merge origin/pipeline-data`, push main, `git push origin --delete pipeline-data`. Each run
parents on the branch if it exists and on `origin/main` if not, so deleting it after the merge
keeps the history short. The merge cannot conflict unless someone also ran the pull by hand on
main. It is the third scheduled job, on the same grounds as the other two: deterministic, no
model call, no judgment.

### The hourly raw refresh, for `/outbound`

The console's `/outbound` page names companies, and reads them from the ignored
`raw/last-companies.json`, which only a pull writes. A daily pull leaves the grid a day stale, so a
fourth job refreshes it hourly. It writes no tracked file and commits nothing. The same unit runs
`git fetch origin`, so the panel can read `runs.json` from `origin/main` and `pipeline.json` from
`origin/pipeline-data` with `git show`, without the checkout moving or waiting for a manual pull.

`/etc/systemd/system/mkt-outbound-refresh@.service` and its timer:

```ini
[Unit]
Description=mkt-agents outbound raw refresh (%i)
After=network-online.target

[Service]
Type=oneshot
User=deploy
WorkingDirectory=/srv/%i
EnvironmentFile=/srv/%i/.env
ExecStart=/usr/bin/git fetch --quiet origin
ExecStart=/usr/local/bin/uv run .cline/shared/scripts/gtm.py pipeline-pull --raw-only
```

```ini
[Unit]
Description=Refresh outbound companies hourly (%i)

[Timer]
OnCalendar=hourly
RandomizedDelaySec=300
Persistent=true

[Install]
WantedBy=timers.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now mkt-outbound-refresh@acme.timer
```

Turn on basic auth (next section) before enabling this timer: from its first run, the console
serves company names.

## Caddy: one block per company

Every console sits behind basic auth. Its read routes are otherwise open, and `/outbound`
names the companies the outbound loop is working, so the challenge covers pages, API and the
console alike. `CONTROL_PANEL_TOKEN` still guards the mutating routes on top of it. Make a hash
per person with `caddy hash-password`, and keep the plain password out of the repo.

`/etc/caddy/Caddyfile`:

```
acme.console.example.com {
    basic_auth {
        operator $2a$14$...hash...
        colleague $2a$14$...hash...
    }
    reverse_proxy 127.0.0.1:3101
}

globex.console.example.com {
    basic_auth {
        operator $2a$14$...hash...
    }
    reverse_proxy 127.0.0.1:3102
}
```

When the scorer runs, expose it on its own path, and nothing else of it. It sits outside basic
auth, because Clay calls it with a bearer token and cannot answer a browser challenge:

```
acme.console.example.com {
    handle /score* {
        reverse_proxy 127.0.0.1:8790
    }
    handle {
        basic_auth {
            operator $2a$14$...hash...
        }
        reverse_proxy 127.0.0.1:3101
    }
}
```

The endpoint checks its own bearer token on every request, including `/score/health`, so it does
not depend on Caddy for auth. Caddy before 2.8 spells the directive `basicauth`.

```bash
sudo systemctl reload caddy
```

No company's agent port ever appears in the Caddyfile. That boundary is what keeps each
company's credentials isolated from the others, since each agent only ever talks to its own
console process over loopback.

## Verifying a deploy

```bash
systemctl status mkt-agent@acme mkt-console@acme
systemctl list-timers mkt-chat-collect@acme.timer
curl 127.0.0.1:8788/health          # {"ok":true,"sessions":0}
curl -sI https://acme.console.example.com | head -1                 # 401: basic auth is on
curl -sI -u operator:<password> https://acme.console.example.com/outbound | head -1   # 200
```

The health response carries no filesystem path. That is deliberate: it is reachable through the
public proxy, so it says whether the agent is up and nothing about the box it runs on.

Then load `https://acme.console.example.com` over HTTPS, confirm the dashboard renders, and send
a message on `/chat` to confirm the agent responds end to end. Repeat per company to confirm no
port or environment crosstalk between instances.

Confirm the collector before trusting it on a timer:

```bash
sudo -u deploy sh -c 'cd /srv/acme/control-panel/agent && npm run collect -- --dry-run'
```

It lists the conversations it would publish and pushes nothing.

## Adding another company later

```bash
cd /srv && git clone <repo-url> globex && cd globex
# ... same setup as above with a new slug and unused port pair
sudo systemctl edit mkt-agent@globex      # set AGENT_PORT
sudo systemctl edit mkt-console@globex    # set AGENT_ORIGIN and the console port
sudo systemctl enable --now mkt-agent@globex mkt-console@globex
# add its Caddyfile block, then: sudo systemctl reload caddy
```

No other company's units or Caddy blocks change.

## Updating one company

```bash
cd /srv/<slug>
git pull                                   # or the company's normal update flow
cd control-panel && npm install && (cd agent && npm install) && npm run build
sudo systemctl restart mkt-agent@<slug> mkt-console@<slug>
```

Other companies on the box are untouched.

## Troubleshooting the collector

- **Push rejected.** Someone else moved `new-chat` between the fetch and the push. The collector
  refetches and rebuilds on the new tip, three attempts, then gives up and leaves the chat refs
  alone so the next hour retries. Never resolve this by hand with `--force`: the branch may hold
  conversations nobody has merged yet.
- **Chat refs piling up.** `git for-each-ref refs/heads/chat/` lists them. The collector skips a
  conversation whose session is still open on the agent, and one whose last commit is under five
  minutes old (`CONSOLE_CHAT_QUIET_SECONDS`). A ref that survives several runs usually means the
  push is failing; read the timer's log.
- **Logs.** `journalctl -u mkt-chat-collect@acme.service -n 50` for the last run,
  `systemctl list-timers mkt-chat-collect@acme.timer` for the next one.
- **Nothing arrives on the remote.** Check the checkout has an `origin` remote at all
  (`git -C /srv/acme remote -v`). Without one the collector exits quietly, since a template clone
  has only `upstream` and must never be pushed to.

## What not to expose

Every agent process must stay bound to `127.0.0.1` regardless of how many companies run on the
box. If a firewall rule or a Caddy block is ever added that reaches an agent port directly, it
defeats the entire design: the agent is the only process holding an API key, and its safety
depends entirely on nothing but the local console process being able to reach it.

## Never `git checkout` in a company's tree

Every process on the box shares one working tree per company: the dashboard's artifact sync, the
operator's own terminal session, and every live conversation. Switching branches under them moves
files beneath work already in progress, which is the exact clash this design exists to prevent.

The agent and the collector both obey this. They build commits with git plumbing against a private
temporary index, so `HEAD`, the working tree and the operator's index never move. Any script added
later must do the same. If you need to inspect another branch on the box, clone it somewhere else.
