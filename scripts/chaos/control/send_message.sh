#!/bin/bash
# Send and read a message: alice sends a message (with a reply to it), bob reads both in the history of the room
# (/messages, as the timeline pages back) and the event itself (/event, as a link to a message opens it).
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
text="chaos message $RUN_ID"
send_text "$A" "$ROOM" "$text"
first="$EVENT"
send_text "$A" "$ROOM" "reply $RUN_ID" "$(jq -nc --arg e "$first" '{"m.relates_to":{"m.in_reply_to":{event_id:$e}}}')"

mx GET "/_matrix/client/v3/rooms/$(uri "$ROOM")/messages?dir=b&limit=10" "$B"
expect 200 "bob reads the history"
printf '%s' "$BODY" | jq -e --arg t "$text" '.chunk | map(select(.content.body == $t)) | length == 1' >/dev/null \
  || fail "the message is not in the history bob reads"
printf '%s' "$BODY" | jq -e --arg e "$first" '.chunk | map(select(.content."m.relates_to"."m.in_reply_to".event_id == $e)) | length == 1' >/dev/null \
  || fail "the reply is not in the history bob reads"
mx GET "/_matrix/client/v3/rooms/$(uri "$ROOM")/event/$(uri "$first")" "$B"
expect 200 "bob opens the message"

ok "a message and its reply sent and read"
