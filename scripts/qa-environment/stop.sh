#!/usr/bin/env bash
#
# Stops the QA environment started by start.sh and drops its data.
#
#   scripts/qa-environment/stop.sh
#
set -euo pipefail
source "$(dirname "$0")/common.sh"

# The bot announcer start.sh left running (with a model key only), and no
# other: e2e/scripts/stop.sh would also stop the one of a developer's stack
for pid in $(pgrep -f 'scripts/hermes-commands.mjs' || true); do
  [ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" = "$E2E_DIR" ] && kill "$pid" 2>/dev/null || true
done

compose --profile bots --profile sync-workers down -v --remove-orphans
# The data belongs to the container user: removed through Docker
if [ -d "$E2E_DIR/.data" ]; then
  docker run --rm -v "$E2E_DIR/.data:/data" mirror.gcr.io/library/alpine sh -c 'rm -rf /data/*' >/dev/null
  rm -rf "$E2E_DIR/.data"
fi
echo "==> QA environment '$QA_PROJECT' stopped"
