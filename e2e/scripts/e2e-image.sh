#!/usr/bin/env bash
# Runs the e2e suite against the production image, with its CSP, instead of
# the dev server: a request the CSP blocks fails the test (tests/csp-watch.js).
# Needs the stack of docker/ (scripts/start.sh). Extra arguments go to
# `e2e run` (a file, --reporter...).
set -euo pipefail
cd "$(dirname "$0")/.."

# IMAGE: an image already built, the very one to publish; otherwise one is
# built from the working tree
NAME=twake-chat-e2e-app
PORT=3100
if [ -z "${IMAGE:-}" ]; then
  IMAGE=twake-chat:e2e
  docker build -q -t "$IMAGE" .. >/dev/null
fi
docker rm -f "$NAME" >/dev/null 2>&1 || true
# Locked down as in production. The CSP lists what the local stack uses:
# ToM (the token service of the calls too), the analytics endpoint the
# analytics test routes, the LiveKit server and Meet (the actions in a call);
# the identity provider of Synapse and Synapse by its public_baseurl (the
# callback of the provider), which the sign-in in Twake Space frames
docker run -d --name "$NAME" --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges -p "$PORT:8080" \
  -e HOMESERVER_URL=http://127.0.0.1:8008 \
  -e TWAKE_SPACE_URL=https://space.twake.test/ \
  -e 'TWAKE_DRIVE_URL=https://{workplaceFqdn.localpart}.twake.test' \
  -e SSO_URL=https://sso.twake.test \
  -e SSO_CLIENT_ID=twake-chat \
  -e 'CSP_FRAME_SRC=http://dex.localhost:5556 http://localhost:8008' \
  -e CSP_CONNECT_SRC="http://127.0.0.1:3001 http://127.0.0.1:9 ws://127.0.0.1:7880 http://127.0.0.1:7880 http://127.0.0.1:8071 http://127.0.0.1:3003" \
  "$IMAGE" >/dev/null
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT

for attempt in $(seq 1 30); do
  node -e "fetch('http://127.0.0.1:$PORT/healthz').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))" && break
  [ "$attempt" = 30 ] && { echo "The image did not start" >&2; docker logs "$NAME" >&2; exit 1; }
  sleep 1
done

E2E_APP_URL="http://127.0.0.1:$PORT" npx e2e run "$@"
