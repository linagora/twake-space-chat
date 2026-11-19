# Shared by build.sh, start.sh and stop.sh: sourced, never run.
#
# The QA environment is the stack of the e2e tests (e2e/docker, e2e/scripts)
# under a compose project of its own, plus docker-compose.qa.yaml: the
# production image of the app and a gateway whose loopback is that of the
# stack. A browser in a container that joins the gateway (docker run --network
# container:<QA_PROJECT>-gateway-1) sees the very addresses the e2e tests use:
# the app on http://127.0.0.1:3100, Synapse on :8008, ToM on :3001, Dex on
# dex.localhost:5556...

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
E2E_DIR="$REPO_DIR/e2e"

QA_PROJECT="${QA_PROJECT:-twake-chat-qa}"
# The scripts of e2e/ run docker compose without -p: this keeps them off the
# project of a developer's own e2e stack (twake-chat-e2e)
export COMPOSE_PROJECT_NAME="$QA_PROJECT"
export E2E_UID="$(id -u)" E2E_GID="$(id -g)"
APP_IMAGE="${APP_IMAGE:-twake-chat-qa-app}"
GATEWAY="${QA_PROJECT}-gateway-1"

# ToM and Meet are built from sources (e2e/docker/docker-compose.yaml). Unless
# TOM_SRC / MEET_SRC point at clones of one's own, build.sh keeps clones of
# the refs the CI uses here (.github/workflows/e2e.yml)
QA_CACHE="${QA_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/twake-chat-qa}"
export TOM_SRC="${TOM_SRC:-$QA_CACHE/ToM-Server}" MEET_SRC="${MEET_SRC:-$QA_CACHE/meet}" \
  SIDE_SRC="${SIDE_SRC:-$QA_CACHE/twake-chat-side-service}"
# No assistants here: `compose up` below would recreate the side service without
# the address start.sh gives it
export E2E_NO_HARNESS=1
TOM_REPO="${TOM_REPO:-https://github.com/linagora/ToM-Server.git}"
TOM_REF="${TOM_REF:-feat/twake-chat-calls}"
MEET_REPO="${MEET_REPO:-https://github.com/linto-ai/meet.git}"
MEET_REF="${MEET_REF:-v1.25}"
SIDE_REPO="${SIDE_REPO:-https://github.com/linagora/twake-chat-side-service.git}"
SIDE_REF="${SIDE_REF:-main}"

# SYNAPSE_SYNC_WORKERS=1: Synapse with a sync worker behind synapse-router
# (e2e/docker/synapse/sync-worker.yaml), for the load runs; the gateway then
# forwards 127.0.0.1:8008 to the router
if [ "${SYNAPSE_SYNC_WORKERS:-0}" = 1 ]; then
  export COMPOSE_PROFILES="${COMPOSE_PROFILES:+$COMPOSE_PROFILES,}sync-workers" SYNAPSE_ENTRY=synapse-router
fi

compose() {
  docker compose -f "$E2E_DIR/docker/docker-compose.yaml" \
    -f "$SCRIPT_DIR/docker-compose.qa.yaml" "$@"
}

# The seed scripts of e2e/ need Node 24 (.nvmrc): the one of nvm when the
# node of the PATH is older, as under cron
use_node_24() {
  local major
  major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  [ "$major" -ge 24 ] && return 0
  local dir
  dir="$(ls -d "${NVM_DIR:-$HOME/.nvm}"/versions/node/v24.* 2>/dev/null | sort -V | tail -n 1)"
  if [ -z "$dir" ]; then
    echo "Node 24 is needed (found $(node -v 2>/dev/null || echo none)): install it, e.g. nvm install 24" >&2
    exit 1
  fi
  export PATH="$dir/bin:$PATH"
}
