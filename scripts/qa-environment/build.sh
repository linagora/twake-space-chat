#!/usr/bin/env bash
#
# Builds what start.sh runs: the production image of the app from the working
# tree, the images of ToM and Meet from their sources, and the dependencies of
# the seed scripts.
#
#   scripts/qa-environment/build.sh
#   TOM_SRC=~/ToM-Server MEET_SRC=~/meet scripts/qa-environment/build.sh   # clones of one's own
#   TOM_REF=feat/bots scripts/qa-environment/build.sh                       # another branch of ToM
#
set -euo pipefail
source "$(dirname "$0")/common.sh"
use_node_24

# A clone kept by these scripts follows its branch; one given in TOM_SRC /
# MEET_SRC is used as it is
sync_clone() { # <dir> <repository> <ref>
  case "$1" in
    "$QA_CACHE"/*) ;;
    *)
      [ -d "$1" ] || { echo "No clone at $1" >&2; exit 1; }
      return 0
      ;;
  esac
  if [ ! -d "$1/.git" ]; then
    mkdir -p "$(dirname "$1")"
    git clone --quiet --depth 1 --branch "$3" "$2" "$1"
  else
    # From the repository given, not origin: MEET_REPO / TOM_REPO may change
    git -C "$1" fetch --quiet --depth 1 "$2" "$3"
    git -C "$1" checkout --quiet --force --detach FETCH_HEAD
  fi
  echo "    $(basename "$1"): $3 at $(git -C "$1" rev-parse --short HEAD)"
}

echo "==> Sources of ToM, Meet and the side service"
sync_clone "$TOM_SRC" "$TOM_REPO" "$TOM_REF"
sync_clone "$MEET_SRC" "$MEET_REPO" "$MEET_REF"
sync_clone "$SIDE_SRC" "$SIDE_REPO" "$SIDE_REF"

# seed-encryption.mjs imports matrix-js-sdk from the node_modules of the app
if [ ! -f "$REPO_DIR/node_modules/.package-lock.json" ] ||
  [ "$REPO_DIR/package-lock.json" -nt "$REPO_DIR/node_modules/.package-lock.json" ]; then
  echo "==> npm ci"
  (cd "$REPO_DIR" && npm ci --no-audit --no-fund)
fi

echo "==> Images of the stack (from mirror.gcr.io where it has them)"
"$E2E_DIR/scripts/pull-from-mirror.sh"
docker pull -q mirror.gcr.io/alpine/socat >/dev/null
# Left out by pull-from-mirror.sh, being on another registry; e2e/scripts/start.sh runs it too
docker pull -q ghcr.io/element-hq/synapse:v1.162.0 >/dev/null

echo "==> ToM, Meet and the side service"
compose build tom meet side-service

echo "==> The app ($APP_IMAGE)"
docker build -t "$APP_IMAGE" "$REPO_DIR"
