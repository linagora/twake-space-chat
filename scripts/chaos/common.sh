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
# the database
export CHAOS_PG_USER=twake CHAOS_PG_PASSWORD=chaos-db-password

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

# ------------------------------------------------------------------------------------------------- PostgreSQL
# pg1 the primary, pg2 and pg3 its streaming replicas (each its own slot, synchronous: ANY 1 of them confirms a commit).
PG_REPLICAS="pg2 pg3"

pg_sql() {  # pg_sql <node> <sql>: one value per line
  compose exec -T "$1" psql -U "$CHAOS_PG_USER" -d postgres -tAc "$2" 2>/dev/null | tr -d '\r'
}

# Whole: pg1 the primary, both replicas in recovery and streaming from it, in its synchronous quorum.
pg_healthy() {
  local r
  [ "$(pg_sql pg1 'select pg_is_in_recovery()')" = f ] || return 1
  for r in $PG_REPLICAS; do
    [ "$(pg_sql "$r" 'select pg_is_in_recovery()')" = t ] || return 1
    [ "$(pg_sql "$r" 'select status from pg_stat_wal_receiver')" = streaming ] || return 1
    [ "$(pg_sql pg1 "select state || ' ' || sync_state from pg_stat_replication where application_name = '$r'")" = "streaming quorum" ] || return 1
  done
}

# ---------------------------------------------------------------------------------------------------- Redis
# redis1 the master Synapse uses, redis2 and redis3 its replicas.
REDIS_REPLICAS="redis2 redis3"

redis_healthy() {
  local r
  compose exec -T redis1 redis-cli info replication 2>/dev/null | grep -q '^role:master' || return 1
  compose exec -T redis1 redis-cli info replication 2>/dev/null | grep -q '^connected_slaves:2' || return 1
  for r in $REDIS_REPLICAS; do
    compose exec -T "$r" redis-cli info replication 2>/dev/null | grep -q '^master_link_status:up' || return 1
  done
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
