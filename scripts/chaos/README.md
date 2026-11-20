# Chaos environment: the resilience claims of Twake Chat

`claims.yaml` says, for each service Synapse and ToM rely on, what the chat survives (same keys as the chaos stack of
Twake Mail). This folder is the stack that checks them: every node of a replicated service is its own compose service, so
that twake-chaos can pause, stop and restart them one by one. `topology.yaml` maps each component onto its services.

| Component | Nodes | Replication |
|---|---|---|
| PostgreSQL 16 | `pg1`, `pg2`, `pg3` | Patroni (an etcd member on each node): one primary, 2 streaming replicas in its synchronous quorum (ANY 1), automatic failover, pg_rewind |
| Redis 8.0 | `redis1`, `redis2`, `redis3` | a Sentinel set (quorum 2, down-after 5 s): one master (redis1 first), 2 replicas, a sentinel on each node |
| HAProxy | `lb` (aliases `postgres`, `redis`) | the one host Synapse and ToM take: the Patroni primary (`GET /primary`) and the Redis master (`role:master`), sessions of a former one cut (not faulted) |
| S3 (MinIO, on a volume) | `s3` | the media of Synapse (synapse-s3-storage-provider, synchronous) |
| OpenLDAP | `ldap` | the users (e2e's, password `secret`) |
| LemonLDAP::NG | `sso` | the OIDC provider of Synapse (not faulted) |
| Mailpit | `mail` | the mails of ToM (not faulted) |

The application: `synapse` (v1.162.0 of e2e/docker, with the S3 provider), `tom` (ToM-Server, in Synapse's network
namespace as in e2e/docker), `app` (the web app of the commit). No LiveKit, Meet, side service nor assistants.

```bash
scripts/chaos/build.sh   # the web app of this commit, ToM-Server (TOM_SRC, else a clone of TOM_REF), Synapse + S3 provider, PostgreSQL + Patroni
scripts/chaos/start.sh   # clusters formed and checked, Synapse/ToM/app healthy, an SSO sign-in reaching Synapse, S3 and ToM
scripts/chaos/stop.sh    # everything removed, volumes included
```

Published on 127.0.0.1: Synapse 19720, ToM 19721, the app 19722, the SSO 19723 (`Host: sso.example.com`), Mailpit 19724.
Accounts: `alice`, `bob`, `dana`, `perf`, `erin` / `secret` (`@alice:localhost`...), through the SSO or a password login;
`sso_access_token <user> <password>` of common.sh signs in as a browser does. start.sh writes `$CHAOS_RUN/env`.
