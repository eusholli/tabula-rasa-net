#!/usr/bin/env bash
# Bring one company up to GitHub main now, rebuild and restart what changed. Other companies on
# the box are untouched. The same script the 15-minute timer runs, so there is one code path.
#
#   remote.sh sync HOST <slug>          (from the Mac; the usual way)
#   sudo /usr/local/lib/mkt-agents/update-company.sh <slug>
set -euo pipefail
SLUG="${1:?usage: update-company.sh <slug>}"
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/sync-company.sh" "$SLUG" "${@:2}"
