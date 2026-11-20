#!/bin/bash
# The web app loads: its page, its runtime configuration (/.env.js naming the homeserver) and the script the page
# names, as a browser opening Twake Chat fetches them (nginx of the app image, nothing behind it).
. "$(dirname "$0")/lib.sh"

page="$(curl -s -m 10 -w '\n%{http_code}' "$CHAOS_APP_URL/")"
[ "${page##*$'\n'}" = 200 ] || fail "the page: HTTP ${page##*$'\n'}"
script="$(printf '%s' "$page" | grep -o '<script[^>]*src="[^"]*"' | grep -o 'src="[^"]*"' | grep -v 'env.js' | head -1 | cut -d'"' -f2)"
[ -n "$script" ] || broken "no script in the page of the app"

env_js="$(curl -s -m 10 "$CHAOS_APP_URL/.env.js")" || fail "/.env.js: no answer"
case "$env_js" in *"HOMESERVER_URL"*"$CHAOS_HOMESERVER_URL"*) ;; *) fail "/.env.js does not name the homeserver" ;; esac

case "$script" in http*) ;; /*) script="$CHAOS_APP_URL$script" ;; *) script="$CHAOS_APP_URL/$script" ;; esac
size="$(curl -s -m 10 -o /dev/null -w '%{http_code} %{size_download}' "$script")"
[ "${size%% *}" = 200 ] && [ "${size##* }" -gt 1000 ] || fail "the script of the app: $size"

ok "the page, its configuration and its script load"
