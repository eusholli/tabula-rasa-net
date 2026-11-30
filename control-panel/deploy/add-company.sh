#!/usr/bin/env bash
# Add one company to a box prepared by bootstrap-server.sh: its console, and with --team its agent
# team. Interactive. Run it from the Mac through remote.sh, which copies this folder over first:
#
#   ./control-panel/deploy/remote.sh add HOST <slug> <git-remote> <console-host> [--team] [--outbound]
#   ./control-panel/deploy/remote.sh add HOST acme https://github.com/you/acme.git acme.console.example.com --team
#
# <slug> names the checkout (/srv/<slug>) and the systemd instances (mkt-console@<slug>).
# The research/<slug>/ directory is still read from the company document's frontmatter.
# Re-running for an existing slug keeps its ports, key, .env and logins, and redoes the rest.
# No other company's files, units or Caddy block are touched.
set -euo pipefail
# The company document, newest name first (company.md replaced company_specification.md, 2026-11).
company_doc() { if [ -f "$1/company.md" ]; then echo "$1/company.md"; else echo "$1/company_specification.md"; fi; }

usage() { echo "usage: add-company.sh <slug> <git-remote> <console-host> [--team] [--outbound] [--tz Area/City]" >&2; exit 1; }
SLUG="${1:-}"; REMOTE="${2:-}"; HOST="${3:-}"
[[ -n "$SLUG" && -n "$REMOTE" && -n "$HOST" ]] || usage
shift 3
OUTBOUND=""; TEAM=""; TEAM_TZ=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --outbound) OUTBOUND=--outbound; shift ;;
    --team) TEAM=--team; shift ;;
    --tz) TEAM_TZ="${2:?--tz needs a zone like Europe/London}"; shift 2 ;;
    *) usage ;;
  esac
done
[[ "$SLUG" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "slug: lowercase letters, digits and hyphens" >&2; exit 1; }
[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
[[ -d /etc/mkt-agents ]] || { echo "run bootstrap-server.sh first" >&2; exit 1; }
[[ -t 0 ]] || exec < /dev/tty

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_USER=deploy
DEPLOY_HOME="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
CHECKOUT="/srv/$SLUG"
ENV_FILE="/etc/mkt-agents/$SLUG.env"
USERS_FILE="/etc/caddy/users/$SLUG.users"
KEY="$DEPLOY_HOME/.ssh/${SLUG}_deploy"
as_deploy() { sudo -u "$DEPLOY_USER" -H "$@"; }
step() { printf '\n== %s\n' "$*"; }

# A deploy key only works over SSH, so a GitHub https remote is rewritten to its SSH form.
if [[ "$REMOTE" =~ ^https://github\.com/(.+)$ ]]; then
  REMOTE="git@github.com:${BASH_REMATCH[1]%.git}.git"
fi

step "Ports"
if [[ -f "$ENV_FILE" ]]; then
  INDEX="$(sed -n 's/^INDEX=//p' "$ENV_FILE")"
  [[ -n "$TEAM_TZ" ]] || TEAM_TZ="$(sed -n 's/^TZ=//p' "$ENV_FILE")"
  echo "existing company, keeping index $INDEX"
else
  INDEX=1
  for f in /etc/mkt-agents/*.env; do
    [[ -e "$f" ]] || continue
    n="$(sed -n 's/^INDEX=//p' "$f")"
    if (( n >= INDEX )); then INDEX=$((n + 1)); fi
  done
fi
CONSOLE_PORT=$((3100 + INDEX)); SCORE_PORT=$((8900 + INDEX))
# Not secret, so no API key here: every unit loads this file, the console included.
# CONTROL_PANEL_TOKEN is deliberately absent. Caddy forwards the public Host header, so with it
# set the dashboard's own "Sync now" button would get a 401. Basic auth guards every route.
# The lines this script owns are rewritten; any other line (an operator's addition, the console's
# NEXT_DIST_DIR) is kept, so a re-run changes nothing it does not mean to. AGENT_PORT and
# AGENT_ORIGIN belonged to the retired strategy console: still owned, so a re-run removes them.
OWNED='^(INDEX|CONSOLE_HOST|CONSOLE_PORT|AGENT_PORT|AGENT_ORIGIN|SCORE_PORT|TZ|TEAM_PUBLISH|PANEL_PROOF|PANEL_PROOF_FILE)='
KEPT="$(grep -vE "$OWNED" "$ENV_FILE" 2>/dev/null || true)"
cat > "$ENV_FILE" <<EOF
INDEX=$INDEX
CONSOLE_HOST=$HOST
CONSOLE_PORT=$CONSOLE_PORT
SCORE_PORT=$SCORE_PORT
TZ=${TEAM_TZ:-UTC}
TEAM_PUBLISH=main
PANEL_PROOF_FILE=/etc/mkt-agents/$SLUG.proof
EOF
if [[ -n "$KEPT" ]]; then echo "$KEPT" >> "$ENV_FILE"; fi
chmod 600 "$ENV_FILE"
# The secret Caddy sends beside each login (write-site.sh), made once and kept. A file, never an
# environment variable: every process here runs as deploy, so a team run could read any process's
# environment under /proc, while this path is on the sandbox's denyRead list.
"$HERE/write-site.sh" --proof-only "$SLUG"
echo "console :$CONSOLE_PORT  score :$SCORE_PORT (all loopback)"

step "Deploy key (push access to this company's repository only)"
if [[ ! -f "$KEY" ]]; then
  as_deploy ssh-keygen -q -t ed25519 -N "" -f "$KEY" -C "mkt-agents $SLUG"
fi
SSH_CMD="ssh -i $KEY -o IdentitiesOnly=yes"
until as_deploy env GIT_SSH_COMMAND="$SSH_CMD" git ls-remote "$REMOTE" HEAD >/dev/null 2>&1; do
  echo
  cat "$KEY.pub"
  echo
  echo "Add the key above to $REMOTE as a deploy key WITH write access"
  echo "(GitHub: repository Settings > Deploy keys > Add deploy key, tick 'Allow write access')."
  read -rp "Press Enter once it is added... " _
done
echo "repository reachable"

step "Checkout $CHECKOUT"
if [[ ! -d "$CHECKOUT/.git" ]]; then
  as_deploy env GIT_SSH_COMMAND="$SSH_CMD" git clone "$REMOTE" "$CHECKOUT"
fi
as_deploy git -C "$CHECKOUT" config core.sshCommand "$SSH_CMD"
[[ -f "$CHECKOUT/control-panel/package.json" ]] || {
  echo "$CHECKOUT has no control-panel/: merge upstream/main into this company's repo first" >&2; exit 1; }

# A site managed in its own repository (site_repo in the spec frontmatter) is cloned read-only
# into website/ over public https: this repo never pushes to it, so it needs no key.
if grep -qE '^site_repo:[[:space:]]*[^[:space:]]' "$(company_doc "$CHECKOUT")" 2>/dev/null; then
  step "Site clone (read-only)"
  as_deploy bash -c "cd '$CHECKOUT' && /usr/local/bin/uv run .cline/shared/scripts/gtm.py site-sync"
fi

step "Secrets in $CHECKOUT/.env"
DOTENV="$CHECKOUT/.env"
as_deploy touch "$DOTENV"; chmod 600 "$DOTENV"
ask_key() {  # name, required(1/0), hint
  local name="$1" required="$2" hint="$3" value
  if grep -q "^$name=." "$DOTENV"; then echo "$name already set"; return; fi
  while :; do
    read -rsp "$name ($hint): " value; echo
    [[ -n "$value" || "$required" == 0 ]] && break
  done
  [[ -n "$value" ]] && { sed -i "/^$name=/d" "$DOTENV"; echo "$name=$value" >> "$DOTENV"; }
  return 0
}
ask_key ANTHROPIC_API_KEY 1 "required, this company's own key: the skills that call Claude, and team runs with no subscription token unless OPENROUTER_API_KEY is set"
if [[ "$TEAM" == --team ]]; then
  ask_key SLACK_BOT_TOKEN 1 "xoxb-..., the team's Slack app for this company"
  ask_key SLACK_APP_TOKEN 1 "xapp-..., Socket Mode token of the same app"
  ask_key CLAUDE_CODE_OAUTH_TOKEN 0 "optional subscription token from claude setup-token; Enter to run on the API key"
  ask_key OPENROUTER_API_KEY 0 "optional OpenRouter key; set, paid team runs bill OpenRouter instead of the API key. Enter to skip"
fi
if [[ "$OUTBOUND" == --outbound ]]; then
  ask_key SCORE_API_TOKEN 0 "bearer token Clay sends to /score, Enter to skip"
fi
echo "The other keys the skills use (search, analytics, answer engines, CRM) come from the"
echo "company's clone on the Mac: remote.sh env HOST $SLUG, run there, copies them. Each script"
echo "runs without its key, but reports no signal, so copy them before the first run."

step "Install and build"
# Each install leaves a .mkt-lock marker, the hash of the lockfile it installed from, so the sync
# timer knows the packages are current and does not reinstall them. The console builds into
# .next-a or .next-b, whichever it is not serving, as sync-company.sh does.
mark() { sha256sum "$1/package-lock.json" | cut -c1-64 | as_deploy tee "$1/node_modules/.mkt-lock" >/dev/null; }
CP="$CHECKOUT/control-panel"
DIST="$(sed -n 's/^NEXT_DIST_DIR=//p' "$ENV_FILE" | tail -1)"
if [[ "$DIST" == .next-a ]]; then DIST=.next-b; else DIST=.next-a; fi
as_deploy bash -c "cd '$CP' && npm ci --no-audit --no-fund && rm -rf '$DIST' && NEXT_DIST_DIR=$DIST npm run build"
mark "$CP"
sed -i '/^NEXT_DIST_DIR=/d' "$ENV_FILE"; echo "NEXT_DIST_DIR=$DIST" >> "$ENV_FILE"
HEAD_SHA="$(as_deploy git -C "$CHECKOUT" rev-parse HEAD)"
for f in good "done" dist; do echo "$HEAD_SHA" > "/etc/mkt-agents/$SLUG.$f"; done
rm -f "/etc/mkt-agents/$SLUG.pending" "/etc/mkt-agents/$SLUG.bad"
LOCK="$CHECKOUT/.git/mkt-tree.lock"
[[ -e "$LOCK" ]] || install -m 664 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /dev/null "$LOCK"

if [[ "$TEAM" == --team ]]; then
  step "Agent team"
  RSLUG="$(sed -n 's/^slug:[[:space:]]*//p' "$(company_doc "$CHECKOUT")" | head -1 | tr -d "\"' ")"
  [[ -f "$CHECKOUT/research/$RSLUG/team/roster.yaml" ]] || {
    echo "no roster at research/$RSLUG/team/roster.yaml. Run npm run slack-setup on your Mac, commit the roster, push, and run this again." >&2; exit 1; }
  as_deploy bash -c "cd '$CHECKOUT/control-panel/team' && npm ci --no-audit --no-fund"
  mark "$CP/team"
  echo "Checking the sandbox every agent command runs in (npm run probe)..."
  if ! as_deploy bash -c "cd '$CHECKOUT/control-panel/team' && npm run --silent probe"; then
    echo "The sandbox probe failed, so the team is not started: every run would refuse to start." >&2
    echo "See 'The sandbox on Ubuntu' in control-panel/docs/deployment.md." >&2
    exit 1
  fi
  echo "schedules run on $(sed -n 's/^TZ=//p' "$ENV_FILE") time"
fi

step "Services"
UNITS=("mkt-console@$SLUG.service" "mkt-sync@$SLUG.timer")
# A new team starts only once remote.sh env has copied the company's keys: started now, its
# catch-up schedules would run and publish with only the keys typed above. Its unit stays disabled,
# which every other script reads as "no team here", and box.sh env enables it when this marker is
# present. A team already running (add run again, or move-team) keeps running.
TEAM_WAITS="/etc/mkt-agents/$SLUG.team-waits"
if [[ "$TEAM" == --team ]]; then
  if systemctl is-enabled --quiet "mkt-team@$SLUG.service" 2>/dev/null; then
    UNITS+=("mkt-team@$SLUG.service")
  else
    touch "$TEAM_WAITS"
  fi
  # The wiki's 07:00 scan queues new sources for intel's ingest. Scripts only, no keys spent.
  UNITS+=("mkt-wiki-scan@$SLUG.timer")
fi
if [[ "$OUTBOUND" == --outbound ]]; then
  UNITS+=("mkt-score@$SLUG.service" "mkt-pipeline-pull@$SLUG.timer" "mkt-outbound-refresh@$SLUG.timer")
fi
# The daily site-ops pull, committed to main. Every company gets it: with no site.json the unit's
# ExecCondition skips the run, so it costs nothing until web-measure's init registers a site.
UNITS+=("mkt-site-pull@$SLUG.timer")
systemctl daemon-reload
systemctl enable "${UNITS[@]}"
systemctl restart "${UNITS[@]}"

step "Logins for https://$HOST"
# A login is the person's email: the console takes it as who is speaking on the Team page, and the
# team records it beside every request (Caddy passes it on as X-Panel-User). Use the same address
# as the person's Slack account, or an approver's own saves on the Team page raise a card.
make_users() {  # writes Caddy basic_auth lines to $1
  local out="$1" user pw pw2
  : > "$out.tmp"
  while :; do
    read -rp "email (Enter to finish): " user
    if [[ -z "$user" ]]; then
      [[ -s "$out.tmp" ]] && break
      echo "at least one login"; continue
    fi
    user="$(tr '[:upper:]' '[:lower:]' <<<"$user")"
    [[ "$user" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || { echo "a login is an email address"; continue; }
    read -rsp "password: " pw; echo
    read -rsp "again: " pw2; echo
    [[ "$pw" == "$pw2" && -n "$pw" ]] || { echo "did not match"; continue; }
    # --plaintext is briefly visible in this box's process list; the box has one operator.
    printf '%s %s\n' "$user" "$(caddy hash-password --plaintext "$pw")" >> "$out.tmp"
  done
  mv "$out.tmp" "$out"
}
if [[ -f "$USERS_FILE" ]]; then
  echo "keeping existing logins: $(cut -d' ' -f1 "$USERS_FILE" | paste -sd' ' -)"
  if cut -d' ' -f1 "$USERS_FILE" | grep -qv '@'; then
    echo "a login that is not an email can read the console but not write on its Team page: box.sh logins $SLUG replaces them"
  fi
else
  OTHER=""
  for f in /etc/caddy/users/*.users; do
    if [[ -e "$f" && "$f" != */_index.users ]]; then OTHER="$f"; break; fi
  done
  if [[ -n "$OTHER" ]] && read -rp "Copy every login from $(basename "$OTHER" .users), colleagues included? [y/N] " yn && [[ "${yn:-n}" =~ ^[Yy] ]]; then
    cp "$OTHER" "$USERS_FILE"
  else
    make_users "$USERS_FILE"
  fi
fi
chgrp caddy "$USERS_FILE"; chmod 640 "$USERS_FILE"

step "Caddy site $HOST"
"$HERE/write-site.sh" "$SLUG" "$OUTBOUND"
"$HERE/write-index.sh"
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl reload caddy

step "Smoke test"
for _ in $(seq 1 30); do
  curl -fs -o /dev/null "127.0.0.1:$CONSOLE_PORT" && break
  sleep 2
done
echo "console: HTTP $(curl -s -o /dev/null -w '%{http_code}' "127.0.0.1:$CONSOLE_PORT")"
# A new certificate takes a few seconds, so give it a minute before reporting 000.
for _ in $(seq 1 12); do
  code="$(curl -s -o /dev/null -w '%{http_code}' -m 5 "https://$HOST" || true)"
  [[ "$code" != 000 ]] && break
  sleep 5
done
echo "public:  HTTP $code (401 expected; 000 means DNS or the certificate is not ready yet)"
echo
echo "Done. Open https://$HOST and write to the team on its Team page to confirm it end to end."
if [[ -e "$TEAM_WAITS" ]]; then
  echo "team:    waiting for its keys. It starts when you run remote.sh env HOST $SLUG from the company's clone."
elif [[ "$TEAM" == --team ]]; then
  echo "team:    $(systemctl is-active "mkt-team@$SLUG") (its start line appears in #team-log)"
fi
echo
echo "Keys on this box (free calls only; values are never printed):"
sudo -u deploy -H bash -c "cd /srv/$SLUG && /usr/local/bin/uv run --quiet .cline/shared/scripts/gtm.py keys-check" || true
echo "Copy the missing ones from the company's clone on the Mac: remote.sh env HOST $SLUG"
echo "Logs from the Mac: remote.sh logs HOST $SLUG [console|team|sync]"
