#!/usr/bin/env bash
# Install (or remove) the daily 07:30 lifecycle pull.
#
# The job reads only: `lifecycle.py pull` asks Resend for the status and metrics of every
# broadcast this repo pushed, and counts each segment's contacts. It writes one file under
# research/<slug>/lifecycle/data/, makes no model call, keeps no addresses and creates,
# sends or changes nothing in Resend. A missed run costs nothing.
#
# Usage:
#   bash .cline/skills/lifecycle/install-schedule.sh install [repo-root]
#   bash .cline/skills/lifecycle/install-schedule.sh uninstall
set -euo pipefail

ACTION="${1:-}"
ROOT="${2:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"

[ -n "$ACTION" ] || { echo "usage: $0 install|uninstall [repo-root]" >&2; exit 1; }

SLUG="$(sed -n 's/^slug:[[:space:]]*//p' "$ROOT/company.md" "$ROOT/company_specification.md" 2>/dev/null | head -1)"
LABEL="com.mkt-agents.lifecycle.${SLUG:-unknown}"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ "$ACTION" = "uninstall" ]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL"
  exit 0
fi

command -v uv >/dev/null || { echo "error: uv not found on PATH" >&2; exit 1; }
[ -n "$SLUG" ] || { echo "error: no slug in company.md" >&2; exit 1; }
CONFIG="$ROOT/research/$SLUG/lifecycle/config.json"
[ -f "$CONFIG" ] || { echo "error: no $CONFIG; run lifecycle.py init first" >&2; exit 1; }

UV="$(command -v uv)"
LOG="$(dirname "$CONFIG")/work/launchd.log"
mkdir -p "$(dirname "$LOG")" "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$UV</string>
    <string>run</string>
    <string>$ROOT/.cline/skills/lifecycle/lifecycle.py</string>
    <string>pull</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>30</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl unload "$PLIST" 2>/dev/null || true
launchctl load -w "$PLIST"
echo "installed $LABEL: runs 07:30 local, logs to $LOG"
echo "fire once now with: launchctl start $LABEL"
echo "remove with: bash .cline/skills/lifecycle/install-schedule.sh uninstall"
