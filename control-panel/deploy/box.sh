#!/usr/bin/env bash
# The day-to-day operations on the box, one subcommand each. remote.sh calls it from the Mac with
# sudo; nobody needs to log in to run it. None of them edits a company's checkout.
#
#   box.sh status [slug]              services, last good commit, pin and waiting restarts
#   box.sh logs <slug> [unit] [-f]    unit: console, team, sync, score (default team)
#   box.sh secret <slug> <NAME>       reads the value on stdin, writes .env, restarts what reads it
#   box.sh env <slug> [--overwrite]   merges keys from stdin (remote.sh env) into .env
#   box.sh keys <slug>                checks every key in .env with free calls (gtm.py keys-check)
#   box.sh pause <slug>               stops the team and the sync timer at once
#   box.sh resume <slug>              starts them again, drops any pin and syncs
#   box.sh rollback <slug> <sha>      goes to that commit and stays there until resume
#   box.sh sync <slug> [--restart-now]
#   box.sh units                      installs the unit templates and deploy scripts from here
#   box.sh logins <slug>              replaces the console's logins, one email per person
#   box.sh retire-console <slug>      last collect of the old strategy chat, then removes its units
#   box.sh backup                     writes a tarball of what the repo cannot rebuild to stdout
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB=/usr/local/lib/mkt-agents
CMD="${1:?usage: box.sh status|logs|secret|env|keys|pause|resume|rollback|sync|units|logins|retire-console|backup ...}"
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
    for u in "mkt-console@$s" "mkt-team@$s" "mkt-score@$s" "mkt-sync@$s.timer"; do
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
    [[ -e "$st.team-waits" ]] && printf '  team       waiting for its keys (remote.sh env HOST %s starts it)\n' "$s"
    [[ -s "$st.pending" ]] && printf '  waiting    %s (restart when live work ends, then health-checked)\n' "$(paste -sd' ' "$st.pending")"
  done
  free -h | sed -n '1,2p'
  ;;
logs)
  company "${1:-}"; s="$1"; unit="${2:-team}"; follow=""
  [[ "${3:-}" == -f || "$unit" == -f ]] && follow=-f
  [[ "$unit" == -f ]] && unit=team
  case "$unit" in console|team|sync|score) ;; *) echo "unit is console, team, sync or score" >&2; exit 2 ;; esac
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
  for u in "mkt-team@$s" "mkt-score@$s"; do
    if enabled "$u"; then systemctl restart "$u"; echo "restarted $u"; fi
  done
  ;;
env)
  # stdin: NAME=<base64 value> lines, and @GSC_JSON=<base64 file> for the Search Console key,
  # from remote.sh env. A key the box lacks is added; one it holds with another value is kept
  # unless --overwrite, since the box may hold its own on purpose (its own Slack app, say).
  # Only key names are printed, never a value.
  company "${1:-}"; s="$1"; over=0; [[ "${2:-}" == --overwrite ]] && over=1
  dotenv="/srv/$s/.env"; keys_dir="$(getent passwd deploy | cut -d: -f6)/keys"
  install -d -m 700 -o deploy -g deploy "$keys_dir"
  payload="$(mktemp)"; chmod 600 "$payload"; cat > "$payload"
  rc=0; changed="$(python3 - "$payload" "$dotenv" "$keys_dir/$s-gsc.json" "$over" <<'PY'
import base64, os, re, sys
payload, dotenv, gsc_path, over = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] == "1"
def value(raw):
    """A .env value as python-dotenv reads it: quoted (escapes inside double quotes), or bare
    with any # comment cut."""
    raw = raw.strip()
    if raw[:1] in ("'", '"'):
        q, out, i = raw[0], [], 1
        while i < len(raw):
            c = raw[i]
            if q == '"' and c == "\\" and i + 1 < len(raw):
                out.append(raw[i + 1]); i += 2; continue
            if c == q:
                return "".join(out)
            out.append(c); i += 1
        return raw
    return re.sub(r"(^|\s+)#.*$", "", raw).strip()
def parse(line):
    m = re.match(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$", line)
    return (m.group(1), value(m.group(2))) if m else (None, None)
def fmt(v, k):
    # Single quotes where needed: the team's parser, systemd and python-dotenv all take them
    # literally. None of them reads escapes the same way, so a value holding both quote marks
    # is refused rather than written in a form one of them would misread.
    if re.fullmatch(r"[A-Za-z0-9_./:@+,=-]*", v):
        return v
    if "'" not in v:
        return "'" + v + "'"
    if '"' not in v and "$" not in v and "\\" not in v:
        return '"' + v + '"'
    raise SystemExit(f"{k} holds characters no .env reader agrees on; set it with remote.sh secret")
lines = open(dotenv).read().splitlines() if os.path.exists(dotenv) else []
have = {}
for i, l in enumerate(lines):
    k, v = parse(l)
    if k:
        have[k] = (i, v)
incoming = {}
for l in open(payload).read().splitlines():
    k, _, b = l.partition("=")
    if k:
        incoming[k] = base64.b64decode(b).decode()
added, replaced, kept, same = [], [], [], []
if "@GSC_JSON" in incoming:
    blob = incoming.pop("@GSC_JSON").encode()
    old = open(gsc_path, "rb").read() if os.path.exists(gsc_path) else None
    if old != blob:
        fd = os.open(gsc_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        os.write(fd, blob); os.close(fd)
    cur = have.get("GSC_SERVICE_ACCOUNT_FILE", (None, ""))[1]
    incoming.pop("GSC_SERVICE_ACCOUNT_FILE", None)
    # A box path that works is the box's own; a Mac path or a missing file is replaced.
    if cur and cur != gsc_path and os.path.isfile(cur) and not over:
        kept.append("GSC_SERVICE_ACCOUNT_FILE")
    elif cur != gsc_path:
        line = f"GSC_SERVICE_ACCOUNT_FILE={gsc_path}"
        if "GSC_SERVICE_ACCOUNT_FILE" in have:
            lines[have["GSC_SERVICE_ACCOUNT_FILE"][0]] = line; replaced.append("GSC_SERVICE_ACCOUNT_FILE")
        else:
            lines.append(line); added.append("GSC_SERVICE_ACCOUNT_FILE")
    elif old != blob:
        replaced.append("GSC_SERVICE_ACCOUNT_FILE (the JSON file)")
    else:
        same.append("GSC_SERVICE_ACCOUNT_FILE")
for k, v in incoming.items():
    if k in have:
        if have[k][1] == v:
            same.append(k); continue
        if not over and have[k][1]:
            kept.append(k); continue
        lines[have[k][0]] = f"{k}={fmt(v, k)}"; replaced.append(k)
    else:
        lines.append(f"{k}={fmt(v, k)}"); added.append(k)
only_box = sorted(k for k in have if k not in incoming and k != "GSC_SERVICE_ACCOUNT_FILE")
with open(dotenv, "w") as f:
    f.write("\n".join(lines) + "\n")
for label, ks in (("added", added), ("replaced", replaced), ("unchanged", same),
                  ("kept the box's value (remote.sh env --overwrite replaces it)", kept),
                  ("only on the box, kept", only_box)):
    if ks:
        print(f"  {label}: {' '.join(ks)}", file=sys.stderr)
print(1 if added or replaced else 0)
PY
)" || rc=$?
  rm -f "$payload"
  (( rc == 0 )) || { echo "could not merge the keys; .env is unchanged" >&2; exit 1; }
  chown deploy:deploy "$dotenv"; chmod 600 "$dotenv"
  if [[ -f "$keys_dir/$s-gsc.json" ]]; then chown deploy:deploy "$keys_dir/$s-gsc.json"; chmod 600 "$keys_dir/$s-gsc.json"; fi
  if [[ "$changed" == 1 ]]; then
    # Each service reads .env when it starts. Restarting the team stops live runs; their cards say so.
    for u in "mkt-team@$s" "mkt-score@$s"; do
      if enabled "$u"; then systemctl restart "$u"; echo "restarted $u"; fi
    done
  fi
  # A team add-company.sh held back for its keys starts now that they are here.
  if [[ -e "/etc/mkt-agents/$s.team-waits" ]]; then
    if [[ -e "/etc/mkt-agents/$s.paused" ]]; then
      echo "the team has its keys; $s is paused, so it starts with remote.sh resume"
      systemctl enable --quiet "mkt-team@$s"
    else
      systemctl enable --now --quiet "mkt-team@$s"
      echo "started mkt-team@$s: its start line in #team-log names any key still unset"
    fi
    rm -f "/etc/mkt-agents/$s.team-waits"
  fi
  ;;
keys)
  # The operator's command, so it runs outside the team sandbox and its vendor host block.
  company "${1:-}"; s="$1"
  sudo -u deploy -H bash -c "cd /srv/$s && /usr/local/bin/uv run --quiet .cline/shared/scripts/gtm.py keys-check"
  ;;
pause)
  company "${1:-}"; s="$1"
  systemctl stop "mkt-sync@$s.timer" "mkt-team@$s"
  touch "/etc/mkt-agents/$s.paused"   # sync-company.sh does nothing while this is here
  echo "$s paused: team and sync are stopped until remote.sh resume. The console still shows the dashboard."
  ;;
resume)
  company "${1:-}"; s="$1"
  rm -f "/etc/mkt-agents/$s.paused"
  # --restart-now: the team is stopped, so there is no live work to wait for.
  # A failed sync has already rolled back to the last good commit, and the company is still
  # resumed, so everything below runs either way; the timer retries on the next push.
  rc=0; "$LIB/sync-company.sh" "$s" --unpin --restart-now || rc=$?
  if enabled "mkt-team@$s"; then systemctl start "mkt-team@$s"; fi
  systemctl start "mkt-sync@$s.timer"
  if (( rc )); then echo "$s resumed on the last good commit; the sync failed (above)"; exit "$rc"; fi
  echo "$s resumed and following GitHub main"
  ;;
rollback)
  company "${1:-}"; s="$1"; sha="${2:?rollback needs a commit}"
  [[ ! -e "/etc/mkt-agents/$s.paused" ]] || {
    echo "$s is paused. A rollback restarts the team, so run remote.sh resume HOST $s first." >&2; exit 1; }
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
  # The console reads its proof file in /etc/mkt-agents (write-site.sh), so deploy passes through.
  chown root:deploy /etc/mkt-agents; chmod 710 /etc/mkt-agents
  systemctl daemon-reload
  # A unit every company gets (add-company.sh) reaches a company added before it existed here.
  for s in $(slugs); do systemctl enable --now --quiet "mkt-site-pull@$s.timer"; done
  echo "unit templates and deploy scripts installed; running services keep going until their next restart"
  ;;
logins)
  # Replaces the console's logins with email ones. The Team page takes the login as who is
  # speaking, so a login that is not an email can read the console but not write to the team.
  company "${1:-}"; s="$1"; users="/etc/caddy/users/$s.users"
  [[ -f "$users" ]] && echo "current logins: $(cut -d' ' -f1 "$users" | paste -sd' ' -)"
  echo "Enter every login again, as the person's email (the same address as their Slack account)."
  tmp="$(mktemp)"
  while :; do
    read -rp "email (Enter to finish): " user
    if [[ -z "$user" ]]; then [[ -s "$tmp" ]] && break; echo "at least one login"; continue; fi
    user="$(tr '[:upper:]' '[:lower:]' <<<"$user")"
    [[ "$user" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || { echo "a login is an email address"; continue; }
    read -rsp "password: " pw; echo
    read -rsp "again: " pw2; echo
    [[ "$pw" == "$pw2" && -n "$pw" ]] || { echo "did not match"; continue; }
    printf '%s %s\n' "$user" "$(caddy hash-password --plaintext "$pw")" >> "$tmp"
  done
  install -m 640 -g caddy "$tmp" "$users"; rm -f "$tmp"
  # Rewritten, not patched: a site from before 2026-11-06 passes neither the login nor the proof.
  "$HERE/write-site.sh" "$s"
  systemctl restart "mkt-console@$s.service"
  echo "logins for $s replaced: $(cut -d' ' -f1 "$users" | paste -sd' ' -)"
  ;;
retire-console)
  # The read-only strategy chat was removed on 2026-11-06; the Team page replaced it. One last
  # collect pushes any transcript still on the box to new-chat for the operator to merge, then
  # its two units go. Safe to run twice.
  # The collector's code goes with the commit that removes the chat, so the collect needs a checkout
  # from before it. On a checkout already past it, --no-collect retires the units without one, and
  # any transcript the box still held stays on its chat/<id> refs for collecting by hand.
  company "${1:-}"; s="$1"; collect=1
  [[ "${2:-}" == --no-collect ]] && collect=0
  if (( collect )) && [[ -f /etc/systemd/system/mkt-chat-collect@.service && ! -f "/srv/$s/control-panel/agent/collect-chats.ts" ]]; then
    echo "the checkout no longer has the collector, so a last collect cannot run." >&2
    echo "  git -C /srv/$s for-each-ref refs/heads/chat/ lists what it would have pushed; rerun with --no-collect to retire anyway." >&2
    exit 1
  fi
  if (( collect )) && [[ -f /etc/systemd/system/mkt-chat-collect@.service ]]; then
    echo "last collect of the strategy chat for $s"
    systemctl start "mkt-chat-collect@$s.service" || { echo "the last collect failed: journalctl -u mkt-chat-collect@$s has why; nothing was removed" >&2; exit 1; }
  fi
  systemctl disable --now --quiet "mkt-agent@$s.service" "mkt-chat-collect@$s.timer" 2>/dev/null || true
  others=0
  for u in $(slugs); do
    [[ "$u" == "$s" ]] && continue
    if enabled "mkt-agent@$u.service" || enabled "mkt-chat-collect@$u.timer"; then others=1; fi
  done
  if (( others == 0 )); then
    rm -f /etc/systemd/system/mkt-agent@.service /etc/systemd/system/mkt-chat-collect@.service /etc/systemd/system/mkt-chat-collect@.timer
    systemctl daemon-reload
    echo "removed the strategy chat unit templates"
  fi
  sed -i -E '/^(AGENT_PORT|AGENT_ORIGIN)=/d' "/etc/mkt-agents/$s.env"
  echo "$s: strategy chat retired. Merge new-chat in the company's clone if the collect pushed one."
  ;;
backup)
  # Everything here that GitHub does not hold. The checkouts themselves are not included.
  paths=(/etc/mkt-agents /etc/caddy/users /home/deploy/.ssh)
  # Per company: .env, the team's trusted routes, cost, request and audit logs (not the
  # worktrees, caches or pid files, which rebuild themselves).
  for s in $(slugs); do
    [[ -f "/srv/$s/.env" ]] && paths+=("/srv/$s/.env")
    for p in /srv/"$s"/control-panel/data/team/*.json*; do [[ -e "$p" ]] && paths+=("$p"); done
    # The Team page's conversations live only here.
    [[ -d "/srv/$s/control-panel/data/team/web/threads" ]] && paths+=("/srv/$s/control-panel/data/team/web/threads")
  done
  tar czf - "${paths[@]}"
  ;;
*) echo "unknown command $CMD" >&2; exit 2 ;;
esac
