#!/usr/bin/env bash
# The whole perf bench: every scenario at each load level, then the report.
#   scripts/perf-bench/run.sh                     # idle, then the levels of LEVELS
#   LEVELS="held:30:3" scripts/perf-bench/run.sh --runs 5 --only 'Composer'
#   RESUME=1 scripts/perf-bench/run.sh      # a pass that died: keep the rows, skip their scenarios
# A level is name:accounts:actions per second. Needs the e2e stack seeded
# (SEED_LARGE=1 e2e/scripts/start.sh, seed-empty-window.mjs, then
# scripts/perf-bench/seed.mjs) and the production image on :3100
# (BENCH_APP_URL). The load runs in a container of the network of the stack:
# from the host, through the port forwards of the Docker VM, a high rate
# measures the forward (and can break it), not Synapse.
set -euo pipefail
cd "$(dirname "$0")"

LEVELS="${LEVELS:-held:30:3 saturated:100:15}"
NETWORK="${BENCH_NETWORK:-twake-chat-e2e_default}"
OUT="${BENCH_OUT:-$PWD/results}"
mkdir -p "$OUT"

stop_load() { docker rm -f twake-perf-load >/dev/null 2>&1 || true; }
trap stop_load EXIT

server() { # <level>: what Synapse and Postgres take, one line
  docker stats --no-stream --format '{{.Name}} {{.CPUPerc}} {{.MemUsage}}' \
    "${BENCH_SYNAPSE:-twake-chat-e2e-synapse-1}" "${BENCH_POSTGRES:-twake-chat-e2e-postgres-1}" |
    sed "s/^/$1 /" >>"$OUT/server.txt"
}

if [ -z "${SKIP_IDLE:-}" ]; then
  [ -n "${RESUME:-}" ] || rm -f "$OUT/idle.jsonl"
  server idle
  node bench.mjs --level idle --out "$OUT" ${RESUME:+--resume} "$@"
fi

for level in $LEVELS; do
  IFS=: read -r name users rate <<<"$level"
  [ -n "${RESUME:-}" ] || rm -f "$OUT/$name.jsonl" "$OUT/$name.load.json"
  stop_load
  docker run -d --name twake-perf-load --network "$NETWORK" -v "$PWD:/bench:ro" \
    -e BENCH_HOMESERVER=http://synapse:8008 mirror.gcr.io/library/node:22-alpine \
    node /bench/load.mjs --users "$users" --rate "$rate" --duration 86400 >/dev/null
  # The first syncs of the accounts are a storm of their own: not measured
  sleep 30
  server "$name"
  node bench.mjs --level "$name" --out "$OUT" ${RESUME:+--resume} "$@" || true
  server "$name"
  # SIGTERM: the load prints its summary, the last line of its output
  docker kill --signal TERM twake-perf-load >/dev/null
  docker wait twake-perf-load >/dev/null
  docker logs twake-perf-load 2>/dev/null | tail -n 1 >"$OUT/$name.load.json"
  stop_load
done

node report.mjs "$OUT"
