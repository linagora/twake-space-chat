#!/bin/bash
# A node of the Redis Sentinel set: a redis-server (6379) and a redis-sentinel (26379), both announced by host name so
# that a restart keeps the topology. First start of the set: redis1 is the master, redis2 and redis3 its replicas. A node
# that starts again asks the sentinels of the others for the current master and joins it as a replica: a former master
# never comes back as a second one (nor, having no persistence, as an empty master its replicas would copy). Either
# process exits: the node exits. Synapse reaches the master through the load balancer (conf/haproxy/haproxy.cfg).
me="$(hostname)"

master=""
for peer in redis1 redis2 redis3; do
  [ "$peer" = "$me" ] && continue
  master="$(timeout 2 redis-cli -h "$peer" -p 26379 --raw sentinel get-master-addr-by-name chaos 2>/dev/null | head -1)"
  [ -n "$master" ] && break
done
[ -n "$master" ] || master=redis1

replicaof=()
[ "$master" != "$me" ] && replicaof=(--replicaof "$master" 6379)

redis_pid=""
sentinel_pid=""
# docker stop: both processes stopped at once (bash, as PID 1, would otherwise ignore SIGTERM until docker kills it 10 s
# later); Redis shuts down as it does on SIGTERM
trap 'kill -TERM $redis_pid $sentinel_pid 2>/dev/null; wait; exit 0' TERM INT

# Synapse's Redis is pub/sub and a cache of expiring keys: no persistence, the least recently used keys evicted when
# full. min-replicas-to-write 1: a master cut from both its replicas refuses the writes it would lose at the next failover.
redis-server --port 6379 --protected-mode no --replica-announce-ip "$me" \
  --save "" --appendonly no --maxmemory 64mb --maxmemory-policy allkeys-lru \
  --min-replicas-to-write 1 --min-replicas-max-lag 10 "${replicaof[@]}" &
redis_pid=$!

# the sentinel rewrites its configuration (the current master, the other sentinels): written once, kept on restart
if [ ! -s /data/sentinel.conf ]; then
  cat > /data/sentinel.conf <<CONF
port 26379
protected-mode no
dir /data
sentinel resolve-hostnames yes
sentinel announce-hostnames yes
sentinel announce-ip $me
sentinel monitor chaos $master 6379 2
sentinel down-after-milliseconds chaos 5000
sentinel failover-timeout chaos 20000
sentinel parallel-syncs chaos 1
CONF
fi
redis-sentinel /data/sentinel.conf &
sentinel_pid=$!

wait -n
exit 1
