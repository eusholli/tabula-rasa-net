#!/usr/bin/env bash
# Prepare a fresh Ubuntu 24.04 (or later) box to host the console and agent team for one or more companies.
# Run it from the Mac, which copies this folder over and runs it with sudo:
#
#   ./control-panel/deploy/remote.sh bootstrap HOST <letsencrypt-email> [index-host]
#
# index-host (e.g. console.example.com) serves one page linking every company's panel; leave it
# out to skip that page. Safe to re-run, and re-run it to install changed unit templates or deploy
# scripts: every step checks before it changes anything. Companies are added afterwards with
# remote.sh add. See ../docs/deployment.md.
set -euo pipefail

EMAIL="${1:?usage: bootstrap-server.sh <letsencrypt-email> [index-host]}"
INDEX_HOST="${2:-}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_USER=deploy
NODE_MAJOR=24
PANDOC_VERSION=3.6.4
TYPST_VERSION=0.15.1

[[ $EUID -eq 0 ]] || { echo "run as root" >&2; exit 1; }
# shellcheck source=/dev/null
. /etc/os-release
[[ "${ID:-}" == ubuntu ]] || echo "warning: written for Ubuntu 24.04 or later, found ${PRETTY_NAME:-unknown}" >&2

step() { printf '\n== %s\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive

step "Base packages and automatic security updates"
apt-get update -q
apt-get upgrade -yq -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold
apt-get install -yq git build-essential python3 curl jq ufw fail2ban unattended-upgrades \
  gnupg ca-certificates debian-keyring debian-archive-keyring apt-transport-https \
  bubblewrap socat apparmor-utils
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
# The keys you log in with (as root, or as the image's sudo user such as ubuntu) also open deploy.
LOGIN_HOME="$(getent passwd "${SUDO_USER:-root}" | cut -d: -f6)"
if [[ -f "$LOGIN_HOME/.ssh/authorized_keys" && ! -f "$DEPLOY_HOME/.ssh/authorized_keys" ]]; then
  install -m 600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$LOGIN_HOME/.ssh/authorized_keys" "$DEPLOY_HOME/.ssh/authorized_keys"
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

step "pandoc $PANDOC_VERSION and typst $TYPST_VERSION (documents go to the user as Word and PDF)"
# The team runtime exports every document it sends as .docx and .pdf (team/documents.ts). Ubuntu's
# pandoc is too old for the typst PDF engine, so both are pinned release builds, the versions the
# export was tested with on the Mac. Without them a document goes as plain text, never not at all.
ARCH="$(dpkg --print-architecture)"
if [[ "$(pandoc --version 2>/dev/null | head -1)" != "pandoc $PANDOC_VERSION" ]]; then
  curl -fsSL -o /tmp/pandoc.deb "https://github.com/jgm/pandoc/releases/download/$PANDOC_VERSION/pandoc-$PANDOC_VERSION-1-$ARCH.deb"
  dpkg -i /tmp/pandoc.deb && rm -f /tmp/pandoc.deb
fi
if [[ "$(typst --version 2>/dev/null | cut -d' ' -f2)" != "$TYPST_VERSION" ]]; then
  case "$ARCH" in arm64) T=aarch64 ;; *) T=x86_64 ;; esac
  curl -fsSL "https://github.com/typst/typst/releases/download/v$TYPST_VERSION/typst-$T-unknown-linux-musl.tar.xz" \
    | tar -xJ -C /tmp && install -m 755 "/tmp/typst-$T-unknown-linux-musl/typst" /usr/local/bin/typst
fi

step "Sandbox for the agent team (bubblewrap)"
# Every shell command a team run makes goes through bubblewrap, which needs an unprivileged user
# namespace. Ubuntu 24.04 and later let only programs whose AppArmor profile allows it create one. This
# profile gives bwrap alone that permission, the narrow fix Ubuntu documents; the box-wide switch
# (kernel.apparmor_restrict_unprivileged_userns) stays on.
# Nobody works on this box by hand. Changes are made on the Mac and pushed to GitHub, and the box
# follows GitHub (sync-company.sh), so there is no Claude Code or tmux for deploy here.
#
# Ubuntu 25.04 and later also enable a profile of their own for bwrap, bwrap-userns-restrict from
# the apparmor package. It runs whatever bwrap starts under
# unpriv_bwrap, which denies every capability, and the SDK's seccomp helper (apply-seccomp) makes a
# nested user namespace inside the sandbox, so every command fails with "nested userns is
# capability-restricted". Two profiles on /usr/bin/bwrap also conflict and AppArmor attaches
# neither. So that profile is disabled the way AppArmor provides, a link in disable/, which package
# upgrades respect, and ours is the one profile on bwrap, as on 24.04.
if [[ "$(sysctl -n kernel.apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)" == 1 ]]; then
  PACKAGED_BWRAP=/etc/apparmor.d/bwrap-userns-restrict
  if [[ -f "$PACKAGED_BWRAP" && ! -e /etc/apparmor.d/disable/bwrap-userns-restrict ]]; then
    apparmor_parser -R "$PACKAGED_BWRAP" 2>/dev/null || true
    ln -s "$PACKAGED_BWRAP" /etc/apparmor.d/disable/bwrap-userns-restrict
  fi
  cat > /etc/apparmor.d/mkt-agents-bwrap <<'EOF'
# Written by bootstrap-server.sh: lets bubblewrap make the user namespace its sandbox needs.
abi <abi/4.0>,
include <tunables/global>

profile mkt-agents-bwrap /usr/bin/bwrap flags=(unconfined) {
  userns,
  include if exists <local/mkt-agents-bwrap>
}
EOF
  apparmor_parser -r /etc/apparmor.d/mkt-agents-bwrap
fi
# The self-test does what the team's sandbox does: its own network, then a nested user namespace
# inside it, as apply-seccomp makes. A plain bwrap call passes where a team run still fails.
if sudo -u "$DEPLOY_USER" -H bwrap --ro-bind / / --dev /dev --unshare-pid --proc /proc --unshare-net \
    unshare -U -r true 2>/dev/null; then
  echo "bubblewrap works for $DEPLOY_USER"
else
  echo "warning: bubblewrap cannot start a sandbox for $DEPLOY_USER, so agent team runs would refuse to start." >&2
  echo "  The console is unaffected. See 'The sandbox on Ubuntu' in docs/deployment.md." >&2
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
# Group deploy may pass through, never list: the console reads its proof file here. Each env
# file stays root-only, and the sandbox denies team runs the whole directory.
install -d -m 710 -o root -g "$DEPLOY_USER" /etc/mkt-agents
install -d -m 755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /srv
# A re-run without index-host keeps the one already set rather than blanking it.
if [[ -n "$INDEX_HOST" || ! -f /etc/mkt-agents/server.conf ]]; then
  echo "INDEX_HOST=$INDEX_HOST" > /etc/mkt-agents/server.conf
fi
install -m 644 "$HERE"/systemd/mkt-*@.service "$HERE"/systemd/mkt-*@.timer /etc/systemd/system/
systemctl daemon-reload
# The units and remote.sh find the deploy scripts at this one fixed path.
install -d -m 755 /usr/local/lib/mkt-agents
install -m 755 "$HERE"/*.sh /usr/local/lib/mkt-agents/

# add-company.sh regenerates the index page; until a company exists the sites/ glob is empty.
if [[ -z "$(ls -A /etc/caddy/sites)" ]]; then
  echo "# no companies yet" > /etc/caddy/sites/_empty.caddy
fi
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable --now caddy
systemctl reload caddy

step "Done"
printf 'node %s, npm %s, %s, %s, %s\n' "$(node -v)" "$(npm -v)" "$(uv --version)" \
  "$(caddy version | cut -d' ' -f1)" "$(git --version)"; pandoc --version | head -1; typst --version
echo "Next, from the Mac: remote.sh add HOST <slug> <git-remote> <console-host> [--team] [--outbound]"
