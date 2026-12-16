#!/usr/bin/env bash
# Runs twake_client_stats on a throwaway Synapse (sqlite, port 8118) with a
# local HTTPS listener as the side service, and checks the body it receives.
# Needs docker, curl, jq and openssl.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# Under $HOME: Colima does not share /var/folders with its containers
data=$(mktemp -d "$HOME/.twake-stats-check.XXXXXX")
name=twake-stats-check
sink=twake-stats-sink
net=twake-stats-net
image=${SYNAPSE_IMAGE:-ghcr.io/element-hq/synapse:latest}
url=http://127.0.0.1:8118
token=check-stats-token
cleanup() {
  docker rm -f $name $sink >/dev/null 2>&1
  docker network rm $net >/dev/null 2>&1
  rm -rf "$data"
}
trap cleanup EXIT

docker network create $net >/dev/null
docker run --rm -v "$data:/data" -e SYNAPSE_SERVER_NAME=localtest \
  -e SYNAPSE_REPORT_STATS=no -e UID="$(id -u)" -e GID="$(id -g)" "$image" generate >/dev/null
# The generated file ends without a newline, inside a comment
echo >>"$data/homeserver.yaml"
cat >>"$data/homeserver.yaml" <<EOF
rc_login:
  address: { per_second: 1000, burst_count: 1000 }
  account: { per_second: 1000, burst_count: 1000 }
# Synapse never calls a private address, unless it is allowed
ip_range_whitelist: ["172.16.0.0/12", "192.168.0.0/16", "10.0.0.0/8"]
modules:
  - module: twake_client_stats.ClientStats
    config:
      side_service_url: "https://$sink:8443"
      stats_token: "$token"
      interval_hours: 0.001
EOF

# The side service: a certificate Synapse trusts through SSL_CERT_FILE, and a
# listener that writes each body it gets on one line
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$sink" \
  -addext "subjectAltName=DNS:$sink" -keyout "$data/sink.key" -out "$data/sink.pem" 2>/dev/null
chmod 644 "$data/sink.key"
cat >"$data/sink.py" <<'PY'
import http.server, ssl

class Sink(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["content-length"]))
        with open("/data/received.jsonl", "ab") as out:
            out.write(self.path.encode() + b" " + body + b"\n")
        self.send_response(200)
        self.send_header("content-type", "application/json")
        self.end_headers()
        self.wfile.write(b"{}")

server = http.server.HTTPServer(("0.0.0.0", 8443), Sink)
context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
context.load_cert_chain("/data/sink.pem", "/data/sink.key")
server.socket = context.wrap_socket(server.socket, server_side=True)
server.serve_forever()
PY
docker run -d --name $sink --network $net --network-alias $sink -v "$data:/data" \
  --entrypoint python "$image" /data/sink.py >/dev/null

login() { # display name of the device, which then makes a request as a client does
  local token
  token=$(curl -fsS $url/_matrix/client/v3/login -d "$(jq -n --arg n "$1" \
    '{type:"m.login.password",identifier:{type:"m.id.user",user:"alice"},password:"pw-alice",initial_device_display_name:$n}')" |
    jq -r .access_token)
  curl -fsS -H "authorization: Bearer $token" $url/_matrix/client/v3/account/whoami >/dev/null
}

docker run -d --name $name --network $net -p 127.0.0.1:8118:8008 -v "$data:/data" \
  -v "$here:/modules:ro" -e PYTHONPATH=/modules -e SSL_CERT_FILE=/data/sink.pem \
  -e UID="$(id -u)" -e GID="$(id -g)" "$image" >/dev/null
until curl -fsS $url/health >/dev/null 2>&1; do
  [ "$(docker inspect -f '{{.State.Running}}' $name)" = true ] || { docker logs $name; exit 1; }
  sleep 1
done
docker exec $name register_new_matrix_user -c /data/homeserver.yaml \
  -u alice -p pw-alice --no-admin >/dev/null
for _ in 1 2 3 4 5; do login 'Twake Chat (Chrome on macOS)'; done
login 'Element X'

# The last seen of a device reaches the database a few seconds after the login
last=
for _ in $(seq 90); do
  line=$(tail -n 1 "$data/received.jsonl" 2>/dev/null || true)
  last=${line#* }
  if [ -n "$line" ] && echo "$last" | jq -e '.clients | length > 1' >/dev/null 2>&1; then break; fi
  sleep 1
done
echo "received: $line"
check() { # label, jq test on the body
  if echo "$last" | jq -e "$2" >/dev/null; then echo "✓ $1"; else echo "✗ $1"; exit 1; fi
}
[ "${line%% *}" = "/analytics/server-stats/$token/clients" ] && echo '✓ the route carries the token' ||
  { echo "✗ route ${line%% *}"; exit 1; }
check 'homeserver localtest' '.homeserver == "localtest"'
check 'five Twake Chat React' '.clients[] | select(.client == "twake_chat_react") | .active_30d == 5'
check 'one device in other' '.clients[] | select(.client == "other") | .active_30d == 1'
check 'nothing but counts' '[.clients[] | keys] | all(. == ["active_30d","active_7d","client"])'
if grep -q alice "$data/received.jsonl"; then echo '✗ a user id was sent'; exit 1; fi
echo '✓ no user id'
