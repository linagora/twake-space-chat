#!/bin/bash
# Run once by Patroni on the node that bootstraps the cluster ($1: a superuser connection string): the role Synapse and
# ToM connect as (CHAOS_PG_USER, compose.yaml) and their databases, those of e2e/docker/postgres/init.sql that this stack
# uses. Synapse needs its database in UTF8 with the C collation (docs/postgres.md).
set -euo pipefail
: "${CHAOS_PG_USER:?}" "${CHAOS_PG_PASSWORD:?}"
psql -v ON_ERROR_STOP=1 -v user="$CHAOS_PG_USER" -v password="$CHAOS_PG_PASSWORD" "$1" <<'SQL'
CREATE ROLE :"user" WITH LOGIN PASSWORD :'password';
CREATE DATABASE synapse OWNER :"user" ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0;
CREATE DATABASE tom OWNER :"user";
SQL
