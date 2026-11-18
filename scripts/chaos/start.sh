#!/bin/bash
#
# Starts the chaos stack of Twake Chat: the backing services first (the Patroni cluster: a primary and 2 replicas
# streaming in its synchronous quorum; the Redis Sentinel set: a master, 2 replicas, 3 sentinels; the load balancer on
# the primary and the master; MinIO and its bucket; OpenLDAP and LemonLDAP), each cluster checked whole, then
# Synapse, its accounts, ToM and the web app, healthy. Then an account signs in through the SSO (Synapse -> LemonLDAP ->
# Synapse -> m.login.token) and reaches the API: Synapse (whoami, a message, a media through S3) and ToM (its address book,
# with the Matrix token). Writes $CHAOS_RUN/env: what the control scripts read.
#
set -euo pipefail
. "$(dirname "$0")/common.sh"

for image in "$APP_IMAGE" "$TOM_IMAGE" "$SYNAPSE_IMAGE" "$POSTGRES_IMAGE"; do
  docker image inspect "$image" >/dev/null 2>&1 || { echo "Missing image $image: run build.sh first" >&2; exit 1; }
done

echo "==> The configuration, rendered into $CHAOS_RUN/conf"
mkdir -p "$CHAOS_RUN/conf/synapse" "$CHAOS_RUN/conf/tom" "$CHAOS_RUN/conf/lemonldap"
render() {  # render <template> <output>: the @CHAOS_*@ of the template replaced by their values
  sed -e "s#@CHAOS_SYNAPSE_PORT@#$CHAOS_SYNAPSE_PORT#g" -e "s#@CHAOS_TOM_PORT@#$CHAOS_TOM_PORT#g" \
    -e "s#@CHAOS_APP_PORT@#$CHAOS_APP_PORT#g" -e "s#@CHAOS_PG_USER@#$CHAOS_PG_USER#g" \
    -e "s#@CHAOS_PG_PASSWORD@#$CHAOS_PG_PASSWORD#g" -e "s#@CHAOS_ADMIN@#$CHAOS_ADMIN#g" \
    -e "s#@CHAOS_ADMIN_PASSWORD@#$CHAOS_ADMIN_PASSWORD#g" "$1" >"$2"
  chmod 644 "$2"
}
render "$CHAOS_DIR/conf/synapse/homeserver.yaml" "$CHAOS_RUN/conf/synapse/homeserver.yaml"
cp "$CHAOS_DIR/conf/synapse/log.config" "$CHAOS_RUN/conf/synapse/log.config"
render "$CHAOS_DIR/conf/tom/config.yaml" "$CHAOS_RUN/conf/tom/config.yaml"
render "$CHAOS_DIR/conf/lemonldap/lmConf-1.json" "$CHAOS_RUN/conf/lemonldap/lmConf-1.json"
# the keys of Synapse, kept across restarts of the stack (read by its user, 991)
if [ ! -s "$CHAOS_RUN/conf/synapse/signing.key" ]; then
  docker run --rm --entrypoint generate_signing_key "$SYNAPSE_IMAGE" >"$CHAOS_RUN/conf/synapse/signing.key"
fi
# the self-signed certificate of the federation port, that ToM calls
if [ ! -s "$CHAOS_RUN/conf/synapse/tls.crt" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost" \
    -keyout "$CHAOS_RUN/conf/synapse/tls.key" -out "$CHAOS_RUN/conf/synapse/tls.crt" >/dev/null 2>&1
fi
chmod 644 "$CHAOS_RUN/conf/synapse/"*

echo "==> The backing services, compose project '$CHAOS_PROJECT'"
INFRA="pg1 pg2 pg3 redis1 redis2 redis3 lb s3 ldap sso mail"
compose up -d $INFRA
wait_healthy 600 pg1 pg2 pg3 redis1 redis2 redis3 s3 ldap

echo "==> PostgreSQL: a primary, 2 replicas streaming in its synchronous quorum, 3 etcd members, the load balancer on the primary"
for i in $(seq 1 100); do
  pg_healthy && break
  [ "$i" = 100 ] && { echo "the PostgreSQL cluster is not whole" >&2; pg_members >&2 || true; compose logs --tail 40 pg1 pg2 pg3 lb >&2; exit 1; }
  sleep 3
done
leader="$(pg_leader)"
# the databases of Synapse and ToM, on the primary; a write that commits (a replica confirms it) and reaches both replicas
for db in synapse tom; do
  [ "$(pg_sql "$leader" "select count(*) from pg_database where datname = '$db'")" = 1 ] || { echo "no database $db" >&2; exit 1; }
done
[ "$(pg_sql "$leader" "select datcollate from pg_database where datname = 'synapse'")" = C ] || { echo "the database synapse is not in the C collation" >&2; exit 1; }
mark="chaos-$(date +%s)"
pg_sql "$leader" "create table if not exists chaos_probe(v text); insert into chaos_probe values ('$mark')" >/dev/null
for n in $CHAOS_PG_NODES; do
  [ "$n" = "$leader" ] && continue
  for i in $(seq 1 30); do
    [ "$(pg_sql "$n" "select count(*) from chaos_probe where v = '$mark'")" = 1 ] && break
    [ "$i" = 30 ] && { echo "$n does not replay what $leader commits" >&2; exit 1; }
    sleep 1
  done
done
echo "    primary $leader; $(pg_sql "$leader" 'show synchronous_standby_names')"

echo "==> Redis: a master, 2 replicas online, 3 sentinels agreeing, the load balancer on the master"
for i in $(seq 1 60); do
  redis_healthy && break
  [ "$i" = 60 ] && { echo "the Redis Sentinel set is not whole" >&2; redis_sentinel redis1 master chaos >&2 || true; compose logs --tail 40 lb >&2; exit 1; }
  sleep 2
done
echo "    master $(redis_master)"

echo "==> S3: the bucket of the media"
compose exec -T s3 mc alias set local http://localhost:9000 chaos chaos-s3-secret >/dev/null
compose exec -T s3 mc mb --ignore-existing local/synapse-media >/dev/null

echo "==> The SSO: LemonLDAP's OIDC discovery"
for i in $(seq 1 60); do
  curl -sf -o /dev/null -H "Host: $CHAOS_SSO_HOST" "http://127.0.0.1:$CHAOS_SSO_PORT/.well-known/openid-configuration" && break
  [ "$i" = 60 ] && { echo "LemonLDAP does not answer" >&2; compose logs --tail 60 sso >&2; exit 1; }
  sleep 2
done

# what the control scripts read (written before Synapse: a failed start can still be investigated with them)
cat > "$CHAOS_RUN/env" <<EOF
export CHAOS_PROJECT=$CHAOS_PROJECT
export CHAOS_HOMESERVER_URL=http://127.0.0.1:$CHAOS_SYNAPSE_PORT CHAOS_SERVER_NAME=$CHAOS_SERVER_NAME
export CHAOS_TOM_URL=http://127.0.0.1:$CHAOS_TOM_PORT
export CHAOS_APP_URL=http://127.0.0.1:$CHAOS_APP_PORT
export CHAOS_SSO_URL=http://127.0.0.1:$CHAOS_SSO_PORT CHAOS_SSO_HOST=$CHAOS_SSO_HOST CHAOS_IDP_ID=$CHAOS_IDP_ID
export CHAOS_MAIL_URL=http://127.0.0.1:$CHAOS_MAIL_PORT
export CHAOS_USER=$CHAOS_USER CHAOS_USER2=$CHAOS_USER2 CHAOS_PASSWORD=$CHAOS_PASSWORD
export CHAOS_ADMIN=$CHAOS_ADMIN CHAOS_ADMIN_PASSWORD=$CHAOS_ADMIN_PASSWORD
EOF

echo "==> Synapse ($SYNAPSE_IMAGE)"
compose up -d synapse
wait_healthy 300 synapse

echo "==> The accounts: $CHAOS_ADMIN (the admin ToM signs in with), the LDAP users with a password and their e-mail"
login_password() {  # login_password <user> <password>: an access token
  curl -s -m 20 -H 'Content-Type: application/json' \
    -d "{\"type\":\"m.login.password\",\"identifier\":{\"type\":\"m.id.user\",\"user\":\"$1\"},\"password\":\"$2\"}" \
    "http://127.0.0.1:$CHAOS_SYNAPSE_PORT/_matrix/client/v3/login" | sed -n 's/.*"access_token" *: *"\([^"]*\)".*/\1/p'
}
for i in $(seq 1 10); do
  compose exec -T synapse register_new_matrix_user -u "$CHAOS_ADMIN" -p "$CHAOS_ADMIN_PASSWORD" --admin \
    -c /conf/homeserver.yaml http://localhost:8008 >/dev/null 2>&1 || true
  ADMIN_TOKEN="$(login_password "$CHAOS_ADMIN" "$CHAOS_ADMIN_PASSWORD")"
  [ -n "$ADMIN_TOKEN" ] && break
  [ "$i" = 10 ] && { echo "$CHAOS_ADMIN cannot be registered" >&2; exit 1; }
  sleep 2
done
# as e2e/scripts/start.sh: the e-mail bound (ToM knows the users by it), a password for the checks that skip the SSO
for user in alice bob dana perf erin; do
  curl -sf -o /dev/null -X PUT -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
    -d "{\"password\":\"$CHAOS_PASSWORD\",\"admin\":false,\"logout_devices\":false,\"threepids\":[{\"medium\":\"email\",\"address\":\"$user@twake.test\"}]}" \
    "http://127.0.0.1:$CHAOS_SYNAPSE_PORT/_synapse/admin/v2/users/@$user:$CHAOS_SERVER_NAME"
done

echo "==> ToM ($TOM_IMAGE) and the web app ($APP_IMAGE)"
compose up -d tom app
wait_healthy 300 tom app

echo "==> $CHAOS_USER signs in through the SSO and reaches the API"
token=""
for i in $(seq 1 20); do
  token="$(sso_access_token "$CHAOS_USER" "$CHAOS_PASSWORD")" && break
  [ "$i" = 20 ] && { echo "$CHAOS_USER cannot sign in through the SSO" >&2; compose logs --tail 40 synapse sso >&2; exit 1; }
  sleep 3
done
auth=(-H "Authorization: Bearer $token")
api="http://127.0.0.1:$CHAOS_SYNAPSE_PORT/_matrix"
whoami="$(curl -sf -m 20 "${auth[@]}" "$api/client/v3/account/whoami")"
case "$whoami" in *"@$CHAOS_USER:$CHAOS_SERVER_NAME"*) ;; *) echo "whoami: $whoami" >&2; exit 1 ;; esac
# a room and a message: PostgreSQL written through Synapse
room="$(curl -sf -m 20 "${auth[@]}" -H 'Content-Type: application/json' -d '{"name":"chaos start"}' "$api/client/v3/createRoom" \
  | sed -n 's/.*"room_id" *: *"\([^"]*\)".*/\1/p')"
[ -n "$room" ] || { echo "createRoom failed" >&2; exit 1; }
curl -sf -m 20 -o /dev/null "${auth[@]}" -X PUT -H 'Content-Type: application/json' -d '{"msgtype":"m.text","body":"chaos start"}' \
  "$api/client/v3/rooms/$room/send/m.room.message/start-$(date +%s)"
# a media: up to S3 and back
mxc="$(printf 'chaos media %s' "$mark" | curl -sf -m 30 "${auth[@]}" -H 'Content-Type: text/plain' --data-binary @- \
  "$api/media/v3/upload?filename=chaos.txt" | sed -n 's/.*"content_uri" *: *"\([^"]*\)".*/\1/p')"
[ -n "$mxc" ] || { echo "media upload failed" >&2; compose logs --tail 40 synapse >&2; exit 1; }
[ "$(curl -sf -m 30 "${auth[@]}" "$api/client/v1/media/download/${mxc#mxc://}")" = "chaos media $mark" ] \
  || { echo "media download failed" >&2; exit 1; }
[ -n "$(compose exec -T s3 mc ls --recursive local/synapse-media | head -1)" ] || { echo "the media is not in S3" >&2; exit 1; }
# ToM, with the Matrix token (it checks it at Synapse)
code="$(curl -s -m 20 -o /dev/null -w '%{http_code}' "${auth[@]}" "http://127.0.0.1:$CHAOS_TOM_PORT/_twake/addressbook")"
[ "$code" = 200 ] || { echo "ToM's address book: HTTP $code" >&2; compose logs --tail 40 tom >&2; exit 1; }

echo "==> Ready: Synapse http://127.0.0.1:$CHAOS_SYNAPSE_PORT, ToM http://127.0.0.1:$CHAOS_TOM_PORT, the app http://127.0.0.1:$CHAOS_APP_PORT, SSO $CHAOS_SSO_PORT (Host: $CHAOS_SSO_HOST), mails $CHAOS_MAIL_PORT ($CHAOS_RUN/env)"
