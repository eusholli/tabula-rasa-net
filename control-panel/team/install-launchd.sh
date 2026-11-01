#!/usr/bin/env bash
# Install (or remove) the team runtime as a launchd agent on the Mac.
#
# One long-running process: it holds the Slack socket, ticks the schedule in
# roster.yaml every 30 seconds and runs the queue. launchd restarts it if it
# exits. The Mac must be awake for scheduled runs; a run missed while asleep
# fires when it wakes (team.ts, dueSlot).
#
# On the VPS a systemd unit replaces this (docs/deployment-hetzner.md). Never
# run both: two runtimes would run every schedule twice.
#
# Usage:
#   bash control-panel/team/install-launchd.sh install [repo-root]
#   bash control-panel/team/install-launchd.sh uninstall
set -euo pipefail

ACTION="${1:-}"
ROOT="${2:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
LABEL="com.mkt-agents.team"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

[ -n "$ACTION" ] || { echo "usage: $0 install|uninstall [repo-root]" >&2; exit 1; }

if [ "$ACTION" = "uninstall" ]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL"
  exit 0
fi

command -v node >/dev/null || { echo "error: node not found on PATH" >&2; exit 1; }
command -v uv >/dev/null || { echo "error: uv not found on PATH (agents run the skills' scripts with it)" >&2; exit 1; }
TSX="$ROOT/control-panel/node_modules/.bin/tsx"
[ -x "$TSX" ] || { echo "error: $TSX missing; run npm install in control-panel/" >&2; exit 1; }
[ -d "$ROOT/control-panel/team/node_modules" ] || { echo "error: run npm install in control-panel/team/" >&2; exit 1; }

# launchd starts with a bare PATH; give the runtime the one this shell has for
# node, uv and the Claude Code binary the SDK spawns.
RUN_PATH="$(dirname "$(command -v node)"):$(dirname "$(command -v uv)"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"
LOG="$ROOT/control-panel/data/team/runtime.log"
mkdir -p "$(dirname "$LOG")" "$HOME/Library/LaunchAgents"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$TSX</string>
    <string>$ROOT/control-panel/team/main.ts</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT/control-panel/team</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$RUN_PATH</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl unload "$PLIST" 2>/dev/null || true
launchctl load -w "$PLIST"
echo "installed $LABEL: running now, logs to $LOG"
echo "stop with: bash control-panel/team/install-launchd.sh uninstall"
