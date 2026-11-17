#!/bin/sh
# The first start of pg1, the primary (docker-entrypoint-initdb.d): the databases of e2e/docker/postgres/init.sql that
# this stack uses, the role and the slots of the 2 streaming replicas, and the synchronous quorum.
set -eu
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres <<'SQL'
-- Synapse needs a database with the C collation
CREATE DATABASE synapse ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0;
CREATE DATABASE tom;
CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'chaos-replication-password';
SELECT pg_create_physical_replication_slot('pg2');
SELECT pg_create_physical_replication_slot('pg3');
-- A commit waits for one of the 2 replicas: losing pg1 loses no committed transaction, losing one replica blocks
-- nothing. In postgresql.auto.conf: read at the real start, after this temporary server (whose commits would wait for
-- replicas that do not exist yet).
ALTER SYSTEM SET synchronous_standby_names = 'ANY 1 (pg2, pg3)';
SQL
echo "host replication replicator all scram-sha-256" >> "$PGDATA/pg_hba.conf"
