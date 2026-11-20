#!/bin/bash
# The recovery key kept by ToM (unlockDevice after sign-in, TomRecoveryVault): the probe account `perf` reads its
# recovery words (GET /_twake/recoveryWords); the first time, it keeps one (POST) as a new account does.
. "$(dirname "$0")/lib.sh"

session P perf
tom GET /_twake/recoveryWords "$P"
if [ "$CODE" = 404 ]; then
  tom POST /_twake/recoveryWords "$P" "$(jq -nc --arg w "chaos recovery $RUN_ID" '{words:$w}')"
  case "$CODE" in 200|201|409) ;; *) fail "keep a recovery key: $(why)" ;; esac
  tom GET /_twake/recoveryWords "$P"
fi
expect 200 "read the recovery key"
printf '%s' "$BODY" | jq -e '.words | type == "string" and length > 0' >/dev/null || fail "no words in the recovery key"

ok "the recovery key is read back"
