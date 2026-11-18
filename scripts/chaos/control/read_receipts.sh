#!/bin/bash
# Read receipts (the ticks, the unread count): alice sends a message, bob's app marks it read (m.read receipt and the
# fully-read marker, as « Mark as read » does); alice's sliding sync (receipts extension) shows bob's receipt on it.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
send_text "$A" "$ROOM" "chaos read $RUN_ID"
msg="$EVENT"
mx POST "/_matrix/client/v3/rooms/$(uri "$ROOM")/receipt/m.read/$(uri "$msg")" "$B" '{"thread_id":"main"}'
expect 200 "bob sends his receipt"
mx POST "/_matrix/client/v3/rooms/$(uri "$ROOM")/read_markers" "$B" "$(jq -nc --arg e "$msg" '{"m.fully_read":$e}')"
expect 200 "bob moves his read marker"

body="$(jq -nc --arg r "$ROOM" '{room_subscriptions:{($r):{timeline_limit:1,required_state:[]}},extensions:{receipts:{enabled:true}}}')"
sliding "$A" "$body"
expect 200 "alice's sliding sync"
printf '%s' "$BODY" | jq -e --arg r "$ROOM" --arg e "$msg" --arg b "$USER2" \
  '.extensions.receipts.rooms[$r].content[$e]["m.read"][$b]' >/dev/null || fail "alice does not see bob's receipt"

ok "bob's receipt reached alice"
