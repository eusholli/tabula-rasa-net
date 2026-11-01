# Deploying the console to Hetzner

Covers one VPS running the console for one or more companies. Each company gets its own repo
checkout and its own pair of processes; nothing is shared between companies except the box
itself. See `console-guide.md` in this folder for how the console works once it's running.

## Why not Docker

Each company's instance already differs from any other only by its ports and hostname (one small file in
`/etc/mkt-agents/`) and a separate checkout
path with its own `.env` and SQLite file. That's exactly what systemd template units and
per-company reverse-proxy blocks are for. Containerizing would add a Dockerfile to write and
maintain, an image build step, and a volume mount to keep each company's SQLite database across
container recreation, without buying isolation this setup needs: these are trusted, self-managed
instances on one operator's box, not untrusted multi-tenant workloads. Revisit this decision only
if hard resource or crash isolation between companies becomes a real requirement.

## Why a VPS and not a platform

The console needs a persistent, writable git working tree that the sync, the agent and the
git-plumbing commits all share, per-repository deploy keys, `uv` and Python for `gtm.py`, an agent
reachable only over loopback, and long-lived SSE connections. Vercel, Netlify, Cloud Run and
Lambda give no persistent filesystem or long-running process. Railway and Render would put agent
and console in one container with a volume holding a live git checkout, which fights their
image-per-deploy model. Fly.io (one app per company, a Machine plus a volume) works and isolates
companies better, at more moving parts and cost; revisit it if the companies on a box ever stop
being one operator's own. The website is a different case: it has no database and deploys on
Vercel, per `website/DEPLOYMENT.md`.

The box is disposable. The SQLite file is a projection rebuilt from the repository
(`.clinerules/04-control-panel.md`, invariant 1), and everything else on it is a clone. Back up
each `/srv/<slug>/.env` and the deploy keys in `/home/deploy/.ssh/`; nothing else is lost with the
box.

## Quick path: the scripts

Everything below is what `control-panel/deploy/` does. Read on for the why.

1. Create a Hetzner Cloud server, Ubuntu 24.04, with your SSH key. CX32 (4 vCPU, 8 GB) holds two
   companies comfortably; the Agent SDK starts a CLI process per open conversation, so watch
   memory under real use before adding a third.
2. Point DNS at it before adding any company. A wildcard A record, `*.console.example.com`, means
   no later company needs a DNS change; the index host `console.example.com` needs an A record of
   its own, since the wildcard does not match it. Caddy requests each certificate as soon as a
   site is loaded, and Let's Encrypt rate-limits failed validations per hostname, so DNS has to
   resolve first. Every hostname also lands in public Certificate Transparency logs: consoles for
   unrelated companies under one domain are publicly linked to each other and to that domain.
3. Prepare the box, once:

   ```bash
   scp -r control-panel/deploy root@HOST:/root/deploy
   ssh root@HOST /root/deploy/bootstrap-server.sh you@example.com console.example.com
   ```

   The second argument is optional. It serves one page that links every company's console on the
   box, behind the operator's login only.
4. Add each company. The script prompts for the deploy key, the API key and the logins, so it
   needs `-t`:

   ```bash
   ssh -t root@HOST /root/deploy/add-company.sh acme https://github.com/you/acme.git acme.console.example.com --outbound
   ssh -t root@HOST /root/deploy/add-company.sh globex https://github.com/you/globex.git globex.console.example.com
   ```

   `--outbound` adds the scoring endpoint and the two outbound timers. Leave it off for a company
   that does not run the `outbound` skill.
5. Update one company after pushing to its repository:

   ```bash
   ssh root@HOST /root/deploy/update-company.sh acme
   ```

The scripts run what is in each company's own repository, so a company repository must have
merged `upstream/main` recently enough to contain `control-panel/`. Re-running `add-company.sh`
for an existing slug keeps its ports, key, `.env` and logins. Re-running `bootstrap-server.sh` is
safe, and is how a changed unit template reaches the box: `scp` the new `deploy/` first.

## What bootstrap-server.sh installs

Base packages and unattended security upgrades, a 4 GB swapfile (`next build` needs it on a small
box), `ufw` allowing only 22, 80 and 443, key-only SSH, a `deploy` user with root's authorized key,
Node.js 22 from NodeSource, `uv` in `/usr/local/bin`, and Caddy from its official repository. It
writes `/etc/caddy/Caddyfile` as a global email plus `import /etc/caddy/sites/*.caddy`, and copies
the unit templates from `deploy/systemd/` into `/etc/systemd/system/`.

The Agent SDK carries its own Linux binary as a platform package, so the console needs no separate
CLI. The script still installs Claude Code and tmux for the `deploy` user, for the operator's own
sessions on the box.

## Working on the box yourself

Log in as `deploy`, never root: the services run as `deploy`, and a root session would leave
root-owned files in a checkout that the console and the collector then cannot write.

```bash
ssh deploy@HOST
tmux new -A -s acme          # reattach after a dropped connection with the same command
cd /srv/acme && claude
```

Do these once: log Claude Code in (it prints a URL to open on your own machine), and set
`git config --global user.name` and `user.email` so your commits carry your name. A push from
`/srv/<slug>` uses that company's deploy key, which already has write access.

The session shares one working tree with the live console, the dashboard sync and the timers.
Commit on `main` and push. Never `git checkout` or switch branches there (see the last section);
to work on a branch, clone it somewhere else on the box. After pulling or committing a change to
`control-panel/`, run `update-company.sh` as root so the running console picks it up.

## What add-company.sh does, per company

| | First company | Second company | Rule |
|---|---|---|---|
| Index | 1 | 2 | next free, from `/etc/mkt-agents/*.env` |
| Console port | 3101 | 3102 | 3100 + index |
| Agent port | 8788 | 8789 | 8787 + index |
| Score port | 8901 | 8902 | 8900 + index |

Every port binds `127.0.0.1`. The ports, the console's `AGENT_ORIGIN` and the public hostname go in
`/etc/mkt-agents/<slug>.env`, which every unit for that company loads. The templates read
`${CONSOLE_PORT}` from it, so a new company needs no unit edits and no `systemctl edit` drop-ins.

Then, in order: a deploy key at `/home/deploy/.ssh/<slug>_deploy`, which it waits for you to add to
the company's repository with write access; a clone to `/srv/<slug>` with `core.sshCommand` set for
that checkout only; `ANTHROPIC_API_KEY` (and, with `--outbound`, `SCORE_API_TOKEN`) into
`/srv/<slug>/.env`, mode 600; `npm ci` in `control-panel/` and in `control-panel/agent/`, which is
not a workspace of the parent app and has its own lockfile; `npm run build`; the units; the logins;
the Caddy site; and a smoke test. When the spec declares `site_repo`, the site lives in its own
repository: right after the clone, `gtm.py site-sync` clones it read-only into `website/` over
public https, with no key (`.cline/shared/references/site-repo.md`).

`/srv/<slug>/.env` is loaded by the agent, scorer and pipeline units, never by the console unit:
the console holds no API key (`.clinerules/04-control-panel.md`, invariant 4). The console unit
runs `db:setup` (migrate, then seed targets from `research/<slug>/kpi-targets.json`) before
`next start`, so every restart applies a pulled schema change and picks up edited targets. Both
steps are idempotent, and the first dashboard poll runs the artifact sync.

`CONTROL_PANEL_TOKEN` is left unset. Caddy forwards the public `Host` header, so with the token set
the dashboard's own "Sync now" button would be refused; basic auth already covers every route.

## The units

The templates live in `control-panel/deploy/systemd/`, each instantiated by slug:

| Unit | Kind | Enabled by default | Holds the API key |
|---|---|---|---|
| `mkt-agent@` | service | yes | yes |
| `mkt-console@` | service | yes | no |
| `mkt-chat-collect@` | hourly timer | yes | no |
| `mkt-score@` | service | `--outbound` | `.env` |
| `mkt-pipeline-pull@` | daily timer | `--outbound` | `.env` |
| `mkt-outbound-refresh@` | hourly timer | `--outbound` | `.env` |

### Memory caps

Every company shares the box's memory, so the three long-running units each carry a cap, and one
company's runaway chat sessions cannot starve the others. The agent is the one that grows, since
the Agent SDK starts a CLI process per open conversation: at `MemoryHigh=2G` the kernel throttles
it and reclaims its cache, and at `MemoryMax=3G` it is killed and `Restart=on-failure` brings it
back, ending that company's open conversations and no one else's. The console is capped at `MemoryMax=1G` and
the scorer at half a gigabyte. The timer jobs are short and uncapped. The caps add up to more than the
box holds on purpose: each one bounds a single company, and the box is sized for what they use
together. To change one for a single company, run `systemctl edit mkt-agent@<slug>` and set
`MemoryMax=` under `[Service]`; the drop-in outlives a re-run of `bootstrap-server.sh`.

### The hourly transcript collector

Each conversation on `/chat` writes a transcript and commits it on a git branch named for that
conversation (`refs/heads/chat/<session-id>`). The collector collapses the finished ones into a
single commit and pushes it to the `new-chat` branch on the company's remote, where the operator
merges it before running `/strategy`. It reads `AGENT_PORT` to ask the running agent which
conversations are still open, so it does not publish someone mid-sentence. It makes no model calls
and never loads the `.env`.

A scheduled job in a repo whose rule is that skills are invoked by a person is deliberate, and it
qualifies on the same grounds `wiki-scan` does: deterministic, zero API calls, zero model calls, no
judgment. See `AGENTS.md`.

### Git credentials

The collector and the pipeline pull are the only things on the box that push. Each company's deploy
key is scoped to that company's repository and set per checkout, never globally, so one company's
key can never push to another's repository. The key lives in `~/.ssh` rather than under
`/srv/<slug>/`: `~/.ssh` is a hard deny in `control-panel/agent/permissions.ts`, and the console
has no shell command that can read a file outside the project anyway.

### The scoring endpoint and the outbound timers

All three belong to the `outbound` skill; `.cline/shared/references/gtm-os.md` is the doctrine.
The scorer reads `research/<slug>/gtm-os/icp-contract.json` and reloads it when the file changes,
so a deploy that brings a new contract needs no restart. It logs counts, never a payload, and
checks its own bearer token on every request, including `/score/health`.

The daily pull writes raw CRM responses to the ignored `research/<slug>/gtm-os/raw/` and commits
only `pipeline.json` to the `pipeline-data` branch, with git plumbing against a private index.
Merge it the way `new-chat` is merged: `git fetch origin`, `git merge origin/pipeline-data`, push
main, `git push origin --delete pipeline-data`. Each run parents on the branch if it exists and on
`origin/main` if not.

The console's `/outbound` page names companies, read from the ignored `raw/last-companies.json`,
which only a pull writes. The hourly refresh keeps that current without committing anything, and
runs `git fetch origin` so the panel can read `runs.json` and `pipeline.json` from the remote
branches with `git show`, without the checkout moving. Basic auth is on before it first runs,
because from that run the console serves company names. CRM and enrichment keys go in
`/srv/<slug>/.env` by hand; `.env.example` names them, and each job degrades without its key.

## Caddy: one file per company

`add-company.sh` writes `/etc/caddy/sites/<slug>.caddy`. Every console sits behind basic auth: its
read routes are otherwise open, and `/outbound` names the companies the outbound loop is working.
Logins are bcrypt hashes in `/etc/caddy/users/<slug>.users`. The script offers to copy an earlier
company's logins, defaulting to no, because a colleague with access to one company's console has
no business in another's. The index page's login is the first login entered for the first
company, copied once into `/etc/caddy/users/_index.users`. With `--outbound`, `/score` is handled outside basic auth,
because Clay calls it with a bearer token and cannot answer a browser challenge:

```
acme.console.example.com {
	handle /score* {
		reverse_proxy 127.0.0.1:8901
	}
	handle {
		basic_auth {
			import /etc/caddy/users/acme.users
		}
		reverse_proxy 127.0.0.1:3101
	}
}
```

To change a company's logins, edit its `.users` file (`caddy hash-password` makes a hash) and
`systemctl reload caddy`.

No company's agent port ever appears in a Caddy file. That boundary is what keeps each company's
API key reachable only through its own console process over loopback.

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

## Verifying a deploy

```bash
systemctl status mkt-agent@acme mkt-console@acme
systemctl list-timers 'mkt-*@acme.timer'
curl 127.0.0.1:8788/health          # {"ok":true,"sessions":0}; the port is AGENT_PORT in /etc/mkt-agents/acme.env
curl -sI https://acme.console.example.com | head -1                 # 401: basic auth is on
curl -sI -u operator:<password> https://acme.console.example.com/outbound | head -1   # 200
```

The health response carries no filesystem path. That is deliberate: it is reachable through the
public proxy, so it says whether the agent is up and nothing about the box it runs on.

`add-company.sh` runs the first three of these itself. Then load `https://acme.console.example.com` over HTTPS, confirm the dashboard renders, and send
a message on `/chat` to confirm the agent responds end to end. Repeat per company to confirm no
port or environment crosstalk between instances.

Confirm the collector before trusting it on a timer:

```bash
sudo -u deploy sh -c 'cd /srv/acme/control-panel/agent && npm run collect -- --dry-run'
```

It lists the conversations it would publish and pushes nothing.

## Adding another company later

Run `add-company.sh` again with a new slug, as in the quick path. It takes the next free index, so
its ports cannot collide, and no other company's units, Caddy file or checkout changes. The index
page, if there is one, is rewritten to list it.

## Updating one company

`update-company.sh <slug>` runs `git pull --ff-only`, `gtm.py site-sync` when the spec declares
`site_repo`, both `npm ci` installs and the build, then
restarts that company's enabled services. Other companies on the box are untouched. A pull that
cannot fast-forward stops the script: it means someone committed in the box's tree by hand, which
is fixed from an operator checkout and never with a checkout on the box.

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
