#!/bin/bash
# Send an image: alice uploads a new image (stored in S3 before the upload answers) and posts it as m.image; bob
# downloads it, the same bytes, and its thumbnail.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
shared_room "$A" "$B"
img="$STATE/upload-$RUN_ID.png"; back="$STATE/upload-$RUN_ID.back"
trap 'rm -f "$img" "$back"' EXIT
make_png "$img" "$RUN_ID" || broken "cannot build the image"
upload "$A" "$img" image/png "chaos-$RUN_ID.png" || fail "upload: $(why)"
send_event "$A" "$ROOM" m.room.message \
  "$(jq -nc --arg u "$MXC" --arg n "chaos-$RUN_ID.png" --argjson s "$(wc -c <"$img")" \
    '{msgtype:"m.image",body:$n,url:$u,info:{mimetype:"image/png",size:$s,w:48,h:48}}')" "post the image"

download "$B" "$MXC" "$back"
expect 200 "bob downloads the image"
[ "$(sha "$back")" = "$(sha "$img")" ] || fail "the image bob downloads is not the one uploaded"
download "$B" "$MXC" "$back" "width=32&height=32&method=scale"
expect 200 "bob downloads its thumbnail"

ok "an image uploaded, posted and downloaded"
