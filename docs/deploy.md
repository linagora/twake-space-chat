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
| `SSO_IDP_ID` | none | Identity provider of the SSO of Synapse; unset, its only one |
| `ANALYTICS_URL` | ToM's `/_twake/v1/analytics` | Where the events go (`POST {url}/events`, `docs/analytics.md`); the server publishes them to PostHog (D26). Without it and without ToM, no analytics is sent (the bar is still shown with `SENTRY_DSN`, for the error reports) |
| `TWAKE_SPACE_URL` | none | Twake Space: the header links back to it (D15), and its origin may frame `/embed/` (D39); without it, Chat runs alone |
| `TWAKE_DRIVE_URL` | none | The Twake workplace of the user, whose stack serves the API of Drive (token exchange, intents; the picker comes from its Drive app, `<first label>-drive.<domain>`). A template as Twake Calendar's: `{workplaceFqdn}` (the `workplaceFqdn` claim of the SSO), `{workplaceFqdn.localpart}` its first label, `{workplaceFqdn.domain}` the rest, `{localpart}` the e-mail before « @ ». Dev: `https://{workplaceFqdn.localpart}.dev.twake.lin-saas.com`, so that the CSP allows `https://*.dev.twake.lin-saas.com` (the first label becomes `*`) for the stack and the Drive app. With `SSO_URL` and `SSO_CLIENT_ID`, the composer gets a Drive button (D36) and the Scribe of Twake Assistant (D53), whose intent the same stack serves, and the app bar is the bar of the platform (D64), served by the same stack. The stack must allow the origin of Chat on its token exchange |
| `TWAKE_PROXY_URL` | none | twake-common-proxy, which serves the GIFs of the composer (D63). Dev: `https://proxy.dev.twake.lin-saas.com`. Added to `connect-src` and `img-src` (the previews of the picker). The proxy must allow the origin of Chat (CORS); without it, no GIF button |
| `PUBLIC_PAGES_URL` | none | The public base of ToM, which serves the public pages (D112, module `public-pages`): a public room (anyone may join or read it) shows and copies `<url>/b/<slug>` or `<url>/b/<room id>`. Without it, no link |
| `TWAKE_MAIL_URL` | none | Twake Mail: « Send an e-mail » on a profile opens a new message to that person there (D65). With `TWAKE_DRIVE_URL` and the Twake SSO, in a dialog of Chat, through the cozy-stack intent `CREATE io.cozy.mails`; its origin is added to `frame-src`, and must be the one of the `mailng.embedded-app-url` flag of the stack, where the stack sends the intent. Otherwise, or inside Twake Space, or when Twake Mail does not show within 30 s, in a new tab (`/mailto/?uri=mailto:…`, ADR 0036 of tmail-flutter). Dev: `https://mail.dev.twake.lin-saas.com`. Without it, the button opens `mailto:`; it shows only when ToM knows the e-mail |
| `SSO_URL` | none | Issuer of the Twake SSO (OIDC discovery), for Drive (D36) and the bar of the platform (D64). Chat asks it for `openid email profile workplaceFqdn`; standalone, the page goes there once per load, silently while the session of the identity provider lasts |
| `SSO_CLIENT_ID` | none | The OIDC client of Chat on that SSO, public with PKCE (dev: `twake-chat-react`); its redirect URI is `https://<chat>/oidc/callback` |
| `PUSH_GATEWAY_URL` | `https://push.twake.app/_matrix/push/v1/notify` | Sygnal gateway the homeserver calls for notifications with the tab closed (D22); used only when `config.json` has `web_push_enabled` and `vapid_public_key` |
| `SENTRY_DSN` | none | DSN of the Sentry project of Chat (`twake-chat`, ADR 011 of Twake Space, D40). Without it, no Sentry. Errors are reported only once the user has accepted the consent bar, which is shown for a DSN even without an analytics endpoint. Its origin (without the public key) is added to `connect-src` |
| `SENTRY_ENVIRONMENT` | `production` | Environment tag of the Sentry events |
| `SENTRY_FEEDBACK_ENABLED` | off | `true` shows the « Feedback » button (form with screenshot) in the standalone shell, never on `/embed/`. The button is draggable and snaps to the left or right edge; each browser keeps its own position (`localStorage`), and the menu key or `Shift+F10` moves it without a pointer. Needs `SENTRY_DSN` and a Sentry 24.4.2 or later |
| `ASSISTANT_CREATOR_USER_ID` | none | Matrix id of the creator of the platform (`@name:server`). The newest yes/no question it marks in a room (`app.twake.assistant.question`) gets « Oui » / « Non » buttons, as those of the assistant of the user (ToM's `bots/me`) do. Without it, only the questions of the assistant get buttons |
| `CSP_FRAME_SRC` | none | Inside Twake Space (D39): the origins the hidden frame of the sign-in goes through besides the homeserver and `SSO_URL`, space separated: the identity provider Synapse sends the user to, and the `public_baseurl` of Synapse when it differs from `HOMESERVER_URL` |
| `CSP_CONNECT_SRC` | none | Origins the browser may call besides the homeserver and the analytics endpoint, space separated: ToM (also the token service of the calls, D30), LiveKit and Meet (`app.twake.chat.meet` of the well-known), as the well-known of the homeserver gives them. The entrypoint always reads `/.well-known/matrix/client` of the homeserver at start (3 tries, 5 s each) and allows every `https:` origin in it, with its `wss:` counterpart. Set, its origins are added to those of the well-known: needed when LiveKit runs on a host the well-known does not list. If the well-known cannot be read, the CSP stays closed and the log says so (D210); it is never open to every `https:`/`wss:` origin |

### `config.json`

The image serves `/config.json`, the configuration file of twake-on-matrix
(`public/config.json`, a copy of the one of the Flutter client, served
without cache). Mount yours over `/usr/share/nginx/html/config.json` as for
the Flutter client: the app reads its `homeserver` when `HOMESERVER_URL` is
not set, and the Content-Security-Policy follows it. The order is the
environment, then `config.json`, then the defaults above.

## What the homeserver must accept

- **SSO redirect**: Synapse sends the user back to `https://<chat host>/callback`.
  Without that host in `sso.client_whitelist`, Synapse shows a « Continue to
  your account » page first; it still works, except inside Twake Space
  (D39): that page cannot be framed, so the silent sign-in fails and the
  user signs in through a popup every time.
- **Inside Twake Space** (D39): Twake Space, Chat, Synapse and the identity
  provider on one registrable domain (ADR 010), so that the cookie of the
  identity provider reaches the hidden frame; `SSO_URL` set to that
  provider, so that the CSP of `/embed/` lets the hidden frame reach it.
- **CORS**: Synapse allows any origin by default.
- **Content-Security-Policy**: `connect-src` allows the homeserver, the
  analytics endpoint and the services of the well-known of the homeserver,
  read by the entrypoint at start (every `https:` origin in it, plus its
  `wss:` counterpart), plus the origins of `CSP_CONNECT_SRC` (e.g. the
  LiveKit server the token service names, on a host the well-known does not
  list). When the well-known cannot be read, only the
  origins of the other variables are allowed and ToM, LiveKit and Meet are
  blocked, with a warning in the log (D210). The app also ignores a service of the well-known, or `ANALYTICS_URL`,
  `TWAKE_PROXY_URL`, `TWAKE_DRIVE_URL`, `SSO_URL`, that is not `https:`
  (`http:` is kept on `localhost` and `127.0.0.1` for dev), so the access token
  never travels in the clear.

- **Analytics endpoint**: when it is not the origin of Chat, it answers the
  CORS preflight of `POST /events` (headers `authorization`, `content-type`)
  for the origin of Chat.

## Checking the image

`e2e/scripts/e2e-image.sh` builds the image, runs it locked down against the
local stack (`e2e/scripts/start.sh` first) and runs the e2e suite on it: a
request blocked by the CSP fails the test that made it.

## Known limits of this image

- The tabs share one Matrix client, in a shared worker (DECISION.md D19): a
  new tab opens signed in while another one is open. Where the browser has
  no shared worker (Chrome on Android), one tab owns the session and a new
  tab signs in again through the SSO.
- No recovery words flow beyond ToM (D14).
- Bots (D27): the image offers the commands bots announce in a room; the
  bots themselves (Hermes profiles) run elsewhere, with a Matrix account on
  the homeserver, and announce their commands (MSC4332) through a publisher
  like `e2e/scripts/hermes-commands.mjs`. No bot creation flow yet.

The calls on a Kubernetes dev environment (ToM for the calls, LiveKit, Meet): `docs/deploy-calls.md`.
