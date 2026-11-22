#!/usr/bin/env bash
# Install (or remove) the daily 06:30 site-ops pull for one site.
#
# The job is deterministic collection only: `site_ops.py pull --site <domain>` writes the
# day's Search Console, URL Inspection, Bing, Plausible and sitemap files under
# research/<slug>/site-ops/<domain>/data/. It writes no report and makes no model call;
# the weekly report stays a session (the /site-ops skill, operate mode). A missed run
# costs nothing: the next pull back-fills every day since the newest file.
#
# Usage:
#   bash .cline/skills/web-measure/install-schedule.sh install <domain> [repo-root]
#   bash .cline/skills/web-measure/install-schedule.sh uninstall <domain>
set -euo pipefail

ACTION="${1:-}"
DOMAIN="${2:-}"
ROOT="${3:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"

[ -n "$ACTION" ] && [ -n "$DOMAIN" ] || { echo "usage: $0 install|uninstall <domain> [repo-root]" >&2; exit 1; }

LABEL="com.mkt-agents.site-ops.$DOMAIN"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ "$ACTION" = "uninstall" ]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL"
  exit 0
fi

command -v uv >/dev/null || { echo "error: uv not found on PATH" >&2; exit 1; }
SITE_JSON="$(ls "$ROOT"/research/*/site-ops/"$DOMAIN"/site.json 2>/dev/null | head -1)"
[ -n "$SITE_JSON" ] || { echo "error: no site.json for $DOMAIN; run site_ops.py init first" >&2; exit 1; }

UV="$(command -v uv)"
LOG="$(dirname "$SITE_JSON")/work/launchd.log"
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
    <string>$ROOT/.cline/skills/web-measure/site_ops.py</string>
    <string>pull</string>
    <string>--site</string>
    <string>$DOMAIN</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>6</integer><key>Minute</key><integer>30</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl unload "$PLIST" 2>/dev/null || true
launchctl load -w "$PLIST"
echo "installed $LABEL: runs 06:30 local, logs to $LOG"
echo "fire once now with: launchctl start $LABEL"
echo "remove with: bash .cline/skills/web-measure/install-schedule.sh uninstall $DOMAIN"
