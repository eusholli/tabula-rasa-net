# Deploying to a server

Covers one VPS running the console and the agent team for one or more companies. Each company gets
its own repo checkout, its own keys and its own processes; nothing is shared between companies
except the box itself. Any provider that sells an Ubuntu 24.04 VPS works. The worked example is an
OVHcloud VPS-3 (6 vCores, 12 GB, 100 GB NVMe, a daily backup included). See `console-guide.md` for
how the console works once it is running and `team-guide.md` for the agent team.

## The rule: GitHub is the master, and nobody works on the box

GitHub `main` is the only truth for every company repository. The box copies it and never merges
what it pulls, so a pull can never meet a merge conflict there. Every merge that can conflict (an
engine update from upstream, your work against the team's work) happens on the Mac, where you can
see it and test it, and reaches the box only after you push it.

So you never change anything on the box by hand. Every change, whether code, a roster, a document
or an upstream engine merge, is made on the Mac and pushed. The box picks it up within 15 minutes,
or at once with `remote.sh sync`. Every operation on the box goes through `remote.sh` from the Mac,
and none of them edits a checkout.

One thing besides you now moves a company's `main` on GitHub: the agent team, the moment you press
Approve in Slack. So on the Mac, pull before you start and pull again before you push:

```bash
git pull              # bring in what the team approved
# work, run skills, merge upstream/main, test
git pull && git push  # in case the team landed something meanwhile
```

A conflict in that `git pull` is between your work and the team's, and you resolve it on the Mac
like any other merge.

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

The box is nearly disposable. The SQLite file is a projection rebuilt from the repository
(`.clinerules/04-control-panel.md`, invariant 1), and every checkout is a clone of GitHub. What the
repository cannot rebuild is small, and `remote.sh backup HOST` copies all of it to
`~/mkt-agents-backups/` on the Mac:

- each `/srv/<slug>/.env`, the company's keys;
- each `/srv/<slug>/control-panel/data/team/*.json*`: the team's cost log and
  its run state;
- `/etc/mkt-agents/`, the ports, time zones and last good commits;
- `/etc/caddy/users/`, the console logins;
- `/home/deploy/.ssh/`, the deploy keys.

Run it after adding a company and after trusting a route. OVHcloud's included daily backup covers
the whole disk as well. The tarball holds every company's keys, so keep it off shared drives.

## Quick path: the scripts

Everything below is what `control-panel/deploy/` does. Read on for the why. Every command runs on
the Mac, from the repository root.

1. Order an Ubuntu VPS (24.04 or later; 26.04 is current) and add your SSH key while ordering. On OVHcloud that is a VPS-3; its
   image logs in as `ubuntu`, with passwordless sudo, which is `remote.sh`'s default. For a box that
   logs in as root, put `--user root` before the command. Ordered without a key, the box comes with
   an emailed password that expires at first login, and a command passed to `ssh` cannot change it.
   Log in once with `ssh -t ubuntu@HOST` and set a new password, then run `ssh-copy-id ubuntu@HOST`
   and check that `ssh ubuntu@HOST sudo -n true` succeeds with no prompt: bootstrap turns password
   login off.
2. Point DNS at it before adding any company. A wildcard A record, `*.console.example.com`, means
   no later company needs a DNS change; the index host `console.example.com` needs an A record of
   its own, since the wildcard does not match it. Caddy requests each certificate as soon as a
   site is loaded, and Let's Encrypt rate-limits failed validations per hostname, so DNS has to
   resolve first. Every hostname also lands in public Certificate Transparency logs: consoles for
   unrelated companies under one domain are publicly linked to each other and to that domain.
3. Prepare the box, once:

   ```bash
   ./control-panel/deploy/remote.sh bootstrap HOST you@example.com console.example.com
   ```

   The second argument is optional. It serves one page that links every company's console on the
   box, behind the operator's login only. Under "Sandbox for the agent team", partway through, the output says "bubblewrap works for
   deploy"; if it prints a warning there instead, read "The sandbox on Ubuntu" below before adding a team.
4. Add each company. The script prompts for the deploy key, the keys and the logins:

   ```bash
   ./control-panel/deploy/remote.sh add HOST acme git@github.com:you/acme.git acme.console.example.com --team --outbound
   ./control-panel/deploy/remote.sh add HOST globex git@github.com:you/globex.git globex.console.example.com
   ```

   `--team` adds the agent team (its prerequisites are under "The agent team" below). A new team
   does not start yet: it waits for step 5, so its first runs have the company's keys. `--outbound`
   adds the scoring endpoint and the two outbound timers; leave it off for a company that does not
   run the `outbound` skill. Flags go in any order.
5. From each company's clone, run `remote.sh env HOST <slug>` to copy its keys. This starts the
   team that step 4 added.
6. Run `remote.sh backup HOST`, and turn on branch protection for `main` on each company
   repository (see "Keeping control of the company repositories").

From then on, pushing to GitHub is the deploy. The day-to-day commands:

| Need | Command |
|---|---|
| Is everything up? | `remote.sh status HOST [slug]` |
| Read logs | `remote.sh logs HOST <slug> [team\|console\|sync\|score] [-f]` |
| Copy the Mac clone's keys to the box | `remote.sh env HOST <slug> [--overwrite]`, run from that company's clone |
| Check every key the box holds | `remote.sh keys HOST <slug>` (free calls only; also part of `status HOST <slug>`) |
| Add or change a key | `remote.sh secret HOST <slug> NAME` (prompts, writes `.env`, restarts what reads it) |
| Apply a push now | `remote.sh sync HOST <slug>` |
| Stop a company's agents at once | `remote.sh pause HOST <slug>`, then `remote.sh resume HOST <slug>` |
| Go back to a known commit | `remote.sh rollback HOST <slug> <sha>` (stays there until `resume`) |
| Replace a company's logins with emails | `remote.sh logins HOST <slug>` (rewrites the Caddy site and restarts the console) |
| Retire the old strategy chat on a box set up before 2026-11-06 | `remote.sh retire-console HOST <slug>` |
| Install changed unit templates or scripts | `remote.sh units HOST` |
| Copy what the repo cannot rebuild | `remote.sh backup HOST` |

The scripts run what is in each company's own repository, so a company repository must have
merged `upstream/main` recently enough to contain `control-panel/`. Re-running `remote.sh add` for
an existing slug keeps its ports, key, `.env` and logins. Re-running `remote.sh bootstrap` is safe.

## What bootstrap-server.sh installs

Base packages and unattended security upgrades, a 4 GB swapfile (`next build` needs it on a small
box), `ufw` allowing only 22, 80 and 443, key-only SSH with `fail2ban` banning addresses that keep
failing it, a `deploy` user carrying the authorized
keys of the account you log in as, Node.js 24 from NodeSource (the version the Mac runs), `uv` in `/usr/local/bin`,
pinned `pandoc` and `typst` (the team turns documents into Word and PDF with them), Caddy from
its official repository, and `bubblewrap` and `socat` for the team's sandbox. It writes
`/etc/caddy/Caddyfile` as a global email plus `import /etc/caddy/sites/*.caddy`, copies the unit
templates from `deploy/systemd/` into `/etc/systemd/system/`, and copies the deploy scripts into
`/usr/local/lib/mkt-agents/`, where the units and `remote.sh` find them.

The unit templates and scripts are shared by every company on the box, and companies can be on
different engine versions, so a sync never installs them from a checkout. When a push changes them,
`#team-log` says so, and `remote.sh units HOST` installs them on purpose.

The Agent SDK carries its own Linux binary as a platform package, so neither the console nor the
team needs a separate CLI. The box has no Claude Code and no tmux for anyone to work in, by design.

### The sandbox on Ubuntu

Every shell command a team run makes goes through bubblewrap (`team/sandbox.ts`), which needs an
unprivileged user namespace. Ubuntu 24.04 and later let only programs whose AppArmor profile allows it create
one, so without help every team run refuses to start. `bootstrap-server.sh` writes a profile,
`/etc/apparmor.d/mkt-agents-bwrap`, that gives `/usr/bin/bwrap` alone that permission. This is the
narrow fix Ubuntu documents; the box-wide restriction stays on. It then checks that `deploy` can
start a sandbox with its own network, and `remote.sh add --team` runs `npm run probe` and goes on only when
the probe passes.

Ubuntu 25.04 and later also enable a stricter bwrap profile of their own,
`/etc/apparmor.d/bwrap-userns-restrict` from the `apparmor` package. It denies every capability to
whatever bwrap starts, and the SDK's seccomp helper makes a nested user namespace inside the
sandbox, so every team command fails with `apply-seccomp: write /proc/self/setgroups (nested userns
is capability-restricted)`. Left beside ours, the two profiles conflict and bwrap fails earlier,
with `setting up uid map` or `loopback: Failed RTM_NEWADDR`. Bootstrap disables the packaged profile
through `/etc/apparmor.d/disable/`, which package upgrades respect, and loads its own, so re-running
`remote.sh bootstrap HOST` repairs such a box. Its self-test makes the same nested namespace a team
run does, and the probe fails unless a command actually ran inside the sandbox.

If the check fails anyway, the last resort is switching the restriction off for the whole box
(`sysctl kernel.apparmor_restrict_unprivileged_userns=0`, made permanent in `/etc/sysctl.d/`). That
weakens a protection for every program on the box, so it is a deliberate choice, never a default.

## What add-company.sh does, per company

| | First company | Second company | Rule |
|---|---|---|---|
| Index | 1 | 2 | next free, from `/etc/mkt-agents/*.env` |
| Console port | 3101 | 3102 | 3100 + index |
| Score port | 8901 | 8902 | 8900 + index |

Every port binds `127.0.0.1`. The ports, the public hostname and `PANEL_PROOF_FILE` go in
`/etc/mkt-agents/<slug>.env`, which every unit for that company loads. `PANEL_PROOF_FILE` names
`/etc/mkt-agents/<slug>.proof`, the secret Caddy sends beside each login (see "Caddy" below). The templates read
`${CONSOLE_PORT}` from it, so a new company needs no unit edits and no `systemctl edit` drop-ins.

Then, in order: a deploy key at `/home/deploy/.ssh/<slug>_deploy`, which it waits for you to add to
the company's repository with write access; a clone to `/srv/<slug>` with `core.sshCommand` set for
that checkout only; the company's own `ANTHROPIC_API_KEY` into `/srv/<slug>/.env`, mode 600 (with
`--team`, also `SLACK_BOT_TOKEN`, `SLACK_APP_TOKEN`, an optional `CLAUDE_CODE_OAUTH_TOKEN` and an optional
`OPENROUTER_API_KEY`; with
`--outbound`, `SCORE_API_TOKEN`); `npm ci` in `control-panel/`; `npm run build` into `.next-a` (or
`.next-b`, whichever is not live), recorded as `NEXT_DIST_DIR` in `/etc/mkt-agents/<slug>.env`;
with `--team`, the team's `npm ci` and the sandbox probe. Each install leaves a `.mkt-lock` marker
so the sync timer does not repeat it, and a re-run keeps any line of the company's `.env` under
`/etc/mkt-agents/` that the script does not own. Then come the units, the logins, the Caddy site and a smoke test. When the spec declares `site_repo`, the site lives in its own
repository: right after the clone, `gtm.py site-sync` clones it read-only into `website/` over
public https, with no key (`.cline/shared/references/site-repo.md`).

### Keys: the rest come from the Mac

`add-company.sh` asks only for the keys the services need to start. Every other key the skills
read (Serper, Plausible, Search Console, Bing Webmaster, the answer engines for `web-measure`,
Pangram, Manus, Buffer, the CRM) stays in the company's clone on the Mac until someone copies it.
Each script runs without its key and reports no signal, so a box that was never given
`SERPER_API_KEY` looks like a quiet market. Three things close that gap:

- `remote.sh env HOST <slug>`, run from the company's clone, reads that clone's `.env` and sends
  each key over stdin, never on a command line. A key the box lacks is added; one the box already
  holds with another value is kept unless `--overwrite`, since the box may hold its own on purpose.
  It prints key names only. It leaves the box's own settings behind (`TEAM_PUBLISH`, ports,
  `MKT_AGENTS_ROOT`, `BLENDER_BIN`) and any value that is a path on the Mac. The Search Console
  key is a path to a JSON file, so the file itself goes to `/home/deploy/keys/<slug>-gsc.json`,
  mode 600, and the key is set to that path. That directory is outside the sandbox's `denyRead`
  list, so a sandboxed `site_ops.py` can still read it. It restarts what reads `.env` only when a
  key changed, then runs the check below. `move-team` runs it for you. A team `add --team` set up
  fresh stays stopped and disabled, marked by `/etc/mkt-agents/<slug>.team-waits`, until this
  command has run: started earlier, its catch-up schedules would publish runs made without the
  keys. `env` enables and starts it, or only enables it while the company is paused.
- `gtm.py keys-check`, which `remote.sh keys HOST <slug>` runs on the box, prints each credential
  as `ok`, `missing`, `invalid` or `set` (not verifiable for free). It verifies a key only with a
  call that costs nothing and sends nothing: model lists, account reads, auth tests, a one-day
  Plausible read. Search, answer, detection and posting keys are reported as set, never guessed.
  It exits 1 on an invalid key. It runs at the end of `add-company.sh` and in `status HOST <slug>`.
- The team's start line in `#team-log` names every credential that is not set, by name only.

`/srv/<slug>/.env` is loaded by the team, scorer and pipeline units, never by the console unit:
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
| `mkt-console@` | service | yes | no |
| `mkt-sync@` | 15-minute timer | yes | no |
| `mkt-team@` | service | `--team` | reads `.env` itself |
| `mkt-score@` | service | `--outbound` | `.env` |
| `mkt-pipeline-pull@` | daily timer | `--outbound` | `.env` |
| `mkt-outbound-refresh@` | hourly timer | `--outbound` | `.env` |
| `mkt-wiki-scan@` | daily timer, 07:00 | `--team` | no: it reads files only |
| `mkt-site-pull@` | daily timer, 06:45 | yes; skips with no `site.json` | `.env` |

On a box set up before `mkt-wiki-scan@` existed, install the unit files with `remote.sh units HOST`
from the Mac, then enable it once on the box: `systemctl enable --now mkt-wiki-scan@<slug>.timer`.
`remote.sh units HOST` enables `mkt-site-pull@` for every company on the box by itself.

### Memory caps

Every company shares the box's memory, so the long-running units each carry a cap, and one
company's runaway runs cannot starve the others. The team runtime is the one that grows, since each
live run is a Claude process of its own: at `MemoryHigh=3G` the kernel throttles it and reclaims
its cache, and at `MemoryMax=4G` it is killed and `Restart=on-failure` brings it back, ending that
company's live runs and no one else's. The console is capped at `MemoryMax=1G` and the scorer at
half a gigabyte. The timer jobs are short and uncapped. The caps add up to more than the box holds
on purpose: each one bounds a single company, and the box is sized for what they use together. To
change one for a single company, run `systemctl edit mkt-team@<slug>` and set `MemoryMax=` under
`[Service]`; the drop-in outlives a re-run of `bootstrap-server.sh`.

The strategy chat's two units, `mkt-agent@` and the hourly `mkt-chat-collect@` timer, were removed
on 2026-11-06 with the chat itself. A box set up before then still runs them until
`remote.sh retire-console HOST <slug>`, which runs one last collect, so any transcript still on the
box reaches the `new-chat` branch, and then disables and removes them. Merge that branch once, as
below, and delete it.

`remote.sh` copies the Mac's `deploy/` folder to the box for each command, so both commands below
work before the change reaches GitHub. On a box set up before 2026-11-06, do it in this order:

1. `remote.sh retire-console HOST <slug>` while the box's checkout still holds
   `control-panel/agent/`. On a checkout already past the change the collector is gone; the command
   says so, and `--no-collect` retires the units without it.
2. `remote.sh logins HOST <slug>`, entering every login again as an email. It writes the Caddy
   site with the login and proof headers and restarts the console.
3. Push. The sync applies the Team page within 15 minutes.

### Git credentials

The pipeline pull, the site-ops pull and the team's publish are the only things on the box that push. Each company's deploy
key is scoped to that company's repository and set per checkout, never globally, so one company's
key can never push to another's repository. The key lives in `~/.ssh` rather than under
`/srv/<slug>/`: `~/.ssh` is unreadable inside the team's sandbox (`control-panel/team/sandbox.ts`),
and the console runs no shell commands at all.

### The scoring endpoint and the outbound timers

All three belong to the `outbound` skill; `.cline/shared/references/gtm-os.md` is the doctrine.
The scorer reads `research/<slug>/gtm-os/icp-contract.json` and reloads it when the file changes,
so a deploy that brings a new contract needs no restart. It logs counts, never a payload, and
checks its own bearer token on every request, including `/score/health`.

The daily pull writes raw CRM responses to the ignored `research/<slug>/gtm-os/raw/` and commits
only `pipeline.json` to the `pipeline-data` branch, with git plumbing against a private index.
Merge it as "Merging a bot branch" below describes: `git fetch origin`, `git merge origin/pipeline-data`, push
main, `git push origin --delete pipeline-data`. Each run parents on the branch if it exists and on
`origin/main` if not.

The console's `/campaigns/outbound` page names companies, read from the ignored `raw/last-companies.json`,
which only a pull writes. The hourly refresh keeps that current without committing anything, and
runs `git fetch origin` so the panel can read `runs.json` and `pipeline.json` from the remote
branches with `git show`, without the checkout moving. Basic auth is on before it first runs,
because from that run the console serves company names. CRM and enrichment keys go in
`/srv/<slug>/.env` by hand; `.env.example` names them, and each job degrades without its key.

### The site-ops pull

`mkt-site-pull@<slug>` runs `site_ops.py pull --publish` daily at 06:45: Search Console, URL
Inspection, Bing, Plausible and the sitemap, each skipped with a logged notice when its key is
missing or the site is not yet verified there. It commits only new or changed files under
`research/<slug>/site-ops/<domain>/data/` and pushes them straight to `main`, built with git
plumbing on `origin/main` against a private index, so the checkout never moves. A push refused
because `main` moved is rebuilt on the new tip, up to three times. The sync then lays the files
down within 15 minutes and the Performance page advances; no one merges anything. It never deletes
or changes a file outside `data/`, so it cannot conflict with a person's or the team's work.

Because the box now commits these files, do not commit a site-ops pull from the Mac as well: pull
there to look, and let `git pull` bring the box's files. A missed day costs nothing, since the next
pull back-fills from the newest file. `journalctl -u mkt-site-pull@<slug>` shows each run, and
`research/<slug>/site-ops/<domain>/work/pull.log` on the box keeps the same lines.

## The agent team

`mkt-team@<slug>` runs `control-panel/team/main.ts` as `deploy`: it holds the Slack socket, ticks
the roster's schedule and runs the conversations and scheduled jobs, exactly as the launchd agent does on a Mac. Slack's Socket
Mode is an outbound connection, so the team needs no port, no Caddy block and no firewall change.
It reads `/srv/<slug>/.env` itself and builds each run's environment key by key, so the unit does
not load `.env`.

Sandboxed commands on the box keep their own uv cache in `/srv/<slug>/.cache/team-sandbox-uv`
(`$TEAM_DATA_DIR/sandbox-uv-cache` when that variable is set), outside the console's build root (a cache inside it once exhausted the box's memory during a build). The
runtime removes the old `control-panel/data/team/sandbox-uv-cache` at start. A subscription with
usage credits switched on carries a run past the plan's limit as overage, so no usage-limit card
appears; without them the paid route takes over as `team-guide.md`, "When the subscription runs
out", describes.

Before `remote.sh add --team`, on the Mac: run `npm run slack-setup` in `control-panel/team/` so
the company has its Slack app and `research/<slug>/team/roster.yaml`, then commit and push the
roster. Keep the bot and app tokens to hand for the prompts.

**One runtime per company.** Two runtimes for one company would both run every schedule and both
answer in Slack. If the company's team runs on your Mac today, move it with
`remote.sh move-team HOST <slug>`, run from that company's clone: it removes the Mac's launchd agent
first and only then starts the team on the box. `remote.sh add --team` warns when this Mac still
runs any team.

**Credentials.** Each company runs on its own `ANTHROPIC_API_KEY`. When `CLAUDE_CODE_OAUTH_TOKEN`
is set in its `.env`, runs use that subscription instead and fall back to the paid route when the
subscription's limit is reached. When `OPENROUTER_API_KEY` is set, OpenRouter serves the paid route
in place of the API key, on the same pinned Claude models, and the API key never bills a run. On
the paid route, each task stops at `caps.api_per_run_usd` in the roster, and each person has a daily
budget set on Admin. The company's spending over time is held by each key's own limit: give each company its own OpenRouter key with a credit limit on it, and set
a monthly spend limit on the Anthropic key's workspace in the Anthropic Console. OpenRouter routes these models to Anthropic, Bedrock, Azure
and Google, and the account's data policy decides which: with zero data retention on, Anthropic's
own endpoint is excluded and Bedrock serves the runs. OpenRouter supports Claude Code only on
Anthropic, so run `npm run parity` in `control-panel/team/` before shipping a new Agent SDK
version (`team-guide.md`, "When something goes wrong").

**Idle compaction, API-key runs only.** A run on an Anthropic or OpenRouter API key gets
a five-minute prompt cache. A reply that comes later makes the next call write the whole conversation
again, which on the first box ran to 190K tokens a reply. So when such a turn ends with more than
100K tokens of context (`TEAM_IDLE_COMPACT_TOKENS`), the runtime waits four minutes and, if nobody
has replied, compacts the session. The thread gets one line saying so, and the run log a
`compact conversation` row with the sizes before and after. Subscription runs never compact: the
Agent SDK caches their conversation for an hour, and a compaction at four minutes would throw that
cache away. `TEAM_IDLE_COMPACT=0` in `/srv/<slug>/.env` turns it off. Before a new Agent SDK
version ships, `npm run compact-probe` in `control-panel/team/` (add `-- --provider openrouter`
for that key) measures whether the compaction reads the history from cache (`compact.ts` records the last
result), and `npm run spend-report` shows the cold-reply rewrites it targets.

**Clock.** Schedules read local time. `/etc/mkt-agents/<slug>.env` sets `TZ`, which `remote.sh add`
fills with the Mac's own time zone, so "weekdays 07:00" fires at the hour it fired on the Mac.

**Approved work goes to GitHub.** The same file sets `TEAM_PUBLISH=main`. When you press Approve,
the runtime lands the run on `team-approved`, merges that into GitHub's `main`, pushes it, and
moves the box's checkout to match, then says so in the run's thread. Every class of work is
published this way, so on the box the Class B summaries also reach `main` without a card; each
publish is a line in `#team-log`. To hold everything on `team-approved` instead, write
`publish: none` in the roster on the Mac and push it: a line in the roster wins over `TEAM_PUBLISH`.

If GitHub moved in a way that clashes (you changed the same lines on the Mac and pushed), the box
never resolves the clash and never forces anything. It pushes the approved work as its own branch,
`team-conflict/<run-id>`, posts a compare link in the thread, and carries on from GitHub's version.
Merge it on the Mac (`git fetch && git merge origin/team-conflict/<run-id>`), push, and delete the
branch.

**The website.** When a company's site lives in this repo and Vercel deploys it from `main`,
approving a `web` change publishes the site within minutes. Set `publish_website: branch` in the
roster to have any approval that touches `website/` pushed as `team-review/<run-id>` instead, for
you to look at and merge.

## Following GitHub: the sync timer

`mkt-sync@<slug>.timer` runs `sync-company.sh <slug>` every 15 minutes, as root, with every git
command as `deploy`:

1. It takes the checkout's lock, `/srv/<slug>/.git/mkt-tree.lock`. The team's publish takes the
   same lock before it moves the checkout, so the two never move it at once.
2. It fetches `origin/main`, retrying once. If GitHub stays out of reach it says so once in
   `#team-log`, leaves the box running what it has, and tries again next time. It then resets the
   checkout with `git reset --hard`. A reset changes
   tracked files only. Everything the box keeps that git does not track is ignored and left alone:
   `.env`, `control-panel/data/`, `research/.cache/`, every `raw/` and `work/` folder, `website/`
   under `site_repo`, `node_modules/` and the console's unsaved transcripts. There is no
   `git clean` and no `git checkout`, ever.
3. Before resetting, it checks for commits on the box that GitHub lacks. That should never happen,
   but if it does it pushes them as `server-rescue/<time>` first and says so in `#team-log`.
4. It compares GitHub's `main` with the last commit it handled (`<slug>.done`), not with where the
   tree is, since the team's publish moves the tree forward too. The publish moves it only when
   the work changed no service code (`control-panel/` outside its docs, the agent cards, the
   roster); anything else waits for this timer, so nothing unbuilt or unchecked can start on a
   crash or a `restart`. Each service restarts only when
   its own code changed:
   - The console builds into whichever of `.next-a` and `.next-b` it is not serving, and switches
     (`NEXT_DIST_DIR` in `/etc/mkt-agents/<slug>.env`) only when the build succeeds. A failed
     build leaves the live console exactly as it was.
   - `npm ci` runs only where a lockfile changed, and never under a running process.
     `control-panel/node_modules` is shared: the team runs from it too. So a change to
     `control-panel/package-lock.json` waits until no team run is live, then stops the console
     and the team, installs, builds and restarts both.
   - The team restarts only when no run is live. A run waiting on a card counts as live, and a
     card can stay open for days, so a waiting restart posts once in `#team-log`; post `restart`
     in `#hq` to apply it at once, which stops those runs. Changes to the agent cards or the
     roster restart the team too.
   - A run a restart stops lands nothing. The new process marks it `interrupted` in
     `data/team/task-status.json` and names it in its start line in `#team-log`. It waits for you to ask
     again in `#hq`.
     `remote.sh env` and `remote.sh secret` restart the team without waiting, so run them when
     no card is open.
5. Every service it restarted has to pass a check, including one restarted by a later sync
   because it was waiting: the console must answer within 90 seconds, the score endpoint must be running within 30, and
   the team must still be the same process 20 seconds after it starts, since `Restart=always`
   would otherwise hide a crash loop. When the change touched `control-panel/team/` or the shared
   lockfile, the sandbox probe runs too. If an install, the build or a check fails, it goes back
   to the last commit that was healthy with nothing waiting (`<slug>.good`), restarts only the
   services not already running that commit's code, and names the commit that broke in
   `#team-log`. That commit is skipped until a newer one is pushed: fix it on the Mac and push.

`remote.sh rollback HOST <slug> <sha>` pins the box at a commit, and the timer then leaves it there
until `remote.sh resume`. The team keeps running on the pinned commit, and work you approve still
goes to GitHub's `main`; the box's checkout stays where it is until you resume. A pinned commit
that fails its build or check drops the pin, so the box goes back to following `main` instead of
retrying the broken commit every 15 minutes. `update-company.sh <slug>` is the same script run by
hand.

## Keeping control of the company repositories

- The box only ever fast-forwards `main` and pushes branches of its own. It never force-pushes and
  never deletes `main`. On each company repository, turn on "block force pushes" and "restrict
  deletions" for `main` (GitHub: Settings, Rules or Branches). Leave "require a pull request" off,
  or the team's publish is refused. GitHub offers neither rules nor branch protection on a private
  repository under a Free account: it answers 403 and asks for Pro. Either upgrade, or go without.
  Going without is a smaller loss than it sounds, since the box's own code never force-pushes or
  deletes `main`; the protection only guards against a mistake made somewhere else.
- Each deploy key reaches one repository. Deleting it in GitHub cuts the box off that company at
  once.
- The history lives in three places: GitHub, your Mac clone and the box. `remote.sh pause` stops a
  company's team, agent and sync in seconds, and the console stays up. Until `remote.sh resume`, a
  `remote.sh sync` does nothing and a rollback is refused, since either would start the team again.

## Sizing

Expect 2 to 4 GB per company in real use: the console up to 1 GB, and the team runtime plus one
Claude process per live run. A VPS-3 (12 GB plus the 4 GB swapfile)
should hold three companies. These are estimates: after the first company has run for a week,
watch `systemd-cgtop` on the box during a busy hour. If one company's peak passes 3 GB, move to a
VPS-4 (24 GB) before adding a fourth.

## Caddy: one file per company

`deploy/write-site.sh` writes `/etc/caddy/sites/<slug>.caddy`, and `add-company.sh` and
`remote.sh logins` both run it. Every console sits behind basic auth: its read routes are otherwise
open, `/campaigns/outbound` names the companies the outbound loop is working, and the Team page speaks to the
team. Logins are bcrypt hashes in `/etc/caddy/users/<slug>.users`, and **each login is the person's
email**, the same address as their Slack account. The Team page records every message under that
email, and an approver's "save it" lands work only when the login matches their Slack email.
`add-company.sh` refuses a login that is not an email. The script offers to copy an earlier
company's logins, defaulting to no, because a colleague with access to one company's console has
no business in another's. The index page's login is the first login entered for the first company,
copied once into `/etc/caddy/users/_index.users`. With `--outbound`, `/score` is handled outside
basic auth, because Clay calls it with a bearer token and cannot answer a browser challenge:

```
acme.console.example.com {
	handle /score* {
		reverse_proxy 127.0.0.1:8901
	}
	handle {
		basic_auth {
			import /etc/caddy/users/acme.users
		}
		reverse_proxy 127.0.0.1:3101 {
			header_up X-Panel-User {http.auth.user.id}
			header_up X-Panel-Proof <the contents of /etc/mkt-agents/<slug>.proof>
		}
	}
}
```

`header_up` replaces any `X-Panel-User` a browser sends with the login Caddy checked. `X-Panel-Proof`
is a random secret from `/etc/mkt-agents/<slug>.proof`, and the console trusts the login only beside
it. The proof matters because a team run may reach loopback ports to test a site build: without it,
a run could post to the console under an approver's login and land work with no card. The site file
is mode 640, group `caddy`. The proof is a file rather than an environment variable because every
process on the box runs as `deploy`, and a run could read another process's environment under
`/proc`. The proof file is mode 640, group `deploy`, in `/etc/mkt-agents/`, which is mode 710, group `deploy`, so the console can reach it without listing the directory. The sandbox denies every command a read
of `/etc/mkt-agents/`; the Read tool reaches only the worktree, the shared checkout and temp. With `CONSOLE_HOST` set and no proven login, the console refuses every Team page message.

To change a company's logins, run `remote.sh logins HOST <slug>`: it asks for every login again, as
an email, rewrites the site, reloads Caddy and restarts the console. A site written before
2026-11-06 passes neither header, and the same command brings it up to date.

No company's team runtime listens on any port Caddy reaches. The console reaches it only through
files under `/srv/<slug>/control-panel/data/team/`.

## Merging a bot branch

`pipeline-data` is a branch only a bot writes, and so was `new-chat` while the strategy chat ran.
Each one only adds or replaces its own files, so the merge cannot conflict:

```bash
cd ~/dev/acme                           # your Mac checkout, never the box
git fetch origin
git merge origin/pipeline-data          # or origin/new-chat, once, after retire-console
git push origin main
git push origin --delete pipeline-data  # the next run recreates it from main
```

Deleting the branch after merging is what keeps it small: the next run finds no branch, parents
its commit on the new `origin/main` instead, and recreates the branch with only what has happened
since. Nothing tracks state between runs, so a deleted branch, a missed run or a hand-triggered run
all converge on the same result. After the last `new-chat` merge, run `/company` once so its
session reads every transcript it brought.

## Verifying a deploy

```bash
./control-panel/deploy/remote.sh status HOST acme
# on the box, as a check of the setup:
systemctl status mkt-console@acme mkt-team@acme
systemctl list-timers 'mkt-*@acme.timer'
curl -sI https://acme.console.example.com | head -1                 # 401: basic auth is on
curl -sI -u you@example.com:<password> https://acme.console.example.com/campaigns/outbound | head -1   # 200
# no proof, so no identity: the console refuses a message sent straight to its port
curl -s -o /dev/null -w '%{http_code}\n' -H 'X-Panel-User: you@example.com' -F text=status 127.0.0.1:3101/api/team/messages   # 401
```

`add-company.sh` runs the first checks itself. Then load `https://acme.console.example.com` over
HTTPS, confirm the dashboard renders, and write `status` on the Team page to confirm the team
answers end to end, under your email. Repeat per company to confirm no port or environment
crosstalk between instances.

## Adding another company later

Run `remote.sh add` again with a new slug, as in the quick path. It takes the next free index, so
its ports cannot collide, and no other company's units, Caddy file or checkout changes. The index
page, if there is one, is rewritten to list it.

## Updating one company

Push to its repository. The sync timer applies it within 15 minutes, and `remote.sh sync HOST
<slug>` applies it at once. Other companies on the box are untouched.

## Troubleshooting the Team page

- **Every message is refused with "The panel cannot tell who you are".** The login is not an email,
  or the site does not send the proof. `remote.sh logins HOST <slug>` fixes both. The console reads
  the proof file on every message, but it learns `PANEL_PROOF_FILE` only when it starts, so restart
  `mkt-console@<slug>` once after the first `logins` on an older box.
- **The Team page says the panel does not know who you are, after a good login.** The console
  cannot read the proof file. A box set up before 2026-11-07 made `/etc/mkt-agents/` root-only;
  `remote.sh units HOST` opens it to group `deploy`, and the next page load picks the proof up.
- **Messages wait and nothing answers.** `mkt-team@<slug>` is stopped or waiting for its keys
  (`remote.sh status HOST <slug>`). Messages stay in `data/team/web/inbox/` until it starts.
- **An approver's save always raises a card.** Their login and their Slack email differ, or the
  Slack app lacks `users:read.email`. `npm run slack-setup` in `control-panel/team` prints each
  approver's resolved email.

## What not to expose

Every console and scorer stays bound to `127.0.0.1` regardless of how many companies run on the
box, and the team runtime listens on no port at all. If a firewall rule or a Caddy block is ever
added that reaches a console port directly, it skips basic auth, and anyone could read that
company's pages. The proof still keeps them from writing to the team as someone else.

## Never `git checkout` in a company's tree

Every process on the box shares one working tree per company: the dashboard's artifact sync, the
team's runtime, and every live run. Switching branches under them moves
files beneath work already in progress, which is the exact clash this design exists to prevent.

The team, the pipeline pull and the site-ops pull all obey this. They build commits with git plumbing against a private
temporary index, so `HEAD`, the working tree and the index never move. The team works in a worktree
per run. Two things do move the tree, both under the checkout lock and both staying on `main`: the
sync's `reset --hard` and the team's fast-forward after a publish. Any script added later must do
the same. To look at another branch, look on the Mac.
