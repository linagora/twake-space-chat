#!/usr/bin/env bash
# Runs the module and the migration on a throwaway Synapse (sqlite, port
# 8118), never on the stack of e2e/. Needs docker, curl and jq.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# Under $HOME: Colima does not share /var/folders with its containers
data=$(mktemp -d "$HOME/.twake-check.XXXXXX")
name=twake-listener-check
image=${SYNAPSE_IMAGE:-ghcr.io/element-hq/synapse:latest}
url=http://127.0.0.1:8118
trap 'docker rm -f $name >/dev/null 2>&1; rm -rf "$data"' EXIT

docker run --rm -v "$data:/data" -e SYNAPSE_SERVER_NAME=localtest \
  -e SYNAPSE_REPORT_STATS=no -e UID="$(id -u)" -e GID="$(id -g)" "$image" generate >/dev/null
cat >>"$data/homeserver.yaml" <<'EOF'
rc_message: { per_second: 1000, burst_count: 1000 }
rc_login:
  address: { per_second: 1000, burst_count: 1000 }
  account: { per_second: 1000, burst_count: 1000 }
rc_room_creation: { per_second: 1000, burst_count: 1000 }
rc_joins:
  local: { per_second: 1000, burst_count: 1000 }
rc_invites:
  per_room: { per_second: 1000, burst_count: 1000 }
  per_user: { per_second: 1000, burst_count: 1000 }
  per_issuer: { per_second: 1000, burst_count: 1000 }
app_service_config_files: [/data/bridge.yaml]
EOF
# A bridge, as ToM-Bridge makes the rooms of Twake Space
cat >"$data/bridge.yaml" <<'EOF'
id: bridge
url: null
as_token: bridge-as-token
hs_token: bridge-hs-token
sender_localpart: bridge
namespaces: { users: [{ exclusive: true, regex: '@bridge:localtest' }], rooms: [], aliases: [] }
EOF

start() {
  docker rm -f $name >/dev/null 2>&1 || true
  docker run -d --name $name -p 127.0.0.1:8118:8008 -v "$data:/data" \
    -v "$here:/modules:ro" -e PYTHONPATH=/modules \
    -e UID="$(id -u)" -e GID="$(id -g)" "$image" >/dev/null
  until curl -fsS $url/health >/dev/null 2>&1; do sleep 1; done
}
user() {
  docker exec $name register_new_matrix_user -c /data/homeserver.yaml \
    -u "$1" -p "pw-$1" "${2:---no-admin}" >/dev/null
  curl -fsS $url/_matrix/client/v3/login -d \
    "{\"type\":\"m.login.password\",\"identifier\":{\"type\":\"m.id.user\",\"user\":\"$1\"},\"password\":\"pw-$1\"}" |
    jq -r .access_token
}
api() { # token method path [body]
  curl -fsS -X "$2" -H "authorization: Bearer $1" "$url$3" ${4:+-d "$4"}
}
room() { api "$1" POST /_matrix/client/v3/createRoom "$2" | jq -r .room_id; }
join() { api "$1" POST "/_matrix/client/v3/rooms/$2/join" '{}' >/dev/null; }
listener_in() { # room → membership of the listener, or none
  api "$admin" GET "/_synapse/admin/v1/rooms/$1/state" |
    jq -r '[.state[] | select(.type=="m.room.member" and .state_key=="@twake-assistant:localtest") | .content.membership][0] // "none"'
}
expect() {
  local got; got=$(listener_in "$2")
  if [ "$got" != "$3" ]; then echo "✗ $1: $got, expected $3"; exit 1; fi
  echo "✓ $1: $got"
}
encrypted='[{"type":"m.room.encryption","state_key":"","content":{"algorithm":"m.megolm.v1.aes-sha2"}}]'

echo '— rooms before the module'
start
admin=$(user admin -a); alice=$(user alice); bob=$(user bob); carol=$(user carol)
listener=$(user twake-assistant)
# The test creates more rooms than a user may in a minute
api "$admin" POST /_synapse/admin/v1/users/@alice:localtest/override_ratelimit \
  '{"messages_per_second":0,"burst_count":0}' >/dev/null
channel=$(room "$alice" '{"invite":["@bob:localtest","@carol:localtest"]}')
join "$bob" "$channel"; join "$carol" "$channel"
direct=$(room "$alice" '{"is_direct":true,"invite":["@bob:localtest","@carol:localtest"]}')
join "$bob" "$direct"; join "$carol" "$direct"
# As a client does: the joined member events no longer carry is_direct
api "$alice" PUT /_matrix/client/v3/user/@alice:localtest/account_data/m.direct \
  "{\"@bob:localtest\":[\"$direct\"]}" >/dev/null
secret=$(room "$alice" "{\"initial_state\":$encrypted,\"invite\":[\"@bob:localtest\",\"@carol:localtest\"]}")
join "$bob" "$secret"; join "$carol" "$secret"
pair=$(room "$alice" '{"invite":["@bob:localtest"]}'); join "$bob" "$pair"
off=$(room "$alice" '{"invite":["@bob:localtest","@carol:localtest","@twake-assistant:localtest"]}')
join "$bob" "$off"; join "$carol" "$off"
api "$alice" POST "/_matrix/client/v3/rooms/$off/kick" '{"user_id":"@twake-assistant:localtest"}' >/dev/null
space=$(room "$alice" '{"creation_content":{"type":"m.space"}}')
bridged=$(room bridge-as-token '{"preset":"public_chat","invite":["@alice:localtest","@bob:localtest","@carol:localtest"]}')
join "$alice" "$bridged"; join "$bob" "$bridged"; join "$carol" "$bridged"

env SYNAPSE_URL=$url ADMIN_TOKEN="$admin" LISTENER=@twake-assistant:localtest \
  node "$here/invite-listener.mjs" | tail -1
expect 'dry run invites nobody' "$channel" none
devices() { api "$alice" GET /_matrix/client/v3/devices | jq '.devices | length'; }
before=$(devices)
env SYNAPSE_URL=$url ADMIN_TOKEN="$admin" LISTENER=@twake-assistant:localtest \
  AS_TOKENS={\"@bridge:localtest\":\"bridge-as-token\"} node "$here/invite-listener.mjs" --apply | tail -1
[ "$(devices)" = "$before" ] && echo '✓ no device left to the inviter' ||
  { echo '✗ the inviter got a device'; exit 1; }
expect 'channel of three' "$channel" invite
expect 'space' "$space" invite
expect 'room of a bridge' "$bridged" invite
expect 'direct' "$direct" none
expect 'encrypted' "$secret" none
expect 'two people outside a space' "$pair" none
expect 'listener removed by the members' "$off" leave

echo '— rooms created with the module'
cat >>"$data/homeserver.yaml" <<'EOF'
modules:
  - module: twake_channel_listener.ChannelListenerInvite
    config:
      listener_user_id: "@twake-assistant:localtest"
EOF
start
expect 'clear room' "$(room "$alice" '{"name":"x"}')" invite
expect 'public room' "$(room "$alice" '{"preset":"public_chat"}')" invite
expect 'space' "$(room "$alice" '{"creation_content":{"type":"m.space"}}')" invite
expect 'direct' "$(room "$alice" '{"is_direct":true,"invite":["@bob:localtest"]}')" none
expect 'trusted private chat' "$(room "$alice" '{"preset":"trusted_private_chat"}')" none
expect 'encrypted' "$(room "$alice" "{\"initial_state\":$encrypted}")" none
expect 'already invited' "$(room "$alice" '{"invite":["@twake-assistant:localtest"]}')" invite
dm=$(room "$alice" '{"is_direct":true,"invite":["@bob:localtest"]}')
if api "$admin" GET "/_synapse/admin/v1/rooms/$dm/state" | jq -e '[.state[] | select(.type=="m.room.encryption")] | length == 0' >/dev/null; then
  echo '✓ a direct conversation is in the clear unless asked (D203)'
else
  echo '✗ a direct conversation was encrypted'; exit 1
fi

echo '— homeserver that encrypts every room'
echo 'encryption_enabled_by_default_for_room_type: all' >>"$data/homeserver.yaml"
start
expect 'clear request, encrypted room' "$(room "$alice" '{"name":"x"}')" none

echo '— deactivated listener'
sed -i.bak '/^encryption_enabled_by_default_for_room_type/d' "$data/homeserver.yaml"
start
api "$admin" POST /_synapse/admin/v1/deactivate/@twake-assistant:localtest '{}' >/dev/null
expect 'room still created, no invitation' "$(room "$alice" '{"name":"x"}')" none

echo '— quiet hours (schedule in Europe/Paris)'
user twake-quiet-hours >/dev/null
sleeper=$(user dora)
# The module reaches Synapse on its own loopback, which modules may not by default
cat >>"$data/homeserver.yaml" <<EOF
  - module: twake_quiet_hours.QuietHours
    config:
      admin_token: "$admin"
      service_user: "@twake-quiet-hours:localtest"
      interval_seconds: 2
ip_range_whitelist: ['127.0.0.1']
EOF
start
master() { api "$sleeper" GET /_matrix/client/v3/pushrules/global/override/.m.rule.master/enabled | jq -r .enabled; }
schedule() { # days of the whole-day window
  api "$sleeper" PUT /_matrix/client/v3/user/@dora:localtest/account_data/app.twake.chat.notification_schedule \
    "{\"enabled\":true,\"timezone\":\"Europe/Paris\",\"days\":$1,\"start\":\"00:00\",\"end\":\"00:00\"}" >/dev/null
}
settle() { # the rule takes this value within 20 s
  for _ in $(seq 10); do [ "$(master)" = "$1" ] && return 0; sleep 2; done
  return 1
}
today=$(TZ=Europe/Paris date +%u)
schedule "[$((today % 7 + 1))]" # not today in Paris: outside the window
settle true && echo '✓ outside the window: Do not disturb on' || { echo '✗ rule still off'; exit 1; }
schedule "[$today]" # the whole of today: inside the window
settle false && echo '✓ inside the window: Do not disturb off again' || { echo '✗ rule still on'; exit 1; }
