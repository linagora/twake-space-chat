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
| `HOMESERVER_URL` | `https://matrix.linagora.com` | Matrix homeserver. Its well-known gives ToM, the identity server and LiveKit. For the tab of Teams alone, a deployment may name none (« One address for several Teams tenants ») |
| `SSO_IDP_ID` | none | Identity provider of the SSO of Synapse; unset, its only one |
| `ANALYTICS_URL` | `/activity` of the side service of the well-known (D405) | Where the events go (`POST {url}/events`, `docs/analytics.md`); the side service publishes them to the user activity bridge (D404). Without it and without the side service, no analytics is sent (the bar is still shown with `SENTRY_DSN`, for the error reports) |
| `TWAKE_SPACE_URL` | none | Twake Space: the header links back to it (D15), and its origin may frame `/embed/` (D39); without it, Chat runs alone |
| `TWAKE_DRIVE_URL` | none | The Twake workplace of the user, whose stack serves the API of Drive (token exchange, intents; the picker comes from its Drive app, `<first label>-drive.<domain>`). A template as Twake Calendar's: `{workplaceFqdn}` (the `workplaceFqdn` claim of the SSO), `{workplaceFqdn.localpart}` its first label, `{workplaceFqdn.domain}` the rest, `{localpart}` the e-mail before « @ ». Dev: `https://{workplaceFqdn.localpart}.dev.twake.lin-saas.com`, so that the CSP allows `https://*.dev.twake.lin-saas.com` (the first label becomes `*`) for the stack and the Drive app. With `SSO_URL` and `SSO_CLIENT_ID`, the composer gets a Drive button (D36) and the Scribe of Twake Assistant (D53), whose intent the same stack serves, and the app bar is the bar of the platform (D64), served by the same stack. The stack must allow the origin of Chat on its token exchange. A link to a public share of a Drive of that domain (`<label>-drive.<domain>/public?sharecode=`) shows a card, read from its stack with the sharecode alone, which must allow the origin of Chat in CORS (D942) |
| `TWAKE_PROXY_URL` | none | twake-common-proxy, which serves the GIFs of the composer (D63). Dev: `https://proxy.dev.twake.lin-saas.com`. Added to `connect-src` and `img-src` (the previews of the picker). The proxy must allow the origin of Chat (CORS); without it, no GIF button |
| `PUBLIC_PAGES_URL` | none | The public base of twake-chat-side-service, which serves the public pages (D398): a room open to all whose page is turned on (D178, D388) shows and copies `<url>/b/<slug>` or `<url>/b/<room id>`. Without it, no link |
| `TWAKE_MAIL_URL` | none | Twake Mail: « Send an e-mail » on a profile opens a new message to that person there (D65). With `TWAKE_DRIVE_URL` and the Twake SSO, in a dialog of Chat, through the cozy-stack intent `CREATE io.cozy.mails`; its origin is added to `frame-src`, and must be the one of the `mailng.embedded-app-url` flag of the stack, where the stack sends the intent. Otherwise, or inside Twake Space, or when Twake Mail does not show within 30 s, in a new tab (`/mailto/?uri=mailto:…`, ADR 0036 of tmail-flutter). Dev: `https://mail.dev.twake.lin-saas.com`. Without it, the button opens `mailto:`; it shows only when ToM knows the e-mail |
| `TWAKE_CALENDAR_URL` | none | Twake Calendar: « Schedule a meeting » in the « + » of the composer opens its form for a new event, with the members invited, and the room gets a message once it is saved (D672). With the stack of the workplace (`TWAKE_DRIVE_URL`, `SSO_URL`, `SSO_CLIENT_ID`) and the Twake SSO in the page, the form is the cozy-stack intent `CREATE io.cozy.calendar.events` in a dialog of Chat; the stack sends it to its `calendar.embedded-app-url`, which must be on this origin, added to `frame-src`. Otherwise, or when Calendar cannot show it, the form opens in a tab (`/newEvent`). Dev: `https://calendar.dev.twake.lin-saas.com`. Without it, no such item |
| `TWAKE_CALENDAR_API_URL` | none | The API of Twake Calendar (esn-sabre behind it): with the Twake SSO in the page, a person shown (profile, header of a direct message) whose address ToM knows gets « In a meeting until 15:00 » while their calendar is busy now. One `GET /api/users?email=` and one `POST /dav/calendars/freebusy` per read, with the access token of the Twake SSO, read again every minute. The API must allow the origin of Chat (CORS). Without it, no such line |
| `TWAKE_TASKS_URL` | none | Twake Tasks: « Create a task » in the menu of a message opens its form for a new task, prefilled with the quoted message and a link to it. With the stack of the workplace (`TWAKE_DRIVE_URL`, `SSO_URL`, `SSO_CLIENT_ID`) and the Twake SSO in the page, the form is the cozy-stack intent `CREATE com.twake.tasks` in a dialog of Chat; the stack sends it to the intents page of Tasks, which must be on this origin, added to `frame-src` (the main page and `/embed/`). Otherwise, or when Tasks cannot show it, `<TWAKE_TASKS_URL>/?new=task` opens in a tab, without the prefill. Without it, « Create a task » asks the assistant of the user, as before (D201). With the Twake SSO, a task link shows a card, which changes its section and assignees in place (D932). Tasks must take the calls of Chat, else no card shows: the OIDC client of Tasks (`twaketasks`) in the additional audiences of the SSO client of Chat, and the origin of Chat in `ALLOWED_ORIGINS` of Tasks |
| `SSO_URL` | none | Issuer of the Twake SSO (OIDC discovery), for Drive (D36) and the bar of the platform (D64). Chat asks it for `openid email profile workplaceFqdn`; standalone, each load first asks it in a hidden frame with `prompt=none` (the origin of `SSO_URL` is added to `frame-src`), and leaves for it only when that fails, once per tab. The frame works only where the browser sends the cookie of the identity provider to a third-party frame (Chrome by default, the cookie `SameSite=None; Secure` when the SSO is on another site); Safari, Firefox and private windows leave every load |
| `SSO_CLIENT_ID` | none | The OIDC client of Chat on that SSO, public with PKCE (dev: `twake-chat-react`); its redirect URI is `https://<chat>/oidc/callback` |
| `PUSH_GATEWAY_URL` | `https://push.twake.app/_matrix/push/v1/notify` | Sygnal gateway the homeserver calls for notifications with the tab closed (D22); used only when `config.json` has `web_push_enabled` and `vapid_public_key` |
| `SENTRY_DSN` | none | DSN of the Sentry project of Chat (`twake-chat`, ADR 011 of Twake Space, D40). Without it, no Sentry. Errors are reported without any consent, before and after sign-in, scrubbed of Matrix ids and tokens, with no user and no screenshot (D728); the privacy text of the deployment must say so. Its origin (without the public key) is added to `connect-src`. The reports go through `/errors` of the app's own origin, which nginx passes to the envelope endpoint of the project of the DSN (`SENTRY_TUNNEL`): content blockers drop requests to the Sentry host |
| `SENTRY_ENVIRONMENT` | `production` | Environment tag of the Sentry events |
| `SENTRY_FEEDBACK_ENABLED` | off | `true` shows the « Feedback » button (form with screenshot) in the standalone shell, never on `/embed/`. The button is draggable and snaps to the left or right edge; each browser keeps its own position (`localStorage`), and the menu key or `Shift+F10` moves it without a pointer. Needs `SENTRY_DSN` and a Sentry 24.4.2 or later |
| `CALLS_ENABLED` | on | `false` turns the calls off (MatrixRTC with the LiveKit focus of the well-known, D855). Off, no call button, no ring, no call joined from a message or a voice room, even when the well-known names a focus |
| `SCRIBE_ENABLED` | on | `false` turns the Scribe (AI) off, with the stack of the workplace (`TWAKE_DRIVE_URL` and the Twake SSO, D855). Off, the Drive picker and the Mail composer of that stack stay, without the Scribe. On, when the well-known also says `"app.twake.chat": { "scribe_plans": true }`, the Scribe needs `GET /features` of the side service to answer `{ "scribe": true }` for the user (the plan on SaaS). The start waits 3 s at most for it; an error or no answer keeps the Scribe off until the next start. Without `scribe_plans`, Chat asks nothing: set it only where the side service serves `/features` |
| `ASSISTANT_CREATOR_USER_ID` | none | Matrix id of the creator of the platform (`@name:server`). The newest yes/no question it marks in a room (`app.twake.assistant.question`) gets « Oui » / « Non » buttons, as those of the assistant of the user (served by twake-harness) do. Without it, only the questions of the assistant get buttons |
| `RELEASE_NOTES_ROOM` | none | The Release notes room of the deployment, by id (`!id:server`) or address (`#name:server`). « Reload » of the « new version » dialog opens it, joined through the server of the id; a user not in it sees its preview with « Join » (D581). Inside Twake Space, or without it, « Reload » reloads the page. Dev: `!jeiFXZzLWIJuPkhYVl:space.twake-dev.lin-saas.com`, ng: `!lyAVTXjCqbvxdiukxh:linagora.com` |
| `TEAMS_TAB_ENABLED` | off | `true` lets Microsoft Teams show the whole app in the tab of a Teams app whose content URL is `https://<chat>/?teams` (D967): `https://teams.microsoft.com`, `https://*.teams.microsoft.com` and `https://*.cloud.microsoft` may then frame every page. The tab signs in through a window Teams opens (« What the homeserver must accept »). Only the tab and that window load TeamsJS, which reads the list of Microsoft's hosts on `https://res.cdn.office.net` |
| `TEAMS_APP_IDS` | none | With `TEAMS_TAB_ENABLED`, the ids of the Teams apps whose tab shows Chat, space separated. Teams names an app by its id in the app catalog (seen in Teams on the web, 2026-12-27). For an app uploaded to the catalog of a tenant, that is the id this catalog gives it, not the `id` of the manifest. For an app of the Teams store, Microsoft says that the two are the same ([teamsApp](https://learn.microsoft.com/en-us/graph/api/resources/teamsapp)); no such app was tried, so take it as a hypothesis and list both. An app outside this list gets nothing from the sign-in window, and its tab shows the id to add. An app that Teams does not name gets nothing either, and its tab says so: if a client of Teams does that to your own app, only an empty list lets it sign in. Without the list, the window answers any app |
| `TEAMS_NOTIFICATION_SERVICE_URL` | none | With `TEAMS_TAB_ENABLED`, the service that shows the messages as activity notifications of Teams. The tab sends it a token of Teams and a Matrix OpenID token (`POST {url}/pairings`), sets the pusher it answers on the homeserver, and gives this key back at sign-out (`DELETE {url}/pairings`). It must allow the origin of Chat (CORS) for both methods. Without it, the tab gives no notification: it never asks the browser for them |
| `CSP_FRAME_SRC` | none | The origins a frame goes through besides the ones Chat already names, space separated, on every page. Inside Twake Space (D39), for the hidden frame of the sign-in: the identity provider Synapse sends the user to, and the `public_baseurl` of Synapse when it differs from `HOMESERVER_URL`. With Twake Drive, the `redirect_uri` of the stack's OIDC (`https://oauthcallback.mycozy.cloud` in production), which its frames pass through when the stack has no session. The origin of the `baseUrl` of `app.twake.chat.meet` of the well-known (a path is dropped), for the frame of the call to draw (D657; `Permissions-Policy` already opens the camera, the microphone and the screen) |
| `REMOVE_CHAT_FLUTTER` | on | `false` answers 404 for `/web/flutter_service_worker.js` and `/web/push_sw.js`, the workers that retire the Flutter client (D961): set it while the Flutter client still serves on the same host. A 404 to the update check leaves the Flutter worker installed |
| `CSP_CONNECT_SRC` | none | `http:` origins the browser may call besides the homeserver, analytics and proxy, space separated (dev); every `https:`/`wss:` origin is already allowed (D385) |

### `config.json`

The image serves `/config.json`, the configuration file of twake-on-matrix
(`public/config.json`, a copy of the one of the Flutter client, served
without cache). Mount yours over `/usr/share/nginx/html/config.json` as for
the Flutter client: the app reads its `homeserver` when `HOMESERVER_URL` is
not set, and the Content-Security-Policy follows it. The order is the
environment, then `config.json`, then the defaults above.

### One address for several Teams tenants

An app of the Teams store opens the same address for every tenant, and each
tenant has its homeserver (D968). Leave `HOMESERVER_URL` unset, and mount a
`config.json` without `homeserver`: the one of the image names one. With
`TEAMS_TAB_ENABLED` and `TEAMS_NOTIFICATION_SERVICE_URL`, the tab then gives
that service a token of Teams and gets the homeserver of the tenant
(`POST {url}/homeserver`). `SSO_IDP_ID` is left out: the sign-in window shows
what this homeserver offers. When the service does not answer, the tab opens
on the homeserver of its last start. When it answers 404 with
`{"error": "tenant_not_served"}`, the tab says that the organization is not
connected yet, with a link to the `support_url` of `config.json`: set it to a
page that says how to subscribe. The Content-Security-Policy then allows the
images and media of every `https:` origin, as the homeserver is not known when
the container starts. Outside Teams, this address opens on the default
homeserver.

## What the homeserver must accept

- **SSO redirect**: Synapse sends the user back to `https://<chat host>/callback`
  (and `/embed/callback` inside Twake Space, `/embed/teams-callback` in the
  tab of Teams). List those URLs in
  `sso.client_whitelist`, never the host alone: an account added from the
  menu comes back on `/accounts/callback`, where Synapse must show its
  « Continue to your account » page, or a server added by the user could
  bounce its sign-in to this SSO and get a login token of the main account
  without the user seeing it (`docs/research/security-audit-multi-account-2026-10-26.md`).
  Without them, Synapse shows that page first; it still works, except
  inside Twake Space (D39): that page cannot be framed, so the silent
  sign-in fails and the user signs in through a popup every time.
- **Inside Twake Space** (D39): Twake Space, Chat, Synapse and the identity
  provider on one registrable domain (ADR 010), so that the cookie of the
  identity provider reaches the hidden frame; `SSO_URL` set to that
  provider, so that the CSP of `/embed/` lets the hidden frame reach it.
- **In the tab of Teams** (D967): the window hands the login token to the tab
  through Teams. Another Teams app that names the host of Chat in its
  `validDomains` could open the same window and get that token: set
  `TEAMS_APP_IDS`, and the window answers the apps of this list alone.
  Without it, the tenant admin who approves every app, the custom ones too,
  is the only guard. Left out of
  `sso.client_whitelist`, `/embed/teams-callback` makes Synapse show its
  « Continue to your account » page each time. With one address for several
  tenants, the homeserver of each tenant lists it. Teams on the web has two
  addresses, `teams.microsoft.com` and `teams.cloud.microsoft`, and the
  browser keeps the storage of the tab apart for each (seen in Chrome,
  2026-12-27): a user signs in once at each.
- **CORS**: Synapse allows any origin by default.
- **Content-Security-Policy**: `connect-src` allows every `https:` and
  `wss:` origin, since an account may be on any homeserver (D385), plus the
  `http:` origins of the homeserver, `ANALYTICS_URL`, `TWAKE_PROXY_URL` and
  `CSP_CONNECT_SRC` (dev). Only `/embed/` may be framed, by Twake Space;
  `TEAMS_TAB_ENABLED` lets Teams frame every page.
  The app also ignores a service of the well-known, or `ANALYTICS_URL`,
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
  bots themselves run elsewhere, with a Matrix account on the homeserver,
  and announce their commands (MSC4332). The assistant of each user is
  provisioned by twake-harness, through twake-chat-side-service, which
  relays to it: Chat calls the side service with a Matrix OpenID token at
  `app.twake.chat.side_service.base_url` of the `/.well-known/matrix/client`
  of the homeserver, or at the former `app.twake.chat.assistants.base_url`
  while an environment publishes only that one (D405); without either key,
  no assistant feature shows and no analytics is sent. The side service and
  its configuration:
  [its deploy notes](https://github.com/linagora/twake-chat-side-service/blob/cfd3e61f45af1fa42a691c64c8ffe2fcf81d213a/docs/deploy.md#assistants).
  `app.twake.chat.side_service.user_id` is its Matrix account (the appservice
  that posts what Meet finishes, such as a recording, in the thread of a
  call): Chat invites it, in the background, to a room that is not encrypted
  when the user starts a call there. It is no person: hidden from the history
  and from direct rooms.

## Counting the clients

The Synapse module `synapse-module/twake_client_stats.py` posts once a day, to
the side service, how many devices of each Matrix client were seen in the last
7 and 30 days (DECISION.md D945): counts only, a client under 5 devices in
`other`. The side service publishes them to PostHog.

```yaml
modules:
  - module: twake_client_stats.ClientStats
    config:
      side_service_url: "https://chat-side.example.com" # https, or http to a service of the cluster (.svc)
      stats_token: "…" # the token of /analytics/server-stats/<token>/clients
      interval_hours: 24 # optional
```

Synapse runs its daily call once, on the process that runs the background
tasks (the main one by default, or the one of `run_background_tasks_on`), never
on every worker. The check `synapse-module/check-client-stats.sh` runs it on a
throwaway Synapse.

## Migrating old groups of two

Old clients left rooms of two people that are not direct messages
(DECISION.md D679). Dry run first (nothing is written), then apply:

```bash
SYNAPSE_URL=… ADMIN_TOKEN=… SERVER_NAME=… LISTENER=@twake-assistant:… node synapse-module/migrate-direct.mjs [--users REGEX] [--only-a] [--csv]
SYNAPSE_URL=… ADMIN_TOKEN=… SERVER_NAME=… LISTENER=@twake-assistant:… node synapse-module/migrate-direct.mjs --apply --backup-dir DIR [--forget-empty] [--users REGEX] [--only-a]
```

Every `m.direct` is saved in `DIR` before the write; rerun it to fix a client
that overwrote it. `LISTENER` is the suggestions listener (`suggestions_user_id`
of the well-known): its rooms are never touched. The React client also reads a
room as direct from its `is_direct` invitation, so an empty direct message it
made stays visible beside the old room unless `--forget-empty` leaves it (only
rooms with no event but state are left). Where `forgotten_room_retention_period`
is set, Synapse purges a room every local member forgot: harmless for a room
with no message, still check it first.

The calls on a Kubernetes dev environment (ToM for the calls, LiveKit, Meet): `docs/deploy-calls.md`.
