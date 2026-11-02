#!/usr/bin/env bash
# The day-to-day operations on the box, one subcommand each. remote.sh calls it from the Mac with
# sudo; nobody needs to log in to run it. None of them edits a company's checkout.
#
#   box.sh status [slug]              services, last good commit, pin and waiting restarts
#   box.sh logs <slug> [unit] [-f]    unit: console, agent, team, sync, score (default team)
#   box.sh secret <slug> <NAME>       reads the value on stdin, writes .env, restarts what reads it
#   box.sh pause <slug>               stops the team, the agent and the sync timer at once
#   box.sh resume <slug>              starts them again, drops any pin and syncs
#   box.sh rollback <slug> <sha>      goes to that commit and stays there until resume
#   box.sh sync <slug> [--restart-now]
#   box.sh units                      installs the unit templates and deploy scripts from here
#   box.sh backup                     writes a tarball of what the repo cannot rebuild to stdout
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB=/usr/local/lib/mkt-agents
CMD="${1:?usage: box.sh status|logs|secret|pause|resume|rollback|sync|units|backup ...}"
shift

company() {  # validate a slug and that it is set up here
  [[ "${1:-}" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "bad company slug '${1:-}'" >&2; exit 2; }
  [[ -f "/etc/mkt-agents/$1.env" ]] || { echo "no company '$1' on this box" >&2; exit 1; }
}
enabled() { systemctl is-enabled --quiet "$1" 2>/dev/null; }
slugs() { for f in /etc/mkt-agents/*.env; do [[ -e "$f" ]] && basename "$f" .env; done; }

case "$CMD" in
status)
  list="${1:-}"; [[ -n "$list" ]] && company "$list"
  for s in ${list:-$(slugs)}; do
    echo "== $s"
    for u in "mkt-console@$s" "mkt-agent@$s" "mkt-team@$s" "mkt-score@$s" "mkt-sync@$s.timer"; do
      if enabled "$u"; then printf '  %-24s %s\n' "$u" "$(systemctl is-active "$u" || true)"; fi
    done
    st="/etc/mkt-agents/$s"
    printf '  checkout   %s\n' "$(sudo -u deploy git -C "/srv/$s" log -1 --format='%h %cr: %s' 2>/dev/null || echo none)"
    [[ -f "$st.good" ]] && printf '  last good  %s\n' "$(cut -c1-8 "$st.good")"
    [[ -f "$st.done" && "$(cat "$st.done")" != "$(cat "$st.good" 2>/dev/null)" ]] && \
      printf '  handled    %s (not proven good until the waiting restarts pass their check)\n' "$(cut -c1-8 "$st.done")"
    [[ -f "$st.dist" ]] && printf '  console    built from %s, serving %s\n' "$(cut -c1-8 "$st.dist")" \
      "$(sed -n 's/^NEXT_DIST_DIR=//p' "$st.env" | tail -1)"
    [[ -f "$st.pin" ]] && printf '  PINNED at  %s (remote.sh resume to follow GitHub again)\n' "$(cut -c1-8 "$st.pin")"
    [[ -f "$st.bad" ]] && printf '  failed     %s (skipped until a newer push)\n' "$(cut -c1-8 "$st.bad")"
    [[ -s "$st.pending" ]] && printf '  waiting    %s (restart when live work ends, then health-checked)\n' "$(paste -sd' ' "$st.pending")"
  done
  free -h | sed -n '1,2p'
  ;;
logs)
  company "${1:-}"; s="$1"; unit="${2:-team}"; follow=""
  [[ "${3:-}" == -f || "$unit" == -f ]] && follow=-f
  [[ "$unit" == -f ]] && unit=team
  case "$unit" in console|agent|team|sync|score|chat-collect) ;; *) echo "unit is console, agent, team, sync or score" >&2; exit 2 ;; esac
  journalctl -u "mkt-$unit@$s" -n 200 --no-pager $follow
  ;;
secret)
  company "${1:-}"; s="$1"; name="${2:-}"
  [[ "$name" =~ ^[A-Z][A-Z0-9_]*$ ]] || { echo "secret names look like ANTHROPIC_API_KEY" >&2; exit 2; }
  IFS= read -r value || true
  dotenv="/srv/$s/.env"
  sed -i "/^$name=/d" "$dotenv"
  if [[ -n "$value" ]]; then printf '%s=%s\n' "$name" "$value" >> "$dotenv"; echo "$name set"; else echo "$name removed"; fi
  chown deploy:deploy "$dotenv"; chmod 600 "$dotenv"
  # Each service reads .env when it starts. Restarting the team stops live runs; their cards say so.
  for u in "mkt-agent@$s" "mkt-team@$s" "mkt-score@$s"; do
    if enabled "$u"; then systemctl restart "$u"; echo "restarted $u"; fi
  done
  ;;
pause)
  company "${1:-}"; s="$1"
  systemctl stop "mkt-sync@$s.timer" "mkt-team@$s" "mkt-agent@$s"
  touch "/etc/mkt-agents/$s.paused"   # sync-company.sh does nothing while this is here
  echo "$s paused: team, agent and sync are stopped until remote.sh resume. The console still shows the dashboard."
  ;;
resume)
  company "${1:-}"; s="$1"
  rm -f "/etc/mkt-agents/$s.paused"
  # --restart-now: the agent and team are stopped, so there is no live work to wait for.
  # A failed sync has already rolled back to the last good commit, and the company is still
  # resumed, so everything below runs either way; the timer retries on the next push.
  rc=0; "$LIB/sync-company.sh" "$s" --unpin --restart-now || rc=$?
  for u in "mkt-agent@$s" "mkt-team@$s"; do
    if enabled "$u"; then systemctl start "$u"; fi
  done
  systemctl start "mkt-sync@$s.timer"
  if (( rc )); then echo "$s resumed on the last good commit; the sync failed (above)"; exit "$rc"; fi
  echo "$s resumed and following GitHub main"
  ;;
rollback)
  company "${1:-}"; s="$1"; sha="${2:?rollback needs a commit}"
  [[ ! -e "/etc/mkt-agents/$s.paused" ]] || {
    echo "$s is paused. A rollback restarts the team and the agent, so run remote.sh resume HOST $s first." >&2; exit 1; }
  "$LIB/sync-company.sh" "$s" --target "$sha" --restart-now
  echo "$s is pinned at ${sha:0:8}. New commits on GitHub are not applied here until remote.sh resume."
  echo "The team keeps running on this commit; work you approve still goes to GitHub."
  ;;
sync)
  company "${1:-}"; "$LIB/sync-company.sh" "$@"
  ;;
units)
  install -m 644 "$HERE"/systemd/mkt-*@.service "$HERE"/systemd/mkt-*@.timer /etc/systemd/system/
  install -d -m 755 "$LIB"
  install -m 755 "$HERE"/*.sh "$LIB"/
  systemctl daemon-reload
  echo "unit templates and deploy scripts installed; running services keep going until their next restart"
  ;;
backup)
  # Everything here that GitHub does not hold. The checkouts themselves are not included.
  paths=(/etc/mkt-agents /etc/caddy/users /home/deploy/.ssh)
  # Per company: .env, and the team's trusted routes, cost log and request log (not the
  # worktrees, caches or pid files, which rebuild themselves).
  for s in $(slugs); do
    [[ -f "/srv/$s/.env" ]] && paths+=("/srv/$s/.env")
    for p in /srv/"$s"/control-panel/data/team/*.json*; do [[ -e "$p" ]] && paths+=("$p"); done
  done
  tar czf - "${paths[@]}"
  ;;
*) echo "unknown command $CMD" >&2; exit 2 ;;
esac
