#!/bin/bash
#
# Builds the images of the chaos stack of Twake Chat, then pulls the others:
#   - the web app of the commit under test, from its Dockerfile, as scripts/qa-environment/build.sh does;
#   - ToM-Server from TOM_SRC (a clone of one's own), else from a clone of TOM_REF (the ref the e2e workflow uses) kept in
#     $CHAOS_RUN/src, as scripts/qa-environment/build.sh does;
#   - Synapse: the version of e2e/docker with the S3 storage provider (conf/synapse/Dockerfile);
#   - the PostgreSQL nodes: PostgreSQL 16 with Patroni and etcd (conf/postgres/Dockerfile).
# APP_IMAGE / TOM_IMAGE / SYNAPSE_IMAGE given (published images): no build, those are pulled.
#
set -euo pipefail
. "$(dirname "$0")/common.sh"

image_or_pull() {  # image_or_pull <image>: true when given (not ours), after making sure it is there
  docker image inspect "$1" >/dev/null 2>&1 || docker pull --quiet "$1"
}

if [ "$APP_IMAGE" != "$BUILT_APP_IMAGE" ]; then
  echo "==> Using $APP_IMAGE (APP_IMAGE): no build"
  image_or_pull "$APP_IMAGE"
else
  echo "==> The web app of $(git -C "$REPO_DIR" rev-parse --short HEAD) ($APP_IMAGE)"
  docker build --quiet --build-arg BUILD_ID="$(git -C "$REPO_DIR" rev-parse HEAD)" -t "$APP_IMAGE" "$REPO_DIR" >/dev/null
fi

if [ "$TOM_IMAGE" != "$BUILT_TOM_IMAGE" ]; then
  echo "==> Using $TOM_IMAGE (TOM_IMAGE): no build"
  image_or_pull "$TOM_IMAGE"
else
  src="$TOM_SRC"
  if [ -z "$src" ]; then
    src="$CHAOS_RUN/src/ToM-Server"
    if [ ! -d "$src/.git" ]; then
      mkdir -p "$(dirname "$src")"
      git clone --quiet --depth 1 --branch "$TOM_REF" "$TOM_REPO" "$src"
    else
      git -C "$src" fetch --quiet --depth 1 "$TOM_REPO" "$TOM_REF"
      git -C "$src" checkout --quiet --force --detach FETCH_HEAD
    fi
  fi
  [ -f "$src/Dockerfile" ] || { echo "No ToM-Server at $src" >&2; exit 1; }
  echo "==> ToM-Server from $src ($(git -C "$src" rev-parse --short HEAD 2>/dev/null || echo 'not a git clone')) ($TOM_IMAGE)"
  docker build --quiet -t "$TOM_IMAGE" "$src" >/dev/null
fi

if [ "$SYNAPSE_IMAGE" != "$BUILT_SYNAPSE_IMAGE" ]; then
  echo "==> Using $SYNAPSE_IMAGE (SYNAPSE_IMAGE): no build"
  image_or_pull "$SYNAPSE_IMAGE"
else
  echo "==> Synapse ($SYNAPSE_BASE_IMAGE) with the S3 storage provider ($SYNAPSE_IMAGE)"
  image_or_pull "$SYNAPSE_BASE_IMAGE"
  docker build --quiet --build-arg SYNAPSE_BASE_IMAGE="$SYNAPSE_BASE_IMAGE" -t "$SYNAPSE_IMAGE" "$CHAOS_DIR/conf/synapse" >/dev/null
fi

echo "==> PostgreSQL with Patroni and etcd ($POSTGRES_IMAGE)"
docker build --quiet -t "$POSTGRES_IMAGE" "$CHAOS_DIR/conf/postgres" >/dev/null

echo "==> Pulling the other images"
for image in $(compose config --images 2>/dev/null | sort -u); do
  case "$image" in "$APP_IMAGE"|"$TOM_IMAGE"|"$SYNAPSE_IMAGE"|"$POSTGRES_IMAGE") continue ;; esac
  image_or_pull "$image"
done
