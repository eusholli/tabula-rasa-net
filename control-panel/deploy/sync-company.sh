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
# Three commits are on record in /etc/mkt-agents/:
#   <slug>.done  the last commit whose changes were handled: built, restarted, or queued to restart.
#                The next sync diffs against it, not against where the tree happens to be, because
#                the team's publish also moves the tree forward.
#   <slug>.good  the last commit every service was running and healthy on, with nothing queued.
#                A failure goes back here. A service still waiting to restart runs this code.
#   <slug>.dist  the commit the console's live build came from.
#
# Four safety nets:
#   a local commit GitHub lacks is pushed to server-rescue/<time> before the reset
#   the console builds into the build directory it is not serving, and switches only on success
#   a failed build, install or health check resets to the last good commit and names the bad one
#   a restart that would kill live work waits for it, says so once, and is health-checked when
#   it finally happens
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
GOOD="$STATE.good"; DONE="$STATE.done"; DIST="$STATE.dist"; BAD="$STATE.bad"; PIN="$STATE.pin"
PENDING="$STATE.pending"      # units waiting to restart, one per line
PROBE="$STATE.probe"          # present: the team's next restart also runs the sandbox probe
FETCH_FAILED="$STATE.fetch-failed"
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
# The team's publish and mkt-outbound-refresh fetch too, and two fetches at once can collide on
# the ref lock; GitHub can also be down. One retry, then a single message rather than one every
# 15 minutes. A pinned box does not need GitHub, so it carries on.
fetch() { g fetch --quiet origin +refs/heads/main:refs/remotes/origin/main; }
if fetch || { sleep 5; fetch; }; then
  rm -f "$FETCH_FAILED"
elif [[ -z "$TARGET" && ! -f "$PIN" ]]; then
  [[ -f "$FETCH_FAILED" ]] || notify "could not fetch from GitHub, so nothing was synced. The box keeps running what it has, and each sync tries again."
  touch "$FETCH_FAILED"
  exit 0
fi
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
LAST_GOOD="$(cat "$GOOD" 2>/dev/null || true)"
# A box from before .done existed: its .good was written the way .done is now.
HANDLED="$(cat "$DONE" 2>/dev/null || echo "$LAST_GOOD")"
WAITING="$(cat "$PENDING" 2>/dev/null || true)"   # what was queued before this sync

# A commit that already failed here is skipped until GitHub moves past it. The tree goes back to
# the last good commit, even when the team's publish had moved it onto the bad one. A failed pin
# never reaches this: rollback() drops the pin.
if [[ ! -f "$PIN" && "$TARGET" == "$(cat "$BAD" 2>/dev/null)" ]]; then
  echo "origin/main ${TARGET:0:8} failed here before; waiting for a fix to be pushed"
  TARGET="${LAST_GOOD:-$OLD}"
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
# What each service's code is, as path patterns. The console is control-panel/ less the docs,
# the deploy scripts and the two sibling runtimes, which have their own installs. The team reads
# its cards and roster at start, so those count as its code.
CONSOLE_CODE='^control-panel/'
CONSOLE_NOT='^control-panel/(docs|deploy|agent|team)/|\.md$'
# control-panel/package-lock.json is the console's, but the agent and the team run tsx from it:
# the console's install stops and restarts them (below), so it is not listed as their code.
AGENT_CODE='^control-panel/agent/'
TEAM_CODE='^control-panel/team/|^\.cline/agents/|^research/[^/]+/team/roster\.yaml$'
PROBE_CODE='^control-panel/team/|^control-panel/package-lock\.json$'   # the sandbox, the policy, the SDK
SCORE_CODE='^\.cline/shared/scripts/'

# Always succeeds, so `x="$(changed_between ...)"` cannot trip set -e. An unknown commit reads as
# "everything changed", which errs towards a rebuild or restart rather than a stale service.
changed_between() {
  [[ -n "$1" && -n "$2" && "$1" != "$2" ]] || return 0
  g diff --name-only "$1" "$2" 2>/dev/null || echo "control-panel/unknown"
}
code_in() {  # files, unit: is any of these files that unit's code?
  case "$2" in
    mkt-console) echo "$1" | grep -E "$CONSOLE_CODE" | grep -vqE "$CONSOLE_NOT" ;;
    mkt-agent) echo "$1" | grep -qE "$AGENT_CODE" ;;
    mkt-team) echo "$1" | grep -qE "$TEAM_CODE" ;;
    mkt-score) echo "$1" | grep -qE "$SCORE_CODE" ;;
    *) return 1 ;;
  esac
}

# npm ci deletes node_modules first, so it never runs under a process that loads from them.
# control-panel/node_modules is shared: the console runs from it, and so do the agent and the
# team, which take tsx from it. An install there waits until both are idle and stopped.
deps_stale() {  # dir
  local dir="$1"
  [[ -n "$dir" && -f "$dir/package-lock.json" ]] || return 1
  [[ ! -d "$dir/node_modules" || "$(sha256sum "$dir/package-lock.json" | cut -c1-64)" != "$(cat "$dir/node_modules/.mkt-lock" 2>/dev/null)" ]]
}
install_deps() {  # dir
  local dir="$1"
  deps_stale "$dir" || return 0
  as_deploy_in "$dir" "npm ci --no-audit --no-fund --loglevel=error" || return 1
  sha256sum "$dir/package-lock.json" | cut -c1-64 | sudo -u deploy tee "$dir/node_modules/.mkt-lock" >/dev/null
}
dir_of() { case "$1" in mkt-agent) echo "$CP/agent" ;; mkt-team) echo "$CP/team" ;; *) echo "" ;; esac; }

# The console serves from .next-a or .next-b, named by NEXT_DIST_DIR in the company's conf, which
# mkt-console reads. A build goes into the other one, so the live console is never serving a
# half-written build and a failed build leaves it exactly as it was.
live_dist() { local d; d="$(sed -n 's/^NEXT_DIST_DIR=//p' "$CONF" | tail -1)"; echo "${d:-.next}"; }
spare_dist() { [[ "$(live_dist)" == .next-a ]] && echo .next-b || echo .next-a; }
build() {  # the console's Next.js build, into the spare directory; switches only on success
  local next; next="$(spare_dist)"
  rm -rf "${CP:?}/$next"
  as_deploy_in "$CP" "NEXT_DIST_DIR=$next npm run build" || return 1
  if grep -q '^NEXT_DIST_DIR=' "$CONF"; then sed -i "s/^NEXT_DIST_DIR=.*/NEXT_DIST_DIR=$next/" "$CONF"
  else echo "NEXT_DIST_DIR=$next" >> "$CONF"; fi
  g rev-parse HEAD > "$DIST"
}

site_sync() {
  if grep -qE '^site_repo:[[:space:]]*[^[:space:]]' "$CHECKOUT/company_specification.md"; then
    as_deploy_in "$CHECKOUT" "/usr/local/bin/uv run .cline/shared/scripts/gtm.py site-sync" || true
  fi
}

running() { systemctl is-active --quiet "$1@$SLUG"; }
# A stopped service has nothing live to lose, so it counts as idle.
agent_idle() {
  running mkt-agent || return 0
  [[ "$(curl -s -m 5 "127.0.0.1:$AGENT_PORT/health" | jq -r '.sessions // 1' 2>/dev/null)" == 0 ]]
}
team_idle() {
  running mkt-team || return 0
  as_deploy_in "$CP/team" "npm run --silent idle" >/dev/null 2>&1
}
idle_for() { case "$1" in mkt-agent) agent_idle ;; mkt-team) team_idle ;; mkt-console) agent_idle && team_idle ;; *) return 0 ;; esac; }

wait_for() {  # seconds, command...: true once the command succeeds, polling every 2s
  local end=$((SECONDS + $1)); shift
  until "$@"; do (( SECONDS < end )) || return 1; sleep 2; done
}
console_up() { [[ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "127.0.0.1:$CONSOLE_PORT" || true)" =~ ^[234] ]]; }
agent_up() { curl -fs -m 5 "127.0.0.1:$AGENT_PORT/health" >/dev/null; }

# Every service this sync restarted is up and stays up. Prints the reason when it is not.
healthy() {  # units...
  local u pid
  for u in "$@"; do
    case "$u" in
      mkt-console) wait_for 90 console_up || { echo "the console did not answer within 90s"; return 1; } ;;
      mkt-agent) wait_for 60 agent_up || { echo "the agent's /health did not answer within 60s"; return 1; } ;;
      mkt-score) wait_for 30 running mkt-score || { echo "the score endpoint is not running"; return 1; } ;;
      mkt-team)
        wait_for 30 running mkt-team || { echo "the team runtime did not start"; return 1; }
        # Restart=always brings a crashing team straight back, so "active" alone proves nothing.
        # The same process has to be there 20 seconds later.
        pid="$(systemctl show -p MainPID --value "mkt-team@$SLUG")"
        sleep 20
        running mkt-team && [[ "$(systemctl show -p MainPID --value "mkt-team@$SLUG")" == "$pid" ]] || \
          { echo "the team runtime crashed and restarted within 20s of starting"; return 1; }
        if [[ -f "$PROBE" ]]; then
          as_deploy_in "$CP/team" "npm run --silent probe" >&2 || \
            { echo "the sandbox probe failed, so every team run would refuse to start"; return 1; }
        fi
        ;;
    esac
  done
}

RESTARTED=()
restart_unit() {  # unit: install its own dependencies if they changed, then restart it
  local u="$1" dir; dir="$(dir_of "$u")"
  if deps_stale "$dir"; then
    systemctl stop "$u@$SLUG"; STOPPED+=("$u")
    install_deps "$dir" || rollback "npm ci failed for $u"
  fi
  systemctl restart "$u@$SLUG"
  RESTARTED+=("$u")
}

deferred_note() {
  case "$1" in
    mkt-agent) echo "an update for the console agent is waiting for open conversations to close. One closes after 30 minutes nobody uses it, and the update applies then; remote.sh sync HOST $SLUG --restart-now applies it now and ends them." ;;
    mkt-team) echo "an update for the team is waiting for live work to finish. It applies on its own when that work ends; post \`restart\` in #hq to apply it now and stop that work." ;;
    mkt-console) echo "a console update changes npm packages the team and the console agent also run from, so it waits until both are idle. The current console keeps serving; remote.sh sync HOST $SLUG --restart-now applies it now." ;;
  esac
}
queue() {  # unit, already-announced (1/0)
  grep -qx "$1" "$PENDING" 2>/dev/null || echo "$1" >> "$PENDING"
  (( $2 )) || notify "$(deferred_note "$1")"
}

STOPPED=()
rollback() {  # reason
  local bad="$TARGET" pinned="" since u
  echo "$bad" > "$BAD"
  if [[ -f "$PIN" && "$(cat "$PIN")" == "$bad" ]]; then
    rm -f "$PIN" "$PINNED_MARK"
    pinned=" The pin is dropped, so the box follows GitHub main again."
  fi
  if [[ -z "$LAST_GOOD" || "$LAST_GOOD" == "$bad" ]]; then
    for u in "${STOPPED[@]}"; do systemctl start "$u@$SLUG" || true; done
    notify "commit ${bad:0:8} failed ($1) and there is no earlier good commit to go back to. Fix it on your Mac and push.$pinned"
    exit 1
  fi
  g reset --quiet --hard "$LAST_GOOD"
  site_sync
  # Restart only what is not already running the last good commit's code. A service still queued
  # from before this sync was never restarted, so it runs that code already.
  since="$(changed_between "$LAST_GOOD" "$HANDLED")"
  local redo=()
  for u in mkt-agent mkt-team mkt-score; do
    enabled "$u" || continue
    if [[ " ${RESTARTED[*]} ${STOPPED[*]} " == *" $u "* ]] || { ! grep -qx "$u" <<<"$WAITING" && code_in "$since" "$u"; }; then
      redo+=("$u")
    fi
  done
  if deps_stale "$CP"; then
    for u in mkt-agent mkt-team; do if enabled "$u"; then systemctl stop "$u@$SLUG"; fi; done
    install_deps "$CP" || true
    for u in mkt-agent mkt-team; do enabled "$u" && [[ " ${redo[*]} " != *" $u "* ]] && redo+=("$u"); done
  fi
  for u in "${redo[@]}"; do
    install_deps "$(dir_of "$u")" || true
    systemctl restart "$u@$SLUG"
  done
  # The console's live build is from .dist. Rebuild only if that differs from the good commit's.
  local built; built="$(cat "$DIST" 2>/dev/null || echo unknown)"
  if enabled mkt-console && code_in "$(changed_between "$built" "$LAST_GOOD")" mkt-console; then
    if build; then systemctl restart "mkt-console@$SLUG"; else notify "the console could not be rebuilt on ${LAST_GOOD:0:8} either, so it keeps serving the build it has."; fi
  fi
  rm -f "$PENDING" "$PROBE"
  echo "$LAST_GOOD" > "$DONE"
  notify "commit ${bad:0:8} failed here ($1), so the box went back to ${LAST_GOOD:0:8} and keeps running. Fix it on your Mac and push; the next sync tries again.$pinned"
  exit 1
}

# ---- move ----------------------------------------------------------------------------------
if [[ "$TARGET" != "$OLD" ]]; then
  g reset --quiet --hard "$TARGET"
  echo "moved ${OLD:0:8} -> ${TARGET:0:8}"
  site_sync
fi

FIRST=0; CHANGED=""
if [[ -z "$HANDLED" ]]; then
  FIRST=1   # nothing on record yet: build, and check every service
elif [[ "$TARGET" != "$HANDLED" ]]; then
  CHANGED="$(changed_between "$HANDLED" "$TARGET")"
  echo "deploying ${HANDLED:0:8} -> ${TARGET:0:8} ($(echo "$CHANGED" | grep -c . || true) files changed)"
fi
if [[ -n "$CHANGED" ]] && echo "$CHANGED" | grep -qE "$PROBE_CODE"; then touch "$PROBE"; fi
# Not installed from here: the box-wide copies serve every company, and companies can be on
# different engine versions. The operator installs them on purpose.
if echo "$CHANGED" | grep -qE '^control-panel/deploy/(systemd/|[^/]+\.sh$)'; then
  notify "the deploy scripts or unit templates changed in this push. They are shared by the whole box, so run remote.sh units HOST from your Mac to install them."
fi

# What needs a restart: this sync's changes and whatever was already queued. A unit queued
# earlier was announced then, so it waits again without a second message.
WANT=()
for u in mkt-console mkt-agent mkt-team; do
  enabled "$u" || continue
  if (( FIRST )) && [[ $u == mkt-console ]] || grep -qx "$u" <<<"$WAITING" || code_in "$CHANGED" "$u"; then WANT+=("$u"); fi
done
rm -f "$PENDING"
was_queued() { grep -qx "$1" <<<"$WAITING" && echo 1 || echo 0; }
wants() { [[ " ${WANT[*]} " == *" $1 "* ]]; }

# ---- the console ---------------------------------------------------------------------------
# A change to the shared packages goes through here even on a box without the console.
if deps_stale "$CP" && ! wants mkt-console; then WANT+=(mkt-console); fi
if wants mkt-console; then
  if deps_stale "$CP" && ! (( RESTART_NOW )) && ! idle_for mkt-console; then
    queue mkt-console "$(was_queued mkt-console)"
  else
    if deps_stale "$CP"; then
      # The agent and the team run from these packages too: stop them for the install, and
      # restart them on the new ones below.
      for u in mkt-agent mkt-team; do
        if enabled "$u" && running "$u"; then systemctl stop "$u@$SLUG"; STOPPED+=("$u"); fi
        enabled "$u" && ! wants "$u" && WANT+=("$u")
      done
      install_deps "$CP" || rollback "npm ci failed for the console"
    fi
    if enabled mkt-console; then
      build || rollback "the console build failed"
      systemctl restart "mkt-console@$SLUG"
      RESTARTED+=(mkt-console)
    fi
  fi
fi
if enabled mkt-score && { (( FIRST )) || code_in "$CHANGED" mkt-score || [[ " ${RESTARTED[*]} " == *" mkt-console "* ]]; }; then
  systemctl restart "mkt-score@$SLUG"; RESTARTED+=(mkt-score)
fi

# ---- the agent and the team ----------------------------------------------------------------
for u in mkt-agent mkt-team; do
  wants "$u" || continue
  if [[ " ${STOPPED[*]} " == *" $u "* ]] || (( RESTART_NOW )) || idle_for "$u"; then
    restart_unit "$u"
  else
    queue "$u" "$(was_queued "$u")"
  fi
done

# ---- check -----------------------------------------------------------------------------------
CHECK=("${RESTARTED[@]}")
if (( FIRST )); then
  CHECK=()
  for u in mkt-console mkt-agent mkt-team mkt-score; do if enabled "$u"; then CHECK+=("$u"); fi; done
fi
if (( ${#CHECK[@]} )); then
  REASON="$(healthy "${CHECK[@]}")" || rollback "$REASON"
  [[ " ${CHECK[*]} " == *" mkt-team "* ]] && rm -f "$PROBE"
fi
echo "$TARGET" > "$DONE"
if [[ -s "$PENDING" ]]; then
  echo "handled ${TARGET:0:8}; waiting to restart: $(paste -sd' ' "$PENDING")"
else
  echo "$TARGET" > "$GOOD"
  rm -f "$BAD"
  echo "good: ${TARGET:0:8}"
fi
