#!/bin/bash
# A signed-in user comes back to the app: the well-known of the homeserver (where ToM is), the session still valid
# (whoami), the profile of the user, the versions and capabilities the client reads at start.
. "$(dirname "$0")/lib.sh"

mx GET /.well-known/matrix/client ""
expect 200 "the well-known of the homeserver"
printf '%s' "$BODY" | jq -e '."t.server".base_url' >/dev/null || fail "the well-known does not name ToM"

session A "$CHAOS_USER"
mx GET /_matrix/client/versions "$A"
expect 200 "versions"
mx GET /_matrix/client/v3/capabilities "$A"
expect 200 "capabilities"
mx GET "/_matrix/client/v3/profile/$(uri "$USER1")" "$A"
expect 200 "the profile of the user"

ok "the session of $CHAOS_USER is served"
