#!/usr/bin/env bash
# Takes the Docker Hub images of the stack from mirror.gcr.io, Google's mirror
# of Docker Hub, under their Docker Hub names: start.sh, the builds of ToM and
# Meet, and stop.sh then find them on the machine. The CI runs it before
# start.sh: anonymous pulls from Docker Hub hit its rate limit (429) on the
# runners of the organization. An image the mirror does not have is left to
# Docker Hub.
set -euo pipefail
cd "$(dirname "$0")/.."

# The images of the services, but not the ones built here (ToM, Meet)
SERVICES=$(docker compose -f docker/docker-compose.yaml config --format json |
  node -e 'const { services } = JSON.parse(require("fs").readFileSync(0, "utf8"))
for (const service of Object.values(services)) if (!service.build) console.log(service.image)')
# The bases of the builds, from their Dockerfiles: ToM, Meet (its target
# backend-development), and the harness, which the gateway of its profile runs
# too; then the image stop.sh runs. The Dockerfile of Chat names mirror.gcr.io
# itself.
BASES='oven/bun:debian debian:stable-slim python:3.13.5-alpine3.21 node:24-slim alpine'

for image in $SERVICES $BASES; do
  name=${image#docker.io/}
  host=${name%%/*}
  # Another registry (ghcr.io…), or a digest, which no tag can name
  if [[ $name == */* && ($host == *.* || $host == *:* || $host == localhost) ]] ||
    [[ $name == *@* ]]; then
    continue
  fi
  [[ $name == *:* ]] || name=$name:latest
  [[ $name == */* ]] || name=library/$name
  if docker pull -q "mirror.gcr.io/$name" >/dev/null; then
    docker tag "mirror.gcr.io/$name" "$image"
  else
    echo "Not on mirror.gcr.io, left to Docker Hub: $image" >&2
  fi
done
