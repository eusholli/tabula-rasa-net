#!/usr/bin/env bash
# Make one company's checkout match GitHub main, then rebuild and restart what changed.
# mkt-sync@<slug>.timer runs it every 15 minutes; remote.sh sync runs it at once.
#
#   sync-company.sh <slug>                 follow GitHub main (does nothing while pinned)
#   sync-company.sh <slug> --target <sha>  go to that commit and pin there (remote.sh rollback)
#   sync-company.sh <slug> --unpin         drop the pin and follow GitHub main again
#   sync-company.sh <slug> --restart-now   also restart services that were waiting on live work
#
# GitHub is the master. The checkout is reset to origin/main, never merged with it, so this
# script cannot meet a merge conflict. A reset changes tracked files only: .env, control-panel/data/,
# the caches, every ignored work/ and raw/ folder and any untracked transcript stay as they are.
# There is no git clean and no git checkout here (control-panel invariant 6).
#
# It compares against the commit last deployed (/etc/mkt-agents/<slug>.good), not against where
# the tree happens to be: the team's publish also moves the tree forward, and the build and
# restarts for what that brought in still have to happen here.
#
# Three safety nets:
#   a local commit GitHub lacks is pushed to server-rescue/<time> before the reset
#   a build or health failure resets to the last good commit and names the bad one in #team-log
#   a restart that would kill live work waits for it, and says so once in #team-log
set -euo pipefail

SLUG="${1:?usage: sync-company.sh <slug> [--target <sha> | --unpin | --restart-now]}"
shift
TARGET=""; UNPIN=0; RESTART_NOW=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="${2:?--target needs a commit}"; shift 2 ;;
    --unpin) UNPIN=1; shift ;;
    --restart-now) RESTART_NOW=1; shift ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done

[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
CONF="/etc/mkt-agents/$SLUG.env"
[[ -f "$CONF" ]] || { echo "no company '$SLUG' on this box" >&2; exit 1; }
# remote.sh pause stopped the team and the agent. A sync would restart them for a team/ or agent/
# change, and its health check would then find the paused agent silent and roll the box back.
# remote.sh resume clears the mark and syncs.
if [[ -e "/etc/mkt-agents/$SLUG.paused" ]]; then
  echo "$SLUG is paused, so nothing was synced. remote.sh resume HOST $SLUG syncs and starts it again."
  exit 0
fi
CHECKOUT="/srv/$SLUG"
CP="$CHECKOUT/control-panel"
STATE="/etc/mkt-agents/$SLUG"
GOOD="$STATE.good"; BAD="$STATE.bad"; PIN="$STATE.pin"; PENDING="$STATE.pending"
PINNED_MARK="$CHECKOUT/.git/mkt-pinned"   # tells the team's publish to leave the tree alone
CONSOLE_PORT="$(sed -n 's/^CONSOLE_PORT=//p' "$CONF")"
AGENT_PORT="$(sed -n 's/^AGENT_PORT=//p' "$CONF")"

g() { sudo -u deploy -H git -C "$CHECKOUT" "$@"; }
as_deploy_in() { local dir="$1"; shift; sudo -u deploy -H bash -c "cd '$dir' && $*"; }
enabled() { systemctl is-enabled --quiet "$1@$SLUG.${2:-service}" 2>/dev/null; }

# One line to #team-log, using the company's own bot token and channel. Best effort.
notify() {
  echo "$1"
  local token rslug chan
  token="$(sed -n 's/^SLACK_BOT_TOKEN=//p' "$CHECKOUT/.env" 2>/dev/null | tail -1 | tr -d "\"'")"
  rslug="$(sed -n 's/^slug:[[:space:]]*//p' "$CHECKOUT/company_specification.md" 2>/dev/null | head -1 | tr -d "\"' ")"
  chan="$(sed -n 's/^[[:space:]]*team-log:[[:space:]]*//p' "$CHECKOUT/research/$rslug/team/roster.yaml" 2>/dev/null | head -1 | tr -d "\"' ")"
  [[ -n "$token" && -n "$chan" ]] || return 0
  curl -s -m 10 -H "Authorization: Bearer $token" -H 'Content-type: application/json; charset=utf-8' \
    --data "$(jq -nc --arg c "$chan" --arg t ":gear: server, $SLUG: $1" '{channel:$c,text:$t}')" \
    https://slack.com/api/chat.postMessage >/dev/null || true
}

# Every writer of this checkout (this script and the team's publish) takes this lock first, so
# two of them never move the tree at once.
LOCK="$CHECKOUT/.git/mkt-tree.lock"
[[ -e "$LOCK" ]] || install -m 664 -o deploy -g deploy /dev/null "$LOCK"
exec 9<"$LOCK"
flock -w 600 9 || { echo "another sync holds the lock" >&2; exit 1; }

[[ "$(g symbolic-ref --quiet HEAD || true)" == refs/heads/main ]] || {
  notify "the checkout is not on main, so nothing was synced. Someone switched branches on the box; switch it back to main there."
  exit 1
}

# ---- where to go -------------------------------------------------------------------------
if (( UNPIN )); then rm -f "$PIN" "$PINNED_MARK"; fi
g fetch --quiet origin +refs/heads/main:refs/remotes/origin/main
if [[ -n "$TARGET" ]]; then
  TARGET="$(g rev-parse --verify --quiet "$TARGET^{commit}")" || { echo "no such commit here: run remote.sh sync first if it is new" >&2; exit 1; }
  echo "$TARGET" > "$PIN"
elif [[ -f "$PIN" ]]; then
  TARGET="$(cat "$PIN")"
else
  TARGET="$(g rev-parse origin/main)"
fi
if [[ -f "$PIN" ]]; then touch "$PINNED_MARK"; fi
OLD="$(g rev-parse HEAD)"
DEPLOYED="$(cat "$GOOD" 2>/dev/null || true)"

# A commit that already failed here is skipped until GitHub moves past it. The tree goes back to
# the last good commit, even when the team's publish had moved it onto the bad one.
if [[ ! -f "$PIN" && "$TARGET" == "$(cat "$BAD" 2>/dev/null)" ]]; then
  echo "origin/main ${TARGET:0:8} failed here before; waiting for a fix to be pushed"
  TARGET="${DEPLOYED:-$OLD}"
fi

# ---- rescue anything only this box has ---------------------------------------------------
LOCAL_ONLY="$(g rev-list --count "refs/remotes/origin/main..HEAD")"
if [[ "$LOCAL_ONLY" -gt 0 && "$TARGET" != "$OLD" ]] && ! g merge-base --is-ancestor HEAD "$TARGET"; then
  RESCUE="server-rescue/$(date -u +%Y%m%d-%H%M%S)"
  if g push --quiet origin "HEAD:refs/heads/$RESCUE"; then
    notify "$LOCAL_ONLY commit(s) on the box were not on GitHub. They are saved as branch $RESCUE before the box follows main. Merge it on your Mac if you want them."
  else
    notify "$LOCAL_ONLY commit(s) on the box are not on GitHub and could not be pushed, so nothing was synced. Check the deploy key."
    exit 1
  fi
fi

# ---- helpers -----------------------------------------------------------------------------
# npm ci deletes node_modules first, so it runs only when the lockfile changed (or nothing is
# installed yet), and for the agent and the team only just before their restart, never under a
# process that is still serving.
install_deps() {  # dir
  local dir="$1" want have
  [[ -n "$dir" && -f "$dir/package-lock.json" ]] || return 0
  want="$(sha256sum "$dir/package-lock.json" | cut -c1-64)"
  have="$(cat "$dir/node_modules/.mkt-lock" 2>/dev/null || true)"
  if [[ -d "$dir/node_modules" && "$want" == "$have" ]]; then return 0; fi
  as_deploy_in "$dir" "npm ci --no-audit --no-fund --loglevel=error" || return 1
  echo "$want" | sudo -u deploy tee "$dir/node_modules/.mkt-lock" >/dev/null
}
dir_of() { case "$1" in mkt-agent) echo "$CP/agent" ;; mkt-team) echo "$CP/team" ;; *) echo "" ;; esac; }

build() {  # the console: its dependencies and the Next.js build
  install_deps "$CP" || return 1
  as_deploy_in "$CP" "npm run build" || return 1
}

site_sync() {
  if grep -qE '^site_repo:[[:space:]]*[^[:space:]]' "$CHECKOUT/company_specification.md"; then
    as_deploy_in "$CHECKOUT" "/usr/local/bin/uv run .cline/shared/scripts/gtm.py site-sync" || true
  fi
}

agent_idle() {
  [[ "$(curl -s -m 5 "127.0.0.1:$AGENT_PORT/health" | jq -r '.sessions // 1' 2>/dev/null)" == 0 ]]
}
team_idle() {
  as_deploy_in "$CP/team" "npm run --silent idle" >/dev/null 2>&1
}

healthy() {  # every enabled service is up and answering
  local code
  sleep 5
  if enabled mkt-console; then
    code="$(curl -s -m 10 -o /dev/null -w '%{http_code}' "127.0.0.1:$CONSOLE_PORT" || true)"
    [[ "$code" =~ ^[234] ]] || { echo "console answered HTTP ${code:-none}"; return 1; }
  fi
  if enabled mkt-agent; then
    curl -fs -m 10 "127.0.0.1:$AGENT_PORT/health" >/dev/null || { echo "agent /health did not answer"; return 1; }
  fi
  if enabled mkt-team; then
    sleep 10
    systemctl is-active --quiet "mkt-team@$SLUG" || { echo "team runtime is not running"; return 1; }
  fi
}

# Install, restart and check one service now, or record it as waiting when it is busy.
restart_or_defer() {  # unit, idle-check, already-announced (1/0)
  local unit="$1" idle="$2" quiet="$3"
  enabled "$unit" || return 0
  if (( RESTART_NOW )) || "$idle"; then
    if ! install_deps "$(dir_of "$unit")"; then
      echo "$unit" >> "$PENDING"
      notify "npm ci failed for $unit, so it was not restarted and keeps running the code it has. The next sync tries again."
      return 0
    fi
    systemctl restart "$unit@$SLUG"
    sleep 10
    systemctl is-active --quiet "$unit@$SLUG" || \
      notify "$unit did not stay up after its restart on ${TARGET:0:8}. remote.sh logs HOST $SLUG ${unit#mkt-} shows why; remote.sh rollback HOST $SLUG <sha> goes back."
  else
    echo "$unit" >> "$PENDING"
    if (( ! quiet )); then
      notify "an update for $unit is waiting for live work to finish. It applies on its own when that work ends; post \`restart\` in #hq to apply it now and stop that work."
    fi
  fi
}

rollback() {  # reason
  local bad="$TARGET"
  echo "$bad" > "$BAD"
  if [[ -z "$DEPLOYED" || "$DEPLOYED" == "$bad" ]]; then
    notify "commit ${bad:0:8} failed ($1) and there is no earlier good commit to go back to. Fix it on your Mac and push."
    exit 1
  fi
  g reset --quiet --hard "$DEPLOYED"
  site_sync
  build || true
  for u in mkt-agent mkt-team; do
    if enabled "$u"; then install_deps "$(dir_of "$u")" || true; fi
  done
  for u in mkt-console mkt-agent mkt-score mkt-team; do
    if enabled "$u"; then systemctl restart "$u@$SLUG"; fi
  done
  rm -f "$PENDING"
  notify "commit ${bad:0:8} failed here ($1), so the box went back to ${DEPLOYED:0:8} and keeps running. Fix it on your Mac and push; the next sync tries again."
  exit 1
}

# ---- move, build, restart ----------------------------------------------------------------
if [[ "$TARGET" != "$OLD" ]]; then
  g reset --quiet --hard "$TARGET"
  echo "moved ${OLD:0:8} -> ${TARGET:0:8}"
  site_sync
fi

CHANGED=""; NEEDS_BUILD=0
if [[ -z "$DEPLOYED" ]]; then
  NEEDS_BUILD=1   # nothing on record yet, so build and check everything
elif [[ "$TARGET" != "$DEPLOYED" ]]; then
  CHANGED="$(g diff --name-only "$DEPLOYED" "$TARGET")"
  echo "deploying ${DEPLOYED:0:8} -> ${TARGET:0:8} ($(echo "$CHANGED" | grep -c . || true) files changed)"
fi
touches() { echo "$CHANGED" | grep -qE "$1"; }
# The console's own code: control-panel/ less the docs, the deploy scripts and the two sibling
# runtimes, which have their own installs and restarts below.
if [[ -n "$CHANGED" ]] && echo "$CHANGED" | grep -E '^control-panel/' | grep -vqE '^control-panel/(docs|deploy|agent|team)/|\.md$'; then
  NEEDS_BUILD=1
fi

if (( NEEDS_BUILD )); then
  build || rollback "npm ci or the build failed"
  if enabled mkt-console; then systemctl restart "mkt-console@$SLUG"; fi
  if enabled mkt-score; then systemctl restart "mkt-score@$SLUG"; fi
fi

NEW_WAIT=""
if [[ -n "$CHANGED" ]]; then
  if touches '^control-panel/agent/'; then NEW_WAIT+=" mkt-agent"; fi
  # The team reads its cards and roster at start, so those changes need a restart too.
  if touches '^control-panel/team/|^\.cline/agents/|^research/[^/]+/team/roster\.yaml$'; then NEW_WAIT+=" mkt-team"; fi
  # Not installed from here: the box-wide copies serve every company, and companies can be on
  # different engine versions. The operator installs them on purpose.
  if touches '^control-panel/deploy/(systemd/|[^/]+\.sh$)'; then
    notify "the deploy scripts or unit templates changed in this push. They are shared by the whole box, so run remote.sh units HOST from your Mac to install them."
  fi
fi
# Restart what is waiting, this run's changes and earlier ones, now or once it is idle. A unit that
# was already waiting was announced then, so it waits again without a second message.
WAITING="$(cat "$PENDING" 2>/dev/null || true)"
rm -f "$PENDING"
for u in mkt-agent mkt-team; do
  was=0; grep -qx "$u" <<<"$WAITING" && was=1
  [[ $was == 1 || " $NEW_WAIT " == *" $u "* ]] || continue
  case "$u" in
    mkt-agent) restart_or_defer mkt-agent agent_idle "$was" ;;
    mkt-team) restart_or_defer mkt-team team_idle "$was" ;;
  esac
done

if (( NEEDS_BUILD )) || [[ "$TARGET" != "$DEPLOYED" ]]; then
  REASON="$(healthy)" || rollback "$REASON"
  echo "$TARGET" > "$GOOD"
  rm -f "$BAD"
  echo "good: ${TARGET:0:8}"
fi
