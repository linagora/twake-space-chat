#!/usr/bin/env bash
# Manual test of check-e2e-coverage.sh: bash scripts/check-e2e-coverage.test.sh
set -u
hook="$(cd "$(dirname "$0")" && pwd)/check-e2e-coverage.sh"
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT
git init -q "$t/main" && git -C "$t/main" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
git -C "$t/main" worktree add -q "$t/wt" -b wt
mkdir -p "$t/wt/src/ui" "$t/wt/e2e"
fail=0
run() { # name expected-exit command cwd
  python3 -c 'import json,sys; print(json.dumps({"tool_input":{"command":sys.argv[1]},"cwd":sys.argv[2]}))' "$3" "$4" | "$hook" 2>/dev/null
  got=$?; [ "$got" = "$2" ] || { echo "FAIL $1: expected $2, got $got"; fail=1; }
}
echo x >"$t/wt/src/ui/A.tsx"; git -C "$t/wt" add src/ui/A.tsx
run "ui only, cd" 2 "cd $t/wt && git commit -m x" "$t/main"
run "ui only, git -C" 2 "git -C $t/wt commit -m x" "$t/main"
run "ui only, cwd is the worktree" 2 "git commit -m x" "$t/wt"
run "No-e2e" 0 "git -C $t/wt commit -m 'x
No-e2e: nothing visible'" "$t/main"
run "words in an echo only" 0 "echo 'git commit' && git status" "$t/wt"
echo x >"$t/wt/e2e/a.e2e.ts"; git -C "$t/wt" add e2e/a.e2e.ts
run "ui + e2e, cd" 0 "cd $t/wt; git commit -m x" "$t/main"
run "ui + e2e, git -C" 0 "git -C $t/wt commit -m x" "$t/main"
[ "$fail" = 0 ] && echo "all passed"
exit "$fail"
