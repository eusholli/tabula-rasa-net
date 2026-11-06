#!/usr/bin/env bash
# Run every server operation from the Mac. Each command copies this folder to the box and runs the
# matching script there with sudo, so nothing is ever typed on the server.
#
#   remote.sh [--user ubuntu] <command> HOST [args]
#
# Setting up:
#   bootstrap HOST <letsencrypt-email> [index-host]    prepare a fresh Ubuntu 24.04+ box
#   units HOST                                         install changed unit templates and scripts
#   add HOST <slug> <git-remote> <console-host> [--team] [--outbound]
#   move-team HOST <slug>    run from that company's clone: stop its team on this Mac, start it there
#
# Day to day:
#   status HOST [slug]                 sync HOST <slug> [--restart-now]
#   logs HOST <slug> [unit] [-f]       secret HOST <slug> NAME
#   env HOST <slug> [--overwrite]      run from that company's clone: copy its .env keys to the box
#   keys HOST <slug>                   check every key the box holds, with free calls only
#   pause HOST <slug>                  resume HOST <slug>
#   rollback HOST <slug> <sha>         backup HOST   (a tarball into ~/mkt-agents-backups/)
#   logins HOST <slug>                 replace the console's logins, one email per person
#   retire-console HOST <slug> [--no-collect]  last collect of the old strategy chat, then remove its units
#
# --user is the account you log in as: ubuntu on OVHcloud's images, root on some others. It needs
# passwordless sudo, which those images give it. See ../docs/deployment.md.
set -euo pipefail

LOGIN=ubuntu
if [[ "${1:-}" == --user ]]; then LOGIN="${2:?--user needs a name}"; shift 2; fi
CMD="${1:-}"; HOST="${2:-}"
[[ -n "$CMD" && -n "$HOST" ]] || { sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'; exit 1; }
shift 2
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST=".mkt-deploy"   # in the login user's home, replaced on every call
SSH=(ssh -o ServerAliveInterval=30 "$LOGIN@$HOST")
SSH_T=(ssh -t -o ServerAliveInterval=30 "$LOGIN@$HOST")   # with a terminal, for prompts

push() {  # copy this folder to the box
  "${SSH[@]}" "rm -rf ~/$DEST"
  scp -q -r "$HERE" "$LOGIN@$HOST:$DEST"
}
on_box() {  # interactive: run a script from the copied folder with sudo
  local script="$1"; shift
  "${SSH_T[@]}" "sudo ~/$DEST/$script $(printf '%q ' "$@")"
}
box() { on_box box.sh "$@"; }

mac_tz() {  # this Mac's time zone, so the server's schedules fire at the same hours
  readlink /etc/localtime 2>/dev/null | sed 's|.*/zoneinfo/||' || echo UTC
}

warn_local_team() {  # a second runtime for a company would run every schedule twice
  local found
  found="$(launchctl list 2>/dev/null | awk '/com\.mkt-agents\.team\./ {print $3}' || true)"
  [[ -z "$found" ]] && return 0
  echo "This Mac still runs a team runtime for:"
  echo "  ${found//com.mkt-agents.team./}"
  echo "If one of them is the company you are adding, use move-team instead, or both run every schedule."
  read -rp "Carry on anyway? [y/N] " yn
  [[ "${yn:-n}" =~ ^[Yy] ]] || exit 1
}

case "$CMD" in
bootstrap)
  push; on_box bootstrap-server.sh "$@" ;;
units)
  push; box units ;;
add)
  [[ $# -ge 3 ]] || { echo "usage: remote.sh add HOST <slug> <git-remote> <console-host> [--team] [--outbound]" >&2; exit 1; }
  if printf '%s\n' "$@" | grep -qx -- --team; then warn_local_team; fi
  push; on_box add-company.sh "$@" --tz "$(mac_tz)" ;;
move-team)
  SLUG="${1:?usage: remote.sh move-team HOST <slug>}"
  ROOT="$(git rev-parse --show-toplevel)"
  echo "Stopping this Mac's team runtime for $ROOT, so only the server runs it."
  bash "$ROOT/control-panel/team/install-launchd.sh" uninstall "$ROOT"
  push
  # add-company.sh again, with --team, reusing the remote and host the box already has.
  "${SSH_T[@]}" "sudo bash -c $(printf '%q' "
    set -e
    R=\$(sudo -u deploy git -C /srv/$SLUG remote get-url origin)
    H=\$(sed -n 's/^CONSOLE_HOST=//p' /etc/mkt-agents/$SLUG.env)
    O=''; systemctl is-enabled --quiet mkt-score@$SLUG 2>/dev/null && O=--outbound
    ~$LOGIN/$DEST/add-company.sh $SLUG \"\$R\" \"\$H\" --team \$O --tz $(mac_tz)
  ")"
  echo "Copying this clone's keys, so the team on the box has what it had here."
  bash "$0" --user "$LOGIN" env "$HOST" "$SLUG" ;;
status)
  push; box status "$@"
  if [[ -n "${1:-}" ]]; then echo; echo "Keys:"; box keys "$1" || true; fi ;;
logs|pause|resume|rollback|sync|logins|retire-console)
  push; box "$CMD" "$@" ;;
secret)
  SLUG="${1:?usage: remote.sh secret HOST <slug> NAME}"; NAME="${2:?usage: remote.sh secret HOST <slug> NAME}"
  read -rsp "$NAME for $SLUG (Enter alone removes it): " VALUE; echo
  push
  # The value goes over stdin, so it never appears in a process list or a shell history.
  printf '%s\n' "$VALUE" | "${SSH[@]}" "sudo ~/$DEST/box.sh secret $(printf '%q ' "$SLUG" "$NAME")" ;;
env)
  SLUG="${1:?usage: remote.sh env HOST <slug> [--overwrite]}"; OVER="${2:-}"
  ROOT="$(git rev-parse --show-toplevel)"
  [[ -f "$ROOT/.env" ]] || { echo "no .env in $ROOT; run this from the company's clone" >&2; exit 1; }
  # Parsed here, sent as NAME=<base64> over stdin, so no value is ever on a command line or
  # printed. Left behind: the box's own settings, and any value that is a path on this Mac. The
  # Search Console key is a path to a JSON file, so the file itself goes, as @GSC_JSON.
  PAYLOAD="$(python3 - "$ROOT/.env" <<'PY'
import base64, os, re, sys
BOX_OWN = {"TEAM_PUBLISH", "PANEL_PROOF", "PANEL_PROOF_FILE", "CONSOLE_HOST", "CONSOLE_PORT", "AGENT_PORT", "AGENT_ORIGIN", "SCORE_PORT",
           "MKT_AGENTS_ROOT", "CONTROL_DB_PATH", "TEAM_DATA_DIR", "BLENDER_BIN", "INDEX", "TZ",
           "NEXT_DIST_DIR", "CONTROL_PANEL_TOKEN", "CONSOLE_GIT_REMOTE", "CONSOLE_CHAT_BRANCH",
           "PIPELINE_GIT_REMOTE", "PIPELINE_BRANCH"}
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
skipped = []
for line in open(sys.argv[1]).read().splitlines():
    m = re.match(r"\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$", line)
    if not m:
        continue
    k, v = m.group(1), value(m.group(2))
    if not v:
        continue
    if k in BOX_OWN:
        skipped.append(f"{k} (the box's own setting)"); continue
    if k == "GSC_SERVICE_ACCOUNT_FILE":
        p = os.path.expanduser(v)
        if os.path.isfile(p):
            print("@GSC_JSON=" + base64.b64encode(open(p, "rb").read()).decode())
        else:
            skipped.append(f"{k} (no file at {p})")
        continue
    if v.startswith(("/Users/", "~/", "/Applications/", "/opt/homebrew/")):
        skipped.append(f"{k} (a path on this Mac)"); continue
    print(f"{k}=" + base64.b64encode(v.encode()).decode())
for s in skipped:
    print(f"  not sent: {s}", file=sys.stderr)
PY
)"
  [[ -n "$PAYLOAD" ]] || { echo "no keys with values in $ROOT/.env" >&2; exit 1; }
  echo "$(grep -c . <<<"$PAYLOAD") key(s) from $ROOT/.env -> $SLUG on $HOST"
  push
  printf '%s\n' "$PAYLOAD" | "${SSH[@]}" "sudo ~/$DEST/box.sh env $(printf '%q ' "$SLUG" $OVER)"
  echo "Checking every key the box now holds (free calls only):"
  "${SSH[@]}" "sudo ~/$DEST/box.sh keys $(printf '%q' "$SLUG")" || true
  ;;
keys)
  SLUG="${1:?usage: remote.sh keys HOST <slug>}"
  push; "${SSH[@]}" "sudo ~/$DEST/box.sh keys $(printf '%q' "$SLUG")" ;;
backup)
  OUT="$HOME/mkt-agents-backups/$(date +%Y-%m-%d-%H%M).tgz"
  mkdir -p "$(dirname "$OUT")"; chmod 700 "$(dirname "$OUT")"
  push
  "${SSH[@]}" "sudo ~/$DEST/box.sh backup" > "$OUT"
  chmod 600 "$OUT"
  echo "$OUT ($(du -h "$OUT" | cut -f1)). It holds every company's keys: keep it off shared drives."
  ;;
*) echo "unknown command $CMD; run remote.sh with no arguments for the list" >&2; exit 1 ;;
esac
