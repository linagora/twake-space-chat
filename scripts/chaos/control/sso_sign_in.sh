#!/bin/bash
# Sign in as the web app does: the SSO of Synapse (redirect to LemonLDAP, the password checked in LDAP, back to Synapse
# with a code, then to the app with ?loginToken=), then m.login.token for a session; whoami answers the user. The new
# device is signed out at the end.
. "$(dirname "$0")/lib.sh"

err="$STATE/sso-$RUN_ID.err"
lt="$(sso_login_token "$CHAOS_USER" "$CHAOS_PASSWORD" 20 2>"$err")"
msg="$(tail -1 "$err" 2>/dev/null)"; rm -f "$err"
[ -n "$lt" ] || fail "SSO: ${msg:-no login token}"

mx POST /_matrix/client/v3/login "" "$(jq -nc --arg t "$lt" '{type:"m.login.token",token:$t,initial_device_display_name:"twake-chaos sso"}')"
expect 200 "m.login.token"
tok="$(printf '%s' "$BODY" | jq -r .access_token)"
mx GET /_matrix/client/v3/account/whoami "$tok"
expect 200 "whoami of the new session"
[ "$(printf '%s' "$BODY" | jq -r .user_id)" = "$USER1" ] || fail "whoami answers $(printf '%s' "$BODY" | jq -r .user_id)"
REQ_TIMEOUT=5 mx POST /_matrix/client/v3/logout "$tok" '{}'

ok "$CHAOS_USER signed in through the SSO"
