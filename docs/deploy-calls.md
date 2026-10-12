# Deploy the calls on a dev environment

What a Kubernetes environment needs for the calls of Twake Chat (DECISION.md
D25, D30), next to an existing Synapse, without touching the ToM already in
place. The reference is the e2e stack (`e2e/docker/`), where all of this runs
and is tested; the values below are its values made production-like.

```
browser ──https──▶ Chat (twake-chat-react)
   │  ──https──▶ Synapse  (well-known: rtc_foci → ToM calls, app.twake.chat.meet)
   │  ──https──▶ ToM calls (tom-server-space-dev) ──▶ Meet (super-meet-chat) ──▶ LiveKit API
   │  ──https──▶ Meet (raise hand, recording, captions)
   └──wss/udp──▶ LiveKit ◀── Egress (recordings, optional) ──▶ S3
```

## Images

| Image | Role |
|---|---|
| `harbor.linagora.com/twake-workplace/twake-chat-react` | Chat, see `docs/deploy.md` |
| `harbor.linagora.com/twake-workplace/tom-server-space-dev` | A second ToM, for the calls only: the token service `POST /_twake/v1/video_call/sfu/get` (MSC4195) |
| `harbor.linagora.com/twake-workplace/super-meet-chat` | Meet backend (Linagora fork, target `backend-production`, gunicorn on 8000) |
| `livekit/livekit-server` | The media server |
| `livekit/egress:v1.11.0` | Recordings (optional) |

The project `twake-workplace` of Harbor is private: the namespace needs an
`imagePullSecret` (a Harbor robot account with the pull right).

## 1. LiveKit

Official chart: `helm repo add livekit https://helm.livekit.io`, chart
`livekit/livekit-server`. What matters:

- **Signalling** (7880, HTTP/WebSocket): behind the ingress with TLS, e.g.
  `wss://livekit.<dev domain>`.
- **Media**: UDP and TCP cannot go through an HTTP ingress. Either
  `hostNetwork: true` on a node with a public IP (simplest for dev), or a
  `LoadBalancer` Service with UDP `7882` and TCP `7881`. `rtc.use_external_ip:
  true` so that LiveKit announces the public IP.
- **Redis**: only needed with Egress (they talk through it).
- **Keys**: one API key and secret, the same in LiveKit, Egress, ToM and Meet.

```yaml
# values of livekit/livekit-server
livekit:
  port: 7880
  rtc:
    tcp_port: 7881
    udp_port: 7882
    use_external_ip: true
  redis:
    address: redis:6379
  keys:
    <LIVEKIT_API_KEY>: <LIVEKIT_API_SECRET>   # secret
```

Egress (chart `livekit/egress`), only for the recordings: same key and
secret, `ws_url: wss://livekit.<dev domain>`, the same Redis, `shm_size` 1 GiB
(an `emptyDir` with `medium: Memory` on `/dev/shm`), and an S3 bucket (the one
of Meet).

## 2. Meet (`super-meet-chat`)

Use the chart of the fork, `src/helm/meet` in `linto-ai/meet` (branch
`linto`): it runs the migrations as a Job. Only the backend is needed:
override `image.repository` / `image.tag` with the Harbor image and disable
the frontend, the summary and the celery workers.

Needs a Postgres database (`meet`) and Redis.

| Variable | Value | Secret |
|---|---|---|
| `DJANGO_CONFIGURATION` | `Production` | |
| `DJANGO_SECRET_KEY` | random, 50 characters | yes |
| `DJANGO_ALLOWED_HOSTS` | `meet.<dev domain>` | |
| `DJANGO_CORS_ALLOWED_ORIGINS` | `https://<chat host>` (Chat calls Meet from the browser) | |
| `DJANGO_CSRF_TRUSTED_ORIGINS` | `https://meet.<dev domain>` | |
| `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PORT` | the database | |
| `DB_PASSWORD` | | yes |
| `REDIS_URL` | `redis://redis:6379/1` | |
| `LIVEKIT_API_URL` | `https://livekit.<dev domain>` | |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | the LiveKit key | yes |
| `ALLOW_UNREGISTERED_ROOMS` | `False` | |
| `EXTERNAL_API_ENABLED`, `APPLICATION_ENABLED` | `True` | |
| `APPLICATION_JWT_SECRET_KEY` | random, 40+ characters | yes |
| `APPLICATION_JWT_AUDIENCE` | `https://meet.<dev domain>/external-api/v1.0/` | |
| `APPLICATION_BASE_URL` | `https://meet.<dev domain>` | |
| `APPLICATION_ALLOW_USER_CREATION` | `True` (ToM brings the users by email) | |
| `OIDC_FALLBACK_TO_EMAIL_FOR_IDENTIFICATION` | `True` | |
| `OIDC_USER_SUB_FIELD_IMMUTABLE` | `False` | |
| `OIDC_OP_*`, `OIDC_RP_*`, `OIDC_RS_*` | the Twake SSO, or placeholders: nobody signs in on Meet itself | `OIDC_RP_CLIENT_SECRET` |
| `RECORDING_ENABLE`, `ROOM_SUBTITLE_ENABLED`, `LINTO_FEATURE_ENABLED` | `True` / `False` per feature | |
| `AWS_S3_ENDPOINT_URL`, `AWS_STORAGE_BUCKET_NAME` | the bucket of the recordings | |
| `AWS_S3_ACCESS_KEY_ID` / `AWS_S3_SECRET_ACCESS_KEY` | | yes |

Then, once, the application ToM uses (as `e2e/docker/meet/seed.py`):

```bash
kubectl exec deploy/meet-backend -- python manage.py shell -c '
from core.models import Application, ApplicationScope
Application.objects.get_or_create(client_id="tom", defaults={
  "name": "ToM calls", "client_secret": "<MEET_CLIENT_SECRET>",
  "scopes": [ApplicationScope.ROOMS_CREATE, ApplicationScope.ROOMS_RETRIEVE,
             ApplicationScope.ROOMS_LIVEKIT_TOKEN]})'
```

`rooms:livekit_token` is what lets ToM ask Meet for the LiveKit token of a
call (D160). An application made before that scope existed gets it in the
admin of Meet, or with `application.scopes.append(...)` in the same shell;
without it Meet answers 403 and ToM signs the tokens itself.

Meet gives that token only for the rooms the application created through its
API, and for one hour (`APPLICATION_LIVEKIT_TOKEN_TTL_SECONDS`). When a Meet
with that rule replaces one without, the rooms ToM made before have no
application: Meet answers 404 for them, and their calls lose the functions
of Meet (ToM signs the tokens itself; a ToM before ToM-Server #26 also
splits the call going on). Deploy Chat with that Meet, never after it, and
right after the migrations give those rooms to the application, by their
owner (the service account of `visio.service_account_email`):

```bash
kubectl exec deploy/meet-backend -- python manage.py shell -c '
from core.models import Application, Room
Room.objects.filter(
  created_by_application=None,
  accesses__role="owner", accesses__user__email="visio@<dev domain>",
).update(created_by_application=Application.objects.get(client_id="tom"))'
```

Without Meet, ToM signs the LiveKit tokens itself: the calls work, without
recording, captions nor raised hands.

## 3. ToM for the calls (`tom-server-space-dev`)

A second ToM, next to the one of the environment, which keeps everything
else (`t.server` of the well-known does not change). Its configuration is one
file, `/data/config.yaml`: a Kubernetes **Secret** mounted there. It needs its
own Postgres database (`tom_calls`) and a Synapse admin account (the token
service reads the members and power levels of the room).

```yaml
server:
  name: <server_name of Synapse>          # e.g. space.twake-dev.lin-saas.com
  base_url: https://tom-calls.<dev domain>
  host: 0.0.0.0
  port: 3000
  trust_x_forwarded_for: true

synapse:
  server_url: https://matrix.<dev domain>  # federation API: the OpenID token of the user
  admin:
    access_token: <SYNAPSE_ADMIN_TOKEN>   # secret: an admin account of Synapse

database:
  host: <postgres>
  name: tom_calls
  user: <user>
  password: <password>                    # secret

livekit:
  enabled: true
  url: wss://livekit.<dev domain>         # what the browsers receive
  api_key: <LIVEKIT_API_KEY>
  api_secret: <LIVEKIT_API_SECRET>        # secret

visio:                                    # Meet; leave out without Meet
  enabled: true
  base_url: https://meet.<dev domain>
  client_id: tom
  client_secret: <MEET_CLIENT_SECRET>     # secret, the one of step 2
  room_access_level: restricted
  service_account_email: visio@<dev domain>

cors:
  origins: ['https://<chat host>']
```

Container port 3000, ingress `https://tom-calls.<dev domain>`. Check:
`POST /_twake/v1/video_call/sfu/get` answers 400 or 401, not 404.

## 4. Synapse

In `homeserver.yaml` of the dev Synapse:

```yaml
extra_well_known_client_content:
  # keep what is there (t.server, m.identity_server…) and add:
  org.matrix.msc4143.rtc_foci:
    - type: livekit
      livekit_service_url: https://tom-calls.<dev domain>/_twake/v1/video_call
  app.twake.chat:
    meet:
      base_url: https://meet.<dev domain>
      features: { recording: true, subtitles: true, transcription: true }

# Delayed events (MSC4140): the membership of a vanished client ends the call
max_event_delay_duration: 24h
```

Without `rtc_foci`, Chat shows « Ce serveur ne propose pas d'appels ».

## 5. Chat

`CSP_CONNECT_SRC` of `docs/deploy.md` gets the new origins:
`https://tom-calls.<dev domain> wss://livekit.<dev domain> https://livekit.<dev domain> https://meet.<dev domain>`.

## Secrets, in one list

| Secret | Used by |
|---|---|
| LiveKit API key + secret | LiveKit, Egress, ToM calls, Meet |
| Meet application `client_secret` | Meet (database, step 2), ToM calls |
| Synapse admin access token | ToM calls |
| Postgres passwords (`meet`, `tom_calls`) | Meet, ToM calls |
| `DJANGO_SECRET_KEY`, `APPLICATION_JWT_SECRET_KEY` | Meet |
| S3 keys | Meet, Egress |
| Harbor pull secret | every pod of a `twake-workplace` image |

Not done yet: no chart or manifest of this repository deploys it, and LiveKit
on Kubernetes has not been tried by the team (only Docker, in `e2e/docker`).
