# Multi-account plan

**Status (2026-10-23)**: phases 1 to 6 are implemented (PR of
`feat/multi-account-keys`, then `feat/multi-account-sessions`), with the
e2e `e2e/tests/multi-account.e2e.ts`; DECISION.md D373 says what was
built. Phase 7 (native OAuth 2.0) is left. Differences from the text below:
one PR for phases 2 to 6; a push or notification opened with the tabs closed
names its account with `?account=`, read once at start; a ring answered
from an account not on screen puts it on screen, where its ring answers;
joining a call leaves the call of another account at once, without asking.

Several Matrix accounts open at once in one browser, on one or several
homeservers, each signed in through the login its homeserver offers. Written
2026-10-23 against `origin/main` c1f64911, revised the same day after a
review. It reverses « Not in v1: multi-account » of
`docs/implementation-plan.md:40`: record it as a Dnn (number chosen at
merge).

## What the Matrix spec gives, what it leaves to us

The spec has no notion of multi-account: it is a client concern. What it
fixes, and what we follow:

- **Identity**: an account is its user id (`@local:server`), unique across
  the federation. A session is `(userId, deviceId, accessToken, homeserver
  base URL)`. The account key of the app is the user id (`accountKey`
  already is, `src/app/session.tsx:278`).
- **Server discovery** (« Server Discovery »): from a server name or the
  domain of a user id, `/.well-known/matrix/client` → `m.homeserver.base_url`
  → `GET /_matrix/client/versions`. `AutoDiscovery.findClientConfig` of
  matrix-js-sdk does it with the `PROMPT` / `IGNORE` / `FAIL_PROMPT` /
  `FAIL_ERROR` states of the spec (`IGNORE`: no well-known, try
  `https://<server>`). We use it, behind `adapters/matrix/`.
- **Login flows**: `GET /_matrix/client/v3/login`. `m.login.sso` carries
  `identity_providers` (`/login/sso/redirect/{idpId}?redirectUrl=`), then
  `m.login.token`. The IdP comes from the server; `SSO_IDP_ID`
  (`src/app/config.ts:31`) stays the default of the configured homeserver.
  The login answer carries `user_id` and `device_id`: no `whoami` needed
  after a login.
- **Password**: `m.login.password` with an `m.id.user` identifier, offered
  when `/login` lists it (a plain Synapse does). Element and FluffyChat show
  the form whenever the server offers it; so do we.
- **OAuth 2.0 API** (spec v1.15, MSC3861, served by the Matrix
  Authentication Service, MAS): the homeserver hands all sign-in to an
  OAuth server (`GET /_matrix/client/v1/auth_metadata`, authorization code
  + PKCE, dynamic client registration, device scope
  `urn:matrix:client:device:<id>`, refresh tokens). MAS keeps a
  compatibility layer that still serves `m.login.sso` and
  `m.login.password`: such servers (matrix.org among them) work with the
  legacy login. Native OAuth comes last.
- **Devices**: each account has its own device and end-to-end keys. A
  device id is sent again only for the account it belongs to.
- **Push** (`POST /pushers/set`): with `append: false`, the default, the
  server **deletes the pushers of other users** with the same `app_id` and
  `pushkey`. Two accounts on one homeserver sharing the browser's Web Push
  key (`pushkey = p256dh`) need `append: true`. Sygnal's webpush merges
  `data.default_payload` into the push: the user id rides there.

## Decisions (Clément, 2026-10-23; one Dnn at merge)

1. **Account key = user id.** Every per-account key, store, lock and rpc
   target derives from it; the homeserver base URL lives in the session
   record.
2. **No privileged account** (« Twake Chat is a Matrix client, the Twake
   platform is only a server »). Each account gets the Twake services its
   own homeserver declares in its well-known (ToM, LiveKit, Meet…). The
   **first account signed in** is the default: opened at start, by old
   links and by the frame of Twake Space.
3. **Services of the deployment go to one account only**: the one whose
   user id matches the identity of the Twake SSO of the deployment
   (`twake-oidc`, one session per page). They are the workplace stack
   (twake-bar, Drive, Mail, scribe: `src/app/session.tsx:259-265`),
   `ANALYTICS_URL` (`src/app/wireChatApp.ts:48-49`), the GIF proxy
   (`wireChatApp.ts:82-86`). Another account never sends its token or
   OpenID token to them. The Twake SSO runs only if such an account exists
   or is being signed in.
4. **Switcher, not a merged inbox**: one active account on screen. The
   others keep syncing; their unread counts, notifications, rings, invites
   and assistant checks go on.
5. **One call per device** across accounts (D131 extended): a device-wide
   Web Lock held by the account in a call; a call on another account asks
   to leave the current one first.
6. **Password login** when the server offers it. **Native OAuth** last.
   **Cap**: 5 accounts.
7. **No account in the URL.** The active account is state; a link opens in
   the active account, or in the one the push or notification names.

## Where the app assumes one account today

Keys that hold the homeserver only (two accounts on one homeserver
overwrite each other):

| What | Where | Key today |
|---|---|---|
| Sealed session | `src/adapters/matrix/persistentSession.ts:20-21` | `session:${hs}` |
| Device id | `src/adapters/matrix/matrixLogin.ts:7-9`, read before login at `:56` | `twake-chat.matrix.device-id:${hs}` |
| Store lock, stolen by name (D124) | `src/app/storeLock.ts:20`, `src/app/matrixWorker.ts:94-102`, `session.tsx:107-126` | `twake-chat:${hs}` |

Already per account: Rust crypto prefix (`startMatrixChat.ts:73-75`),
search index (`src/app/matrixSession.ts:97`), room list cache
(`src/adapters/browser/StorageRoomListCache.ts:16`), query keys
(`src/ui/queries.ts`), analytics consent (account data).

Single by construction:

- one client per worker (`matrixWorker.ts:69-70`, `current`, `starting`,
  `lastTab`), one worker `twake-chat` (`src/app/sharedSession.ts:29-31`);
- one well-known read per session, from the configured homeserver
  (`session.tsx:186-192`), passed to `start` (LiveKit URL);
- every « sign in again » state is global: `session-ended`,
  `no-auto-sign-in`, `taken-over` → reload, `STORE_KEY_UNREADABLE`,
  `DEVICE_KEYS_DIVERGED` (D282) set the whole app `signed-out`
  (`session.tsx:61-64,130,171,239,374,398`);
- sign-out wipes every room list cache and every draft
  (`session.tsx:217-223`, `StorageRoomListCache.ts:39`) and unsubscribes
  the browser push (`wireChatApp.ts:154`);
- the SSO leaves the page (`redirectToSso`, `window.location.assign`,
  `session.tsx:296`): every port of the worker closes;
- side effects hang on the active app: `LiveUpdates` (`src/ui/App.tsx:70`),
  `NotificationsWatcher`, `AssistantQuestionHost`, `IncomingCallBanner`
  (`src/ui/RoomsScreen.tsx:568-570`);
- the call guard reads the membership of one client (`fetchIsJoined`,
  `src/application/useCases/calls.ts:239`);
- push: no `append` (`MatrixPushPusher.ts:47-55`), no account in the
  payload, `push-sw.js` opens `/rooms/${roomId}`.

## Phases

Each phase is one PR, merged before the next, each one usable alone. Each
one that touches `src/ui/` ships its e2e.

### Phase 1 — Both lock names, safe across builds (no visible change)

The danger is a rollout: a tab of the old build and the worker of the new
one run at once (D124). The lock is the only thing that must change one
release ahead; the session and the device id can move at read time in
Phase 2, since `session:${hs}` already gives the user id.

- `holdStoreLock(account)` takes `twake-chat:${hs}` shared, then
  `twake-chat:${userId}` exclusive, reports a loss of either once
  (`src/app/storeLock.ts`). The accounts of one homeserver share the first;
  a build of before holds it exclusive and stays out.
- Tests: `src/app/storeLock.spec.ts` (an older build holding the
  homeserver lock, a later one holding the account lock, steal, release).
- DECISION.md: the multi-account entry, D19 updated.

### Phase 2 — Session store with N accounts (no visible change)

- Session record `session:${userId}`, device id
  `twake-chat.matrix.device-id:${userId}`. Read: the new key, else the old
  `session:${hs}` (its record gives the user id) and the old device id,
  copied under the new keys. The old keys stay written and read while a
  build of before may run, and are removed at sign-out with the new ones.
- `twake-chat-session` holds the list of sealed sessions plus `active`.
  `persistentSession` gains `list()`, `setActive()`, `forget(userId)`.
- Sign-in record: the SSO `state` stays an opaque UUID (D217,
  `src/app/ssoState.ts`); under it in sessionStorage: `{ baseUrl,
  expectedUserId?, mode }`. The callback takes the base URL and the device
  id to send from there, never from the URL.
- Sign-out of one account forgets its session, device id, room list cache
  and drafts. The browser push subscription is unsubscribed only with the
  last account; before that, only this account's pusher is removed.
- Still one running account. Unit tests (old record only → same device),
  integration test of the read-time migration.

### Phase 3 — One worker, N clients; per-account lifecycle

- `matrixWorker.ts`: `current` becomes `Map<userId, Running>`; rpc targets
  are prefixed (`${userId}/chatRepository`); `start(credentials)` starts
  that account, `stop(userId)` stops it. One SharedWorker, one WASM.
  Without SharedWorker (`sharedSession.ts:20`), the page runs the same map.
- Each account reads its own well-known (`discoverTwakeServices`) and
  passes its own LiveKit URL.
- Per-account states: `ready`, `session-ended`, `taken-over`,
  `keys-unreadable`, `keys-diverged`. One account's soft logout asks that
  account to sign in again; the others stay. `session.tsx` holds a map of
  them; `reload()` only when every account needs it (new build, D124).
- Old lock name dropped (every build since Phase 1 holds both).
- Services of the deployment (Decision 3) wired only for the matching
  account.
- Integration test: two users of the e2e Synapse in one worker, sending to
  each other; one soft-logged-out, the other keeps syncing.

### Phase 4 — Add an account

- Account menu → « Add an account » → page `/accounts/new`: a server name
  or a user id.
- `adapters/matrix/discoverHomeserver.ts`: `AutoDiscovery` → `/login`
  flows → IdP buttons (name; `mxc://` icon falls back to the name, unauthed
  media may fail) and/or the password form. The discovered domain is shown
  next to the buttons: a well-known may point elsewhere.
- SSO in a popup (`signInWithPopup`, `session.tsx:440`): the page and its
  accounts keep running. Same sign-in record as Phase 1, `mode: 'add'`.
- Password: errors `M_FORBIDDEN`, `M_USER_DEACTIVATED`, `M_LIMIT_EXCEEDED`
  (wait `retry_after_ms`).
- A second account on the same IdP: the IdP session is alive, SSO signs
  the first account in again. Say so (« already added ») and offer the
  password form when the server has it, or « sign out of the IdP first ».
- Refuse an account already added; name no store before the login answers
  with the user id (Flutter ADR 0032); on cancel or error nothing is kept.
- Cap of 5 accounts.
- Push: `append: true`, `user_id` in `default_payload`, from this phase
  on (two accounts on one homeserver otherwise delete each other's pusher).
- New account → `unlockDevice` as today (its ToM, or the recovery key).
- e2e: alice adds a fresh user by password (same Synapse; Dex would sign
  alice in again), switches, sends, switches back.

### Phase 5 — Switcher and background accounts in the UI

- Account menu of `src/ds/AppBar` (`src/ui/AppFrame.tsx:216-232`): every
  account (avatar, user id, unread count), switch, « Add an account »,
  « Sign out » of this one, « Sign out of all ». With the platform bar,
  the list sits at the top of the room list.
- Switching: `ChatAppProvider` (`src/ui/App.tsx:27-40`) keyed by user id,
  then navigate to `twake-chat.open-room:${userId}` or `/` (a room of A
  must not open in B).
- Background accounts: one `LiveUpdates`, notification watcher, assistant
  question host and incoming call banner per account, outside the active
  tree; notifications name the account; a click switches.
- Badge of Chat, favicon and title sum all accounts; `EmbedBadges` stays
  for the account of the frame.
- Per-account keys (suffix `:${userId}`): `open-room`, `draft:*`,
  `declined-calls`, `folded-spaces`, `folded-sections`, `answer:*`,
  `answered:*`, `drive-reopen`, `session-ended`, `no-auto-sign-in`,
  `take-over`. Per sign-in flow: `return-to`, `sso-state`,
  `twake-sso-tried`. Global: `display`, `recent-emojis`, `personalized`,
  `local-language`, `local-theme`, `notifications` (browser permission is
  per origin).
- Analytics events `account_added`, `account_switched`,
  `account_signed_out` (`docs/analytics.md`), sent only by the account of
  Decision 3.

### Phase 6 — Push, links, calls

- `push-sw.js`: `OPEN_ROOM` carries the `user_id` of the payload; the app
  switches, then opens the room.
- Links (`matrix.to`, `/rooms/:roomId`, `?event=`): open in the active
  account if it is in the room, else the first account that is, else the
  active one (join screen).
- Calls: Web Lock `twake-chat.call` held by the worker of the account in a
  call; joining on another account offers to leave it first. An incoming
  ring of a background account names it; answering switches.

### Phase 7 — Native OAuth 2.0 (MAS)

- `auth_metadata` first in `discoverHomeserver`; authorization code +
  PKCE in the popup, dynamic client registration, device scope, refresh
  tokens in the sealed session. Only `adapters/` knows it.
- When a target homeserver drops the legacy login, or the spec deprecates
  it.

### e2e stack

Phases 1–6 on the current stack (fresh users, never the demo ones;
password for the second account). Cross-homeserver tests and Phase 7 need
a second Synapse (and a MAS) in `e2e/docker`: a stack change, listed in
`pull-from-mirror.sh` too.

## Docs to keep in step

AGENTS.md (« Sign-in », « Encryption », « Links and side pane »),
DECISION.md (the Dnn; D19, D72, D124, D131 updated),
`docs/implementation-plan.md:40`, `docs/analytics.md`.
