#!/usr/bin/env bash
# Prepare a fresh Ubuntu 24.04 box to host the console for one or more companies.
#
#   scp -r control-panel/deploy root@HOST:/root/deploy
#   ssh root@HOST /root/deploy/bootstrap-server.sh <letsencrypt-email> [index-host]
#
# index-host (e.g. console.example.com) serves one page linking every company's panel; leave it
# out to skip that page. Safe to re-run: every step checks before it changes anything.
# Companies are added afterwards with add-company.sh. See ../docs/deployment-hetzner.md.
set -euo pipefail

EMAIL="${1:?usage: bootstrap-server.sh <letsencrypt-email> [index-host]}"
INDEX_HOST="${2:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_USER=deploy
NODE_MAJOR=22

[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
# shellcheck source=/dev/null
. /etc/os-release
[[ "${ID:-}" == ubuntu ]] || echo "warning: written for Ubuntu 24.04, found ${PRETTY_NAME:-unknown}" >&2

step() { printf '\n== %s\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive

step "Base packages and automatic security updates"
apt-get update -q
apt-get upgrade -yq -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold
apt-get install -yq git build-essential python3 curl jq ufw fail2ban unattended-upgrades \
  gnupg ca-certificates debian-keyring debian-archive-keyring apt-transport-https
dpkg-reconfigure -f noninteractive unattended-upgrades

step "Swap (next build is memory-hungry)"
if ! swapon --show | grep -q /swapfile; then
  [[ -f /swapfile ]] || { fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile; }
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

step "Firewall: 22, 80, 443 only. No console, agent or score port is ever opened."
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable

step "SSH: keys only"
cat > /etc/ssh/sshd_config.d/10-mkt-agents.conf <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
EOF
install -d -m 755 /run/sshd   # sshd -t needs it; 24.04's socket activation may not have made it
sshd -t
# 24.04 starts sshd per connection from ssh.socket, which reads the new file on its own.
systemctl try-reload-or-restart ssh

step "Deploy user"
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  adduser --disabled-password --gecos "" "$DEPLOY_USER"
fi
DEPLOY_HOME="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
install -d -m 700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$DEPLOY_HOME/.ssh"
if [[ -f /root/.ssh/authorized_keys && ! -f "$DEPLOY_HOME/.ssh/authorized_keys" ]]; then
  install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /root/.ssh/authorized_keys "$DEPLOY_HOME/.ssh/authorized_keys"
fi
KNOWN="$DEPLOY_HOME/.ssh/known_hosts"
if ! grep -q '^github.com ' "$KNOWN" 2>/dev/null; then
  ssh-keyscan -t ed25519 github.com >> "$KNOWN" 2>/dev/null
  chown "$DEPLOY_USER:$DEPLOY_USER" "$KNOWN"; chmod 644 "$KNOWN"
fi

step "Node.js $NODE_MAJOR"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt $NODE_MAJOR ]]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash -
  apt-get install -yq nodejs
fi

step "uv (gtm.py runs under it, from the agent, the scorer and the pipeline jobs)"
if [[ ! -x /usr/local/bin/uv ]]; then
  curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin UV_NO_MODIFY_PATH=1 sh
fi

step "Claude Code for the deploy user (operator sessions over SSH, inside tmux)"
# The console's agent carries its own binary inside node_modules; this one is for a person who
# logs in as deploy and runs skills in /srv/<slug>. Run as deploy, never root, so every file a
# session writes stays owned by the user the services run as.
apt-get install -yq tmux
if [[ ! -x "$DEPLOY_HOME/.local/bin/claude" ]]; then
  sudo -u "$DEPLOY_USER" -H bash -c 'curl -fsSL https://claude.ai/install.sh | bash'
fi
if ! grep -q '.local/bin' "$DEPLOY_HOME/.profile" 2>/dev/null; then
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$DEPLOY_HOME/.profile"
  chown "$DEPLOY_USER:$DEPLOY_USER" "$DEPLOY_HOME/.profile"
fi

step "Caddy (automatic HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
    | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
    > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -q
  apt-get install -yq caddy
fi
install -d -m 755 /etc/caddy/sites
install -d -m 750 -g caddy /etc/caddy/users
cat > /etc/caddy/Caddyfile <<EOF
# Written by bootstrap-server.sh. One file per company in sites/, written by add-company.sh.
{
	email $EMAIL
}

import /etc/caddy/sites/*.caddy
EOF

step "Per-company config directory, checkout root and systemd templates"
install -d -m 700 /etc/mkt-agents
install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /srv
# A re-run without index-host keeps the one already set rather than blanking it.
if [[ -n "$INDEX_HOST" || ! -f /etc/mkt-agents/server.conf ]]; then
  echo "INDEX_HOST=$INDEX_HOST" > /etc/mkt-agents/server.conf
fi
install -m 644 "$HERE"/systemd/mkt-*@.service "$HERE"/systemd/mkt-*@.timer /etc/systemd/system/
systemctl daemon-reload

# add-company.sh regenerates the index page; until a company exists the sites/ glob is empty.
if [[ -z "$(ls -A /etc/caddy/sites)" ]]; then
  echo "# no companies yet" > /etc/caddy/sites/_empty.caddy
fi
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable --now caddy
systemctl reload caddy

step "Done"
printf 'node %s, npm %s, %s, %s, %s\n' "$(node -v)" "$(npm -v)" "$(uv --version)" \
  "$(caddy version | cut -d' ' -f1)" "$(git --version)"
echo "Next: $HERE/add-company.sh <slug> <git-remote> <console-host> [--outbound]"
echo "Operator sessions: ssh deploy@<this-host>, then once: claude (log in) and"
echo "  git config --global user.name '<you>'; git config --global user.email '<you@...>'"
