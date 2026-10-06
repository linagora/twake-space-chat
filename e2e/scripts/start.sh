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
# Self-signed certificate of the federation port, for ToM
if [ ! -f "$DATA/tls.crt" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=localhost" \
    -addext "subjectAltName=DNS:localhost" -keyout "$DATA/tls.key" \
    -out "$DATA/tls.crt" >/dev/null 2>&1
  chmod 644 "$DATA/tls.key"
fi
cp docker/synapse/homeserver.yaml "$DATA/homeserver.yaml"

# ToM logs in to Synapse as an admin: Synapse and its users come first
docker compose -f docker/docker-compose.yaml up -d --wait postgres mailpit dex ldap synapse

# The users exist in Synapse before their first SSO sign-in, with a password
# for the checks that do not go through the browser
for user in alice bob perf; do
  docker compose -f docker/docker-compose.yaml exec -T synapse \
    register_new_matrix_user -u "$user" -p password --no-admin \
    -c /data/homeserver.yaml http://localhost:8008 >/dev/null 2>&1 || true
done

docker compose -f docker/docker-compose.yaml exec -T synapse \
  register_new_matrix_user -u tomadmin -p tomadmin-password --admin \
  -c /data/homeserver.yaml http://localhost:8008 >/dev/null 2>&1 || true
# The configuration of ToM, with the assistants (D27) when a model key is
# there: ToM writes their Hermes profiles under .data/hermes/profiles
OPENROUTER_API_KEY="${OPENROUTER_API_KEY:-$(grep -s '^OPENROUTER_API_KEY=' .env | cut -d= -f2-)}"
mkdir -p .data/tom .data/hermes/profiles
cp docker/tom/config.yaml .data/tom/config.yaml
if [ -n "$OPENROUTER_API_KEY" ]; then
  cat >>.data/tom/config.yaml <<TOM_BOTS

bots:
  enabled: true
  hermes_profiles_dir: /data/hermes/profiles
  hermes_homeserver_url: http://127.0.0.1:8008
  model:
    provider: openrouter
    name: anthropic/claude-haiku-4.5
    api_key: $OPENROUTER_API_KEY
  publish_interval_ms: 5000
TOM_BOTS
fi
docker compose -f docker/docker-compose.yaml up -d --build tom livekit lk-jwt
for attempt in $(seq 1 60); do
  curl -fsS http://127.0.0.1:3001/_matrix/identity/v2 >/dev/null 2>&1 && break
  [ "$attempt" = 60 ] && { echo "ToM did not start" >&2; docker compose -f docker/docker-compose.yaml logs tom | tail -20; exit 1; }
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
  OPENROUTER_API_KEY="$OPENROUTER_API_KEY" node scripts/hermes-env.mjs .data/hermes
  docker compose -f docker/docker-compose.yaml --profile bots up -d hermes
  # The bot announces its commands in every room it is in (MSC4332); Hermes
  # does not do it itself
  node scripts/hermes-commands.mjs >.data/hermes-commands.log 2>&1 &
  # What ToM will do for the assistant of a user (D27): an identity for the
  # bot, its device signed, and the answer of `bots/me` in .data/hermes/bot.json
  # for the tests. Waits for Hermes to publish its keys: in the background
  node scripts/hermes-identity.mjs .data/hermes >.data/hermes-identity.log 2>&1 &
  echo "Bot @hermes_demo:localhost: Hermes gateway started"
fi
echo "Synapse :8008, ToM :3001, Dex dex.localhost:5556, mails :8025: ready"
