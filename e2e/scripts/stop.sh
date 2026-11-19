#!/usr/bin/env bash
# Removes the containers, the network and the volumes, and the Synapse data.
set -euo pipefail
cd "$(dirname "$0")/.."

pkill -f 'scripts/hermes-commands.mjs' 2>/dev/null || true
docker compose -f docker/docker-compose.yaml --profile bots --profile harness --profile sync-workers down -v --remove-orphans
# The data belongs to the container user: remove it through Docker
if [ -d .data ]; then
  docker run --rm -v "$PWD/.data:/data" alpine sh -c 'rm -rf /data/*' >/dev/null
  rm -rf .data
fi
