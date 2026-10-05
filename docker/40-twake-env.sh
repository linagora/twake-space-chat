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

for name in HOMESERVER_URL SSO_IDP_ID POSTHOG_KEY POSTHOG_HOST TWAKE_SPACE_URL; do
  eval "value=\${$name:-}"
  if [ -n "$value" ]; then
    printf 'window.%s = %s\n' "$name" "$(js_string "$value")" >>"$out"
  fi
done

# The origin (scheme://host[:port]) of a URL, empty when it is not one
origin() {
  printf '%s' "$1" | sed -n -E 's#^(https?://[A-Za-z0-9.:-]+).*#\1#p'
}

# connect-src: the homeserver, then any https/wss origin, because ToM and
# LiveKit come from the well-known of the homeserver at run time.
# ponytail: list ToM and LiveKit here once the deployment fixes them
# 'wasm-unsafe-eval': the Rust crypto of matrix-js-sdk is WebAssembly.
# 'unsafe-inline' styles: MUI (emotion) injects its styles at run time.
connect="'self' $(origin "${HOMESERVER_URL:-}") $(origin "${POSTHOG_HOST:-}") https: wss:"
mkdir -p /tmp/nginx
cat >/tmp/nginx/csp.conf <<EOF
add_header Content-Security-Policy "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src $connect; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
EOF

echo "twake-chat: runtime configuration and CSP written for ${HOMESERVER_URL:-the default homeserver}"
