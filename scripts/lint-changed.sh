#!/usr/bin/env bash
# The lint of a pull request (DECISION.md D884): Oxlint on the whole tree, Rslint
# on the files that differ from the base branch. A change to what decides the
# lint itself lints everything.
set -euo pipefail

base=${BASE_REF:-origin/main}
changed=$(git diff --name-only "$base" HEAD)
lint_setup='^(rslint\.config\.mjs|eslint-suppressions\.json|\.oxlintrc\.json|package(-lock)?\.json|\.nvmrc|tsconfig.*\.json|\.prettierrc.*|scripts/lint-changed\.sh|\.github/workflows/ci\.yml)$'
rslint=(npx rslint --suppressions-location eslint-suppressions.json)

npx oxlint

if grep -qE "$lint_setup" <<<"$changed"; then
  echo 'The lint setup changed: Rslint on the whole tree'
  "${rslint[@]}"
  exit
fi

# -r: without a file Rslint would lint the whole tree
git diff -z --name-only --diff-filter=d "$base" HEAD -- \
  '*.js' '*.cjs' '*.mjs' '*.jsx' '*.ts' '*.cts' '*.mts' '*.tsx' |
  xargs -0 -r "${rslint[@]}"
