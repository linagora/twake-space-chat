# Deploy

One image, configured by its environment: no `config.json`, no rebuild per
deployment.

## Build

```bash
docker build -t twake-chat:poc .
# For an amd64 cluster from an Apple Silicon machine
docker buildx build --platform linux/amd64 -t twake-chat:poc --load .
```

## Run

```bash
docker run -d -p 8080:8080 \
  --read-only --tmpfs /tmp \
  --cap-drop ALL --security-opt no-new-privileges \
  -e HOMESERVER_URL=https://matrix.linagora.com \
  twake-chat:poc
```

The container listens on 8080 as the non-root user 101. Its root filesystem
can be read-only: it only writes `/tmp` (give it a `tmpfs`, or an `emptyDir`
in Kubernetes). TLS ends at the ingress. `GET /healthz` answers `ok`.

## Environment

At start, `docker/40-twake-env.sh` turns these variables into `/.env.js`,
which the app reads (`src/app/config.ts`), and into the
Content-Security-Policy. All are optional.

| Variable | Default | What |
|---|---|---|
| `HOMESERVER_URL` | `https://matrix.linagora.com` | Matrix homeserver. Its well-known gives ToM, the identity server and LiveKit |
| `SSO_IDP_ID` | `oidc-twake` | Identity provider of the SSO of Synapse |
| `POSTHOG_KEY` | none | PostHog project key; without it, nothing leaves the browser |
| `POSTHOG_HOST` | none | Self-hosted PostHog |
| `TWAKE_SPACE_URL` | none | Twake Space: the header links back to it (D15); without it, Chat runs alone |

## What the homeserver must accept

- **SSO redirect**: Synapse sends the user back to `https://<chat host>/callback`.
  Without that host in `sso.client_whitelist`, Synapse shows a « Continue to
  your account » page first; it still works.
- **CORS**: Synapse allows any origin by default.
- **Content-Security-Policy**: `connect-src` allows the homeserver, PostHog and
  any `https:`/`wss:` origin (ToM and LiveKit come from the well-known). A
  homeserver or ToM in plain `http` other than `HOMESERVER_URL` is blocked:
  only for local tests.

## Known limits of this image

- One tab owns the session: the Matrix session lives in the tab
  (DECISION.md D16), a new tab signs in again through the SSO.
- No recovery words flow beyond ToM (D14), no calls yet.
