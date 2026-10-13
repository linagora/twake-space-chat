#!/usr/bin/env bash
#
# Starts a long lived copy of the e2e stack for manual or agent driven
# exploratory QA, under its own compose project, until stop.sh is called.
#
#   scripts/qa-environment/build.sh    # once, and whenever the code under test changes
#   scripts/qa-environment/start.sh
#
# Accounts: alice@twake.test, bob@twake.test, perf@twake.test, password
# "password", with the demo data of e2e/scripts/seed.mjs.
#
# The stack publishes the ports of the e2e tests on 127.0.0.1 (8008, 3001,
# 3100...): it cannot run beside a developer's e2e stack.
#
set -euo pipefail
source "$(dirname "$0")/common.sh"
use_node_24

for image in "$APP_IMAGE" twake-chat-e2e-tom twake-chat-e2e-meet; do
  docker image inspect "$image" >/dev/null 2>&1 || {
    echo "Missing image $image, build it first: scripts/qa-environment/build.sh" >&2
    exit 1
  }
done

# Another stack on the ports of this one (the e2e stack of a checkout)
for port in 8008 3100; do
  others="$(docker ps --filter "publish=$port" --format '{{.Names}}' | grep -v "^$QA_PROJECT-" || true)"
  if [ -n "$others" ]; then
    echo "Port $port is taken by $(echo $others): stop that stack first (e2e/scripts/stop.sh)" >&2
    exit 1
  fi
done

echo "==> The stack of the e2e tests, as compose project '$QA_PROJECT'"
"$E2E_DIR/scripts/start.sh"

echo "==> The app and the gateway"
compose up -d --wait app gateway

# What the browser will see, from inside the gateway
probe() { # <url>
  for _ in $(seq 1 30); do
    docker run --rm --network "container:$GATEWAY" mirror.gcr.io/library/alpine \
      wget -q -O /dev/null "$1" 2>/dev/null && return 0
    sleep 1
  done
  echo "$1 does not answer from the gateway, see: docker compose -p $QA_PROJECT logs" >&2
  exit 1
}
probe http://127.0.0.1:3100/healthz
probe http://127.0.0.1:8008/health
probe http://dex.localhost:5556/dex/.well-known/openid-configuration
probe http://127.0.0.1:3001/_matrix/identity/v2

cat <<INFO

==> The QA environment is up

From a browser on this host: http://127.0.0.1:3100

From a container (e.g. Playwright): --network container:$GATEWAY, then
  http://127.0.0.1:3100 (no host mapping: the gateway serves the addresses of the stack)

Accounts: alice@twake.test, bob@twake.test, perf@twake.test, password "password".
Mails: http://127.0.0.1:8025

Stop it with: scripts/qa-environment/stop.sh
INFO
