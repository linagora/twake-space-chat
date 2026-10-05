#!/usr/bin/env bash
# Removes the containers, the network and the volumes, and the Synapse data.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose -f docker/docker-compose.yaml down -v --remove-orphans
# The data belongs to the container user: remove it through Docker
if [ -d .data ]; then
  docker run --rm -v "$PWD/.data:/data" alpine sh -c 'rm -rf /data/*' >/dev/null
  rm -rf .data
fi
