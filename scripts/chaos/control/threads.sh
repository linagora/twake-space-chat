#!/bin/bash
# Threads: bob replies in a thread on alice's message (m.thread); the thread list of the room (/threads, the threads
# panel) holds it, and alice reads the reply in the thread (/relations m.thread).
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
send_text "$A" "$ROOM" "chaos thread root $RUN_ID"
root="$EVENT"
send_text "$B" "$ROOM" "chaos thread reply $RUN_ID" \
  "$(jq -nc --arg e "$root" '{"m.relates_to":{rel_type:"m.thread",event_id:$e,is_falling_back:true,"m.in_reply_to":{event_id:$e}}}')"

mx GET "/_matrix/client/v1/rooms/$(uri "$ROOM")/threads?limit=5" "$A"
expect 200 "the thread list"
printf '%s' "$BODY" | jq -e --arg e "$root" '.chunk | map(select(.event_id == $e)) | length == 1' >/dev/null \
  || fail "the thread is not in the thread list"
mx GET "/_matrix/client/v1/rooms/$(uri "$ROOM")/relations/$(uri "$root")/m.thread?limit=10" "$A"
expect 200 "alice reads the thread"
printf '%s' "$BODY" | jq -e --arg t "chaos thread reply $RUN_ID" '.chunk | map(select(.content.body == $t)) | length == 1' >/dev/null \
  || fail "the reply is not in the thread"

ok "a thread replied to and listed"
