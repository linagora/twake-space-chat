#!/usr/bin/env bash
# Two throwaway Synapse that federate (hs-a with the module, hs-b outside):
# nobody of hs-b joins a public room of hs-a; a private room keeps federating.
# Never the stack of e2e/. Needs docker, curl, jq and openssl.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
image=${SYNAPSE_IMAGE:-ghcr.io/element-hq/synapse:latest}
net=twake-fed-check
base=$(mktemp -d)
a=http://127.0.0.1:8119
b=http://127.0.0.1:8120
cleanup() {
  docker rm -f hs-a hs-b >/dev/null 2>&1 || true
  docker network rm $net >/dev/null 2>&1 || true
  rm -rf "$base" 2>/dev/null || true
}
trap cleanup EXIT
docker rm -f hs-a hs-b >/dev/null 2>&1 || true
docker network rm $net >/dev/null 2>&1 || true
docker network create $net >/dev/null

start() { # name port [module]
  local data=$base/$1
  mkdir -p "$data"
  docker run --rm -v "$data:/data" -e SYNAPSE_SERVER_NAME="$1" \
    -e SYNAPSE_REPORT_STATS=no -e UID="$(id -u)" -e GID="$(id -g)" "$image" generate >/dev/null
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$1" \
    -keyout "$data/tls.key" -out "$data/tls.crt" >/dev/null 2>&1
  # The generated file may end without a new line, in a comment
  echo >>"$data/homeserver.yaml"
  cat >>"$data/homeserver.yaml" <<EOF
tls_certificate_path: /data/tls.crt
tls_private_key_path: /data/tls.key
federation_verify_certificates: false
ip_range_blacklist: []
federation_ip_range_blacklist: []
trusted_key_servers: []
suppress_key_server_warning: true
listeners:
  - { port: 8008, type: http, tls: false, x_forwarded: false, resources: [{ names: [client], compress: false }] }
  - { port: 8448, type: http, tls: true, resources: [{ names: [federation], compress: false }] }
rc_joins_per_room: { per_second: 1000, burst_count: 1000 }
EOF
  [ -z "${3:-}" ] || cat >>"$data/homeserver.yaml" <<'EOF'
modules:
  - module: twake_public_rooms.PublicRoomsStayLocal
EOF
  docker run -d --name "$1" --network $net -p "127.0.0.1:$2:8008" -v "$data:/data" \
    -v "$here:/modules:ro" -e PYTHONPATH=/modules \
    -e UID="$(id -u)" -e GID="$(id -g)" "$image" >/dev/null
  until curl -fsS "http://127.0.0.1:$2/health" >/dev/null 2>&1; do
    docker ps -q -f name="^$1$" | grep -q . || { docker logs "$1" | tail -20; exit 1; }
    sleep 1
  done
}
user() { # container url name
  docker exec "$1" register_new_matrix_user -c /data/homeserver.yaml -u "$3" -p "pw-$3" --no-admin >/dev/null
  curl -fsS "$2/_matrix/client/v3/login" -d \
    "{\"type\":\"m.login.password\",\"identifier\":{\"type\":\"m.id.user\",\"user\":\"$3\"},\"password\":\"pw-$3\"}" |
    jq -r .access_token
}
room() { # token body
  curl -fsS -H "authorization: Bearer $1" "$a/_matrix/client/v3/createRoom" -d "$2" | jq -r .room_id
}
state() { # token room type
  curl -fsS -H "authorization: Bearer $1" "$a/_matrix/client/v3/rooms/$2/state/$3" 2>/dev/null || echo '{}'
}
join_b() { # room → HTTP status of the join
  curl -s -m 60 -o "$base/join.json" -w '%{http_code}' -H "authorization: Bearer $bob" \
    "$b/_matrix/client/v3/join/$1?server_name=hs-a" -d '{}'
}
ok() { echo "✓ $1"; }
ko() { echo "✗ $1"; [ -f "$base/join.json" ] && cat "$base/join.json"; docker logs hs-a 2>&1 | tail -30; exit 1; }
expect_acl() { # room allow
  for _ in $(seq 1 20); do
    [ "$(state "$alice" "$1" m.room.server_acl | jq -c .allow)" = "$2" ] && return 0
    sleep 0.5
  done
  return 1
}

start hs-a 8119 module
start hs-b 8120
alice=$(user hs-a $a alice)
carol=$(user hs-a $a carol)
bob=$(user hs-b $b bob)

# The control: without it, a refusal could be a federation that does not work
private=$(room "$alice" '{"preset":"private_chat","invite":["@bob:hs-b"]}')
[ "$(join_b "$private")" = 200 ] && ok 'an invited user of another server joins a private room' ||
  ko 'federation does not work, or the private room is closed'
expect_acl "$private" null && ok 'a private room has no ACL' || ko 'a private room got an ACL'

public=$(room "$alice" '{"preset":"public_chat"}')
expect_acl "$public" '["hs-a"]' && ok 'a public room allows this server alone' || ko 'no ACL on a public room'
[ "$(join_b "$public")" = 403 ] && ok 'a user of another server is refused' || ko 'a user of another server joined'
curl -fsS -H "authorization: Bearer $carol" "$a/_matrix/client/v3/join/$public" -d '{}' >/dev/null &&
  ok 'a user of this server joins' || ko 'a local user was refused'

curl -fsS -X PUT -H "authorization: Bearer $alice" "$a/_matrix/client/v3/rooms/$public/state/m.room.server_acl" \
  -d '{"allow":["*"],"deny":[]}' >/dev/null
expect_acl "$public" '["hs-a"]' && ok 'an opened ACL closes again while the room is public' || ko 'the ACL stayed open'

invited=$(room "$alice" '{"preset":"private_chat"}')
curl -fsS -X PUT -H "authorization: Bearer $alice" "$a/_matrix/client/v3/rooms/$invited/state/m.room.join_rules" \
  -d '{"join_rule":"public"}' >/dev/null
expect_acl "$invited" '["hs-a"]' && ok 'a room made public later closes' || ko 'no ACL after the change of rule'
[ "$(join_b "$invited")" = 403 ] && ok 'its door is shut to another server' || ko 'a user of another server joined it'

curl -fsS -X PUT -H "authorization: Bearer $alice" "$a/_matrix/client/v3/rooms/$invited/state/m.room.join_rules" \
  -d '{"join_rule":"invite"}' >/dev/null
expect_acl "$invited" '["*"]' && ok 'a room no longer public opens again' || ko 'the ACL stayed closed'
curl -fsS -H "authorization: Bearer $alice" "$a/_matrix/client/v3/rooms/$invited/invite" \
  -d '{"user_id":"@bob:hs-b"}' >/dev/null
[ "$(join_b "$invited")" = 200 ] && ok 'an invited user of another server joins it' || ko 'the invited user was refused'

echo '— existing rooms'
admin=$(docker exec hs-a register_new_matrix_user -c /data/homeserver.yaml -u root -p pw-root -a >/dev/null;
  curl -fsS "$a/_matrix/client/v3/login" -d '{"type":"m.login.password","identifier":{"type":"m.id.user","user":"root"},"password":"pw-root"}' | jq -r .access_token)
sed -i.bak '/^modules:/,$d' "$base/hs-a/homeserver.yaml"
docker restart hs-a >/dev/null
until curl -fsS $a/health >/dev/null 2>&1; do sleep 1; done
old=$(room "$alice" '{"preset":"public_chat"}')
withbob=$(room "$alice" '{"preset":"public_chat"}')
[ "$(join_b "$withbob")" = 200 ] && ok 'without the module, another server joins a public room' || ko 'no join without the module'
run() { env SYNAPSE_URL=$a ADMIN_TOKEN="$admin" SERVER_NAME=hs-a node "$here/close-public-rooms.mjs" "$@"; }
run | tail -1
[ "$(state "$alice" "$old" m.room.server_acl | jq -c .allow)" = null ] && ok 'a dry run changes nothing' || ko 'the dry run sent an ACL'
run --apply | tail -1
[ "$(state "$alice" "$old" m.room.server_acl | jq -c .allow)" = '["hs-a"]' ] && ok 'the migration closes an old public room' || ko 'the old room stayed open'
[ "$(state "$alice" "$withbob" m.room.server_acl | jq -c .allow)" = null ] && ok 'a room with an outsider is listed, left as it is' || ko 'the outsider was silenced'
