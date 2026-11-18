#!/bin/bash
# Sign in with a password (m.login.password, what the app offers on a homeserver without SSO, and what an admin uses):
# Synapse checks its own password, then the session answers whoami. The new device is signed out at the end.
. "$(dirname "$0")/lib.sh"

login_password "$CHAOS_USER2" "CHAOSPW$RUN_ID" || fail "password login: $(why)"
mx GET /_matrix/client/v3/account/whoami "$LOGIN_TOKEN"
expect 200 "whoami of the new session"
[ "$(printf '%s' "$BODY" | jq -r .user_id)" = "$USER2" ] || fail "whoami answers $(printf '%s' "$BODY" | jq -r .user_id)"
REQ_TIMEOUT=5 mx POST /_matrix/client/v3/logout "$LOGIN_TOKEN" '{}'

ok "$CHAOS_USER2 signed in with a password"
