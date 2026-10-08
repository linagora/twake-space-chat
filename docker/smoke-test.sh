#!/usr/bin/env bash
# Runs the image as in production (uid 101, read-only root filesystem, /tmp as tmpfs, no
# capability) and checks what it serves.
#
#   docker/smoke-test.sh twake-chat:dev
set -euo pipefail

IMAGE="${1:?usage: $0 <image>}"
NAME="twake-chat-smoke-$$"
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

docker run -d --name "$NAME" \
  --read-only --tmpfs /tmp --user 101 --cap-drop ALL --security-opt no-new-privileges \
  -p 127.0.0.1::8080 \
  -e HOMESERVER_URL='https://matrix.example.com/' \
  -e TWAKE_SPACE_URL='https://space.example.com/' \
  -e SSO_URL='https://sso.example.com' \
  -e SENTRY_DSN='https://secret-key@errors.example.com/42' \
  -e CSP_CONNECT_SRC='https://tom.example.com/path wss://livekit.example.com' \
  "$IMAGE" >/dev/null
BASE="http://$(docker port "$NAME" 8080/tcp | head -1)"

failures=0
expect() {
  # shellcheck disable=SC2053 # $3 is a glob pattern
  if [[ "$2" == $3 ]]; then
    echo "ok   $1"
  else
    echo "FAIL $1: got '$2'"
    failures=$((failures + 1))
  fi
}
body() { curl -fsS "$@" 2>&1 || true; }
header() {
  local path=$1 name=$2
  curl -fsS -o /dev/null -D - "$BASE$path" | tr -d '\r' |
    awk -v name="${name,,}" 'tolower($0) ~ "^" name ": " { sub(/^[^:]*: /, ""); print }'
}

for _ in $(seq 1 30); do
  curl -fsS -o /dev/null "$BASE/healthz" 2>/dev/null && break
  sleep 1
done

expect '/healthz answers ok' "$(body "$BASE/healthz")" 'ok'
expect 'nginx runs as uid 101' "$(docker exec "$NAME" stat -c %u /proc/1)" '101'
expect 'no local configuration shipped' \
  "$(docker exec "$NAME" sh -c 'ls /usr/share/nginx/html/.env.js /usr/share/nginx/html/.env.example.js 2>/dev/null | wc -l')" '0'
expect '/ serves index.html' "$(body "$BASE/")" '*<div id="root"*'
expect 'app routes fall back to index.html' "$(body "$BASE/rooms/abc")" '*<div id="root"*'
expect 'index.html is revalidated' "$(header / Cache-Control)" 'no-cache'
expect '/.env.js comes from the environment' "$(body "$BASE/.env.js")" '*window.HOMESERVER_URL = "https://matrix.example.com/"*'
expect '/.env.js is never cached' "$(header /.env.js Cache-Control)" 'no-store'
expect '/config.json is served' "$(body "$BASE/config.json")" '*"homeserver"*'
expect '/config.json is never cached' "$(header /config.json Cache-Control)" 'no-store'
script="$(body "$BASE/" | grep -o 'src="/static/js/[^"]*"' | head -1 | cut -d'"' -f2)"
expect 'hashed assets are cached for a year' "$(header "$script" Cache-Control)" '*immutable'
csp="$(header / Content-Security-Policy)"
expect 'CSP sent' "$csp" "default-src 'self'; script-src 'self' 'wasm-unsafe-eval';*"
connect="$(grep -o 'connect-src [^;]*' <<<"$csp")"
for origin in https://matrix.example.com https://errors.example.com https://tom.example.com wss://livekit.example.com; do
  expect "CSP: $origin in connect-src" "$connect" "* $origin*"
done
expect 'CSP: no open connect-src with CSP_CONNECT_SRC set' "$connect" '!(* https: *)'
expect 'CSP: the Sentry key stays out' "$(grep -c secret-key <<<"$csp" || true)" '0'
expect 'CSP: pages refuse to be framed' "$csp" "*frame-ancestors 'none'"
expect 'CSP on the SPA fallback too' "$(header /rooms/abc Content-Security-Policy)" "$csp"
expect 'CSP on assets too' "$(header "$script" Content-Security-Policy)" "$csp"
expect 'COOP on the app' "$(header / Cross-Origin-Opener-Policy)" 'same-origin'
expect 'the embedded room serves index.html' "$(body "$BASE/embed/rooms/abc")" '*<div id="root"*'
embed_csp="$(header /embed/rooms/abc Content-Security-Policy)"
expect 'CSP: Twake Space may frame the embedded room' "$embed_csp" "*frame-ancestors 'self' https://space.example.com"
expect 'CSP: the embedded room frames the homeserver and the SSO' \
  "$embed_csp" "*frame-src 'self' https://matrix.example.com https://sso.example.com;*"
expect 'no COOP on the embedded room, for the sign-in popup' "$(header /embed/rooms/abc Cross-Origin-Opener-Policy)" ''
expect 'no COOP on the Twake SSO callback, for the sandboxed popup' "$(header /oidc/callback Cross-Origin-Opener-Policy)" ''
expect 'the Twake SSO callback serves index.html' "$(body "$BASE/oidc/callback")" '*<div id="root"*'
expect 'the overlay of Twake Space is a file, not the app' "$(body "$BASE/embed/overlay.html")" '!(*<div id="root"*)'
expect 'CSP: Twake Space may frame the overlay' \
  "$(header /embed/overlay.html Content-Security-Policy)" "*frame-ancestors 'self' https://space.example.com"
expect 'X-Content-Type-Options' "$(header / X-Content-Type-Options)" 'nosniff'
expect 'Referrer-Policy' "$(header / Referrer-Policy)" 'strict-origin-when-cross-origin'
expect 'no nginx version disclosed' "$(header / Server)" 'nginx'

if ((failures > 0)); then
  echo "$failures check(s) failed; container logs:"
  docker logs "$NAME" 2>&1 | tail -40
  exit 1
fi
echo "all checks passed"
