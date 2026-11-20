#!/bin/bash
# Messages arrive live: bob's app waits on its sliding sync (a long poll, as the app holds it); alice sends a message;
# the waiting request of bob returns with it, without bob asking again.
. "$(dirname "$0")/lib.sh"

WAIT_MS=25000
session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
body="$(jq -nc --arg r "$ROOM" '{room_subscriptions:{($r):{timeline_limit:5,required_state:[]}}}')"
sliding "$B" "$body"
expect 200 "bob's first sliding sync"
pos="$(printf '%s' "$BODY" | jq -r .pos)"
# the request that waits, in the background, until something arrives (or WAIT_MS)
out="$STATE/realtime-$RUN_ID"
curl -s -m $((WAIT_MS / 1000 + 10)) -X POST -H "Authorization: Bearer $B" -H 'Content-Type: application/json' \
  --data-binary "$body" -o "$out" \
  "$HS/_matrix/client/unstable/org.matrix.simplified_msc3575/sync?pos=$(uri "$pos")&timeout=$WAIT_MS" &
waiter=$!
sleep 0.3
start=$SECONDS
text="chaos live $RUN_ID"
send_text "$A" "$ROOM" "$text"
wait "$waiter"
got="$(cat "$out" 2>/dev/null)"; rm -f "$out"
has_text() { printf '%s' "$1" | jq -e --arg r "$ROOM" --arg t "$text" '.rooms[$r].timeline // [] | map(select(.content.body == $t)) | length == 1' >/dev/null 2>&1; }
# it came back with something else first (a receipt, a typing...): wait on, from where it is
while ! has_text "$got"; do
  pos="$(printf '%s' "$got" | jq -r '.pos // empty' 2>/dev/null)"
  [ -n "$pos" ] || fail "bob's waiting sync failed after $((SECONDS - start))s"
  left=$((WAIT_MS / 1000 - (SECONDS - start)))
  [ "$left" -gt 0 ] || fail "the message did not reach bob's sync in $((WAIT_MS / 1000))s"
  REQ_TIMEOUT=$((left + 10)) sliding "$B" "$body" "$pos" $((left * 1000))
  [ "$CODE" = 200 ] || fail "bob's sliding sync: $(why)"
  got="$BODY"
done

ok "the message reached bob's waiting sync in $((SECONDS - start))s"
