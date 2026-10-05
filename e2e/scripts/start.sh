#!/usr/bin/env bash
# Boots Synapse and Dex, waits until Synapse answers and seeds the test users.
set -euo pipefail
cd "$(dirname "$0")/.."

export E2E_UID="$(id -u)" E2E_GID="$(id -g)"
DATA=.data/synapse
IMAGE=ghcr.io/element-hq/synapse:latest

if [ ! -f "$DATA/localhost.signing.key" ]; then
  mkdir -p "$DATA"
  # Docker Desktop may not see a folder created just after one was removed
  for attempt in 1 2 3 4 5; do
    docker run --rm -v "$PWD/$DATA:/data" -e UID="$E2E_UID" -e GID="$E2E_GID" \
      -e SYNAPSE_SERVER_NAME=localhost -e SYNAPSE_REPORT_STATS=no \
      "$IMAGE" generate >/dev/null 2>&1 && break
    [ "$attempt" = 5 ] && { echo "Synapse config generation failed" >&2; exit 1; }
    sleep 2
  done
fi
cp docker/synapse/homeserver.yaml "$DATA/homeserver.yaml"

docker compose -f docker/docker-compose.yaml up -d --wait

# The users exist in Synapse before their first SSO sign-in, with a password
# for the checks that do not go through the browser
for user in alice bob; do
  docker compose -f docker/docker-compose.yaml exec -T synapse \
    register_new_matrix_user -u "$user" -p password --no-admin \
    -c /data/homeserver.yaml http://localhost:8008 >/dev/null 2>&1 || true
done

# A real authenticated request, as the skill asks
curl -fsS -X POST http://127.0.0.1:8008/_matrix/client/v3/login \
  -H 'Content-Type: application/json' \
  -d '{"type":"m.login.password","identifier":{"type":"m.id.user","user":"alice"},"password":"password"}' \
  >/dev/null
echo "Synapse http://127.0.0.1:8008, Dex http://dex.localhost:5556/dex: ready"
