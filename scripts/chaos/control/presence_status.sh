#!/bin/bash
# Status and presence: a user sets their status message (online, status_msg, as MatrixPresence does); bob reads it, as
# the app shows it under the name of a direct chat.
# Synapse limits the presence updates of each user (rc_presence, default 0.1/s): the writer is the account of
# alice/dana/erin/perf whose status was set longest ago, and a 429 is waited out as told.
. "$(dirname "$0")/lib.sh"

writer="" oldest=""
for u in "$CHAOS_USER" dana erin perf; do
  t="$(cat "$STATE/presence-$u" 2>/dev/null || echo 0)"
  if [ -z "$oldest" ] || [ "$t" -lt "$oldest" ]; then writer="$u" oldest="$t"; fi
done
printf '%s' "$(date +%s)" >"$STATE/presence-$writer"
session W "$writer"
session B "$CHAOS_USER2"
who="@$writer:$CHAOS_SERVER_NAME"
# a person's presence is shown to those who share a room with them: bob and the writers keep one (made when missing)
room_file="$STATE/presence-room"
ROOM="$(cat "$room_file" 2>/dev/null)"
joined=""
if [ -n "$ROOM" ]; then
  mx GET "/_matrix/client/v3/rooms/$(uri "$ROOM")/joined_members" "$B"
  [ "$CODE" = 200 ] && printf '%s' "$BODY" | jq -e --arg w "$who" '.joined[$w]' >/dev/null && joined=1
  case "$CODE" in 200|403|404) ;; *) fail "the members of the room: $(why)" ;; esac
fi
if [ -z "$joined" ]; then
  new_room "$B" "$(jq -nc --arg s "$CHAOS_SERVER_NAME" '{name:"chaos presence",preset:"private_chat",invite:[("alice","dana","erin","perf") | "@\(.):\($s)"]}')"
  for u in "$CHAOS_USER" dana erin perf; do session T "$u"; join_room "$T" "$ROOM"; done
  printf '%s' "$ROOM" >"$room_file"
fi
status="chaos status $RUN_ID"
for _ in 1 2 3; do
  mx PUT "/_matrix/client/v3/presence/$(uri "$who")/status" "$W" "$(jq -nc --arg s "$status" '{presence:"online",status_msg:$s}')"
  [ "$CODE" = 429 ] || break
  wait_ms="$(printf '%s' "$BODY" | jq -r '.retry_after_ms // 2000')"
  [ "$wait_ms" -le 15000 ] || break
  sleep "$(printf '%d.%03d' $((wait_ms / 1000)) $((wait_ms % 1000)))"
done
expect 200 "$writer sets their status"
mx GET "/_matrix/client/v3/presence/$(uri "$who")/status" "$B"
expect 200 "bob reads the presence of $writer"
[ "$(printf '%s' "$BODY" | jq -r .status_msg)" = "$status" ] || fail "bob reads another status: $(printf '%s' "$BODY" | jq -r .status_msg)"
[ "$(printf '%s' "$BODY" | jq -r .presence)" = online ] || fail "$writer is not online for bob"

ok "a status set by $writer and read"
