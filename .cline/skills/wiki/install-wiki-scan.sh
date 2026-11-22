#!/usr/bin/env bash
# Install (or remove) the 0700 local wiki-scan job for this company instance.
#
# The job is deterministic preprocessing only: `gtm.py wiki-scan --notify` hashes and
# extracts new raw/ sources into the ingest queue and pops a macOS notification. It makes
# no API calls and writes no wiki pages; synthesis stays in Cline sessions (the /wiki
# skill). This is the repo's one scheduled exception to its no-cron doctrine.
#
# Usage:
#   bash .cline/skills/wiki/install-wiki-scan.sh [install] [repo-root] [slug]
#   bash .cline/skills/wiki/install-wiki-scan.sh uninstall [repo-root] [slug]
# Defaults: root = git toplevel (or cwd), slug = company.md frontmatter.
set -euo pipefail

ACTION="${1:-install}"
ROOT="${2:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
SLUG="${3:-$(cat "$ROOT/company.md" "$ROOT/company_specification.md" 2>/dev/null | grep -m1 '^slug:' | awk '{print $2}' || true)}"

[ -n "${SLUG:-}" ] || { echo "error: no slug: in $ROOT/company.md" >&2; exit 1; }
command -v uv >/dev/null || { echo "error: uv not found on PATH" >&2; exit 1; }

LABEL="com.mkt-agents.wiki-scan.$SLUG"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
UV="$(command -v uv)"
LOGDIR="$ROOT/research/$SLUG/wiki/work"
LOG="$LOGDIR/wiki-scan.log"

if [ "$ACTION" = "uninstall" ]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"
  echo "removed $LABEL"
  exit 0
fi

mkdir -p "$LOGDIR" "$HOME/Library/LaunchAgents"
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
    <string>$ROOT/.cline/shared/scripts/gtm.py</string>
    <string>--root</string>
    <string>$ROOT</string>
    <string>wiki-scan</string>
    <string>--notify</string>
  </array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl unload "$PLIST" 2>/dev/null || true
launchctl load -w "$PLIST"
echo "installed $LABEL: runs 07:00 local, logs to $LOG"
echo "fire once now with: launchctl start $LABEL"
echo "remove with: bash .cline/skills/wiki/install-wiki-scan.sh uninstall"
