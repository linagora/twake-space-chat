# Shared by the control scripts of the chaos stack of Twake Chat. Sourced, never run.
#
# Exit codes: 0 the feature works, 1 it does not, 2 the probe itself is broken (no environment, an answer of the stack
# the probe does not understand). The last line of output says why.
#
# The users: $CHAOS_USER (alice) and $CHAOS_USER2 (bob); Matrix ids @<uid>:$CHAOS_SERVER_NAME.
# A signed-in session is a password login of Synapse (start.sh gives every LDAP user a Synapse password) on one fixed
# device per user, its token kept in $CHAOS_RUN/control: it goes neither through the SSO nor LDAP, as a session the web
# app already holds. Only sso_sign_in.sh signs in through the SSO.
#
# The helpers set globals (never called in $(...): their failure exits the script): CODE/BODY (the last request), ROOM,
# EVENT, and the variable named by `session`.
set -uo pipefail

CONTROL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

ok()     { echo "OK: $*"; exit 0; }
fail()   { echo "FAIL: $*"; exit 1; }
broken() { echo "BROKEN: $*"; exit 2; }

# The compose project of the stack of this folder when nothing says it (twake-chaos exports CHAOS_PROJECT/CHAOS_RUN)
if [ -z "${CHAOS_PROJECT:-}" ] && [ -z "${CHAOS_RUN:-}" ]; then
  _project="$(docker ps -a --filter "label=com.docker.compose.project.working_dir=$(dirname "$CONTROL_DIR")" \
    --format '{{.Label "com.docker.compose.project"}}' 2>/dev/null | head -1)"
  [ -n "$_project" ] && export CHAOS_PROJECT="$_project"
fi
# shellcheck source=../common.sh
. "$CONTROL_DIR/../common.sh" || broken "cannot source common.sh"
[ -r "$CHAOS_RUN/env" ] || broken "no $CHAOS_RUN/env: start.sh has not run"
# shellcheck disable=SC1091
. "$CHAOS_RUN/env"

HS="$CHAOS_HOMESERVER_URL"
TOM="$CHAOS_TOM_URL"
STATE="$CHAOS_RUN/control"
mkdir -p "$STATE" || broken "cannot write $STATE"
RUN_ID="$(openssl rand -hex 6)"   # the unique token of this run
TXN=0
USER1="@$CHAOS_USER:$CHAOS_SERVER_NAME"
USER2="@$CHAOS_USER2:$CHAOS_SERVER_NAME"
CODE="" BODY="" ROOM="" EVENT=""

uri() { jq -rn --arg v "$1" '$v|@uri'; }
txn() { TXN=$((TXN + 1)); TXN_ID="chaos-$RUN_ID-$TXN"; }

# req <base> <method> <path> <token> [json body]: sets CODE (000: no answer) and BODY
req() {
  local base="$1" method="$2" path="$3" tok="$4" data="${5:-}" out
  local args=(-s -m "${REQ_TIMEOUT:-15}" -X "$method" -w '\n%{http_code}')
  [ -n "$tok" ] && args+=(-H "Authorization: Bearer $tok")
  [ -n "$data" ] && args+=(-H 'Content-Type: application/json' --data-binary "$data")
  out="$(curl "${args[@]}" "$base$path")"
  CODE="${out##*$'\n'}"
  BODY="${out%$'\n'*}"
  [ "$BODY" = "$CODE" ] && BODY=""
  [ -n "$CODE" ] || CODE=000
}
mx()  { req "$HS" "$@"; }    # mx <method> <path> <token> [json]: Synapse
tom() { req "$TOM" "$@"; }   # tom <method> <path> <token> [json]: ToM
# what went wrong, short: HTTP code (000: no answer) and errcode/error
why() {
  local detail
  detail="$(printf '%s' "$BODY" | jq -r '[.errcode, (.error // .message)] | map(select(. != null)) | join(" ")' 2>/dev/null)" \
    || detail="$(printf '%s' "$BODY" | head -c 80)"
  if [ "$CODE" = 000 ]; then printf 'no answer'; else printf 'HTTP %s %s' "$CODE" "${detail:0:120}"; fi
}
expect() {  # expect <code> <what>: fails unless the last request answered <code>
  [ "$CODE" = "$1" ] || fail "$2: $(why)"
}

# session <var> <uid> [device]: sets <var> to the token of the signed-in session of <uid> (kept across runs, signed in
# again only when the server ended it). Fails (exit 1) when Synapse cannot serve it.
session() {
  local var="$1" uid="$2" device="${3:-CHAOSCTL}" file tok=""
  file="$STATE/token-$uid-$device"
  if [ -s "$file" ]; then
    tok="$(<"$file")"
    mx GET /_matrix/client/v3/account/whoami "$tok"
    [ "$CODE" = 200 ] && { printf -v "$var" '%s' "$tok"; return 0; }
    [ "$CODE" = 401 ] || fail "the session of $uid: whoami $(why)"
  fi
  login_password "$uid" "$device" || fail "$uid cannot sign in again (password login): $(why)"
  printf '%s' "$LOGIN_TOKEN" >"$file"
  printf -v "$var" '%s' "$LOGIN_TOKEN"
}

# login_password <uid> <device id>: sets LOGIN_TOKEN (Synapse's own password: no SSO, no LDAP)
login_password() {
  mx POST /_matrix/client/v3/login "" "$(jq -nc --arg u "$1" --arg p "$CHAOS_PASSWORD" --arg d "$2" \
    '{type:"m.login.password",identifier:{type:"m.id.user",user:$u},password:$p,device_id:$d,initial_device_display_name:"twake-chaos control"}')"
  [ "$CODE" = 200 ] || return 1
  LOGIN_TOKEN="$(printf '%s' "$BODY" | jq -r '.access_token // empty')"
  [ -n "$LOGIN_TOKEN" ]
}

# --------------------------------------------------------------------------------------------------- rooms
new_room() {  # new_room <token> <json of createRoom>: sets ROOM
  mx POST /_matrix/client/v3/createRoom "$1" "$2"
  expect 200 "create a room"
  ROOM="$(printf '%s' "$BODY" | jq -r .room_id)"
}
join_room() {  # join_room <token> <room id>
  mx POST "/_matrix/client/v3/join/$(uri "$2")" "$1" '{}'
  expect 200 "join the room"
}
send_event() {  # send_event <token> <room> <type> <content json> <what>: sets EVENT
  txn
  mx PUT "/_matrix/client/v3/rooms/$(uri "$2")/send/$3/$TXN_ID" "$1" "$4"
  expect 200 "$5"
  EVENT="$(printf '%s' "$BODY" | jq -r .event_id)"
}
send_text() {  # send_text <token> <room> <body> [extra content json]: sets EVENT
  send_event "$1" "$2" m.room.message \
    "$(jq -nc --arg b "$3" --argjson x "${4:-null}" '{msgtype:"m.text",body:$b} + ($x // {})')" "send a message"
}
# pair_room <alice token> <bob token> <name>: a group of alice and bob, both joined (as the app creates a group:
# private, the other invited, joined at once); sets ROOM
pair_room() {
  new_room "$1" "$(jq -nc --arg n "$3" --arg b "$USER2" '{name:$n,preset:"private_chat",invite:[$b]}')"
  join_room "$2" "$ROOM"
}
# shared_room <alice token> <bob token>: sets ROOM to the group of alice and bob the probes keep across runs (created
# when missing or left), for the features that only read or add messages
shared_room() {
  local file="$STATE/shared-room"
  if [ -s "$file" ]; then
    ROOM="$(<"$file")"
    mx GET "/_matrix/client/v3/rooms/$(uri "$ROOM")/joined_members" "$1"
    if [ "$CODE" = 200 ] && printf '%s' "$BODY" | jq -e --arg b "$USER2" '.joined[$b]' >/dev/null; then return 0; fi
    case "$CODE" in 200|403|404) ;; *) fail "the members of the room: $(why)" ;; esac
  fi
  pair_room "$1" "$2" "chaos control"
  printf '%s' "$ROOM" >"$file"
}
# leave_rooms <token> <room>...: leaves and forgets, best effort, short (the cleaning of a run that worked)
leave_rooms() {
  local tok="$1" room; shift
  for room in "$@"; do
    REQ_TIMEOUT=5 mx POST "/_matrix/client/v3/rooms/$(uri "$room")/leave" "$tok" '{}'
    REQ_TIMEOUT=5 mx POST "/_matrix/client/v3/rooms/$(uri "$room")/forget" "$tok" '{}'
  done
}

# ---------------------------------------------------------------------------------------------------- media
# make_png <file> <text>: a 48x48 PNG whose pixels depend on <text> (each run its own image)
make_png() {
  python3 -I - "$1" "$2" <<'PY'
import hashlib, struct, sys, zlib
path, seed = sys.argv[1], sys.argv[2].encode()
w = h = 48
rgb = hashlib.sha256(seed).digest()[:3]
raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) \
    + chunk(b"tEXt", b"Comment\x00" + seed) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
open(path, "wb").write(png)
PY
}
sha() { openssl dgst -sha256 -r "$1" | cut -d' ' -f1; }
# upload <token> <file> <content type> <name>: sets MXC (the upload of the app: POST /_matrix/media/v3/upload)
upload() {
  local out
  out="$(curl -s -m "${REQ_TIMEOUT:-30}" -X POST -H "Authorization: Bearer $1" -H "Content-Type: $3" \
    --data-binary "@$2" -w '\n%{http_code}' "$HS/_matrix/media/v3/upload?filename=$(uri "$4")")"
  CODE="${out##*$'\n'}"; BODY="${out%$'\n'*}"; [ -n "$CODE" ] || CODE=000
  [ "$CODE" = 200 ] || return 1
  MXC="$(printf '%s' "$BODY" | jq -r '.content_uri // empty')"
  [ -n "$MXC" ]
}
# download <token> <mxc> <file> [thumbnail query]: sets CODE (authenticated media, MSC3916, as the app reads them)
download() {
  local path="download/${2#mxc://}"
  [ -n "${4:-}" ] && path="thumbnail/${2#mxc://}?$4"
  CODE="$(curl -s -m "${REQ_TIMEOUT:-30}" -H "Authorization: Bearer $1" -o "$3" -w '%{http_code}' "$HS/_matrix/client/v1/media/$path")"
  BODY=""
  [ -n "$CODE" ] || CODE=000
}

# sliding <token> <json body> [pos] [timeout ms]: Simplified Sliding Sync (MSC4186), as the app syncs
sliding() {
  local q="timeout=${4:-0}"
  [ -n "${3:-}" ] && q="pos=$(uri "$3")&$q"
  mx POST "/_matrix/client/unstable/org.matrix.simplified_msc3575/sync?$q" "$1" "$2"
}
