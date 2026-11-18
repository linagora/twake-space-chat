#!/bin/bash
# The notification settings (push rules: the level of a room, « Do not disturb »): alice mutes the shared room with a
# room rule, reads it among her rules, then turns the room back to the default (rule deleted).
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
rule="/_matrix/client/v3/pushrules/global/room/$(uri "$ROOM")"
mx PUT "$rule" "$A" '{"actions":[]}'
expect 200 "mute the room"
mx GET /_matrix/client/v3/pushrules/ "$A"
expect 200 "read the push rules"
printf '%s' "$BODY" | jq -e --arg r "$ROOM" '.global.room | map(select(.rule_id == $r)) | length == 1' >/dev/null \
  || fail "the rule of the room is not among the push rules"
printf '%s' "$BODY" | jq -e '.global.override | map(select(.rule_id == ".m.rule.master")) | length == 1' >/dev/null \
  || fail "no master rule (« Do not disturb »)"
mx DELETE "$rule" "$A"
expect 200 "back to the default level"

ok "the level of a room set and read"
