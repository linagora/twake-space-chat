#!/usr/bin/env bash
# PreToolUse hook (Bash): a `git commit` that changes the screens (src/ui/)
# must also add or change an end-to-end test (e2e/**/*.e2e.ts), DECISION.md D9.
# Reads the hook JSON on stdin; exit 2 blocks the commit and tells Claude why.
set -euo pipefail

command="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("command",""))')"
case "$command" in
  *"git commit"*) ;;
  *) exit 0 ;;
esac

staged="$(git diff --cached --name-only 2>/dev/null || true)"
# `git commit -a` stages tracked changes at commit time
case "$command" in
  *" -a"*|*"--all"*) staged="$staged"$'\n'"$(git diff --name-only 2>/dev/null || true)" ;;
esac

# A change with nothing visible to test (refactor, dead code) says why in its
# message: `No-e2e: <reason>` (DECISION.md D9)
case "$command" in
  *"No-e2e: "[[:alnum:]]*) exit 0 ;;
esac

# A spec beside a screen is a test, not a screen: it needs no e2e of its own
screens="$(grep '^src/ui/' <<<"$staged" | grep -v '\.spec\.[jt]sx\?$' || true)"
if [ -n "$screens" ] && ! grep -q '^e2e/.*\.e2e\.ts$' <<<"$staged"; then
  echo "Blocked: this commit changes src/ui/ without an e2e test (e2e/**/*.e2e.ts)." >&2
  echo "Every feature has an e2e test (DECISION.md D9). Add or update it in the same commit," >&2
  echo "or, for a change with nothing visible (refactor, dead code), put \"No-e2e: <reason>\" in the message." >&2
  exit 2
fi
