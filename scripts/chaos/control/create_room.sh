#!/bin/bash
# Create a group and a direct chat: alice creates a group with a name and a topic inviting bob, and a direct chat with
# bob (is_direct, trusted_private_chat); bob is invited to both, joins, and reads the name of the group. Both leave.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
name="chaos group $RUN_ID"
new_room "$A" "$(jq -nc --arg n "$name" --arg b "$USER2" '{name:$n,topic:"chaos",preset:"private_chat",invite:[$b]}')"
group="$ROOM"
new_room "$A" "$(jq -nc --arg b "$USER2" '{preset:"trusted_private_chat",is_direct:true,invite:[$b]}')"
direct="$ROOM"

join_room "$B" "$group"
join_room "$B" "$direct"
mx GET "/_matrix/client/v3/rooms/$(uri "$group")/state/m.room.name/" "$B"
expect 200 "bob reads the name of the group"
[ "$(printf '%s' "$BODY" | jq -r .name)" = "$name" ] || fail "the name of the group is not the one given"
mx GET "/_matrix/client/v3/rooms/$(uri "$direct")/state/m.room.member/$(uri "$USER2")" "$B"
expect 200 "bob reads his membership of the direct chat"
[ "$(printf '%s' "$BODY" | jq -r .membership)" = join ] || fail "bob is not in the direct chat"

leave_rooms "$B" "$group" "$direct"
leave_rooms "$A" "$group" "$direct"
ok "a group and a direct chat created and joined"
