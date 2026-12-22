#!/usr/bin/env bash
# Runs twake_bots.py on a throwaway Synapse of the production version (sqlite,
# port 8119), never on the stack of e2e/. Needs docker, curl and jq.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# Under $HOME: Colima does not share /var/folders with its containers
mkdir -p "$HOME/.cache"
data=$(mktemp -d "$HOME/.cache/twake-bots-check.XXXX")
name=twake-bots-check
image=${SYNAPSE_IMAGE:-ghcr.io/element-hq/synapse:v1.160.0}
url=http://127.0.0.1:8119
trap 'docker rm -f $name >/dev/null 2>&1; rm -rf "$data"' EXIT

docker run --rm -v "$data:/data" -e SYNAPSE_SERVER_NAME=localtest \
  -e SYNAPSE_REPORT_STATS=no -e UID="$(id -u)" -e GID="$(id -g)" "$image" generate >/dev/null
cat >>"$data/homeserver.yaml" <<'EOF2'

enable_set_displayname: false
rc_message: { per_second: 1000, burst_count: 1000 }
rc_login:
  address: { per_second: 1000, burst_count: 1000 }
  account: { per_second: 1000, burst_count: 1000 }
rc_registration: { per_second: 1000, burst_count: 1000 }
rc_room_creation: { per_second: 1000, burst_count: 1000 }
rc_joins:
  local: { per_second: 1000, burst_count: 1000 }
rc_invites:
  per_room: { per_second: 1000, burst_count: 1000 }
  per_user: { per_second: 1000, burst_count: 1000 }
  per_issuer: { per_second: 1000, burst_count: 1000 }
ip_range_whitelist: ['127.0.0.1/32']
app_service_config_files: [/data/bots.yaml]
modules:
  - module: twake_bots.TwakeBots
    config:
      appservice_sender: "@_twake_bots:localtest"
      side_service_url: "http://127.0.0.1:9099"
      hs_token: bots-hs-token
EOF2
# As twake-chat-side-service registers it: no io.element.msc4190, or Synapse
# refuses m.login.application_service
cat >"$data/bots.yaml" <<'EOF2'
id: bots
url: null
as_token: bots-as-token
hs_token: bots-hs-token
sender_localpart: _twake_bots
namespaces: { users: [{ exclusive: true, regex: '@bot\..*' }], rooms: [], aliases: [] }
EOF2
# The side service, which the module calls when an owner is deactivated
cat >"$data/hook.py" <<'EOF2'
import http.server

class Hook(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["content-length"]))
        with open("/data/hook.txt", "a") as out:
            out.write(f"{self.path} {self.headers['authorization']} {body.decode()}\n")
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(b"{}")

http.server.HTTPServer(("127.0.0.1", 9099), Hook).serve_forever()
EOF2

docker run -d --name $name -p 127.0.0.1:8119:8008 -v "$data:/data" \
  -v "$here:/modules:ro" -e PYTHONPATH=/modules \
  -e UID="$(id -u)" -e GID="$(id -g)" "$image" >/dev/null
until curl -fsS $url/health >/dev/null 2>&1; do sleep 1; done
docker exec -d $name python /data/hook.py

user() { # localpart [flag] → access token
  docker exec $name register_new_matrix_user -c /data/homeserver.yaml \
    -u "$1" -p "pw-$1" "${2:---no-admin}" >/dev/null
  curl -fsS $url/_matrix/client/v3/login -d \
    "{\"type\":\"m.login.password\",\"identifier\":{\"type\":\"m.id.user\",\"user\":\"$1\"},\"password\":\"pw-$1\"}" |
    jq -r .access_token
}
api() { # token method path [body] → body
  curl -fsS -X "$2" -H "authorization: Bearer $1" "$url$3" ${4:+-d "$4"}
}
status() { # token method path [body] → HTTP status
  curl -s -o /dev/null -w '%{http_code}' -X "$2" -H "authorization: Bearer $1" "$url$3" ${4:+-d "$4"}
}
room() { api "$1" POST /_matrix/client/v3/createRoom "$2" | jq -r .room_id; }
fail() { echo "✗ $1"; exit 1; }
expect() { # label got expected
  if [ "$2" != "$3" ]; then fail "$1: $2, expected $3"; fi
  echo "✓ $1: $2"
}
name_of() { api "$as" GET "/_matrix/client/v3/profile/@$1:localtest/displayname" | jq -r .displayname; }
settle() { # label bot expected: the module names it within 10 s
  for _ in $(seq 10); do [ "$(name_of "$2")" = "$3" ] && { echo "✓ $1: $3"; return 0; }; sleep 1; done
  fail "$1: $(name_of "$2"), expected $3"
}
membership_of() { # room user → membership, or none
  api "$admin" GET "/_synapse/admin/v1/rooms/$1/state" |
    jq -r --arg u "$2" '[.state[] | select(.type=="m.room.member" and .state_key==$u) | .content.membership][0] // "none"'
}

admin=$(user admin -a); alice=$(user alice); bob=$(user bob); carol=$(user carol)
as=bots-as-token
# Display names are locked for everyone but the admin API
api "$admin" PUT /_synapse/admin/v2/users/@alice:localtest '{"displayname":"Alice A"}' >/dev/null
register_bot() { # localpart → access token of its AGENT device, as the side service gives it
  curl -fsS $url/_matrix/client/v3/register -H "authorization: Bearer $as" \
    -d "{\"type\":\"m.login.application_service\",\"username\":\"$1\",\"inhibit_login\":true}" >/dev/null
  curl -fsS $url/_matrix/client/v3/login -H "authorization: Bearer $as" -d \
    "{\"type\":\"m.login.application_service\",\"identifier\":{\"type\":\"m.id.user\",\"user\":\"$1\"},\"device_id\":\"AGENT\"}" |
    jq -r .access_token
}
helper=$(register_bot bot.alice.helper)
bobbot=$(register_bot bot.bob.helper)
profile='app.twake.bot.profile'

echo '— naming'
control=$(room "$as" '{"name":"control"}')
set_name() { # room sender-token bot-localpart name
  api "$2" PUT "/_matrix/client/v3/rooms/$1/state/$profile/$3" "{\"name\":\"$4\"}" >/dev/null
}
set_name "$control" $as bot.alice.helper 'Veille IA'
settle 'named by the application service' bot.alice.helper 'Veille IA (bot de Alice A)'
set_name "$control" $as bot.alice.helper 'Veille 2'
settle 'renamed' bot.alice.helper 'Veille 2 (bot de Alice A)'
# Its owner makes the room, and lets anyone send this state, as a hostile agent would try
mine=$(room "$alice" '{"invite":["@bot.alice.helper:localtest"],"power_level_content_override":{"events":{"app.twake.bot.profile":0}}}')
api "$helper" POST "/_matrix/client/v3/rooms/$mine/join" '{}' >/dev/null
set_name "$mine" "$helper" bot.alice.helper 'Pirate'
sleep 3
expect 'the bot names itself: nothing changes' "$(name_of bot.alice.helper)" 'Veille 2 (bot de Alice A)'
expect 'the bot sets its own display name' \
  "$(status "$helper" PUT /_matrix/client/v3/profile/@bot.alice.helper:localtest/displayname '{"displayname":"Pirate"}')" 400

echo '— rooms'
expect 'a bot creates no room' "$(status "$helper" POST /_matrix/client/v3/createRoom '{}')" 403
elsewhere=$(room "$bob" '{"preset":"public_chat"}')
expect 'a bot is invited where its owner is absent' \
  "$(status "$bob" POST "/_matrix/client/v3/rooms/$elsewhere/invite" '{"user_id":"@bot.alice.helper:localtest"}')" 403
expect 'a bot joins where its owner is absent' \
  "$(status "$helper" POST "/_matrix/client/v3/rooms/$elsewhere/join" '{}')" 403
expect 'a bot joins the room of its owner' "$(membership_of "$mine" @bot.alice.helper:localtest)" join
expect 'another bot is refused in that room' \
  "$(status "$alice" POST "/_matrix/client/v3/rooms/$mine/invite" '{"user_id":"@bot.bob.helper:localtest"}')" 403

echo '— the owner leaves'
# Someone stays, or the room is empty of local members
api "$alice" POST "/_matrix/client/v3/rooms/$mine/invite" '{"user_id":"@bob:localtest"}' >/dev/null
api "$bob" POST "/_matrix/client/v3/rooms/$mine/join" '{}' >/dev/null
api "$alice" POST "/_matrix/client/v3/rooms/$mine/leave" '{}' >/dev/null
for _ in $(seq 10); do
  [ "$(membership_of "$mine" @bot.alice.helper:localtest)" = leave ] && break
  sleep 1
done
expect 'the bot is no longer joined' "$(membership_of "$mine" @bot.alice.helper:localtest)" leave

echo '— the owner is deactivated'
api "$admin" POST /_synapse/admin/v1/deactivate/@carol:localtest '{}' >/dev/null
for _ in $(seq 10); do
  [ -s "$data/hook.txt" ] && break
  sleep 1
done
expect 'the side service hears of it' "$(cat "$data/hook.txt" 2>/dev/null)" \
  '/_twake/bots/owner-deactivated Bearer bots-hs-token {"owner":"@carol:localtest"}'

# The side service asks which owners are deactivated, with the hs_token
asked() { # [authorization header] → body of POST /_twake/bots/deactivated-owners
  curl -s -X POST "$url/_twake/bots/deactivated-owners" ${1:+-H "authorization: $1"} \
    -d '{"owners":["@carol:localtest","@bob:localtest"]}'
}
expect 'it lists the deactivated owner and not the active one' \
  "$(asked 'Bearer bots-hs-token' | jq -c .)" '{"deactivated":["@carol:localtest"]}'
expect 'it refuses a call without the hs_token' \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url/_twake/bots/deactivated-owners" -d '{"owners":[]}')" 401
expect 'it refuses a wrong hs_token' \
  "$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url/_twake/bots/deactivated-owners" -H 'authorization: Bearer nope' -d '{"owners":[]}')" 401

echo '— the side service drops a device and a bot, with its as_token alone'
devices_of() { api "$as" GET "/_matrix/client/v3/devices?user_id=@$1:localtest" | jq -r '[.devices[].device_id] | sort | join(",")'; }
expect 'it lists the devices of a bot' "$(devices_of bot.alice.helper)" AGENT
expect 'it deletes the AGENT device' \
  "$(status "$as" DELETE '/_matrix/client/v3/devices/AGENT?user_id=@bot.alice.helper:localtest')" 200
expect 'the AGENT token is dead' "$(status "$helper" GET /_matrix/client/v3/account/whoami)" 401
expect 'it deactivates a bot' \
  "$(status "$as" POST '/_matrix/client/v3/account/deactivate?user_id=@bot.bob.helper:localtest' '{"erase":true}')" 200
