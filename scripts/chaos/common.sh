# Shared by build.sh, start.sh, stop.sh and the control scripts of the chaos stack of Twake Chat. Not run on its own.
CHAOS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# the checkout under test: the one this folder is in (CHAOS_REPO_DIR: another, e.g. the worktree of twake-chaos)
REPO_DIR="${CHAOS_REPO_DIR:-$(cd "$CHAOS_DIR/../.." && pwd)}"
export CHAOS_PROJECT="${CHAOS_PROJECT:-chat-chaos}"
export CHAOS_SYNAPSE_PORT="${CHAOS_SYNAPSE_PORT:-19720}"   # Synapse, client-server API (and federation), plain http
export CHAOS_TOM_PORT="${CHAOS_TOM_PORT:-19721}"           # ToM-Server (identity server, address book, invitations)
export CHAOS_APP_PORT="${CHAOS_APP_PORT:-19722}"           # the web app (nginx)
export CHAOS_SSO_PORT="${CHAOS_SSO_PORT:-19723}"           # LemonLDAP::NG (Host: sso.example.com)
export CHAOS_MAIL_PORT="${CHAOS_MAIL_PORT:-19724}"         # Mailpit's API and UI (the mails of ToM)
# the rendered configuration, the keys of Synapse and the env of the control scripts, between start and stop
export CHAOS_RUN="${CHAOS_RUN:-${XDG_CACHE_HOME:-$HOME/.cache}/twake-chaos/$CHAOS_PROJECT}"

# The images. APP_IMAGE: the web app of the commit (its Dockerfile); TOM_IMAGE: ToM-Server, from TOM_SRC (a clone of
# linagora/ToM-Server, as e2e/docker builds it); SYNAPSE_IMAGE: the pinned Synapse of e2e/docker with the S3 storage
# provider. Each one given: pulled instead of built.
BUILT_APP_IMAGE="$CHAOS_PROJECT-app:latest"
BUILT_TOM_IMAGE="$CHAOS_PROJECT-tom:latest"
BUILT_SYNAPSE_IMAGE="$CHAOS_PROJECT-synapse:latest"
# PostgreSQL 16 with Patroni and etcd (conf/postgres/Dockerfile), always built
export POSTGRES_IMAGE="$CHAOS_PROJECT-postgres:latest"
export APP_IMAGE="${APP_IMAGE:-$BUILT_APP_IMAGE}"
export TOM_IMAGE="${TOM_IMAGE:-$BUILT_TOM_IMAGE}"
export SYNAPSE_IMAGE="${SYNAPSE_IMAGE:-$BUILT_SYNAPSE_IMAGE}"
# the Synapse of e2e/docker/docker-compose.yaml (the module and the side service follow its API)
SYNAPSE_BASE_IMAGE="${SYNAPSE_BASE_IMAGE:-ghcr.io/element-hq/synapse:v1.162.0}"
TOM_SRC="${TOM_SRC:-}"
TOM_REPO="${TOM_REPO:-https://github.com/linagora/ToM-Server.git}"
TOM_REF="${TOM_REF:-feat/twake-chat-calls}"   # the ref of .github/workflows/e2e.yml

# the accounts (LDAP seed, conf/ldap/10-seed.ldif): password "secret"; Matrix ids @<uid>:localhost
export CHAOS_SERVER_NAME=localhost
export CHAOS_USER=alice CHAOS_USER2=bob CHAOS_PASSWORD=secret
# the Synapse admin ToM signs in with (registered by start.sh), also what the control scripts may use
export CHAOS_ADMIN=tomadmin CHAOS_ADMIN_PASSWORD=tomadmin-password
export CHAOS_SSO_HOST=sso.example.com CHAOS_IDP_ID=oidc-twake
# the database: the role of Synapse and ToM (post-bootstrap.sh), the superuser and replication role of Patroni
export CHAOS_PG_USER=twake CHAOS_PG_PASSWORD=chaos-db-password
export CHAOS_PG_SUPERUSER_PASSWORD=chaos-postgres CHAOS_PG_REPLICATION_PASSWORD=chaos-replication
export CHAOS_PG_NODES="pg1 pg2 pg3" CHAOS_REDIS_NODES="redis1 redis2 redis3"

compose() {
  docker compose -p "$CHAOS_PROJECT" -f "$CHAOS_DIR/compose.yaml" "$@"
}

# health of a service's container: healthy, starting, unhealthy, running (no healthcheck), exited...
service_state() {
  local id
  id="$(compose ps -aq "$1" 2>/dev/null | head -1)"
  [ -n "$id" ] || { echo missing; return; }
  docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || echo missing
}

wait_healthy() {  # wait_healthy <seconds> <service>...
  local timeout="$1"; shift
  local deadline=$((SECONDS + timeout)) s
  for s in "$@"; do
    until [ "$(service_state "$s")" = healthy ]; do
      if [ $SECONDS -ge $deadline ]; then
        echo "$s is not healthy after ${timeout}s ($(service_state "$s"))" >&2
        compose logs --tail 80 "$s" >&2
        return 1
      fi
      sleep 3
    done
  done
}

# ----------------------------------------------------------------------------------------------- load balancer
# The nodes the load balancer (the service lb) sends new connections to, for its proxy `postgres` (the primary) or
# `redis` (the master): its stats, CSV, read inside the network (the haproxy image has bash but no HTTP client)
lb_up() {  # lb_up <proxy>
  compose exec -T lb bash -c 'exec 3<>/dev/tcp/127.0.0.1/8404 && printf "GET /stats;csv HTTP/1.0\r\n\r\n" >&3 && cat <&3' 2>/dev/null |
    awk -F, -v p="$1" '$1 == p && $2 != "FRONTEND" && $2 != "BACKEND" && $18 == "UP" {print $2}'
}

# ------------------------------------------------------------------------------------------------- PostgreSQL
# Patroni (conf/postgres): a leader and 2 streaming replicas in its synchronous quorum (ANY 1), an etcd member per node.

# The Patroni cluster as each node's REST API sees it (members, roles, states, lag), from the first node that answers.
# A paused node does not answer: the others are asked.
pg_members() {
  local n out
  for n in $CHAOS_PG_NODES; do
    out="$(timeout 10 docker compose -p "$CHAOS_PROJECT" -f "$CHAOS_DIR/compose.yaml" exec -T "$n" \
      curl -sf --max-time 5 http://localhost:8008/cluster 2>/dev/null)" && [ -n "$out" ] && { echo "$out"; return 0; }
  done
  return 1
}

pg_leader() {  # the node that is the primary now
  pg_members | python3 -c 'import json,sys; print(next(x["name"] for x in json.load(sys.stdin)["members"] if x["role"] == "leader"))' 2>/dev/null
}

pg_sql() {  # pg_sql <node> <sql>: one value per line (as the superuser, the node's local socket)
  timeout 15 docker compose -p "$CHAOS_PROJECT" -f "$CHAOS_DIR/compose.yaml" exec -T "$1" \
    psql -U postgres -d postgres -tAc "$2" 2>/dev/null | tr -d '\r'
}

# The PostgreSQL cluster whole: 3 members, one leader (running), 2 replicas streaming from it with no lag, both in its
# synchronous quorum (quorum mode: `quorum_standby`), the 3 etcd members healthy, and the load balancer sending the
# sessions to that leader alone. After a failover the leader is another node: that is whole too (no switch back,
# nothing Synapse or ToM needs).
pg_healthy() {
  [ "$(lb_up postgres)" = "$(pg_leader 2>/dev/null)" ] || return 1
  pg_members | python3 -c '
import json, sys
m = json.load(sys.stdin)["members"]
leaders = [x for x in m if x["role"] == "leader" and x["state"] == "running"]
replicas = [x for x in m if x["role"] in ("quorum_standby", "sync_standby") and x["state"] == "streaming" and x.get("lag", 1) == 0]
sys.exit(not (len(m) == 3 and len(leaders) == 1 and len(replicas) == 2))' 2>/dev/null || return 1
  local n
  for n in $CHAOS_PG_NODES; do
    timeout 10 docker compose -p "$CHAOS_PROJECT" -f "$CHAOS_DIR/compose.yaml" exec -T "$n" \
      etcdctl --endpoints=http://localhost:2379 endpoint health >/dev/null 2>&1 || return 1
  done
}

# ---------------------------------------------------------------------------------------------------- Redis
# The Sentinel set (conf/redis/node.sh): one master, 2 replicas, a sentinel on each node (quorum 2).
redis_sentinel() {  # redis_sentinel <node> <sentinel command>...
  local node="$1"; shift
  compose exec -T "$node" timeout 5 redis-cli -p 26379 --raw sentinel "$@" | tr -d '\r'
}
redis_master() {  # the master, as the sentinel of <node> (default redis1) sees it
  redis_sentinel "${1:-redis1}" get-master-addr-by-name chaos | head -1
}

# The Redis Sentinel set whole: the 3 sentinels agree on the master, see it up and see each other, none is in TILT (a
# sentinel whose node was paused or starved stops acting for 30 s once it runs again: a failover in that window lacks
# its quorum), the master has its 2 replicas online, and the load balancer sends the connections to that master alone.
redis_healthy() {
  local master s info
  master="$(redis_master redis1)"
  [ -n "$master" ] || return 1
  for s in $CHAOS_REDIS_NODES; do
    [ "$(redis_master "$s")" = "$master" ] || return 1
    info="$(redis_sentinel "$s" master chaos)" || return 1
    [ "$(echo "$info" | grep -A1 -x flags | tail -1)" = master ] || return 1
    [ "$(echo "$info" | grep -A1 -x num-other-sentinels | tail -1)" = 2 ] || return 1
    compose exec -T "$s" timeout 5 redis-cli -p 26379 info sentinel | grep -q '^sentinel_tilt:0' || return 1
  done
  [ "$(compose exec -T "$master" timeout 5 redis-cli info replication | grep -c 'state=online')" = 2 ] || return 1
  [ "$(lb_up redis)" = "$master" ]
}

# ---------------------------------------------------------------------------------------------------- the SSO
# sso_login_token <user> <password>: the Matrix login token of an SSO sign-in, as a browser gets it: Synapse sends to
# LemonLDAP (authorization code flow), the password is checked there (LDAP), LemonLDAP sends back to Synapse, which
# sends to the web app with ?loginToken=. Needs CHAOS_* (common.sh). Prints the token.
sso_login_token() {
  local user="$1" password="$2" jar page form final timeout="${3:-30}"
  jar="$(mktemp)"
  local conn=(--connect-to "$CHAOS_SSO_HOST:80:127.0.0.1:$CHAOS_SSO_PORT" -c "$jar" -b "$jar" -s -m "$timeout")
  page="$(curl "${conn[@]}" -L \
    "http://127.0.0.1:$CHAOS_SYNAPSE_PORT/_matrix/client/v3/login/sso/redirect/$CHAOS_IDP_ID?redirectUrl=http%3A%2F%2F127.0.0.1%3A$CHAOS_APP_PORT%2F")" \
    || { rm -f "$jar"; echo "Synapse or the SSO does not answer" >&2; return 1; }
  # the hidden fields of LemonLDAP's form (url, token...), then the credentials
  form="$(printf '%s' "$page" | python3 -c '
import html, re, sys, urllib.parse
page = sys.stdin.read()
fields = []
for tag in re.findall(r"<input[^>]*>", page):
    if re.search(r"type=\"hidden\"", tag):
        n = re.search(r"name=\"([^\"]*)\"", tag); v = re.search(r"value=\"([^\"]*)\"", tag)
        if n: fields.append((n.group(1), html.unescape(v.group(1)) if v else ""))
if not fields: sys.exit(1)
print(urllib.parse.urlencode(fields))')" || { rm -f "$jar"; echo "no login form from the SSO: $(printf '%s' "$page" | head -c 200)" >&2; return 1; }
  final="$(curl "${conn[@]}" -L -o /dev/null -w '%{url_effective}' -d "$form" \
    --data-urlencode "user=$user" --data-urlencode "password=$password" "http://$CHAOS_SSO_HOST/")"
  rm -f "$jar"
  case "$final" in
    *loginToken=*) printf '%s' "${final##*loginToken=}" | cut -d'&' -f1 ;;
    *) echo "the SSO sign-in of $user did not come back with a login token (ended at ${final:-nothing})" >&2; return 1 ;;
  esac
}

# sso_access_token <user> <password>: a Matrix access token from an SSO sign-in (m.login.token)
sso_access_token() {
  local lt body
  lt="$(sso_login_token "$1" "$2")" || return 1
  body="$(curl -s -m 30 -H 'Content-Type: application/json' \
    -d "{\"type\":\"m.login.token\",\"token\":\"$lt\",\"initial_device_display_name\":\"twake-chaos\"}" \
    "http://127.0.0.1:$CHAOS_SYNAPSE_PORT/_matrix/client/v3/login")"
  printf '%s' "$body" | sed -n 's/.*"access_token" *: *"\([^"]*\)".*/\1/p' | grep . \
    || { echo "m.login.token refused: $(printf '%s' "$body" | head -c 200)" >&2; return 1; }
}
