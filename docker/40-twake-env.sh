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

for name in HOMESERVER_URL SSO_IDP_ID ANALYTICS_URL TWAKE_SPACE_URL PUSH_GATEWAY_URL TWAKE_DRIVE_URL TWAKE_PROXY_URL TWAKE_MAIL_URL PUBLIC_PAGES_URL SSO_URL SSO_CLIENT_ID SENTRY_DSN SENTRY_ENVIRONMENT SENTRY_FEEDBACK_ENABLED ASSISTANT_CREATOR_USER_ID; do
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

# connect-src: the homeserver (the default of src/app/config.ts when unset),
# the analytics endpoint, twake-common-proxy (the GIFs, D63), and the services
# of the well-known of the homeserver (ToM, which is the token service of the
# calls, LiveKit, Meet). Never every https/wss origin (D210): the access token
# would go to whatever the well-known says. The services come from
# CSP_CONNECT_SRC (space separated) when it is set; otherwise from the https
# origins found in the well-known, read once at start (the operator controls
# it, as the homeserver). Each also gets its wss counterpart (LiveKit); a
# LiveKit server on another host than the well-known lists needs CSP_CONNECT_SRC.
# If the well-known cannot be read the CSP stays closed, with a warning.
# 'wasm-unsafe-eval': the Rust crypto of matrix-js-sdk is WebAssembly.
# 'unsafe-inline' styles: MUI (emotion) injects its styles at run time.
# Without HOMESERVER_URL the app reads the homeserver of config.json (the
# file of the image, or the one the infrastructure mounts over it)
file_homeserver=$(sed -n 's/.*"homeserver" *: *"\([^"]*\)".*/\1/p' /usr/share/nginx/html/config.json 2>/dev/null | head -n 1)
homeserver=$(origin "${HOMESERVER_URL:-${file_homeserver:-https://matrix.linagora.com}}")
connect="'self' $homeserver $(origin "${ANALYTICS_URL:-}") $(origin "${TWAKE_PROXY_URL:-}") $(dsn_origin "${SENTRY_DSN:-}")"
if [ -n "${CSP_CONNECT_SRC:-}" ]; then
  for url in $CSP_CONNECT_SRC; do
    connect="$connect $(origin "$url")"
  done
else
  well_known=""
  for _ in 1 2 3; do
    well_known=$(wget -q -T 5 -O - "$homeserver/.well-known/matrix/client" 2>/dev/null) && break
    well_known=""
    sleep 1
  done
  if [ -n "$well_known" ]; then
    # https only; a templated URL ({username}) has no origin and is dropped
    for url in $(printf '%s' "$well_known" | grep -o '"https://[^"]*"' | tr -d '"'); do
      o=$(origin "$url")
      case "$o" in
        "") ;;
        *) case " $connect " in *" $o "*) ;; *) connect="$connect $o wss${o#https}" ;; esac ;;
      esac
    done
    echo "twake-chat: connect-src extended with the services of $homeserver/.well-known/matrix/client"
  else
    echo "twake-chat: WARNING: CSP_CONNECT_SRC unset and $homeserver/.well-known/matrix/client unreadable: connect-src allows only the homeserver, ANALYTICS_URL, TWAKE_PROXY_URL, SENTRY_DSN, TWAKE_DRIVE_URL and SSO_URL; ToM, LiveKit and Meet are blocked"
  fi
fi
# Twake Drive (D36): its picker is an iframe, its API is called from here.
# The URL is a template ({localpart}): the first label of the host becomes « * »
drive_origin=""
if [ -n "${TWAKE_DRIVE_URL:-}" ]; then
  drive_origin=$(origin "$(printf '%s' "$TWAKE_DRIVE_URL" | sed -E 's#^(https?://)[^./]*[{][^}]*[}][^./]*[.]#\1*.#')")
  connect="$connect $drive_origin $(origin "${SSO_URL:-}")"
fi
frame="'self'"
[ -n "$drive_origin" ] && frame="$frame $drive_origin"
# Twake Mail (D65): the stack sends the intent of its composer there. Not in
# Twake Space (/embed/), where « Send an e-mail » opens a tab
main_frame=$frame
[ -n "${TWAKE_MAIL_URL:-}" ] && main_frame="$main_frame $(origin "$TWAKE_MAIL_URL")"
# The bar of the platform (D64) shows its home icon and the avatar of the user
img="'self' blob: data:"
[ -n "$drive_origin" ] && img="$img $drive_origin"
# The previews of the GIF picker (D63) load from twake-common-proxy
proxy_origin=$(origin "${TWAKE_PROXY_URL:-}")
img="$img $proxy_origin"
mkdir -p /tmp/nginx
cat >/tmp/nginx/csp.conf <<EOF
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src $img; media-src 'self' blob:; font-src 'self'; connect-src $connect; worker-src 'self' blob:; frame-src $main_frame; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
EOF
# The routes /embed/ (D39, ADR 010 of Twake Space): framed by Twake Space
# (TWAKE_SPACE_URL) and by Chat itself, which signs in in a hidden frame
# through the homeserver and the identity provider Synapse sends the user
# to (SSO_URL, or the origins of CSP_FRAME_SRC, space separated, when
# Synapse sends the user elsewhere). No Cross-Origin-Opener-Policy there
# (embed-headers.conf)
space_origin=$(origin "${TWAKE_SPACE_URL:-}")
embed_frame="$frame $(origin "${HOMESERVER_URL:-${file_homeserver:-https://matrix.linagora.com}}") $(origin "${SSO_URL:-}")"
for url in ${CSP_FRAME_SRC:-}; do
  embed_frame="$embed_frame $(origin "$url")"
done
cat >/tmp/nginx/csp-embed.conf <<EOF
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: $proxy_origin; media-src 'self' blob:; font-src 'self'; connect-src $connect; worker-src 'self' blob:; frame-src $embed_frame; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' $space_origin" always;
EOF
if [ -z "$space_origin" ]; then
  echo "twake-chat: TWAKE_SPACE_URL unset, Twake Space cannot frame /embed/"
fi

echo "twake-chat: runtime configuration and CSP written for ${HOMESERVER_URL:-the default homeserver}"
