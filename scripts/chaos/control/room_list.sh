#!/bin/bash
# The room list: the first request of the sliding sync of the app (MSC4186, a list of the rooms by activity, with their
# name and latest message) holds the group the probes keep, named, with a message.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
sliding "$A" '{"lists":{"all":{"ranges":[[0,199]],"timeline_limit":1,"required_state":[["m.room.name",""],["m.room.create",""]]}},"extensions":{"account_data":{"enabled":true},"to_device":{"enabled":true},"e2ee":{"enabled":true}}}'
expect 200 "sliding sync"
printf '%s' "$BODY" | jq -e --arg r "$ROOM" '.lists.all.ops[0].room_ids | index($r)' >/dev/null \
  || fail "the room list does not hold the room ($(printf '%s' "$BODY" | jq -r '.lists.all.count') rooms)"
[ "$(printf '%s' "$BODY" | jq -r --arg r "$ROOM" '.rooms[$r].name')" = "chaos control" ] || fail "the room has no name in the list"

ok "the room list holds $(printf '%s' "$BODY" | jq -r '.lists.all.count') rooms"
