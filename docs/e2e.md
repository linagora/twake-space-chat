# End-to-end tests

Read with the root `AGENTS.md`.

Every feature has an `e2e` test (DECISION.md D9, https://tester.army/e2e) in
the separate `e2e/` package. A Claude Code hook blocks a commit that changes
`src/ui/` without one. The suite runs every night on `main`, and only there
(DECISION.md D616): write and update the tests, never run them on a pull
request, by hand or locally; read the nightly results for a failure. The
nightly runs 5 shards (`npx e2e run --exclude-tag perf --shard i/5 [files]`), the perf tests alone with their report (`scripts/run.sh --tag perf`, `docs/performance.md`) and the integration specs, as 7 jobs, each on a stack of its own, started by
`e2e/scripts/start.sh`, which also seeds the demo data (`e2e/scripts/seed.mjs`,
once). Integration specs create their own users and rooms: never reuse the
names of the demo data. « Do not disturb » is the master push rule of the
account (D652) and silences every session of it: only `erin`, whom no other
test signs in as, switches it (`setsDoNotDisturb`), and sets it back off; the
rule of alice stays off. The stack builds ToM and Meet from local clones:
`../ToM-Server` (github.com/linagora/ToM-Server, branch
`feat/twake-chat-calls`) and `../meet` (github.com/linto-ai/meet, tag
`v1.25`, the first with the LiveKit token route of the calls), or `TOM_SRC` /
`MEET_SRC` in the environment.
It builds twake-chat-side-service from `../twake-chat-side-service`, branch
`main` (`SIDE_SRC`), as in production: the call tokens, the public pages
(port 3003, D387, D388) and the assistants, relayed to twake-harness, built
from `../twake-harness`, branch `main` (`HARNESS_SRC`, profile `harness`, D551).
The images of the stack are pinned by digest (`tag@sha256`), and Dependabot is not
watching them: bump one by hand with `docker buildx imagetools inspect <image>`.
A test names the fixtures it uses by destructuring its first parameter (`async ({ app, browser, screen }) => …`): the runner sets up only those, and refuses `async fixtures =>`. A helper takes the same object (`Fixtures` of `tests/flows.ts`, or a `Pick` of it).
Synapse is pinned. `seed-encryption.mjs` sets the encryption of alice,
bob and dana up (key at ToM): every browser of the suite is a later device. A stack that has run many suites piles up devices
of alice and slows down: judge a failing test on a fresh stack
(`stop.sh`, then `start.sh`). The perf budgets of a large account
(`tests/perf-large.e2e.ts`, tag `perf`) need `scripts/seed-large.mjs` and
`scripts/seed-large-encrypted.mjs` once (`SEED_LARGE=1 scripts/start.sh`) and
skip themselves without them; see `docs/performance.md`.
The CI runs `e2e/scripts/pull-from-mirror.sh` before `start.sh`: it takes the
Docker Hub images of the stack and of the builds from mirror.gcr.io, as
anonymous pulls from Docker Hub hit its rate limit (429) on the runners. An
image added to the stack is found by it; a new base of a build goes in its
list.

The well-known of the stack names the side service (`side_service.base_url`,
and the former `assistants.base_url` until D405 retires it,
`http://127.0.0.1:3003`, `e2e/docker/synapse/homeserver.yaml`). Most tests that
need an assistant answer `/assistants/me` in its place
(`e2e/tests/sideService.ts`). Those that need a real one
(`e2e/tests/assistant.e2e.ts`) ask the side service as `dana`, whom no other
test uses, and skip when it answers 404: `start.sh` found no clone of
twake-harness, or the QA environment left it out (D551); in the CI, a 404 fails
them, and a harness that did not start fails them on a 502. Its assistants are `@bot_twake_<user>`, its model is not
wired: commands answer, a turn ends on a notice.

With `OPENROUTER_API_KEY` in `e2e/.env`, the stack still runs a demo bot,
left from before the harness: a profile on `@hermes_demo:localhost`
(`e2e/docker/docker-compose.yaml`, profile `bots`; its `.env` written by
`e2e/scripts/hermes-env.mjs`) and `e2e/scripts/hermes-commands.mjs`, which
announces its commands in every room it joins (MSC4332). Without the key the
bot tests skip.

## Synapse with a sync worker (load runs)

By default Synapse is one process. A Synapse process does its Python work on
about one core (the GIL): in a reconnection peak, where every client opens the
app at once, the first sliding sync windows of all the openings queue in it.
With `SYNAPSE_SYNC_WORKERS=1` (for `e2e/scripts/start.sh` and the QA
environment, `scripts/qa-environment`), the stack runs the topology of a
deployment with workers instead:

- `synapse`: the main process, unchanged on 8008 and 8448 (the event
  persister and everything not listed below). Its replication listener (9093)
  and Redis (`redis`) connect it to the worker: `start.sh` appends
  `e2e/docker/synapse/workers.yaml` (`instance_map`, `redis`) to its
  configuration.
- `synapse-sync-1`: a `synapse.app.generic_worker`
  (`e2e/docker/synapse/sync-worker.yaml`) that serves `/sync`, sliding sync
  (`/_matrix/client/unstable/org.matrix.simplified_msc3575/sync`), `/events`
  and `initialSync`. Its metrics are on port 9001.
- `synapse-router`: nginx (`e2e/docker/synapse-router/nginx.conf`) on
  `synapse-router:8008`, which routes those paths to the worker and the rest to
  the main process. The QA gateway forwards `127.0.0.1:8008` to it; the port
  8008 published on the host stays the main process's.

The services are in the compose profile `sync-workers`, which
`SYNAPSE_SYNC_WORKERS=1` turns on (`COMPOSE_PROFILES`). A load test reaches the
homeserver at `http://synapse-router:8008` then. Run the same load with and
without it to compare.
