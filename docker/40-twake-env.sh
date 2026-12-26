#!/bin/sh
# Writes, from the environment, the runtime configuration of the app (served
# as /.env.js, read by src/app/config.ts) and its Content-Security-Policy.
# /tmp is the only writable place: the root filesystem is read-only.
set -eu

out=/tmp/env.js
: >"$out"

# A JavaScript string: backslashes, quotes and « < » escaped, so that a value
# can neither end the string nor the script
js_string() {
  printf '"%s"' "$(printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/</\\u003c/g')"
}

for name in HOMESERVER_URL SSO_IDP_ID ANALYTICS_URL TWAKE_SPACE_URL PUSH_GATEWAY_URL TWAKE_DRIVE_URL TWAKE_PROXY_URL TWAKE_MAIL_URL TWAKE_CALENDAR_URL TWAKE_TASKS_URL TWAKE_CALENDAR_API_URL PUBLIC_PAGES_URL SSO_URL SSO_CLIENT_ID SENTRY_DSN SENTRY_ENVIRONMENT SENTRY_FEEDBACK_ENABLED CALLS_ENABLED SCRIBE_ENABLED ASSISTANT_CREATOR_USER_ID RELEASE_NOTES_ROOM TEAMS_TAB_ENABLED TEAMS_APP_IDS TEAMS_NOTIFICATION_SERVICE_URL; do
  eval "value=\${$name:-}"
  if [ -n "$value" ]; then
    printf 'window.%s = %s\n' "$name" "$(js_string "$value")" >>"$out"
  fi
done

# The origin (scheme://host[:port]) of a URL, empty when it is not one
origin() {
  printf '%s' "$1" | sed -n -E 's#^((https?|wss?)://[A-Za-z0-9.:*-]+).*#\1#p'
}

# The origin of a Sentry DSN (https://key@host/project): the key is not part of it
dsn_origin() {
  origin "$(printf '%s' "$1" | sed -E 's#^(https?://)[^@/]*@#\1#')"
}

# connect-src: every https/wss origin (D385, reverses the closed list of
# D210): an account may be on any homeserver (D373), and each homeserver
# names its own services (ToM, LiveKit, Meet). The tokens still go only to
# https services (isServiceUrl, D210). The homeserver, analytics,
# twake-common-proxy (D63), the API of Twake Calendar, Sentry and CSP_CONNECT_SRC (space separated) are
# added for an http origin, in dev.
# 'wasm-unsafe-eval': the Rust crypto of matrix-js-sdk is WebAssembly.
# 'unsafe-inline' styles: MUI (emotion) injects its styles at run time.
# Without HOMESERVER_URL the app reads the homeserver of config.json (the
# file of the image, or the one the infrastructure mounts over it)
file_homeserver=$(sed -n 's/.*"homeserver" *: *"\([^"]*\)".*/\1/p' /usr/share/nginx/html/config.json 2>/dev/null | head -n 1)
homeserver=$(origin "${HOMESERVER_URL:-${file_homeserver:-https://matrix.linagora.com}}")
media=$homeserver
teams_tab=$(printf '%s' "${TEAMS_TAB_ENABLED:-}" | tr -d ' ')
# One address for several Teams tenants (D968): the tab learns its homeserver
# from the service, so its images may come from any https origin, as D385
# already lets every request go
if [ "$teams_tab" = "true" ] && [ -n "$(origin "${TEAMS_NOTIFICATION_SERVICE_URL:-}")" ] && [ -z "${HOMESERVER_URL:-}$file_homeserver" ]; then
  homeserver=""
  media="https:"
fi
# The homeserver the app will use, for the preconnect of public/preconnect.js
# (the one of config.json when HOMESERVER_URL is unset)
[ -n "$homeserver" ] && printf 'window.HOMESERVER_ORIGIN = %s\n' "$(js_string "$homeserver")" >>"$out"
connect="'self' https: wss: $homeserver $(origin "${ANALYTICS_URL:-}") $(origin "${TWAKE_PROXY_URL:-}") $(origin "${TWAKE_CALENDAR_API_URL:-}") $(dsn_origin "${SENTRY_DSN:-}")"
for url in ${CSP_CONNECT_SRC:-}; do
  connect="$connect $(origin "$url")"
done
# Twake Drive (D36): its picker is an iframe, its API is called from here.
# The URL is a template ({localpart}): the first label of the host becomes « * »
drive_origin=""
if [ -n "${TWAKE_DRIVE_URL:-}" ]; then
  drive_origin=$(origin "$(printf '%s' "$TWAKE_DRIVE_URL" | sed -E 's#^(https?://)[^./]*[{][^}]*[}][^./]*[.]#\1*.#')")
  connect="$connect $drive_origin $(origin "${SSO_URL:-}")"
fi
# blob: the viewer of a PDF of a message, a frame of the decrypted file
frame="'self' blob:"
[ -n "$drive_origin" ] && frame="$frame $drive_origin"
# Twake Calendar (D672): the stack sends the intent of « Schedule a meeting »
# to the page of Calendar (`calendar.embedded-app-url` of the stack, on the
# origin of TWAKE_CALENDAR_URL), framed on the main page and, inside Twake
# Space, on its overlay (/embed/, D158)
[ -n "${TWAKE_CALENDAR_URL:-}" ] && frame="$frame $(origin "$TWAKE_CALENDAR_URL")"
# Twake Tasks: the page of the intent of « Create a task », framed on the same
# pages as Calendar
[ -n "${TWAKE_TASKS_URL:-}" ] && frame="$frame $(origin "$TWAKE_TASKS_URL")"
# CSP_FRAME_SRC (space separated): where a frame goes through besides the
# origins named here: the identity provider Synapse sends the user to, or the
# OIDC callback of the stack, when the Drive picker lands on its sign-in
for url in ${CSP_FRAME_SRC:-}; do
  frame="$frame $(origin "$url")"
done
# Twake Mail (D65): the stack sends the intent of its composer there. Main
# page only: the policy of /embed/ lacks this origin, although D659 shows the
# composer inside Twake Space too
main_frame=$frame
[ -n "${TWAKE_MAIL_URL:-}" ] && main_frame="$main_frame $(origin "$TWAKE_MAIL_URL")"
# The Twake SSO of the platform bar (D64) is asked in a hidden frame (D511)
[ -n "$drive_origin" ] && main_frame="$main_frame $(origin "${SSO_URL:-}")"
# The bar of the platform (D64) shows its home icon and the avatar of the user
img="'self' blob: data: $media"
[ -n "$drive_origin" ] && img="$img $drive_origin"
# The previews of the GIF picker (D63) load from twake-common-proxy
proxy_origin=$(origin "${TWAKE_PROXY_URL:-}")
img="$img $proxy_origin"
# The tab of Microsoft Teams (D967): Teams frames the main page from these
# hosts, which are then ancestors of the sign-in relay that page frames
main_ancestors="'none'"
teams_ancestors=""
if [ "$teams_tab" = "true" ]; then
  main_ancestors="https://teams.microsoft.com https://*.teams.microsoft.com https://*.cloud.microsoft"
  teams_ancestors=" $main_ancestors"
fi
mkdir -p /tmp/nginx
cat >/tmp/nginx/csp.conf <<EOF
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src $img; media-src 'self' blob: $media; font-src 'self'; connect-src $connect; worker-src 'self' blob:; frame-src $main_frame; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors $main_ancestors" always;
EOF
# The routes /embed/ (D39, ADR 010 of Twake Space): framed by Twake Space
# (TWAKE_SPACE_URL) and by Chat itself, which signs in in a hidden frame
# through the homeserver and the identity provider Synapse sends the user
# to (SSO_URL, or the origins of CSP_FRAME_SRC, space separated, when
# Synapse sends the user elsewhere). No Cross-Origin-Opener-Policy there
# (embed-headers.conf). /oidc/callback has this policy too, and the app stays
# on that document after the sign in: the bar needs the same images
space_origin=$(origin "${TWAKE_SPACE_URL:-}")
embed_frame="$frame $(origin "${HOMESERVER_URL:-${file_homeserver:-https://matrix.linagora.com}}") $(origin "${SSO_URL:-}")"
# The pages that are framed differ by their frame-ancestors alone
framed_policy="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src $img; media-src 'self' blob: $media; font-src 'self'; connect-src $connect; worker-src 'self' blob:; frame-src $embed_frame; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
cat >/tmp/nginx/csp-embed.conf <<EOF
add_header Content-Security-Policy "$framed_policy $space_origin$teams_ancestors" always;
EOF
# Mail and Calendar frame /intents. When either sits in Space, every
# ancestor of the chain must be allowed, including on the sign-in relay.
mail_origin=$(origin "${TWAKE_MAIL_URL:-}")
calendar_origin=$(origin "${TWAKE_CALENDAR_URL:-}")
cat >/tmp/nginx/csp-intents.conf <<EOF
add_header Content-Security-Policy "$framed_policy $calendar_origin $mail_origin $space_origin$teams_ancestors" always;
EOF
# The Sentry tunnel: the app sends its reports to /errors, on its own origin,
# and nginx passes them to the envelope endpoint of the project of the DSN.
# Ad and privacy blockers drop requests to the Sentry host itself (EasyPrivacy
# `/?sentry_version=`). Only that project: never an open relay. The host is
# resolved at each request (a variable in proxy_pass), so a Sentry down at
# start never stops nginx
dsn_part() {
  printf '%s' "${SENTRY_DSN:-}" | sed -n -E "s#^https://[^@/]+@([A-Za-z0-9.-]+(:[0-9]+)?)/([0-9]+)/?\$#\\$1#p"
}
sentry_host=$(dsn_part 1)
sentry_project=$(dsn_part 3)
resolver=$(awk '/^nameserver/ { print ($2 ~ /:/) ? "[" $2 "]" : $2; exit }' /etc/resolv.conf 2>/dev/null)
if [ -n "$sentry_host" ] && [ -n "$sentry_project" ] && [ -n "$resolver" ]; then
  printf 'window.SENTRY_TUNNEL = %s\n' "$(js_string /errors)" >>"$out"
  cat >/tmp/nginx/sentry-tunnel.conf <<EOF
location = /errors {
    limit_except POST { deny all; }
    resolver $resolver valid=300s;
    set \$sentry_upstream https://$sentry_host;
    client_max_body_size 20m;
    proxy_pass \$sentry_upstream/api/$sentry_project/envelope/;
    proxy_set_header Host ${sentry_host%%:*};
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_ssl_server_name on;
    proxy_ssl_name ${sentry_host%%:*};
}
EOF
else
  : >/tmp/nginx/sentry-tunnel.conf
fi

if [ -z "$space_origin" ]; then
  echo "twake-chat: TWAKE_SPACE_URL unset, Twake Space cannot frame /embed/"
fi
if [ -z "$mail_origin" ]; then
  echo "twake-chat: TWAKE_MAIL_URL unset, Twake Mail cannot frame /intents"
fi

# The Flutter client may still serve under /web/ on this host while both run
# side by side (D961): REMOVE_CHAT_FLUTTER=false answers its workers 404, which
# leaves the Flutter ones installed instead of retiring them
if [ "$(printf '%s' "${REMOVE_CHAT_FLUTTER:-}" | tr -d ' ')" = "false" ]; then
  echo 'location ~ ^/web/(flutter_service_worker|push_sw)\.js$ { return 404; }' >/tmp/nginx/flutter-retirement.conf
else
  : >/tmp/nginx/flutter-retirement.conf
fi

echo "twake-chat: runtime configuration and CSP written for ${HOMESERVER_URL:-the default homeserver}"
