#!/usr/bin/env bash
# PreToolUse hook (Bash): a `git commit` that changes the screens (src/ui/)
# must also add or change an end-to-end test (e2e/**/*.e2e.ts), DECISION.md D9.
# Reads the hook JSON on stdin; exit 2 blocks the commit and tells Claude why.
# The repo checked is the one the command targets (`cd <dir> &&`, `git -C <dir>`),
# else the hook's cwd: a worktree has its own index.
# Test: scripts/check-e2e-coverage.test.sh
set -euo pipefail

# Prints "<dir>\n<all 0|1>\n<No-e2e 0|1>" for a real `git commit`, nothing otherwise.
parsed="$(python3 -I -c '
import json, os, re, shlex, sys
d = json.load(sys.stdin)
cmd = d.get("tool_input", {}).get("command", "")
cwd = d.get("cwd") or os.getcwd()
lx = shlex.shlex(cmd, posix=True, punctuation_chars=True)
lx.whitespace_split = True
lx.commenters = ""
try:
    toks = list(lx)
except ValueError:
    toks = None
if toks is None:  # unbalanced quotes: fall back to the text
    if "git" in cmd and "commit" in cmd:
        print(cwd); print(int(bool(re.search(r"\s-[a-zA-Z]*a|--all", cmd)))); print(int(bool(re.search(r"No-e2e: \w", cmd))))
    sys.exit(0)
stmts, cur = [], []
for t in toks:
    if t and set(t) <= set("&;|()"):
        stmts.append(cur); cur = []
    else:
        cur.append(t)
stmts.append(cur)
here = cwd
for s in stmts:
    if not s:
        continue
    if s[0] == "cd" and len(s) > 1:
        here = os.path.join(here, os.path.expanduser(s[1]))
    elif s[0] == "git":
        i, where = 1, here
        while i < len(s) and s[i].startswith("-"):
            if s[i] == "-C" and i + 1 < len(s):
                where = os.path.join(where, os.path.expanduser(s[i + 1])); i += 2
            elif s[i] == "-c":
                i += 2
            else:
                i += 1
        if i < len(s) and s[i] == "commit":
            args = s[i + 1:]
            allf = any(a == "--all" or re.fullmatch(r"-[a-zA-Z]*a[a-zA-Z]*", a) for a in args)
            noe2e = any(re.search(r"No-e2e: [A-Za-z0-9]", a) for a in args)
            print(where if os.path.isdir(where) else cwd); print(int(allf)); print(int(noe2e))
            break
')"
[ -n "$parsed" ] || exit 0
{ read -r dir; read -r all; read -r noe2e; } <<<"$parsed"

# A change with nothing visible to test (refactor, dead code) says why in its
# message: `No-e2e: <reason>` (DECISION.md D9)
[ "$noe2e" = 1 ] && exit 0

staged="$(git -C "$dir" diff --cached --name-only 2>/dev/null || true)"
# `git commit -a` stages tracked changes at commit time
if [ "$all" = 1 ]; then
  staged="$staged"$'\n'"$(git -C "$dir" diff --name-only 2>/dev/null || true)"
fi

# A spec beside a screen is a test, not a screen: it needs no e2e of its own
screens="$(grep '^src/ui/' <<<"$staged" | grep -v '\.spec\.[jt]sx\?$' || true)"
if [ -n "$screens" ] && ! grep -q '^e2e/.*\.e2e\.ts$' <<<"$staged"; then
  echo "Blocked: this commit changes src/ui/ without an e2e test (e2e/**/*.e2e.ts)." >&2
  echo "Every feature has an e2e test (DECISION.md D9). Add or update it in the same commit," >&2
  echo "or, for a change with nothing visible (refactor, dead code), put \"No-e2e: <reason>\" in the message." >&2
  exit 2
fi
