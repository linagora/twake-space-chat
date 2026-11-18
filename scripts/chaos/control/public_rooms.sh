#!/bin/bash
# « Browse public groups »: alice creates a public group with an address, listed in the directory; bob finds it in the
# directory (POST /publicRooms with a filter, as PublicRoomsDialog searches), resolves its address and joins it. The
# group is taken out of the directory, its address removed, both leave.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
name="chaos public $RUN_ID"
alias="chaos-$RUN_ID"
new_room "$A" "$(jq -nc --arg n "$name" --arg a "$alias" '{name:$n,preset:"public_chat",visibility:"public",room_alias_name:$a}')"
room="$ROOM"

found=""
for _ in 1 2 3 4 5 6; do   # the directory is read from a cache of Synapse
  mx POST /_matrix/client/v3/publicRooms "$B" "$(jq -nc --arg w "$RUN_ID" '{limit:20,filter:{generic_search_term:$w}}')"
  expect 200 "the directory"
  printf '%s' "$BODY" | jq -e --arg r "$room" '.chunk | map(select(.room_id == $r)) | length == 1' >/dev/null && { found=1; break; }
  sleep 0.5
done
[ -n "$found" ] || fail "the public group is not in the directory"
mx GET "/_matrix/client/v3/directory/room/$(uri "#$alias:$CHAOS_SERVER_NAME")" "$B"
expect 200 "resolve the address of the group"
[ "$(printf '%s' "$BODY" | jq -r .room_id)" = "$room" ] || fail "the address leads to another room"
join_room "$B" "$room"

REQ_TIMEOUT=5 mx PUT "/_matrix/client/v3/directory/list/room/$(uri "$room")" "$A" '{"visibility":"private"}'
REQ_TIMEOUT=5 mx DELETE "/_matrix/client/v3/directory/room/$(uri "#$alias:$CHAOS_SERVER_NAME")" "$A"
leave_rooms "$B" "$room"
leave_rooms "$A" "$room"
ok "a public group found in the directory and joined"
