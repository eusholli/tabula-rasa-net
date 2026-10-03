#!/usr/bin/env bash
# Regenerate the page at INDEX_HOST that links every company's console on this box.
# add-company.sh runs it; run it by hand after removing a company. No-op when bootstrap-server.sh
# was given no index host. Its login is the operator's alone: the first login entered for the first
# company, copied once. A colleague added to one company's console never reaches this page, which
# names every company on the box. Edit /etc/caddy/users/_index.users to change it.
set -euo pipefail

INDEX_HOST="$(sed -n 's/^INDEX_HOST=//p' /etc/mkt-agents/server.conf 2>/dev/null || true)"
SITE=/etc/caddy/sites/_index.caddy
if [[ -z "$INDEX_HOST" ]]; then rm -f "$SITE"; exit 0; fi

ROOT=/var/www/mkt-index
install -d -m 755 "$ROOT"
USERS=/etc/caddy/users/_index.users
if [[ ! -s "$USERS" ]]; then
  for f in /etc/caddy/users/*.users; do
    if [[ -e "$f" && "$f" != "$USERS" ]]; then head -1 "$f" > "$USERS"; break; fi
  done
fi
[[ -s "$USERS" ]] || { echo "write-index: no logins yet, skipping the index page" >&2; rm -f "$SITE"; exit 0; }
chgrp caddy "$USERS"; chmod 640 "$USERS"

{
  cat <<'HTML'
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Consoles</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem}
a{display:block;padding:.75rem 1rem;margin:.5rem 0;border:1px solid #ccc;border-radius:.5rem;text-decoration:none;color:inherit}
a:hover{border-color:#888}small{color:#777}</style></head><body><h1>Consoles</h1>
HTML
  for f in /etc/mkt-agents/*.env; do
    [[ -e "$f" ]] || continue
    slug="$(basename "$f" .env)"; host="$(sed -n 's/^CONSOLE_HOST=//p' "$f")"
    printf '<a href="https://%s/">%s <small>%s</small></a>\n' "$host" "$slug" "$host"
  done
  echo '</body></html>'
} > "$ROOT/index.html"
chmod 644 "$ROOT/index.html"

cat > "$SITE" <<CADDY
# Written by write-index.sh: links to every company's console on this box.
$INDEX_HOST {
	basic_auth {
		import $USERS
	}
	root * $ROOT
	file_server
}
CADDY
