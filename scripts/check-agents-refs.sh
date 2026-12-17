#!/usr/bin/env bash
# Fails when a name in backticks of AGENTS.md no longer exists in the repository.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

missing=0
while IFS= read -r ref; do
  case "$ref" in
    *' '* | *'<'* | *'*'* | *X.Y.Z* | -* ) continue ;;
  esac
  name="${ref%/}"
  name="${name#src/}"
  if git ls-files --cached --others --exclude-standard | grep -F -- "$name" >/dev/null; then continue; fi
  if git grep -qF -- "${name##*/}" -- . ':!AGENTS.md'; then continue; fi
  echo "AGENTS.md: \`$ref\` is nowhere in the repository" >&2
  missing=1
done < <(grep -oE '`[^`]+`' AGENTS.md | tr -d '`' | sort -u)

exit "$missing"
