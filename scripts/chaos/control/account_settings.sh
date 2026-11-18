#!/bin/bash
# The settings kept in the account (account data, as `app.twake.chat.*` of the app: composer style, deleted chats,
# analytics consent): alice writes a setting of her own and of a room, and reads them back.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
value="$(jq -nc --arg v "$RUN_ID" '{probe:$v}')"
mx PUT "/_matrix/client/v3/user/$(uri "$USER1")/account_data/app.twake.chat.chaos_probe" "$A" "$value"
expect 200 "write a setting"
mx PUT "/_matrix/client/v3/user/$(uri "$USER1")/rooms/$(uri "$ROOM")/account_data/app.twake.chat.chaos_probe" "$A" "$value"
expect 200 "write a setting of a room"
mx GET "/_matrix/client/v3/user/$(uri "$USER1")/account_data/app.twake.chat.chaos_probe" "$A"
expect 200 "read the setting"
[ "$(printf '%s' "$BODY" | jq -r .probe)" = "$RUN_ID" ] || fail "the setting read is not the one written"
mx GET "/_matrix/client/v3/user/$(uri "$USER1")/rooms/$(uri "$ROOM")/account_data/app.twake.chat.chaos_probe" "$A"
expect 200 "read the setting of the room"
[ "$(printf '%s' "$BODY" | jq -r .probe)" = "$RUN_ID" ] || fail "the setting of the room read is not the one written"

ok "settings written and read"
