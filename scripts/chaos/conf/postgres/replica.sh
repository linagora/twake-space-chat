#!/bin/sh
# A streaming replica of pg1 (run as postgres): the first start copies pg1 (pg_basebackup, its own slot, named after the
# node: the application_name pg1's synchronous_standby_names lists), then runs as a hot standby. A restart resumes from
# its data. Same settings as the primary (a hot standby needs at least its max_connections).
set -eu
: "${NODE:?}"
if [ ! -s "$PGDATA/PG_VERSION" ]; then
  until pg_isready -q -h pg1 -U replicator; do echo "waiting for pg1"; sleep 2; done
  until PGPASSWORD=chaos-replication-password pg_basebackup -h pg1 -U replicator -D "$PGDATA" -X stream -R -S "$NODE" \
      -d "host=pg1 user=replicator password=chaos-replication-password application_name=$NODE"; do
    echo "pg_basebackup failed, again"
    rm -rf "${PGDATA:?}"/* 2>/dev/null || true
    sleep 3
  done
  chmod 700 "$PGDATA"
fi
exec postgres "$@"
