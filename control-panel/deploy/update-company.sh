#!/usr/bin/env bash
# Pull, rebuild and restart one company's console. Other companies on the box are untouched.
#
#   ssh root@HOST /root/deploy/update-company.sh <slug>
set -euo pipefail

SLUG="${1:?usage: update-company.sh <slug>}"
CHECKOUT="/srv/$SLUG"
[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
[[ -f "/etc/mkt-agents/$SLUG.env" ]] || { echo "no company '$SLUG' on this box" >&2; exit 1; }

# --ff-only: the box never resolves a merge. If main diverged here, someone committed on the
# box by hand; fix that from an operator checkout, never with a checkout in this tree.
sudo -u deploy -H bash -c "cd '$CHECKOUT' && git pull --ff-only \
  && { ! grep -qE '^site_repo:[[:space:]]*[^[:space:]]' company_specification.md \
       || /usr/local/bin/uv run .cline/shared/scripts/gtm.py site-sync; } \
  && cd control-panel && npm ci --no-audit --no-fund && (cd agent && npm ci --no-audit --no-fund) \
  && npm run build"

# Restart what is enabled for this company; a new unit template needs bootstrap-server.sh re-run.
for unit in mkt-agent@ mkt-console@ mkt-score@; do
  if systemctl is-enabled --quiet "$unit$SLUG.service" 2>/dev/null; then
    systemctl restart "$unit$SLUG.service"
  fi
done
systemctl --no-pager --lines=0 status "mkt-agent@$SLUG" "mkt-console@$SLUG" | grep -E '●|Active:'
