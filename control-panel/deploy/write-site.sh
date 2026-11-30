#!/usr/bin/env bash
# Writes one company's Caddy site and reloads Caddy. add-company.sh and `box.sh logins` run it.
#
#   write-site.sh <slug> [--outbound]
#   write-site.sh --proof-only <slug>     make the proof file, write no site (add-company.sh, early)
#
# Caddy checks the login and passes it to the console as X-Panel-User, replacing whatever a
# browser sent. It also sends X-Panel-Proof, a secret held only in this site file (mode 640, group
# caddy) and in /etc/mkt-agents/<slug>.proof, which the console reads and the sandbox denies to runs. The console trusts X-Panel-User only beside that proof. Without it
# a team run, which can reach loopback ports to test a site build, could send the console a
# message under an approver's login and land work with no card.
set -euo pipefail

PROOF_ONLY=0
if [[ "${1:-}" == --proof-only ]]; then PROOF_ONLY=1; shift; fi
SLUG="${1:?usage: write-site.sh [--proof-only] <slug> [--outbound]}"
OUTBOUND="${2:-}"
ENV_FILE="/etc/mkt-agents/$SLUG.env"
USERS_FILE="/etc/caddy/users/$SLUG.users"
SITE="/etc/caddy/sites/$SLUG.caddy"
[[ -f "$ENV_FILE" ]] || { echo "no $ENV_FILE: run add-company.sh first" >&2; exit 1; }
[[ "$PROOF_ONLY" == 1 || -f "$USERS_FILE" ]] || { echo "no $USERS_FILE: run add-company.sh first" >&2; exit 1; }
# A site written with the scoring endpoint keeps it when rewritten for a change of logins.
if [[ -z "$OUTBOUND" && -f "$SITE" ]] && grep -q 'handle /score' "$SITE"; then OUTBOUND=--outbound; fi

HOST="$(sed -n 's/^CONSOLE_HOST=//p' "$ENV_FILE")"
CONSOLE_PORT="$(sed -n 's/^CONSOLE_PORT=//p' "$ENV_FILE")"
SCORE_PORT="$(sed -n 's/^SCORE_PORT=//p' "$ENV_FILE")"
PROOF_FILE="/etc/mkt-agents/$SLUG.proof"
if [[ ! -s "$PROOF_FILE" ]]; then
  ( umask 077; head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$PROOF_FILE" )
  echo "console proof secret created; restart mkt-console@$SLUG for the console to read it"
fi
# The console (user deploy) reads it; team runs, also deploy, are denied the path by the sandbox.
chown root:deploy "$PROOF_FILE"; chmod 640 "$PROOF_FILE"
# The directory must let deploy through as well. On a box from before 2026-11-07 it was root-only,
# so the console never saw the proof and every login read as unknown.
chown root:deploy /etc/mkt-agents; chmod 710 /etc/mkt-agents
sudo -u deploy test -r "$PROOF_FILE" || { echo "the console (user deploy) cannot read $PROOF_FILE" >&2; exit 1; }
sed -i '/^PANEL_PROOF=/d' "$ENV_FILE"
grep -q '^PANEL_PROOF_FILE=' "$ENV_FILE" || echo "PANEL_PROOF_FILE=$PROOF_FILE" >> "$ENV_FILE"
[[ "$PROOF_ONLY" == 1 ]] && exit 0
PROOF="$(cat "$PROOF_FILE")"

TMP="$(mktemp)"
{
  echo "# Written by write-site.sh for $SLUG. header_up replaces any X-Panel-User a browser sends"
  echo "# with the login Caddy checked, and adds the proof the console needs before it trusts it."
  echo "$HOST {"
  if [[ "$OUTBOUND" == --outbound ]]; then
    printf '\t# Clay calls /score with its own bearer token and cannot answer a basic-auth challenge.\n'
    printf '\thandle /score* {\n\t\treverse_proxy 127.0.0.1:%s\n\t}\n' "$SCORE_PORT"
  fi
  printf '\thandle {\n\t\tbasic_auth {\n\t\t\timport %s\n\t\t}\n\t\treverse_proxy 127.0.0.1:%s {\n\t\t\theader_up X-Panel-User {http.auth.user.id}\n\t\t\theader_up X-Panel-Proof %s\n\t\t}\n\t}\n' \
    "$USERS_FILE" "$CONSOLE_PORT" "$PROOF"
  echo "}"
} > "$TMP"
install -m 640 -o root -g caddy "$TMP" "$SITE"; rm -f "$TMP"
rm -f /etc/caddy/sites/_empty.caddy
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl reload caddy
