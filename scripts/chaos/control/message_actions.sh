#!/bin/bash
# The actions of the menu of a message: bob reacts to alice's message (m.reaction), alice edits it (m.replace) and
# deletes another one (redaction); bob reads the reaction and the edit among its relations, and the deleted message
# emptied.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
send_text "$A" "$ROOM" "chaos to edit $RUN_ID"
msg="$EVENT"
send_text "$A" "$ROOM" "chaos to delete $RUN_ID"
gone="$EVENT"

send_event "$B" "$ROOM" m.reaction "$(jq -nc --arg e "$msg" '{"m.relates_to":{rel_type:"m.annotation",event_id:$e,key:"👍"}}')" "bob reacts"
send_text "$A" "$ROOM" "* chaos edited $RUN_ID" \
  "$(jq -nc --arg e "$msg" --arg t "chaos edited $RUN_ID" '{"m.new_content":{msgtype:"m.text",body:$t},"m.relates_to":{rel_type:"m.replace",event_id:$e}}')"
txn
mx PUT "/_matrix/client/v3/rooms/$(uri "$ROOM")/redact/$(uri "$gone")/$TXN_ID" "$A" '{"reason":"chaos"}'
expect 200 "alice deletes a message"

mx GET "/_matrix/client/v1/rooms/$(uri "$ROOM")/relations/$(uri "$msg")?limit=10" "$B"
expect 200 "bob reads the relations of the message"
printf '%s' "$BODY" | jq -e '.chunk | map(select(.type == "m.reaction" and .content."m.relates_to".key == "👍")) | length == 1' >/dev/null \
  || fail "the reaction is not among the relations"
printf '%s' "$BODY" | jq -e --arg t "chaos edited $RUN_ID" '.chunk | map(select(.content."m.new_content".body == $t)) | length == 1' >/dev/null \
  || fail "the edit is not among the relations"
mx GET "/_matrix/client/v3/rooms/$(uri "$ROOM")/event/$(uri "$gone")" "$B"
expect 200 "bob opens the deleted message"
printf '%s' "$BODY" | jq -e '(.content | length == 0) and .unsigned.redacted_because' >/dev/null || fail "the deleted message still has its content"

ok "reaction, edit and deletion applied"
