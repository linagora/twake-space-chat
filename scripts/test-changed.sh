#!/usr/bin/env bash
# The unit specs of a pull request (DECISION.md D922): the specs that import,
# directly or not, a file that differs from the base branch. A change to what
# decides the run itself (jest setup, dependencies, this script) runs them all.
# Usage: scripts/test-changed.sh <shard>/<total>
set -euo pipefail

shard=${1:?usage: scripts/test-changed.sh <shard>/<total>}
base=${BASE_REF:-origin/main}
changed=$(git diff --name-only --diff-filter=d "$base" HEAD)
test_setup='^(jest\.config\.js|package(-lock)?\.json|\.nvmrc|tsconfig.*\.json|src/test/(resetStagedFiles|asyncUtilTimeout|snoozeNotificationPrompt)\.ts|scripts/test-changed\.sh|\.github/workflows/ci\.yml)$'

if grep -qE "$test_setup" <<<"$changed"; then
  echo 'The test setup changed: every spec'
  exec npx jest --ci --shard="$shard"
fi

sources=$(grep -E '^src/.*\.(ts|tsx|js|jsx|json)$' <<<"$changed" || true)
if [ -z "$sources" ]; then
  echo 'No source file changed: no spec'
  exit 0
fi

# shellcheck disable=SC2086
exec npx jest --ci --shard="$shard" --passWithNoTests --findRelatedTests $sources
