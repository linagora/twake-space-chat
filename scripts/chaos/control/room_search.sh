#!/bin/bash
# Search a room (unencrypted: the search of the homeserver, POST /search as MatrixServerSearch asks it): alice sends a
# message with a unique word, bob searches the room for that word and finds it.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
word="chaosword$RUN_ID"
send_text "$A" "$ROOM" "find me $word please"
q="$(jq -nc --arg w "$word" --arg r "$ROOM" '{search_categories:{room_events:{search_term:$w,keys:["content.body"],filter:{rooms:[$r],limit:10},order_by:"recent"}}}')"
for _ in 1 2 3 4 5; do   # indexed with the event; a short grace all the same
  mx POST /_matrix/client/v3/search "$B" "$q"
  expect 200 "search"
  printf '%s' "$BODY" | jq -e --arg w "$word" '.search_categories.room_events.results | map(select(.result.content.body | contains($w))) | length == 1' >/dev/null \
    && ok "the message is found by its word"
  sleep 0.5
done
fail "the search does not find the message"
