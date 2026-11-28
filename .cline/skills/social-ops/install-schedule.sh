#!/usr/bin/env bash
# Install (or remove) the daily 07:15 social-ops run for one site.
#
# The job is deterministic only: `social_ops.py run --site <domain>` turns new feed
# entries into post files from the site's templates, then pushes every post file not yet
# in Buffer as a Buffer DRAFT. It makes no model call and publishes nothing: each draft
# waits in Buffer until a person schedules or deletes it. Then `pull` reads each post's
# figures and the channels' follower counts, which the Friday review scores; it only reads.
# A missed run costs nothing; the next run picks up every feed entry it has not seen.
#
# Usage:
#   bash .cline/skills/social-ops/install-schedule.sh install <domain> [repo-root]
#   bash .cline/skills/social-ops/install-schedule.sh uninstall <domain>
set -euo pipefail

ACTION="${1:-}"
DOMAIN="${2:-}"
ROOT="${3:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"

[ -n "$ACTION" ] && [ -n "$DOMAIN" ] || { echo "usage: $0 install|uninstall <domain> [repo-root]" >&2; exit 1; }

LABEL="com.mkt-agents.social-ops.$DOMAIN"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

if [ "$ACTION" = "uninstall" ]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL"
  exit 0
fi

command -v uv >/dev/null || { echo "error: uv not found on PATH" >&2; exit 1; }
SITE_JSON="$(ls "$ROOT"/research/*/social-ops/"$DOMAIN"/site.json 2>/dev/null | head -1)"
[ -n "$SITE_JSON" ] || { echo "error: no site.json for $DOMAIN; run social_ops.py init first" >&2; exit 1; }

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
    <string>/bin/sh</string>
    <string>-c</string>
    <string>"\$0" run "\$1" run --site "\$2"; "\$0" run "\$1" pull --site "\$2"</string>
    <string>$UV</string>
    <string>$ROOT/.cline/skills/social-ops/social_ops.py</string>
    <string>$DOMAIN</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>15</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl unload "$PLIST" 2>/dev/null || true
launchctl load -w "$PLIST"
echo "installed $LABEL: runs 07:15 local, logs to $LOG"
echo "fire once now with: launchctl start $LABEL"
echo "remove with: bash .cline/skills/social-ops/install-schedule.sh uninstall $DOMAIN"
