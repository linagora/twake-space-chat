#!/usr/bin/env bash
# Boots Synapse and Dex, waits until Synapse answers and seeds the test users.
set -euo pipefail
cd "$(dirname "$0")/.."

export E2E_UID="$(id -u)" E2E_GID="$(id -g)"
# The local clones ToM and Meet are built from (docker-compose.yaml)
export TOM_SRC="${TOM_SRC:-$PWD/../../ToM-Server}" MEET_SRC="${MEET_SRC:-$PWD/../../meet}" \
  SIDE_SRC="${SIDE_SRC:-$PWD/../../twake-chat-side-service}" \
  HARNESS_SRC="${HARNESS_SRC:-$PWD/../../twake-harness}"
# The assistants run where a clone of twake-harness is: without one, the side
# service answers 404 on them and the tests of a real assistant skip (D551).
# The QA environment leaves them out (E2E_NO_HARNESS, its common.sh)
if [ -z "${E2E_NO_HARNESS:-}" ] && [ -d "$HARNESS_SRC" ]; then
  export E2E_HARNESS_URL=http://harness-api:8080
fi
DATA=.data/synapse
IMAGE=ghcr.io/element-hq/synapse:v1.162.0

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
# Self-signed certificate of the federation port, for ToM
if [ ! -f "$DATA/tls.crt" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=localhost" \
    -addext "subjectAltName=DNS:localhost" -keyout "$DATA/tls.key" \
    -out "$DATA/tls.crt" >/dev/null 2>&1
  chmod 644 "$DATA/tls.key"
fi
cp docker/synapse/homeserver.yaml docker/synapse/log.config docker/synapse/side-service.yaml docker/synapse/harness.yaml "$DATA/"

# SYNAPSE_SYNC_WORKERS=1 (load runs): Synapse with a sync worker behind
# synapse-router (docker/synapse/sync-worker.yaml). Redis comes first: the main
# process connects to it at its start
FIRST="postgres mailpit dex ldap synapse"
if [ "${SYNAPSE_SYNC_WORKERS:-0}" = 1 ]; then
  export COMPOSE_PROFILES="${COMPOSE_PROFILES:+$COMPOSE_PROFILES,}sync-workers"
  cat docker/synapse/workers.yaml >> "$DATA/homeserver.yaml"
  cp docker/synapse/sync-worker.yaml "$DATA/"
  FIRST="redis $FIRST synapse-sync-1 synapse-router"
fi

# ToM logs in to Synapse as an admin: Synapse and its users come first
docker compose -f docker/docker-compose.yaml up -d --wait $FIRST

# The users exist in Synapse before their first SSO sign-in, with a password
# for the checks that do not go through the browser. Synapse answers its
# health check a moment before it registers: each account is checked by a
# sign-in, and registered again until it works
register_user() {
  for attempt in $(seq 1 10); do
    docker compose -f docker/docker-compose.yaml exec -T synapse \
      register_new_matrix_user -u "$1" -p "$2" "$3" \
      -c /data/homeserver.yaml http://localhost:8008 >/dev/null 2>&1 || true
    curl -fsS -X POST http://127.0.0.1:8008/_matrix/client/v3/login \
      -H 'Content-Type: application/json' \
      -d "{\"type\":\"m.login.password\",\"identifier\":{\"type\":\"m.id.user\",\"user\":\"$1\"},\"password\":\"$2\"}" \
      >/dev/null 2>&1 && return 0
    sleep 2
  done
  echo "The user $1 could not be registered" >&2
  return 1
}
register_user tomadmin tomadmin-password --admin
# The test users, by the admin API: it also gives a password to an account a
# sign-in through Dex made first (a browser on this stack), and binds the
# email, as the SSO would (the OIDC mapping of the stack does not): ToM
# gives it to Meet, which knows the users by it (D30)
ADMIN_TOKEN=$(curl -fsS -X POST http://127.0.0.1:8008/_matrix/client/v3/login \
  -H 'Content-Type: application/json' \
  -d '{"type":"m.login.password","identifier":{"type":"m.id.user","user":"tomadmin"},"password":"tomadmin-password"}' \
  | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
for user in alice bob perf dana erin; do
  curl -fsS -X PUT "http://127.0.0.1:8008/_synapse/admin/v2/users/@$user:localhost" \
    -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
    -d "{\"password\":\"password\",\"admin\":false,\"logout_devices\":false,\"threepids\":[{\"medium\":\"email\",\"address\":\"$user@twake.test\"}]}" >/dev/null
done
# The model of the demo bot, when a key is there
OPENROUTER_API_KEY="${OPENROUTER_API_KEY:-$(grep -s '^OPENROUTER_API_KEY=' .env | cut -d= -f2- || true)}"
OPENROUTER_BASE_URL="${OPENROUTER_BASE_URL:-$(grep -s '^OPENROUTER_BASE_URL=' .env | cut -d= -f2- || true)}"
OPENROUTER_BASE_URL="${OPENROUTER_BASE_URL:-https://ai-api.linagora.com/v1}"
E2E_AGENT_MODEL="${E2E_AGENT_MODEL:-$(grep -s '^E2E_AGENT_MODEL=' .env | cut -d= -f2- || true)}"
E2E_AGENT_MODEL="${E2E_AGENT_MODEL:-kimi-k3}"
mkdir -p .data/tom
cp docker/tom/config.yaml .data/tom/config.yaml
# ToM, and the calls (D30): LiveKit, Meet behind ToM, Egress and MinIO for
# the recordings
docker compose -f docker/docker-compose.yaml up -d --build tom livekit meet egress
for attempt in $(seq 1 60); do
  curl -fsS http://127.0.0.1:3001/_matrix/identity/v2 >/dev/null 2>&1 && break
  [ "$attempt" = 60 ] && { echo "ToM did not start" >&2; docker compose -f docker/docker-compose.yaml logs tom | tail -20; exit 1; }
  sleep 2
done
# Meet answers (401) once its migrations ran and its application is seeded
for attempt in $(seq 1 90); do
  curl -s -o /dev/null http://127.0.0.1:8071/api/v1.0/rooms/ 2>/dev/null && break
  [ "$attempt" = 90 ] && { echo "Meet did not start" >&2; docker compose -f docker/docker-compose.yaml logs meet | tail -30; exit 1; }
  sleep 2
done
# The assistants (D386), before the side service that relays to them. A
# failure here spares the rest of the suite: the side service keeps their
# address, so the tests of a real assistant fail on its 502, in plain sight
if [ -n "${E2E_HARNESS_URL:-}" ]; then
  docker compose -f docker/docker-compose.yaml up -d --build --wait harness-api harness-matrix ||
    { echo "The harness did not start: its tests will fail" >&2; docker compose -f docker/docker-compose.yaml logs harness-api harness-matrix | tail -40 || true; }
fi
# The side service (D387, D388): call tokens, public pages, assistants
docker compose -f docker/docker-compose.yaml up -d --build side-service
for attempt in $(seq 1 60); do
  curl -fsS http://127.0.0.1:3003/health/ready >/dev/null 2>&1 && break
  [ "$attempt" = 60 ] && { echo "The side service did not start" >&2; docker compose -f docker/docker-compose.yaml logs side-service | tail -20; exit 1; }
  sleep 2
done

# A real authenticated request, as the skill asks
curl -fsS -X POST http://127.0.0.1:8008/_matrix/client/v3/login \
  -H 'Content-Type: application/json' \
  -d '{"type":"m.login.password","identifier":{"type":"m.id.user","user":"alice"},"password":"password"}' \
  >/dev/null
node scripts/seed.mjs
node scripts/seed-encryption.mjs

# The large account of the perf tests (300 rooms, 5 000 messages) takes a
# few minutes: only on demand
if [ -n "${SEED_LARGE:-}" ]; then
  node scripts/seed-large.mjs
  node scripts/seed-large-encrypted.mjs
fi

# A bot, when a model key is there (e2e/.env or the environment): a Hermes
# profile on the account @hermes_demo:localhost (DECISION.md D27). Without a
# key the stack runs without bots and the bot tests skip themselves.
if [ -n "$OPENROUTER_API_KEY" ]; then
  docker compose -f docker/docker-compose.yaml exec -T synapse \
    register_new_matrix_user -u hermes_demo -p hermes-demo-password --no-admin \
    -c /data/homeserver.yaml http://localhost:8008 >/dev/null 2>&1 || true
  mkdir -p .data/hermes
  OPENROUTER_API_KEY="$OPENROUTER_API_KEY" OPENROUTER_BASE_URL="$OPENROUTER_BASE_URL" \
    E2E_AGENT_MODEL="$E2E_AGENT_MODEL" node scripts/hermes-env.mjs .data/hermes
  docker compose -f docker/docker-compose.yaml --profile bots up -d hermes
  # The bot announces its commands in every room it is in (MSC4332); Hermes
  # does not do it itself
  node scripts/hermes-commands.mjs >.data/hermes-commands.log 2>&1 &
  echo "Bot @hermes_demo:localhost: Hermes gateway started"
fi
echo "Synapse :8008, ToM :3001, Meet :8071, Dex dex.localhost:5556, mails :8025: ready"
