#!/bin/bash
# Open a media already sent: bob downloads an image the probes uploaded earlier (kept in $CHAOS_RUN/control), the same
# bytes, and its thumbnail. Uploaded once when none is kept yet (or the server lost it): that first upload failing is
# the probe broken, not the download.
. "$(dirname "$0")/lib.sh"

session A "$CHAOS_USER"
session B "$CHAOS_USER2"
kept="$STATE/media-kept"; img="$STATE/media-kept.png"; back="$STATE/download-$RUN_ID"
trap 'rm -f "$back"' EXIT
fresh() {
  make_png "$img" "kept $RUN_ID" || broken "cannot build the image"
  upload "$A" "$img" image/png "chaos-kept.png" || broken "no media kept and none can be uploaded now: $(why)"
  printf '%s' "$MXC" >"$kept"
}
[ -s "$kept" ] && [ -s "$img" ] || fresh
MXC="$(<"$kept")"

download "$B" "$MXC" "$back"
if [ "$CODE" = 404 ]; then fresh; download "$B" "$MXC" "$back"; fi   # a stack started anew
expect 200 "bob downloads the image"
[ "$(sha "$back")" = "$(sha "$img")" ] || fail "the image bob downloads is not the one uploaded"
download "$B" "$MXC" "$back" "width=32&height=32&method=scale"
expect 200 "bob downloads its thumbnail"

ok "a media sent earlier downloads"
