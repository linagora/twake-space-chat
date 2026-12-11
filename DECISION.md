# Decisions

Product and architecture decisions for Twake Chat, newest last. A decision
changes only by a new entry that says what it replaces.

A decision is a rule that the next changes must follow, and that reading the
code does not give (D891, the `twake-decisions` skill of twake-guidelines).
Write an entry only when the choice passes both tests:

- it is a rule for changes other than the one that carries it: a product or
  design rule, a behaviour that several screens share, a contract with another
  app or service, the architecture, the infrastructure, the way the repository
  works;
- it was chosen among real options: someone settled it, or one way was picked
  over another that would also have worked.

A bug fix, a visual detail, the behaviour of one feature, what a change does
or how: these go in the commit message and in a test, never here. When in
doubt, write no entry and say so in the report.

The entries written before this rule that do not pass it are in
`docs/decisions-archive.md`, under the same numbers: a number cited in the
code is in one of the two files (`src/test/decisions.spec.ts`). A number is
never reused.

Status: **decided** (given by the product owner), **proposed** (my proposal,
to confirm), **open**.

Every heading, `##` and `###`, carries the date of its decision, and of each
update, in its parentheses (D198): `grep -nE '^#{2,3} .*2026-10-14'
DECISION.md` lists what one day decided or changed, for a review day by day.

## D1. Twake Chat is the chat area of Twake Space, nothing around it (decided, 2026-10-05)

Twake Chat is the central area of the Chat tab of Twake Space: message list,
composer, info panel. The app bar, the Space sidebar, the global search, the
tabs and the call buttons of the header belong to Twake Space. Twake Chat is
embedded in an iframe, and shows one room at a time. See `AGENTS.md`.

## D2. A Matrix Space is also a channel (decided, 2026-10-05; in Chat alone a space is no conversation since D170)

In Twake Space, a space is associated with several apps (Feed, Chat, Files,
Tasks, Agenda, Mail, Contact). The Chat tab of a space is the channel of that
space.

- **B2B Admin Panel** is a Matrix Space **and** a channel.
- **Child project 1** and **Child project 2** are channels inside the Matrix
  Space B2B Admin Panel.

So a space can carry messages. The domain does not treat "space" and "channel"
as exclusive: `Room.isSpace` says whether the room contains others, `Room.kind`
says who can post in it.

### D2b. A child project is a sub-space (decided, 2026-10-05)

The mockups offer "Add subspace" under a space, and each child project has its
own apps, so I model it as a sub-space (`m.space.child` of the parent) that is
also a channel. A plain room without apps inside a space is a channel too,
without being a space.

The room list shows it as a tree (2026-10-06, `domain/spaceTree.ts`): each
channel and sub-space under its space, indented, a chevron that folds a space
(remembered on the device), and « Add subspace » under each top space. A room
in two spaces goes under the first one listed; a room whose space the user is
not in stays among the channels.

## D3. Threads are shown like Discord (decided, 2026-10-05)

Threads live in chats and channels. They appear:

- **Under the root message**, as a card in the timeline: the title of the
  thread, the number of messages, then the last reply with its author and its
  age.
- **In the list of the channel** (Discord nests them under the channel): that
  list belongs to Twake Space, so Twake Chat exposes the threads of a channel
  with their unread state and Twake Space draws them.
- **Not in the room list of Chat** (2026-10-07, asked by the user, replaces
  the rows under their room of 2026-10-06): the card, the activity view and
  the thread window are enough.

Any message of the main timeline without a thread offers « Start a thread »
where the user may post: the panel opens on the message alone and the first
reply makes the thread.

A Matrix thread has no name. The title is the beginning of the root message,
as the Discord screenshot does (proposed).

When the user opens a thread, it opens in a window over the room, bottom
right, apart from the side pane (Clément, 2026-10-07; it took the right
panel before): « – » folds it down to its header, « × » closes it; on a
phone it takes the screen. Follow and mute sit in its « … » menu. The
window stays open while the user moves to another room, a DM or another
tab of Chat, to answer in the thread on the way (Clément, 2026-10-07): only
« × » closes it. One window at a time: another thread replaces it.
`?thread=` only opens it; the window lives in memory, not in the URL.

## D4. Stack (decided, 2026-10-05)

`matrix-js-sdk` with Rust crypto, Simplified Sliding Sync, Synapse as target.
Sign-in through the SSO of Synapse, which delegates to the Twake identity
provider (option "SSO Synapse", over MAS and JWT login). Calls: MatrixRTC with
LiveKit, own UI, no Element Call. React 19 and `@linagora/twake-mui`, once its
React 19 release is out. See `AGENTS.md`.

## D5. Analytics (decided, 2026-10-05)

PostHog on every Twake app, every user action tracked, self-hosted in the EU,
consent first. See the `twake-react-app` skill, section 12.

## D8. End-to-end encryption and calls (proposed, 2026-10-05)

- **E2EE**: invisible by default. The device is verified at sign-in through
  one path (recovery key or another device), never a fake success, and a
  message that cannot be decrypted says why and offers to ask for the key
  again. Aim: none of the first three complaints about Element.
- **Calls**: started from the header buttons of Twake Space. Twake Chat shows
  the call in its own area; a pre-call screen asks only whether the call is
  encrypted (D-c), the microphone is asked for once the call shows, the
  camera on demand (Clément, 2026-10-06). During a call the video comes
  first: the conversation goes to a column on its right and the room list
  folds by itself, back on demand and after the call.
  After the messaging is solid.

## D9. Every feature has an e2e test written with `e2e` (decided, 2026-10-05)

Every feature is tested end to end with the open source `e2e` framework
(https://tester.army/e2e): TypeScript tests that mix agent steps
(`agent.act`, `agent.assert`) and deterministic locators and assertions, and
replay the cached actions without calling the model.

- **Enforced by a hook**: `.claude/settings.json` runs
  `scripts/check-e2e-coverage.sh` before every `git commit` made by Claude
  Code. A commit that changes `src/ui/` without adding or changing an
  `e2e/**/*.e2e.ts` is blocked; specs (`*.spec.*`) under `src/ui/` do not count (2026-11-06); a change with nothing visible to test (refactor, dead code) passes with `No-e2e: <reason>` in its commit message (Clément, 2026-11-06).
- **Not enforced yet**: the screens do not exist (waiting for twake-mui React
  19), so nothing is installed. `npx e2e init` comes with the first screen,
  inside the separate `e2e/` package.
- **Model: OpenRouter** (decided, 2026-10-05), through the `ai` gateway of
  `e2e`. The key comes from the environment (`OPENROUTER_API_KEY`), never from
  a file of the repo. Until a key is provided the suite cannot run in the
  hook nor in CI. Replays of cached actions avoid most calls.
- **All end-to-end testing goes through `e2e`**: no separate Playwright suite.
  The `twake-react-app` skill says so (branch `feat/react-app-e2e` of
  twake-guidelines, not published yet). The axe accessibility check stays
  required on every screen; how it runs inside `e2e` is to settle with the
  first screen.

## D10. Synapse and the identity provider are local (decided, 2026-10-05)

No Twake Synapse is available for tests: `e2e/docker/` boots Synapse and Dex
(the identity provider), so the SSO sign-in of D4 is tested for real
(`twake-react-app` section 11).

### Found against the real Synapse (1.162, 2026-10-05)

- The identity provider id of the SSO is `oidc-twake`: Synapse prefixes the
  `idp_id` of its configuration with `oidc-`.
- Simplified Sliding Sync (MSC4186) is there, but Synapse sends no
  notification count with it: `notification_count` and `highlight_count` are
  always 0 (its source says notifications can only be right on the client,
  because of encrypted rooms). Twake Chat therefore computes every unread count
  itself, from the read receipts and the messages it holds.

### Found with encryption against the real Synapse (2026-10-05)

- **A client sent in clear text in an encrypted room.** A room appears in
  sliding sync before its state, and `m.room.encryption` was not even asked
  for. Now the state is requested (`m.room.encryption`, members `$ME` and
  `$LAZY`, history visibility, join rules, tombstone), and `saveMessage`
  refuses (`room_not_ready`) until the state of the room has arrived.
- **`isVerified()` is true for any device that looks at itself**
  (`localVerified`). A device is verified only when signed by the identity of
  the user (`crossSigningVerified`): that is what `DeviceSecurity` reports, so
  the screen never shows a success the encryption did not confirm (D8).
- **The recovery key flow works**: a second device of the same user, started
  after the first one left, cannot read the message (`missing_keys`), refuses a
  key that is not the account's (`invalid_key`), and reads the history once the
  right key is entered.

## D11. ToM server (proposed, 2026-10-05; from reading `linagora/twake-on-matrix`)

How the Flutter client talks to ToM, and what Twake Chat takes from it.

**Discovery.** The homeserver announces the ToM server in its
`/.well-known/matrix/client`: `t.server` (`base_url`, `server_name`), and the
identity server as `m.identity_server`. The same document carries
`app.twake.chat`, `m.federated_identity_services` and the RTC focus. The client
keeps the result per account. **Done**: `discoverTomConfiguration`, tested on
the real Synapse of the test stack.

**Authentication.** Every call to ToM carries the Matrix access token of the
user as `Authorization: Bearer`. The identity server (`/_matrix/identity/v2`
and `/_twake/identity/v1`) uses the standard flow: an OpenID token
(`requestOpenIdToken`) exchanged on `/account/register`.

**Endpoints** (ToM, under `/_twake/v1` unless noted):

| Use            | Endpoint                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| Contacts       | `/_twake/identity/v1/lookup/match`, `/lookup`, `/hash_details` (merged list: user registry + synced address book) |
| Address book   | `/_twake/addressbook` (GET, POST)                                                                                 |
| Invitations    | `/invite`, `/invite/generate`, `/invite/{id}/status`                                                              |
| User info      | `/user_info/{userId}` and its visibility                                                                          |
| Recovery words | `/_twake/recoveryWords` (GET, POST, DELETE)                                                                       |

**Matrix must work without ToM.** The Flutter client sets ToM up only when
`t.server` is present and never lets a ToM failure block Matrix. Same here:
discovery failure means « no ToM ».

**Not taken: recovery words stored on ToM.** The Flutter client sends the
recovery key to the ToM server so that the user does not have to keep it. A
server that holds the recovery key can read the encrypted history, which
removes what end-to-end encryption promises. D8 forbids it: the recovery key
stays with the user. If the product wants a server-side recovery, it must be
a decision of its own, with the key encrypted by something only the user has.

**Next, when a ToM server runs in the test stack** (an image of
`linagora/tom-server`, to confirm): contacts lookup, user info, invitations,
each behind a port like the Matrix ones, with a test against the real server.
Until then no ToM call is written: the endpoints above come from the Flutter
code, not from a server I could run.

### Found with mute and search against the real Synapse (2026-10-05)

- Sliding sync does not bring the notification rules, so `client.pushRules`
  is empty and a mute cannot be read nor written. They are fetched the first
  time a room needs its mute state. **Fetching them inside `startMatrixChat`,
  before it returned, made the recovery-key verification fail**
  (`importCrossSigningKeys failed to import the keys`), reproducibly: keep
  them lazy.
- The mute rule the SDK writes has the action `dont_notify`, not an empty
  list: both mean muted.
- A search reads the history back page by page (at most 20 pages) and matches
  what the client holds, because only the client can read an encrypted room.
  It says when it stopped before the end of the history.

### Found with a real ToM server (built from `linagora/ToM-Server`, pinned, 2026-10-05)

No image is published and the `twake-on-matrix` repository holds no ToM
configuration (its CI runs a plain Synapse). The test stack builds ToM from the
sources, with Postgres (for Synapse and for ToM) and a mail catcher. What it
showed:

- ToM **starts and answers** `/_matrix/identity/v2`. Everything else needs more
  than the stack has:
  - **An LDAP user directory**: `/_twake/v1/user_info/...` answers
    `500 Only LDAP userdb is supported`.
  - **TLS federation**: ToM checks an OpenID token by calling
    `https://<matrix_server_name>:8448/_matrix/federation/...`, so the
    identity `register` answers `401 Token rejected` until Synapse serves
    federation over HTTPS on that name.
  - `/_twake/addressbook` and `/_twake/recoveryWords` never answer in this
    setup.
- So no ToM call (contacts, user info, invitations) is written: it would be
  tested against nothing. To go on, the stack needs an LDAP server, a name for
  Synapse that ToM can resolve, and a certificate for it (ToM runs with
  `NODE_TLS_REJECT_UNAUTHORIZED=0` in its own dev setup), or a real ToM
  deployment to test against. **Which one Twake runs in production (LDAP, OIDC
  `issuer`, `features.*`) decides this: I need that configuration.**
- ToM also serves the **environment config of the client** (`twake_chat`:
  application name, privacy URL, registration URL, invitations switch, app grid):
  Twake Chat should read it from ToM instead of hard-coding it.

### Found with encryption, again (2026-10-05)

- **Verifying a device right after it started could fail**
  (`importCrossSigningKeys failed to import the keys`): the import checks the
  secrets against the public cross-signing keys, which a just-started device
  had not downloaded. `saveDeviceVerification` now forces that download first.

## D14. The recovery key is kept by ToM, as Twake Chat does (decided, 2026-10-05)

Replaces the refusal of D11 and the « recovery key stays with the user » of D8.
The product owner chose the behaviour of the Flutter client: the recovery key
is stored on the ToM server (`/_twake/recoveryWords`, body `{ words }`), so a
new device unlocks itself and the user is asked nothing. Known cost, accepted:
whoever controls ToM can read the encrypted history of the account.

- `unlockDevice` runs once after sign-in: verified device, nothing; key in the
  vault, the device is verified with it; account without encryption, it is set
  up and its key given to the vault; otherwise the user enters the key (the
  dialog stays as the fallback, and for homeservers without ToM).
- If the vault refuses a new key, the key is shown to the user: it must never
  be lost silently.
- The same endpoint and shape as the Flutter client, so both share one key.
- Two devices of a new account may start at once (two tabs). ToM keeps one key
  per account and refuses a second (409), so it is the point of
  serialisation: the key is reserved there _before_ the secret storage is
  created, and the device ToM refuses takes the key of the other instead of
  building (it would replace the default key of the account, and the first
  key would open nothing any more). A setup that fails after the reservation
  deletes its key from ToM. A tab closed before the backup key reached the
  secret storage (seen in the e2e suite, whose first test lasts seconds)
  leaves an account without backup: the next device waits 20 s for it, then
  makes the backup itself, since the key of ToM opens the storage. A live
  device slower than 20 s would see its backup replaced; the next device
  waits and repairs again, so the account heals, at the cost of one more
  wait. Seen once on the test stack, not reproduced in four later fresh
  runs, cause unknown: ToM answered 404 to a device 600 ms after it had
  accepted the key of another device of the same account (201); the
  devices then each reserved, found the account set up and deleted their
  own key, so nobody had one. A key at ToM that opens nothing, on an account without any encryption (a
  tab closed between the reservation and the secret storage), is replaced:
  the next device builds and keeps its own key, since `saveRecoverySetup`
  refuses to touch an account that is set up.
- A first upload of cross-signing keys needs no re-authentication (MSC3967),
  so the SSO re-authentication is only needed to replace an identity.
- The whole key backup is restored in the background; the keys of a message
  are fetched when it is shown.

## D15. No iframe: Twake Space links to Chat (decided, 2026-10-05)

Replaces the iframe of D1 and the `/intents` and `postMessage` of D7. Twake
Space sends the user to Twake Chat with a normal navigation to a URL that names
the room (`/rooms/:roomId`); Chat is a full page that signs the user in with
its own SSO redirect. The scope of the screen (D1) is otherwise unchanged. What
Twake Space needs from Chat (unread counts, threads of a channel) is to define
with its team: without a frame it cannot come from `postMessage`.

## D17. What a new room is: as Element (decided by Clément, 2026-10-06)

- **Direct messages** are encrypted (`trusted_private_chat`, `m.room.encryption`
  at creation) and written to `m.direct`, as every client does. Since D203,
  in the clear unless asked.
- **Channels are in the clear** (changed by Clément, 2026-10-06): what Meet
  does in a call, and a history readable by late joiners. A channel created
  in a space has the join rule `restricted`
  to the members of that space: they find it in the space and join it without
  an invitation. A channel outside a space is private (invitation only).
- **Spaces are not encrypted**, as in Element: a space holds channels, its own
  timeline (D2a; no longer shown in Chat alone, D170) carries no private
  conversation.
- **Broadcast**: `events_default` is raised to moderator (50); only moderators
  and admins post (D2a; the space room itself is no conversation in Chat
  alone, D170).
- Invitations are listed apart from the room list; left rooms disappear from it.
- A room created by the app lets any member write the state of a call
  membership and of its bot commands (MSC4332): a bot invited later needs
  no moderator to announce what it does.

First proposed with channels in clear text; Clément first chose the
behaviour of Element (channels encrypted), then the clear again (2026-10-06):
with every channel encrypted, Meet showed nowhere (D-c). A call is now
encrypted or not by the choice of whoever starts it (D-c), whatever the room.

## D19. The tabs share one session; the room list is kept for reloads (decided, 2026-10-05; shared worker 2026-10-07)

- Sliding sync keeps nothing on the device (matrix-js-sdk restores a saved
  sync only for `/sync`), so a reload showed an empty list until the server
  answered. The app keeps the last room list (names and counts, never
  messages) in `localStorage`, per account, shows it until the first sync
  answers, and forgets it at sign-out.
- Two tabs of one browser share the device and its IndexedDB keys store; two
  Rust crypto instances on one store corrupt it. A Web Lock per homeserver
  (and per account, D373) gives the session to one tab. Another tab says so
  and offers « Use it here », which steals the lock; the tab that lost it
  reloads and says the same, as Element does with its « open in another window » screen.

### Every tab shares one client (decided by Clément, 2026-10-07)

One tab only was a reproach: a second tab asked to « Use it here ». The
Matrix client, its keys store and its search index now run in a shared
worker (`src/app/matrixWorker.ts`); every tab is a view on it, through
`src/app/rpc.ts`. The first tab signs in and starts it; the next ones find it
running and open signed in, without the SSO (`SharedSessionControl.current`).

- The worker holds the Web Lock of the keys store, not the tab. A tab of
  another build has another worker: it takes the store over by itself and
  the old tabs reload (D124).
- The ports cross as they are: every method answers a promise, the
  `subscribe…` ones their unsubscribe at once. An error keeps its name,
  message and cloneable fields, not its class: the `instanceof` stay in the
  adapters, in the worker.
- Each tab holds a Web Lock of its own as long as it lives: the worker learns
  so that it closed, drops its subscriptions and leaves the calls it joined.
  The media of a call stay in the tab (no WebRTC in a worker): one tab per
  call, joining from a second one replaces the first on LiveKit.
- The search index keeps a worker of its own, started by the shared worker:
  on the thread of the sync and the keys, a search took ten times its
  budget (`openDeviceSearchIndex`).
- Only the reader's own scrolling (wheel, touch, keys, scroll bar) asks for
  older messages: the reader put back after a page moved the timeline
  again once the news of the page crossed the port, and chained pages.
- The presence sync runs while one tab is visible (`pausedWhileHidden`).
  Each open tab notifies; the tag of a notice makes the system show it once.
- Where the browser has no shared worker (Chrome on Android), the page runs
  its own client, one tab at a time as before.
- The frame of Twake Space joins the shared worker too (2026-10-08, Clément,
  found by Quentin's agent): when Space and Chat are same-site (both under
  `lin-saas.com` on dev), the frame shares the storage and the locks of the
  tabs, and a client of its own was locked out by any open tab of Chat
  (« Open in another tab » after 5 s). Cross-site, the browser gives the
  frame a worker of its own. The worker waits up to 5 s for the keys store
  in the frame only (`waitMs`): Space replaces the frame when the user opens
  another space.
- A soft logout sends every tab back through the SSO at once.

## D21. The search index lives on the device, sealed, in a worker (decided, 2026-10-05; sealed 2026-10-06)

Encrypted rooms can only be searched on the client. Every message this
device reads goes into an IndexedDB database (one per account and device),
so a search finds what was read in earlier sessions. Element encrypts its
index (Seshat) on desktop only; the web has no index at all.

- **Sealed at rest.** Each entry (text, author, date, file flag) is encrypted
  with AES-GCM under a 256-bit key derived (HKDF) from the key of the crypto
  store of the device (D218) and never kept beside the index: a copy of the
  database files holds the text of no message (since D218; before, the key
  was a non-extractable `CryptoKey` in the same database, which a copy of the
  files carried along). The database is version 3: the older index is
  dropped and fills again as messages are read. The room and message ids stay in clear: the index looks up and
  deletes by them, and they name nothing. The key is not derived from the
  secret storage of Matrix: the index must work before the device is
  verified, and it indexes nothing that the device could not read anyway.
- **Sign-out deletes the database**, key included: the index of an account
  does not survive its session on the device (and v1 reads nothing of a
  plain-text index from before: it is dropped and fills again).
- **Off the main thread.** Indexing and search run in a Web Worker
  (`searchIndex.worker.ts`); the application sees the same `SearchIndex`
  port through `WorkerSearchIndex`, one request, one answer, by id.

### Found with verification and trust against the real Synapse (2026-10-05)

- After a verification, the signature of this device comes back from the
  server later; the app reads the keys of the user back and refreshes on
  `userTrustStatusChanged`, or it kept saying « not verified » under load.
- A client signed in by password without encryption (a script) has no device
  keys: a verification request to it fails, so the screen does not offer it.
- The shared-secret registration of the test stack creates a device of its
  own: a test user has one more device than it signed in.

## D22. Notifications: levels in push rules, web push with the tab closed (decided, 2026-10-05; web push built 2026-10-06; updated by D62 and D70; the worker reads the session since D579)

A room tells **every message**, **mentions only** (« muted ») or **nothing**:
no rule, a silent room rule, a silent override rule on the room id. Mentions
come from the override rules of the server, evaluated before room rules, so a
muted room still tells them; « nothing » silences them too. The account
defaults are the underride rules `.m.rule.room_one_to_one` (and its encrypted
twin) for direct rooms and `.m.rule.message` / `.m.rule.encrypted` for groups.
The client writes rules through the push rules API and reads them back from
the `m.push_rules` account data of the sync: it never loads them itself
(loading them at start broke device verification).

Browser notifications are decided on the client (`shouldNotify`), for
messages that arrive live and once decrypted, so they work in encrypted rooms;
the permission is asked only when the user switches them on. One tab holds
the session (D19) and a notification is tagged with the message id, so a
message is shown once.

**Web push (closed tab) is built.** The gateway is the Sygnal of Twake
(`https://push.twake.app/_matrix/push/v1/notify`, app id `app.twake.web.chat`,
the one the Flutter web client uses), read from `config.json`
(`web_push_enabled`, `vapid_public_key`, optional `push_gateway_url` and
`push_app_id`) and overridden at run time by `PUSH_GATEWAY_URL`. It follows
the browser-notification switch of the device: `syncWebPush` subscribes
(`public/push-sw.js`, scope `/`) and sets a `full` pusher (D62) when the
switch is on and the permission granted, removes both otherwise; it runs at
start and after each save, never throws, and sign-out unsubscribes the
browser (Synapse drops the pusher with the device). Pushers of other browsers
are left alone. **Limit:** the push worker has
no token and no keys: a closed-tab notification names the sender and the
room (« Alice in Project X », D62) but never shows the message text (generic
body, none for an encrypted event), and a click opens the room. It is shown unless
a visible tab of the app tells it itself (D70). A rotated
endpoint is renewed at the next start of the app. The e2e stack points
`PUSH_GATEWAY_URL` at an unreachable address and fakes the subscription: the
push services of the browsers are outside it, so the delivery itself is only
checked by hand.

## D25. Calls: MatrixRTC with the token service of the well-known (decided, 2026-10-05)

- The well-known names a token service (`livekit_service_url`, MSC4195):
  the app sends it an OpenID token and gets the LiveKit URL and a token
  (`/sfu/get`). Twake's well-known says `livekit_base_url` (`meet.*`); it is
  read the same way, but nothing here proves that `meet.linagora.com` is such
  a service: to check with the infra and the Flutter client, whose call code
  is not in its repository today.
- The membership is the `org.matrix.msc3401.call.member` state event (the
  default of matrix-js-sdk). The default power levels keep state events to
  moderators: rooms created by the app set that event to 0, and a room that
  does not gets a clear « you may not join a call here ».
- The media is connected first, the user announced after: a failure never
  shows someone in a call they are not in.
- In an encrypted room the media is encrypted end to end: each device shares
  a media key through MatrixRTC (to-device, encrypted), and LiveKit's E2EE
  worker encrypts each frame with it; the server sees only ciphertext. In a
  room that is not encrypted (a channel, D17) the media is encrypted to the
  LiveKit server only (DTLS), as its messages are.

## D27. Bots: Matrix accounts, commands announced in the room (decided, 2026-10-06; updated by D98, and by D386, 2026-10-23)

> The assistants are accounts of the application service twake-harness,
> which runs them, and Chat reaches them through twake-chat-side-service
> (D386); the bullets below that say otherwise are marked.

Asked by Clément: bots managed « like Telegram », via `/` in the composer,
with Hermes as the agent behind them (`docs/research/bots-matrix.md`).

- **A bot is a Matrix account** on the same homeserver; since D386, an
  account of the application service twake-harness, which runs it.
  Withdrawn by D386: « nothing else: no application service, no second
  server », and the agent this bullet named behind the bots.
- **Chat recognises a bot** by the commands it announces in the room
  (MSC4332, `org.matrix.msc4332.commands` state event, state key the bot's
  id; `m.bot.commands` once stable) or by its id (`@bot_*`, `@hermes_*`).
  Nothing in the spec says « this is a bot ». A bot gets a « Bot » badge on its
  messages and its profile.
- **The composer offers the commands after « / »**, as it offers people after
  « @ »; a known command is sent as `!command …` (what Hermes reads) with the
  `org.matrix.msc4332.command` content naming the command and its arguments,
  so a bot that reads the proposal needs no parsing. An unknown `/text` is
  sent as written.
- **A room created by the app lets any member write `m.bot.commands`**: a
  bot invited later announces what it does without a moderator (D17).
- Sliding sync asks for the commands state events (`REQUIRED_STATE`).

Proven on the test stack (2026-10-06): a Hermes profile on
`@hermes_demo:localhost` (official image, `.env` with the token of the
account and `MATRIX_ALLOW_ALL_USERS`, model through OpenRouter) joins when
invited within a second, its commands are announced by
`e2e/scripts/hermes-commands.mjs` (Hermes has no MSC4332), the composer
offers them, and `!help` gets an answer. `MATRIX_E2EE_MODE=off` for now.

Decided with Clément (2026-10-06):

- **One bot per user, nobody « creates » one.** A shared Hermes agent runs on
  the Twake infrastructure, Linagora pays its model, its keys are generated
  there (withdrawn by D386: twake-harness runs the assistants). Each user
  has their own bot (`@bot_<localpart>`), which only its
  owner can invoke; there is nothing to list, since everyone has exactly one.
- **No BotFather: ToM provisions.** `POST /_twake/v1/bots/me`, with the
  Matrix token of the user, creates the account of the bot if needed, gives
  it a profile on the shared Hermes, and answers `{ userId, deviceId,
masterKey }`; idempotent. The « My assistant » action of Chat calls it and
  opens the encrypted direct room with the bot (since D98, Chat reads the bot
  with `GET` and calls the `POST` when the user activates their assistant).
  Without the endpoint the
  action is not shown (TODO.md, ToM team). Hermes (v0.21.5 on the stack) reads its
  profiles every 30 s and serves a new one without a restart; until the
  keys of the bot are published ToM answers 503 (without Retry-After), and
  Chat tries again after the Retry-After of the answer, or 2.5 s, 8 times at
  most; a 502 once more, any other answer never. « My assistant » shows up
  once ToM answers. Chat asks once per page: the bot ToM gave is kept, and
  the sync never asks again (2026-10-07: refetched at each sync, the page
  asked ToM about once a second). Withdrawn by D386: Chat asks twake-harness
  through twake-chat-side-service, and no profile is written anywhere.
- **Direct rooms with a bot are encrypted.** No human can compare emojis
  with a bot: ToM attests its identity (the master key above), and Chat
  marks the bot verified, « verified by Twake ». ToM already keeps the
  recovery key (D14): same trust, nothing new. Hermes runs with E2EE on and
  a persistent store per profile. Since D386, twake-harness gives the master
  key and runs the assistants with their encryption state.
- **Only the owner of the room and of the bot invites it** to a channel;
  the commands of a bot are offered to its owner only; the bot ignores the
  commands of others.

- Home channel (2026-10-06): when the user opens their assistant, the
  client gives ToM the direct room (`POST /_twake/v1/bots/me/home`), which
  ToM writes as `MATRIX_HOME_CHANNEL` in the profile, as Hermes' `/sethome`
  does: where the bot delivers what it does on its own. Until then the
  profile holds the owner's id, so Hermes never asks to type `/sethome`.
  Once per room and per page (2026-10-07): after the 204 of ToM the room is
  not sent again; its 503 (the bot has not joined yet) is tried again as for
  `bots/me`. The room opens without waiting for it. Withdrawn by D386: the
  room goes to twake-harness through the side service
  (`/assistants/me/home`), and no profile holds it.

## D29. Chat draws its own frame (decided, 2026-10-06)

Decided by Clément: the screen of the Flutter Twake Chat (app bar with logo,
help, apps and avatar; a rail with Contacts, Discussions, Settings; a video
call button in the room header). Replaces the « nothing around it » of D1
and the « calls started from the header buttons of Twake Space » of D8.

- Chat **always** draws the app bar and the rail, whatever
  `TWAKE_SPACE_URL` says: no condition on it. A mode inside Twake Space,
  without them, will be a request of its own; not built.
- The app bar (`src/ds/AppBar`) and the rail (`src/ds/NavRail`) are wired
  in `src/ui/AppFrame.tsx`: Discussions goes to the room list, Settings
  opens the settings menu (notifications, theme, measurement, devices, sign
  out), the avatar opens the account menu (« My profile » in the side pane
  of a room, sign out).
- A button without an action is shown disabled, never hidden: Contacts,
  help, the Twake apps, and « My profile » outside a room (the profile panel
  belongs to a room).
- The call button of the header (`CallButton`, `src/ui/Calls.tsx`) records
  the departure from D8.
- The restyle of the room list, the header, the bubbles and the composer
  (colours of the theme, D23, then D245) applies as well.

## D30. Calls: Chat's UI on Meet's backend, ToM as the MatrixRTC token service (decided by Clément, 2026-10-06; completes D25; updated by D387, 2026-10-22)

> The token service moves from ToM to twake-chat-side-service (D387).

Framing and plan: `docs/research/meet-dans-chat.md`. Option C: Chat keeps
MatrixRTC and its own call UI; ToM serves `POST /sfu/get` (MSC4195) and,
behind it, asks Meet (fork `linto-ai/meet@linto`) for the room and the
LiveKit token. `lk-jwt` goes away. The decisions:

- **D-a** Every member of the room may record and start a transcription
  (room configuration `screen_recording_permission` and
  `transcript_permission` at `authenticated`; ToM already hands tokens to
  members only).
- **D-b** The Meet rooms belong to a service account (dedicated e-mail);
  no human enters through Meet's UI. Deliveries (Drive, recap e-mail) go to
  the person who started the recording.
- **D-c** Whoever starts a call chooses: encrypted end to end, or in the
  clear with all of Meet (recording, captions, transcription). Two buttons,
  no switch (Clément, 2026-10-06): « Join the call » (in the clear) and
  « Encrypt the call », under a red notice of what encryption takes away,
  whatever the room. The choice goes in the call membership (`app.twake.encrypted`) and
  those who join follow it; a call another client started follows the room.
  An encrypted call keeps the raised hand (Meet does not touch the media
  for it) and nothing else of Meet: the server never gets the media. A
  transcription of an encrypted call would need a bot that joins the call as
  a Matrix participant and receives the keys: not built. « E2EE everywhere »
  is withdrawn (Clément, 2026-10-06).
- **D-d** ToM has a degraded mode: when Meet is down or disabled it signs
  the LiveKit token itself (same key as Meet), for the Meet room already
  mapped to the Matrix room when there is one. Withdrawn by D179: without
  Meet, no call.
- **D-e** Users of another homeserver are refused (403) in v1.
- **D-f** LinTO live transcription uses the service account (one at a time
  per instance): the control shows « busy », the deferred transcription is
  always there.
- **D-g** The changes of the Meet fork (F1 to F7 of the plan) are part of
  this plan; who carries them is not assigned. Rebase of the fork at lot 0,
  pull request upstream for F1 to F3.
- **D-h** Well-known (served by ToM): `org.matrix.msc4143.rtc_foci` points
  to ToM; `app.twake.chat.meet: { base_url, features }` lists Meet's origin
  and the functions switched on.
- **D-i** The call buttons of Twake Space for a chat room open Chat on the
  room; Chat starts the call. `video_call/rooms` stays for meetings without
  a room.
- **D-j** UI of the first lot: record, subtitles, live transcription,
  raised hand. Mute and remove come with the moderation lot.
- **D-k** A member with power level ≥ 50 is `administrator` in Meet
  (`room_admin` of LiveKit).
- **D-l** `everyone_can_mute` is false: moderators only, through the token
  role (F7).
- **D-m** (added by Clément, 2026-10-06) Whoever starts a call rings everyone
  of the room, a group as a direct conversation: the official way, MSC4075
  (`org.matrix.msc4075.rtc.notification`, `m.mentions.room`, sent when the
  call starts, in the clear since D108). Chat shows « X is calling you » to
  every member while the ring lasts (90 s). Synapse pushes a ring from a
  member without the power to mention the room only through a rule the app
  writes (D106).

## D34. Little motion, where it helps (decided, 2026-10-06)

From an audit with the method of Emil Kowalski (« you don't need
animations »): a chat is used all day, so what is seen all day stays instant.

- Arrive instead of popping in (`src/ds/motion.ts`, `Arriving`): the side
  pane (200 ms), the incoming call (a centred dialog that fades in, its ring pulsing), the consent bar (300 ms), the
  « drop to send » frame (150 ms), the reply / edit banner of the composer
  (125 ms), the tick after « copy the link » (150 ms), the thread window
  (200 ms, from its bottom edge).
- After a jump to a message (a link, a pin, a search), its highlight starts
  twice as strong and settles in 300 ms: the eye finds it.
- The bars of a poll grow to their new share after a vote (250 ms,
  `scaleX`); a poll drawn with the room does not move.
- Rare moments get a beat (300 ms): the check of a verified device, the
  mascot of an empty conversation (second pass, 2026-10-07).
- What a space holds in the room list, and the advanced search of a room,
  fold and unfold under their button: their height, 200 ms (the one motion
  that is not `transform` or `opacity`: a list that opens has to push what
  follows).
- `transform` and `opacity` only, under 300 ms; nothing waits for an exit.
- Never animated: the messages, the rows and the badges of the room list,
  the « @ » and « / » suggestions, the toolbar of a message, the sections
  of the settings.
- « Reduce motion » cuts all of it (`src/app/theme.ts`, RGAA 13.8).

### Found with the « top 20 » against the real Synapse (2026-10-06)

- `m.tag` reaches the client through the account data of sliding sync, as
  `m.marked_unread` does: favourites and low priority need no extension.
  Removing a tag the room does not have answers 200.
- Two pins in a row lost the first: the second started from the state the
  sync had not brought back yet. The repository keeps the list it wrote
  until the sync returns the same one (as it does for tags and for « mark
  as unread »).
- A pinned message older than the first sync of a device is fetched by id
  (`/rooms/{id}/event/{id}`), then decrypted, once.
- A read receipt that points at an edit (`m.replace`) is not in the
  timeline the SDK orders: « Seen by » counts the receipts on messages, as
  clients set them.
- Ignoring someone stops the server sending their events; those already
  held are hidden by the client and come back when they are no longer
  ignored.

## D36. Files of Twake Drive in the composer (decided, 2026-10-06)

« Add from Twake Drive », in the menu of the « + » beside the files of the
computer and the poll (Clément, 2026-10-07), opens the file picker of Twake
Drive in a dialog, as Twake Calendar does: a Cozy intent (`PICK io.cozy.files`) shown
by `cozy-interapp` (contract: twake-drive `docs/file-picker-intent.md`).
Drive takes the ID token of the Twake SSO in exchange for its own token
(`POST {drive}/auth/token_exchange`, through `@linagora/twake-sdk`, which
refreshes it on a 401), so Chat signs in to the
Twake SSO too, apart from the Matrix one (D4): on the first click in a page,
through `/oidc/callback`, then the picker opens again in the same room; the
tokens stay in the memory of the page (a reload asks again, silently while
the SSO session lasts). The workplace of the user is the
`workplaceFqdn` claim (dev: `khaled.dev.twake.lin-saas.com`, B2C and B2B):
its stack serves the token exchange and the intents, and the intent names
the Drive app that shows the picker (`khaled-drive.dev.twake.lin-saas.com`).
The client of Chat is public, with PKCE (`twake-chat-react`). The stack lets
any origin create intents but only listed ones exchange tokens: checked on
2026-10-06, `calendar.dev` is listed, Chat is not (« the origin of this
application is not allowed »). The picker offers « Attach » only (temporary
download links, 5 minutes): Chat downloads the files and sends them as
attachments, encrypted in an encrypted room, so the readers need no Drive
(Clément, 2026-10-06; a public sharing link was the other choice). Without
`TWAKE_DRIVE_URL`, `SSO_URL` and `SSO_CLIENT_ID` there is no button. To work
on a deployment, Drive must allow the origin of Chat (CORS) on the token
exchange, the intents and its download links.

## D38. The theme of the common settings wins (decided, 2026-10-06)

Asked by Clément: a dark mode chosen once applies to every Twake app, not
only to Chat. The theme lives in the common settings
(`twake-workplace-common-settings`, PR 24: `theme`, `light`, `dark` or
`auto`), which ToM-Bridge copies to the `usersettings` table of ToM.

- ToM returns `theme` in `user_info` to the user themself only: a
  preference, not a profile field. Branch `feat/twake-chat-calls` of
  ToM-Server.
- Chat asks for it once signed in, when the well-known has
  `app.twake.chat.common_settings` switched on (`TomUserSettings`). `auto`
  is the theme of the system.
- It wins over the choice made on the device: the choices of Appearance
  are then disabled, with a link to the page of the common settings
  (`application_url`, `{username}` replaced) when there is one. Chat cannot
  write the common settings: only their own app does.
- Without a theme there, nothing changes: the choice of the device stays.
  While the shared theme wins, that choice is set aside
  (`twake-chat.local-theme`) and comes back once the theme is removed from
  the common settings. ToM down is not « no theme »: the theme in place
  stays.
- The link is http(s) only, whatever the well-known says.
- The link sends `common_settings_opened`.

## D39. Chat inside Twake Space, in a frame (decided, 2026-10-06; ADR 010 of Twake Space)

Asked by Clément: the Chat tab of Twake Space shows Chat in an iframe,
under the contract of
[ADR 010](https://github.com/linagora/twake-space-architecture/pull/10)
(one frame per app, an embed route keyed by the resource id, the app signs
in by itself, `frame-ancestors`). Replaces D15 (« no iframe ») for the tab;
the full page of D15 and the frame of D29 stay for Chat on its own. This is
the « mode inside Twake Space » D29 left for later: a route, not a
condition on `TWAKE_SPACE_URL`.

- The route is `/embed/rooms/:roomId`: the id of the Matrix space (or
  subspace) of the Twake Space space, URL-encoded. Each space and subspace
  has its own Chat. The entry of Twake Space's table:
  `{ url: CHAT_URL, embedPath: id => '/embed/rooms/' + encodeURIComponent(id) }`.
- It shows the room alone (Figma of the Chat tab): the messages, the
  composer, and the info panel behind the button at the top right; profiles
  open in the same side pane (`?user=`), threads in their window
  (`?thread=`, D3). No app
  bar, rail or room list, no call button or call banner (the frame is not
  granted the camera; replaced by D47), no notifications (a frame of another origin may not
  ask for them). The heading of the room stays, for screen readers only.
- Sign-in never navigates the frame: the identity provider refuses to be
  framed. The SSO of Synapse runs in a hidden frame
  (`src/app/embedSignIn.ts`); it comes back on `/embed/callback`, which
  hands the `loginToken` over a `BroadcastChannel` with a `state` of its
  own. Synapse cannot be asked for `prompt=none`: after 10 s without an
  answer the frame shows the sign-in button, which runs the same SSO in a
  popup. The redirect URL must be in `sso.client_whitelist` of Synapse, or
  its confirmation page (not framable) stops the silent sign-in; the page
  where a new account picks its name or consents is not framable either:
  the popup covers it.
- The session is the one of the browser (D72): the frames of Twake Space share
  it, so another space boots without signing in again. A new frame waits up
  to 5 s for the lock of the old one (D19) before saying another tab holds
  the session.
- nginx serves `/embed/` with `frame-ancestors 'self'` and the origin of
  `TWAKE_SPACE_URL`, a `frame-src` with the homeserver and `SSO_URL`, and
  no `Cross-Origin-Opener-Policy`. Every other route keeps
  `frame-ancestors 'none'`.
- Out of scope, as in the ADR: no message with Twake Space (theme, locale,
  address), the links to another room open the full Chat inside the frame,
  and the sign-in of Twake Drive (D36) still navigates the page.

## D40. Sentry for errors and user feedback (decided, 2026-10-07; ADR 011 of Twake Space)

> Errors no longer wait for the consent, which covers the analytics alone: D728.

Under the contract of ADR 011 of
[twake-space-architecture](https://github.com/linagora/twake-space-architecture)
(user feedback with Sentry, the same configuration in every app). D26 stays:
the app never talks to a third-party analytics service. A self-hosted Sentry
of Linagora is first-party infrastructure, like ToM, not third-party
analytics.

- Chat has its own Sentry project (`twake-chat`). Three runtime variables:
  `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_FEEDBACK_ENABLED` (`true`; off
  by default). No DSN, no Sentry: nothing is loaded, the SDK is a separate
  chunk fetched only with a DSN. The image adds the origin of the DSN to the
  `connect-src` of the CSP. Every event has the tag `app: twake-chat` and
  the version of the app as release.
- Errors follow the consent of D26: the account data
  `app.twake.chat.analytics_consent` is read after the first sync, so Sentry
  starts at once but `beforeSend` drops every error event until the user has
  said yes (and again after a no or a sign-out). The consent bar and the
  setting appear when an analytics endpoint or a DSN is configured, with a
  text for what is configured (analytics, error reports, or both): one choice
  covers both, and only a configured target is concerned. A deployment with a
  DSN and no analytics endpoint is asked too, and the choice means the error
  reports alone. The stored key is unchanged, so a yes given before still
  holds. Without either, no consent to read: no error leaves. Errors before
  the sign-in are never sent.
- Feedback is the user's own act: sending the form is the consent for that
  feedback. It never goes through `beforeSend`, which the SDK only calls for
  events with no `type`, so the consent filter does not see it.
- The widget is the shared package `@linagora/twake-feedback` (the same
  button in every Twake app): its `makeFeedbackIntegration` is Sentry's
  `feedbackIntegration`, bundled (its lazy variant loads code from Sentry's
  CDN, which `script-src 'self'` refuses), without Sentry's own button. The
  button is the package's draggable one: the standalone shell (`FramedShell`)
  renders it and plugs the form with `attachFeedback`, so an embed route (D39)
  never shows it. Only `adapters/sentry` imports `@linagora/twake-feedback/sentry`;
  the button and its labels are small and live in the main bundle, the SDK
  stays in the lazy chunk. The labels come from the package (seven languages,
  `getFeedbackLabels`), not from our translations. The button starts at the
  bottom right above the composer; the user can move it (per browser, key
  `twake-feedback:twake-chat`) and it follows the theme of the app.
- No `setUser`: neither the e-mail nor the Matrix id (personal) is on the
  events. The form shows an optional e-mail field, empty, no name field.
- The screenshot is on: the browser asks which tab to share
  (`getDisplayMedia`), it does not exist on a phone. The user can hide parts
  of it before sending. Session Replay stays off.
- A screenshot can show messages and names: the feedback project holds
  personal data, with the retention of Sentry. Said in ADR 011.

## D42. Spotchat and the public directory (decided, 2026-10-07)

Ctrl+K (⌘K on a Mac) opens Spotchat anywhere in the app, and closes it
again: a large dialog high on the screen, a big search field on top, the
rows of the room list below (avatar, last message, time, unread count) and
the keys at the bottom, as Spotlight on a Mac.

- Empty, it lists the conversations of the user, the unread first, then the
  most recent. Typed letters filter them, and the public directory of the
  homeserver (`publicRooms`) adds the channels anyone may join, minus the
  ones already joined, in a section of their own.
- Only the directory of the homeserver: never the one of another server,
  so a search never leaves the server of the user.
- Enter or a click opens the room; a channel of the directory is joined
  first. A failed join keeps the dialog open with an error.
- Analytics carry the number of results, never the text searched.
- A channel, a space or a subspace is public only when its creator ticks
  « Public » in the creation dialog; it is off by default. A public room is
  open to anyone (`public_chat`, even inside a space) and published in the
  directory. Any user may create one.
- Every Synapse of Twake Chat (dev, production) lets users publish a room
  in the directory: Synapse refuses it by default, even to an admin, and
  the section stays empty. In `homeserver.yaml`:
  `room_list_publication_rules: [{action: allow}]`, as in the e2e stack.

## D47. Calls inside Twake Space, over its whole page (decided, 2026-10-07)

Asked by Clément: a call started in the Chat tab of Twake Space takes the
whole page of Twake Space, not only the tab. Replaces, in D39, « no call
button or call banner ».

- The embed route shows the call button and the banner of the room's own
  call, as Chat on its own does. The calls of the other rooms ring there
  too since D110.
- While the user is in the call, Chat asks Twake Space for its whole page
  (`connection.fillPage(true)` of `@linagora/twake-embed`, the message
  `twake-embed:fill-page { fill: true }`), and gives it back when the call
  ends. Twake Space then sets its frame over the whole page and makes the
  rest inert. The same frame, not an overlay of Twake Space (its
  `overlay.html`, for docked windows and dialogs): the call keeps its media
  in one document, and nothing of Chat's styles is copied. It is the page of
  Twake Space, not the browser's full screen, which the package asks the
  browser for separately (`requestFullscreen`).
- The message goes to the origin that greeted the frame (D43), the one page
  that may frame `/embed/` (the e2e serves its stand-in there).
- Twake Space gives the frame of Chat alone `camera; microphone;
display-capture` (each app asks for its own permissions); no `autoplay`:
  the user joins with a click in the frame.

## D53. The Scribe of Twake Assistant in the composer (decided, 2026-10-07; updated by D718, 2026-11-17)

Asked by Clément: a « Scribe » chip (icon and name) at the left of the
formatting toolbar. A click folds the formats to the left behind it (they
slide, fade and their column shrinks, 200 ms) and unfolds the options of
the scribe in their place; a second click brings the formats back. Asked
by Clément, this exit motion is an exception to D34.

- The options are the catalogue of the scribe (linagora/ai-prompts), as the
  assistant arranges its own menu: Correct, Improve (shorter, expand,
  emojis, bullet points), Tone (professional, casual, polite), Translate
  (French, English, Russian, Vietnamese), Summarize
  (`src/domain/scribe.ts`). They work on the text of the composer: without
  text they are disabled.
- An option rewrites the text at once, no dialog (asked by Clément,
  2026-10-07; it replaced the Assistant intent in a dialog, which needed a
  second click): the prompt of linagora/ai-prompts (system instructions and
  task, copied in `src/domain/scribe.ts`) goes to `POST
/ai/v1/chat/completions` of the stack of the workplace that serves the
  intents of Drive (D36, `TWAKE_DRIVE_URL`, token through
  `@linagora/twake-sdk`), and its answer replaces the whole message. The
  chip turns while the AI works; a failure is said under the timeline.
- The first use of a page signs in to the Twake SSO, as Drive does; back
  from a sign-in by redirection the draft is there, the user picks the
  option again. Without `TWAKE_DRIVE_URL`, `SSO_URL` and `SSO_CLIENT_ID`,
  no Scribe. The stack must allow the origin of Chat on its token exchange
  and its AI route.

## D43. The embed contract of Twake Space, from a package (decided, 2026-10-07)

Completes D39. Twake Space owns the browser history of the page and its
frames (twake-space#227, #238); the contract comes from the published
`@linagora/twake-embed` (`src/app/twakeSpace.ts`), not from code of Chat.

- The connection is made once at boot, with the prefix `/embed/rooms/`; it
  is null when Chat is not framed. The app learns the origin of Twake Space
  from its greeting (`twake-embed:hello`, sent on each load of the frame, and
  in answer to the `twake-embed:ready` the app posts until greeted, since the
  load may come before the app listens) and posts nothing else before; `TWAKE_SPACE_URL` only serves `frame-ancestors`.
- The frame never adds a history entry: `pushState` becomes `replaceState`
  and every change of the URL is reported to Twake Space
  (`twake-embed:path`). `load` (another space) and `navigate` (Back, Forward,
  a deep link) switch the room in place, with a replace: the route parameter
  drives the screen and `ChatPane` is keyed by the room.
- When the silent sign-in fails (the hidden frame gets no answer), the frame
  shows its sign-in button, which opens the popup of D39. It does not tell
  Twake Space (`notifyLoginRequired`): Twake Space signed the page in at the
  SSO before framing Chat, so a page that waits in the hidden frame (the
  portal, or one of Synapse) would wait again after it, and the page would
  loop through the SSO (twake-space#612).
- `/embed/overlay.html` is an empty page of Chat's origin, which Twake Space
  frames next to the frame of the app (nginx serves the file, not the app).
  The dialogs render into it (D111).
- A link to another room would leave `/embed/rooms/<id>`, so Twake Space
  would see another resource and bring the frame back: it opens in a tab of
  Chat (D144).
- `twake-embed:fullscreen` for calls goes through `connection.fillPage`,
  from `@linagora/twake-embed@1.1.0` (twake-libs#9; D47).

## D54. Voice messages, polls and status (decided, 2026-10-07)

Asked by Clément: three items of « Not in v1 » come into v1 (MSG-12, MSG-13
and NOT-04 of `docs/research/bonnes-idees-messageries.md`). The Flutter
client has the first two; Element reads all three.

- **Voice messages** (MSC3245): recorded in the composer (`MediaRecorder`:
  AAC in MP4 where the browser has it, which every phone plays, else
  Ogg/Opus, else WebM/Opus), 30 minutes at most,
  then sent as `m.audio` with `org.matrix.msc3245.voice: {}` and
  `org.matrix.msc1767.audio: { duration, waveform }` (milliseconds; 100
  integers from 0 to 1024, computed once the recording stops). An encrypted
  room uploads the file encrypted, as any attachment. The timeline plays it
  with a native `<audio>` and the waveform as the progress bar. Inside
  Twake Space the frame needs `allow="microphone"` (nginx already allows it,
  `docker/nginx/embed-headers.conf`); without it the button is disabled and
  says why.
- **Polls** (MSC3381), in rooms and in spaces (a space is also a channel,
  D2; in Chat alone, in its channels only, D170): one answer, results shown as votes come, in the main timeline only.
  The app reads the stable `m.poll.*` and unstable `org.matrix.msc3381.*`
  names and sends the unstable ones, which Element reads. Polls with hidden
  results sent by others are read, their results shown once ended. The last
  answer of each person before the end counts. The author ends a poll, or
  anyone who may delete the messages of others.
- **Who votes in a broadcast channel**: everyone. A room the app creates
  gives `org.matrix.msc3381.poll.response` and `m.poll.response` power
  level 0, as it does for the call membership. When someone starts a poll in
  a broadcast room created before this decision, and may change power levels,
  the app lowers those two levels to 0 first (best effort). Otherwise the
  vote is shown disabled with a reason. In an encrypted room the vote is sent
  unencrypted (`PUT /rooms/{id}/send/...`), so that the server can check its
  type against the power levels: only the id of the chosen answer and the id
  of the poll leak; the question and the answers stay encrypted in the poll
  start.
- **Status** (NOT-04): one line of text a person writes about themself,
  through the presence API (`PUT/GET /presence/{userId}/status`,
  `status_msg`), with no end date. Sliding sync carries no presence: the
  app reads the status where a person is shown (`GET
/presence/{userId}/status`), then reads the people shown again every 15 s
  while someone is listening, **paused while the tab is hidden**, and says
  the user online every 30 s (`MatrixPresence`). A change shows within 15 s,
  not at once (D80). It shows in the profile panel and in the header of a direct
  room. The profile panel also says « Online » or « Last seen … » (or
  « Offline » when no date is known), from the same reads; nothing when the
  server hides the presence. The header of a direct
  room shows it under the name when the person has no status. The account menu of the frame sets
  it; `/embed/` has no frame, so no entry there.
- Out of scope: polls with several answers, editing a poll, polls in
  threads; transcription of voice messages, a live waveform while
  recording; an away message, an end date on the status.

## D55. Private read receipts (decided, 2026-10-07)

- **Setting** (SEC-07): a switch in Settings, Security. On, the app sends
  `m.read.private` in place of `m.read` for the main timeline and for the
  threads (`saveReadReceipts`): others no longer see when the user read. Off
  by default. The choice is in the account data
  (`app.twake.chat.private_receipts`, `{ enabled }`), so it follows the user
  from device to device.
- **Unread state is unchanged**: the own receipt is the newer of the public
  and the private one (`ownReadEventId`), so a room read with a private
  receipt is not unread. Receipts already sent stay public.

## D56. Resolved threads (decided, 2026-10-07)

- **Convention** (THR-04): a state event `app.twake.chat.thread_resolved`
  whose state key is the id of the thread root, content `{ resolved: true }`
  (`false` reopens). Chosen over the room account data (per user, so not
  shared) and over an annotation or a relation on the root (a reaction shows
  in Element, a message event outside the loaded window is not found). A state
  event is always in the room state, whatever the history loaded, and Element
  ignores a type it does not know. It is in `REQUIRED_STATE`.
- **Who may**: the default power levels keep state events to moderators. A
  room the app creates gives this type level 0 (as the call membership), so
  any member marks a thread resolved. In a room made before, the button shows
  to the people who may send that state event only (`maySendStateEvent`).
- **Encrypted rooms**: state events are never encrypted. Only the id of the
  root and the flag leak; the text of the thread stays encrypted.
- Shown as a check in the title of the thread panel and on its card in the
  activity view. Analytics:
  `thread_resolved_changed`.

## D59. Saved messages (decided, 2026-10-07)

- **Saved messages** (ORG-12): « Save » in the « More actions » menu of a
  message keeps it for the user alone; the activity view lists them, newest
  first, under « Saved messages ». A click opens the message (`?event=`); a
  button on the row forgets it.
- **Storage**: the account data `app.twake.chat.saved_messages`,
  `{ messages: [{ roomId, eventId, savedAt }] }`, so that the list follows the
  user from device to device. 200 at most: saving one more drops the oldest.
- **Privacy**: the account data is not end-to-end encrypted, so only ids and
  the time are stored, never text or sender. The excerpt is looked up in the
  history the client holds (already decrypted, as the mentions of D58). A
  message out of that history shows « Message not in the history loaded
  here. », and the click still opens it. Whoever reads the account data
  learns which messages the user saved, not what they say.
- Analytics: `message_saved`, `message_save_failed`, `saved_message_opened`.

## D61. Voice room (decided, 2026-10-07)

- **Voice room** (CAL-02): a room whose call is always open, Discord-like. It
  is made from « New conversation > Voice room », and typed in its
  `m.room.create` (`type: app.twake.chat.voice_room`, like `m.space`): the type
  cannot change, and every client reads it from the first sync
  (`Room.isVoice`). Otherwise it is a channel where everyone posts, in a space
  or not.
- **The row** of the list shows who is in the call (avatars and names, or
  « Voice room, nobody in it »), from MatrixRTC through the same `Calls`
  port as any call. One press on the row joins the call and opens the room;
  another press leaves. The row is a toggle (`aria-pressed`).
- **Audio first**: joined with the camera off; the microphone is asked for
  once the call shows (as for any call). The call is in the clear, not
  encrypted, so that Meet's recording and captions work; a channel is in the
  clear too (D17). A call already going on keeps the choice of whoever
  started it.
- **No ring**: joining a voice room never rings the others (`callControls.join`
  asks the room list whether the room is a voice room, and then sends no
  MSC4075 notification), from the row or from the call button of the room.
- **Limits**: who is in the row is what the sliding sync holds of the call
  member events of the rooms it syncs (as the green « call goes on » banner);
  a voice room out of the synced window shows nobody. A device that leaves
  without a word (crash, closed tab) stays listed until its membership
  expires, as in any call. No mute or speaking indicator in the row, no
  « move me » between voice rooms: joining another call leaves the first.
  The e2e test runs against the LiveKit of the stack with the fake media of
  Chromium: it checks the signalling and the list, not the sound.
- Analytics: `voice_room_toggled` (with `isJoining`); the call itself is
  `call_started`, `call_joined`, `call_left`; the creation is `room_created`
  with `kind: voice`.

## D62. Closed-tab push names the sender and the room (decided, 2026-10-07; updates D22; completed by D70)

- The pusher moves from `event_id_only` to `full`: Sygnal then passes
  `sender_display_name` and `room_name`. `public/push-display.js` (loaded by
  `push-sw.js`, spec `src/domain/pushDisplay.spec.ts`) shows « Alice » or
  « Alice in Project X » (the word « in » comes from the `default_payload`, in
  the language of the account). Since D70 a message in the clear shows its
  text; an encrypted event shows the generic body (the worker has no keys,
  D16).
- Encrypted rooms and encrypted direct rooms notify: the default rules
  `.m.rule.encrypted` and `.m.rule.encrypted_room_one_to_one` notify, and the
  app only rewrites them with the account defaults (`DIRECT_RULES` and
  `GROUP_RULES` hold the plain and the encrypted rule, set together). Limit: a
  room at « mentions only » is silent when encrypted, as the server cannot
  read mentions there.
- Each start (`NotificationsWatcher`) and each save sets the pusher again, with
  the same app id and push key: Synapse replaces it, so old `event_id_only`
  pushers become `full` at the next start of the app.
- Analytics: none (no new user action).

## D63. GIFs through twake-common-proxy (decided, 2026-10-07)

- CMP-10: a GIF button in the composer (room and thread) opens a picker:
  trending first, then the search, a grid of previews, « Show more » by the
  `next` cursor of the page. The search field shows the `searchPlaceholder`
  of the attribution of `GET /v1/modules` (« Search KLIPY », required by
  Klipy, so neither translated nor changed). The button shows only with
  `TWAKE_PROXY_URL` (run time) and when `/v1/modules` lists `gif`.
- **Proxy**: twake-common-proxy (github.com/linagora/twake-common-proxy, one
  for every Twake app; replaces the GIF module of ToM, 2026-10-07). The
  client sends a Matrix OpenID token
  (`/_matrix/client/v3/user/{userId}/openid/request_token`), never its access
  token, kept until its `expires_in`, with `X-Matrix-Server-Name` (the proxy
  serves several homeservers). A 401 asks a new token and tries once more; a
  429 waits (the proxy does not expose `Retry-After` to the browser: 2 s) and
  tries once more; any other failure says « not available right now », never
  signs out.
- **Privacy**: the browser, and so the IP of the user, never reaches Klipy:
  the previews and the files come from the media route of the proxy, with
  URLs signed for one to two hours (no header). A media URL of another
  origin than the proxy is dropped.
  The search query does reach Klipy, through the proxy: it is what the user
  typed, and the one thing the third party learns. The app never tracks it.
- **Send**: the picked GIF (small size, GIF format, D640) is downloaded through the
  proxy and uploaded to the media repository as an `m.image` (encrypted in an
  encrypted room, through the same `saveAttachment` as any file, thread
  included), named by its title. The receivers load it from the homeserver
  and never call anyone, and the message does not depend on a link that
  expires. On a 403 (link past) the picker searches again.
- CSP: no `img-src` widening. `connect-src` names the proxy. The previews are
  fetched and shown as `blob:` URLs (`img-src` already allows `blob:`),
  revoked when the picker closes or the results are replaced. A preview that
  fails to load leaves its item without picture, still pickable by its title.
- Analytics: `gif_picker_opened`, `gif_sent` (then `attachment_sent`); never
  the query.
- Limits: no `/gif` command, no GIF in the reactions, no stickers, no video
  formats. In the e2e suite the proxy is answered by a route mock; the OpenID
  token comes from the Synapse of the stack.

## D64. The app bar is the platform's (decided, 2026-10-07; completes D29)

As Twake Space (its PR 250): `@linagora/twake-bar` on `@linagora/twake-sdk`.

- With `TWAKE_DRIVE_URL`, `SSO_URL` and `SSO_CLIENT_ID`, the app bar of the
  frame is the bar of the Twake platform: home, the icon and the « Chat »
  text of the logo, help (the `help_link` of the stack), the applications
  menu and the account menu of the platform, whose « Log out » signs out of
  Chat. The rail keeps the account menu of Chat (« My profile », the status).
- The platform is the stack of the workplace of the user, the one that
  serves Drive and the Scribe (D36, D53): the SDK exchanges the id token of
  the Twake SSO for a token of its own (`sdk.status`: `waiting`, `ready`,
  else `public` after 30 s). The Twake SSO asks for the `workplaceFqdn`
  scope.
- The id token lives in memory (D36): standalone, the page goes to the Twake
  SSO once per load, after the Matrix session, silently while the session
  of the identity provider lasts; a sign-in that fails (the SSO out of reach,
  an error on the way back) is not tried again in the tab. Inside Twake
  Space the frame never leaves (D39) and draws no bar.
- Without those settings, or when the sign-in fails, the local app bar of
  D29 stays: the logo, help and the Twake apps disabled, the account.
- `img-src` of the CSP allows the origin of the stack: the home icon and the
  avatar of the bar come from it.

## D65. An e-mail from a profile, in a compose window of Chat (decided, 2026-10-07; plan)

« Send an e-mail » on a profile opens Twake Mail with a new message to that
person. Today in a new tab (`TWAKE_MAIL_URL` + `/mailto/?uri=`); next, in a
compose window at the bottom right, as Gmail does, once the React rework of
Twake Mail serves it.

- A feature of Twake Chat only. Twake Space does not take part: no intent of
  Space, no message of `@linagora/twake-embed` towards the Space page.
- Inside Twake Space (`/embed/`), the button keeps opening a new tab.
- Standalone, Chat draws the window: Twake Mail in a frame on a compose
  route without its chrome, given the address (to, subject, body) once
  ready; the draft is saved in Drafts by Mail, so closing the window loses
  nothing. One window at a time; full screen on a phone.
- When Mail does not answer, the new tab stays the way.
- Chat allows the origin of `TWAKE_MAIL_URL` in `frame-src`; Mail allows the
  origin of Chat in `frame-ancestors` and signs in inside the frame.

Update (2026-10-07, Quentin): no compose route framed by Chat, no window
drawn by Chat. Twake Mail serves a Cozy intent, `CREATE io.cozy.mails`
(twake-mail-frontend `docs/cozy-intents.md`), as Drive serves its picker
(D36); the embed of Mail stays for Twake Space.

- The stack of the workplace (`TWAKE_DRIVE_URL`, the token of the Twake SSO
  exchanged as for Drive) creates the intent and sends it to Twake Mail,
  shown with cozy-interapp in a dialog of Chat (the one of the Drive
  picker), kept over every screen.
- Data `{ to }`; Mail answers sent, kept as a draft, or cancelled, said in a
  snackbar. Mail draws its own title and close button: the dialog draws
  none. For the Drive picker, the dialog shows its close button while
  Drive loads, on an error, or on `showCross` (until `hideCross`); once
  ready, Drive keeps its own. Both take 900 × 800, or the size the service
  asks for (`resize`), within the screen.
- A tab as before inside Twake Space, without the Twake SSO in the page,
  without the stack or without `TWAKE_MAIL_URL`; when the intent fails, a
  snackbar with a link to Twake Mail.
- Chat allows the origin of `TWAKE_MAIL_URL` in `frame-src`, the origin of
  the `mailng.embedded-app-url` flag of the stack. Mail lets any page frame
  `/intents` and checks the client itself: the handshake with the origin the
  stack gives and, once linagora/cozy-stack#4978 (open) is merged, the
  `frameAncestors` of the intent; the `frame-ancestors 'none'` of Chat keeps
  another page from framing it around the composer.
- A click beside the dialog or Escape close it until Mail shows, and do
  nothing once it does (`hideCross`); when Mail does not show within 30 s (no flag, page in
  error), the dialog closes on the snackbar with a link to Twake Mail.

## D66. The unread messages of each space, on its tab in Twake Space (decided, 2026-10-08)

Twake Space shows a count on the tab of each embedded app, and the sum per
space in its list of spaces (ADR 010 of Twake Space). For Chat, that count is
the unread messages of the space.

- Sent with `reportBadges` of `@linagora/twake-embed@2.1.0`
  (`src/ui/EmbedBadges.tsx`), keyed by the id of the Matrix space, the id of
  `/embed/rooms/:roomId`: one entry for every space of the user with unread
  messages, not only the one shown, since one frame of Chat serves every
  space of Twake Space. A space left out shows nothing, which keeps the
  1000 entries a message holds for the spaces that have something to tell.
- A space counts its own timeline only (a space is also a channel, D2), what
  the Chat tab shows (D117); a direct room counts in none.
- The count of a room is the one of its row (`computeRoomUnread`), not the
  `notification_count` of the homeserver, which Synapse does not send with
  sliding sync: its unread messages and those of the threads the user takes
  part in; in a muted room, its mentions only; in a room that says nothing,
  nothing.
- Only inside Twake Space, after the first sync (the list kept by the last
  session is not sent), and again only when a count changes. Nothing is sent
  before Twake Space greets the frame: the package keeps the last counts and
  sends them on the greeting.

## D67. The language of the common settings wins (decided, 2026-10-08; completes D38)

Asked by Clément: the language of Chat is the one of the common settings,
like the theme (D38).

- ToM already returns `language` in `user_info` when the common settings
  are on; Chat reads it in the same request as the theme
  (`TomUserSettings.fetchSettings`). `fr-FR` is French; a language Chat
  lacks counts as none.
- It wins over the choice made on the device: the language picker of
  Appearance is then disabled, with a link to the page of the common
  settings. Chat cannot write the common settings: ToM has no route for it.
- Without a language there, nothing changes. While the shared language
  wins, the choice of the device is set aside (`twake-chat.local-language`)
  and comes back once the language is removed. ToM down keeps the language
  in place.

## D68. Live common settings (decided, 2026-10-08; completes D38 and D67)

A theme or language changed in the common settings shows in an open Chat
without a reload.

- Nothing pushes the change to the browser: the common settings service
  publishes it on RabbitMQ only, and ToM serves it in `user_info` without
  telling anyone. Chat asks ToM again when its browser tab is shown again
  (the user comes back from the page of the common settings) or comes back
  online, and every minute while the tab is visible. A hidden tab asks
  nothing.
- In the frame of Twake Space (D39), the browser tab stays visible while the
  user moves between the pages of Space: the theme comes from Space at once
  (D69), the language waits for the next minute.
- A failed request keeps the theme and the language in place, as at start
  (D38).
- A push needs a server channel: ToM consuming `user.settings.updated` and
  streaming it, or the bridge writing the settings to the account data of
  the user. Not built.

## D70. Closed-tab push reaches the user whatever is open (decided, 2026-10-08; updates D22 and D62; completed by D71)

- Bug: the worker kept quiet as soon as any window of the app existed. The
  frame of Twake Space (`/embed/`, which never notifies, D39) and a hidden tab
  (Chrome freezes it after a few minutes) are windows: with Space open, or a
  tab forgotten in the background, nothing came. The worker now keeps quiet
  only for a visible tab (it notifies, or shows the room) and for a frame
  focused on the very room of the push (`isToldByWindow`,
  `public/push-display.js`).
- A hidden tab that is still alive notifies too: the tabs show their
  notifications through the registration of the worker, with the id of the
  message as tag, so the worker skips a push a tab already showed
  (`getNotifications`), and a tab replaces the worker's silently, with the
  decrypted text. Chrome on Android, which refuses `new Notification`, now
  notifies (`BrowserNotifier`); without a worker, `new Notification` stays.
- A click opens the room in the focused tab, else a visible one, else any
  tab (never the frame), by a message to it (`twake-chat.open-room`, read by
  `Notifier.subscribeToOpen`): no reload. Without a tab, a new one opens on
  the room.
- Sygnal passes the content of the event (`push.include_content` of Synapse,
  on by default; body cut at 1000 characters). A message in the clear shows
  its text when the device shows it (`show_text` in the `default_payload`,
  the « show the text » switch of the device, set again at each start and
  save). An encrypted message shows the generic body: the worker has no
  keys and no token (D16). Decrypting in the worker (the Rust crypto store
  is in IndexedDB) was set aside: a second machine on the same store races
  the one of the tabs, and keys that arrived while the tab was closed are
  not there anyway.
- Analytics: none (no new user action).

## D71. Notifications on by default; an encrypted push says so (decided, 2026-10-08, Clément; updates D22 and D70)

- Browser notifications, and so web push, are on by default, as in the
  Flutter client. A browser refuses to ask its permission at load: the first
  click or key of the user in the app asks it (`NotificationsWatcher`), then
  the pusher is set. Refused, they stay off (the device saves the choice).
  *Replaced by D909: a dialog asks on arrival; the device keeps the wish.*
  The switch of the settings shows on only once the browser allows it. A
  device that saved `browser: false` before keeps it.
- With the tab closed, an encrypted message shows « You have an encrypted
  message » (`encrypted_body` in the `default_payload`, in the language of
  the account). No decryption in the worker (D70).
- `syncWebPush` runs one at a time: a sync started when the settings open
  could set the pusher after the user switched it off.
- Analytics: the answer to the permission is `notification_device_changed`,
  as when the user flips the switch.

## D72. The Matrix session outlives the tabs, sealed (decided by Clément, 2026-10-08; replaces D16)

Asked by Clément: closing every tab must not sign the user out, and several
tabs share one session.

- The credentials (homeserver, user, device, access token) are sealed with
  AES-GCM in IndexedDB (`twake-chat-session`,
  `adapters/matrix/persistentSession.ts`), under a key the browser made
  non-extractable: no script ever sees the key material. As Element Web does
  with its pickle key. It stops a copy of the IndexedDB files; it does not
  stop a whole copy of the profile opened in the same browser (the key lives
  in it), nor a script running in the page, which can still decrypt. The CSP
  guards against the second. The keys store has its own key since D218.
- When the browser refuses the storage (private window, a frame denied
  it), the sign-in still works: the session lives as long as the page.
- Read at boot after the session of the shared worker (D19), checked with
  `whoami`, forgotten when invalid, at sign-out, at hard logout and at soft
  logout. Several tabs: the shared worker serves them; without it, the lock
  of D19 still holds (one tab owns the keys store).
- The flags of one tab (no automatic sign-in after sign-out, return path,
  take over) stay in its `sessionStorage`.
- The frame of Twake Space reads the same store, partitioned by the browser
  under the site of Twake Space.
- Limit: two tabs signing in at the very same moment may each make a key;
  the session sealed under the lost one no longer opens and that tab goes
  through the SSO again.

## D73. No Scribe in a private encrypted conversation (decided by Clément, 2026-10-08; completes D53)

The AI of Twake Assistant reads the text it rewrites or translates: a direct
room that is encrypted never offers the Scribe (composer chip, and the
translation of phase 11). `Room.isEncrypted` comes from `m.room.encryption`
in the sliding sync state. Other encrypted rooms keep it.

## D74. The assistant suggests from what it may read, never from an encrypted room (decided by Clément, 2026-10-08; completes D27 and D73)

The assistant of each user (D27) offers actions from the conversations,
such as « you are free from 9:30 to 9:45 on Monday, create the meeting? »
after « ok, let's talk on Monday ». What it reads follows D73: the AI never
reads a private encrypted conversation on its own.

- **Rooms that are not encrypted** (in a space or not, D102):
  on by default for everyone. Twake Harness reads them from Synapse through
  one visible member, the « Twake Assistant » listener (`suggestions_user_id`
  of the `app.twake.chat` well-known). Chat invites it to every room it
  creates; it never reads a direct conversation nor an
  encrypted room, not even their metadata, and never writes in a channel.
  Its membership is both the indicator and the switch of the channel: the
  info of the room says so (« Assistant suggestions »), and whoever may
  invite and remove members turns it on (invitation) or off (removal). A
  cheap filter (dates, meeting verbs, French and English) decides whether a
  message goes to the model, with two messages of context at most. The model
  runs in our infrastructure.
- **Encrypted rooms** (direct conversations and encrypted channels alike):
  on request only, one message at a time, never automatic or systematic.
  « Ask my assistant » on a message sends that message to the encrypted room
  of the assistant, as a quote marked with its author and its room, never as
  words of the owner.
- **The suggestion** shows to its user only, in the notifications of Twake
  Space, with « Create the meeting », « Another time » and « Not useful ». One
  click confirms that one call: the button calls a route of the harness with
  the token of the user. The suggestion stays until the user closes it; the
  context sent to the model is never stored.

Red lines: no hidden device; no room key forwarded to a device that is not a
visible member of the room; the harness never reads the key backup of a user,
and the recovery key held by ToM (D14) serves the user only; no reading of an
encrypted room by a server without a visible member; the words of another
person are data, never orders; no message content in production logs (no
`debug` on this flow); no training on messages; a channel that is analysed
shows it, and the organisation, the user, the channel and any member can turn
it off for their messages.

Before the pilot: review by the DPO and a data protection impact assessment
([draft](docs/dpia-assistant-suggestions.md))
(the other members of a channel are data subjects). A browser-side detector
that sends only the intent, on click, may later bring suggestions to encrypted
rooms.

## D80. The status is read again, never by a second `/sync` (decided by Clément, 2026-10-08; updates D54)

The second `/sync` of D54 ran on the device of the sliding sync: it took
the to-device messages (verification steps, room keys) away from the
sliding sync, and the verification by QR code failed at random. The app
now reads the presence of the people shown every 15 s while the tab is
visible (`MatrixPresence`, at most the last 20 people shown) and puts the
user online every 30 s with their status as it is. A status shows within
15 s instead of at once. Never run a second `/sync` on the device.

## D81. The model of the end-to-end tests (decided by Clément, 2026-10-08; completes D9 and D27)

The steps judged by an agent, the demo bot (Hermes) and the assistants that
ToM provisions on the e2e stack use `kimi-k3` on
`https://ai-api.linagora.com/v1` (OpenAI-compatible), with the key in
`e2e/.env` (`OPENROUTER_API_KEY`, a historical name), overridable by
`OPENROUTER_BASE_URL` and `E2E_AGENT_MODEL`. ToM writes `base_url` and the
key in the profile of each bot (`bots.model.base_url`). Production does not
use them: its assistants run on Twake Harness.

## D89. Images sent together show as one album (decided by Clément, 2026-10-08)

Asked by Clément, as Telegram draws it: several images in one bubble, as a
grid. Matrix has no album (each image stays its own `m.image`), so the client
groups them when it draws the timeline (`groupAlbums`); other clients show
the images one by one.

- Joined: images of one person, one after the other, without a thread, at
  most a minute apart and the same day. Only the first may answer a message
  (its quote heads the bubble) and only the last may carry a caption (shown
  under the grid). Ten at most; the first unread starts a new album.
- Two columns of square tiles, the last of an odd count across both
  (`ds/AlbumGrid`). The bubble has the author of the first and the time and
  ticks of the last.
- Each tile stays a message: its « … » menu (on hover and keyboard focus),
  its reactions, its anchor for a link, its viewer. A thread may start from
  a tile; the image then leaves the album, under its thread card.
- While messages are being ticked, the images show one by one.
- The « … » of a tile stands over its top right corner: D84 places that of
  a bubble, and a tile has no bubble of its own.
- The reactions of a tile lie over the foot of its image: every row keeps
  its height. Rows and columns are 4 px apart.
- The file picker of the composer takes several files at once. Files picked
  or dropped together are confirmed in one dialog (« Send 3 files », their
  thumbnails) with one caption, which goes with the last file; a reply in
  progress is answered by the first.
- No new event: opening a tile sends `attachment_viewed`.
- Kept by Clément (2026-10-08): no gallery event (MSC4274, unstable). The
  clients without it would show its fallback text instead of the images;
  separate `m.image` events stay readable everywhere.

## D90. Broadcasts: pages people follow, with a public web page (decided by Clément, 2026-10-08; updated by D388, 2026-10-23, and D398, 2026-10-26)

> Since D896 an open Broadcast is created without its public page; its owner turns it on.

> Since D388 the public pages are read only, and since D398 they come from
> twake-chat-side-service.

Asked by Clément, from the review of the product team: Discussions keep the
channels, the direct messages and the spaces; a separate entity of the rail,
« Broadcasts » (the name may change), is for publishing to followers, as a
personal or branded page, with a real public web page that search engines
index. No load test (Clément).

- **What it is**: a room whose `m.room.create` has the type
  `app.twake.chat.page` (`Room.isPage`), as a voice room (D61). In the code a
  _page_, in the screens a Broadcast. Never in a space. A feed (D75) stays a
  channel of the discussions.
- **Rail**: « Broadcasts » between Discussions and Settings (`/broadcasts`):
  the ones the user follows, then « Discover », the Broadcasts of the public
  directory of the homeserver (`room_types` filter, D42). A Broadcast opens
  beside that list, never in the room list of the discussions.
- **Who follows**, chosen at creation, not changed afterwards (v1):
  - open: `public_chat`, in the directory, history `world_readable`, an
    address `#slug` (lowercase letters, digits, dashes), and so a public page;
  - on invitation: private, out of the directory;
  - on approval: join rule `knock`, in the directory; « Ask to follow »
    knocks, and the administrators approve (an invitation) or refuse (a kick)
    from the info of the Broadcast.
- **Roles**: the ones of the app (administrator 100, moderator 50, member 0;
  the creator above every level in a room v12). Only moderators and
  administrators post (`events_default` 50). Owner, editor and the rest wait
  for the role model the product team is still discussing.
- **Interactions**: reactions on or off at creation (`m.reaction` at 0 or
  left to `events_default`), enforced by the homeserver. No comments in v1:
  an answer in a thread is an `m.room.message`, which power levels cannot
  tell from a post, so letting followers comment lets them post; a switch per
  post would bind this client only.
- **Look**: name, description (topic) and picture (avatar) of the room;
  cover and colour in its state `app.twake.chat.page_style` (`cover_url`,
  `accent_color`), changed from its info. The info shows and copies the link
  of the public page (`PUBLIC_PAGES_URL`).
- **Public page**: `broadcast-pages/`, a Node service without dependency, in
  its own container. `/b/<slug>` only for a room of that type, join rule
  `public` and history `world_readable`, else 404. It reads the homeserver
  as a service account (it joins a room only if the homeserver refuses to
  let it read), at most once a minute per page. Rendered on the server for
  search engines: canonical link, Open Graph, JSON-LD (`ProfilePage`),
  `/sitemap.xml` (the open Broadcasts of the directory) and `/robots.txt`.
  The text of a post is escaped, its HTML never used; no script; a CSP. Its
  media go through the service, only the ones the page shows (images,
  sound, video, never SVG). Read only: following and reacting happen in
  the app.
- Not done: changing the access of a Broadcast, comments, more roles,
  reporting a post from the public page, polls and voice messages on it, a
  domain of its own.

## D91. Meetings of Twake Space: a call started on request, in a small window (decided, 2026-10-08; ADR 012 of Twake Space)

[ADR 012](https://github.com/linagora/twake-space-architecture/pull/12)
starts an instant meeting from Twake Space, in the Matrix space of the
space, and draws the frame of Chat in a floating call window. Completes D47.

- Twake Space asks for a call with `twake-embed:navigate` (or the first
  path of the frame) on `?call=start`. The room opens the screen before the
  call, as its call button does, and drops the query; the user still joins
  with a click (D47). Already in the call of the room: the query is dropped,
  nothing opens.
- Chat keeps asking for the page (`fillPage`) during the call; Twake Space
  decides what it draws: a window of about 400 by 300, which may be
  maximized.
- Inside Twake Space, a call in a frame narrower than the `md` breakpoint of
  the theme (769 px) shows alone: no header, no conversation (both stay
  mounted), the controls wrapping in rows. From 769 px, the call and the
  conversation side by side, as on a large screen. Chat on its own keeps
  the call above the conversation on a phone.

## D94. No theme message from Twake Space (decided by Clément, 2026-10-08; withdraws D69)

Twake Space no longer sends `twake-space:theme` (linagora/twake-space#272),
and `@linagora/twake-embed` 3 drops it. In its frame, Chat follows the
common settings of Twake Workplace, as everywhere (D68), or the system.
Chat moves to `@linagora/twake-embed` 3.1 and drops its listener
(`EmbedTheme`).

## D96. « Oui » / « Non » under a yes/no question of the assistant (decided, 2026-10-08; completes D27 and D74)

The harness of the assistant (D27, D74) asks some things as yes/no
questions and takes a typed « oui » or « non » as the answer. It marks such
a question in the content of its message: `app.twake.assistant.question`,
`{ id, expires_ts }` (epoch milliseconds). Chat puts « Oui » and « Non »
under it, so that one click answers (D193 adds the same two choices on a
card over the app; both answer through `sendMessage`).

- **Who asks**: the assistant of the user, as ToM names it (`bots/me`), and
  the creator of the platform as a second asker, named by the environment
  of the app (`ASSISTANT_CREATOR_USER_ID`, a Matrix id; anything else is
  left out, with a warning in the console). The marked question of anybody
  else gets no buttons and hides nothing.
- **Which question**: the newest one of the main timeline, under its
  message; the harness never asks in a thread. A newer message of an asker
  that cannot be read (not decrypted, deleted, or a mark that cannot be
  read) stops the search: it may ask a newer question, and an answer would
  go to the wrong one.
- **Until when**: until the user writes after it, in the room or in any of
  its threads (the harness takes a reply in a thread as an answer too),
  until `expires_ts`, and 24 h after its message at the latest, whatever the
  mark says. A message of the user that has not gone out closes nothing.
- **What a click sends**: what the user would type, « oui » or « non » when
  the app is in French, « yes » or « no » in any other language, by the path
  of a typed message, so encrypted in an encrypted room. No analytics event
  of its own for the buttons under the message: `message_sent` with the
  input `pointer`, then `message_retried` for its retry (the card of D193
  adds `assistant_question_answered` for its own click).
- **A failure**: the buttons wait while the answer goes (`aria-disabled`, so
  the focus stays on the button pressed); if it fails, a line says so with a
  retry that sends the same message again, and « Oui » / « Non » wait for
  it, so as not to answer twice. A typed answer that fails keeps its own
  retry, in the timeline only.

## D98. The assistant is created on the user's request (decided, 2026-10-08; updates D27; updated by D386, 2026-10-23)

> Since D386 Chat reads and creates the assistant on twake-harness, through
> twake-chat-side-service (`GET` / `PUT /assistants/me`), not on ToM.

Opening Chat created the assistant of every user (the `POST` of D27): an
account, a profile on the agent and its model, for people who never use
it. Chat now reads it on load (`GET /_twake/v1/bots/me`, which never
creates): a 404 `M_BOT_NOT_FOUND` says the user has none, and « Activate my
assistant » takes the place of « My assistant » in the room list. A click
sends the `POST` with an indicator (about 20 s for a new bot), then opens
its room as « My assistant » does, the home channel included. A failure
shows a message and « Retry », and the action stays. The bot the `POST`
gave is kept for the page: it is not read again.

- The other answers of the read are those of D27: another 404 (no endpoint,
  bots disabled) or a 422 hides the action, a 503 is tried again.
- A 502 of the read (ToM could not reach the agent) is tried once more,
  then the assistant stays hidden until the next load: offering to create a
  bot that may exist would turn a failure of ToM into a creation.
- A `POST` answering 422 `M_BOT_RECOVERY_NEEDED` (the bot exists, its
  identity lost) offers the recovery, as the read does.
- After /delete ToM reads no bot, so the next load offers the activation
  (since D152, as soon as the assistant leaves its room, with no reload).
- Until the assistant exists, the other screens offer nothing of it (ask it
  about a message, invite it), as without ToM.

Proven on the test stack (2026-10-08, `e2e/tests/assistant.e2e.ts`): bob
activates their assistant after a failed first try, then the `.env` of its
Hermes profile is moved aside, which ToM reads as no bot, as after /delete:
the next load offers the activation again.
Events: `assistant_activated`, `assistant_activate_failed`.

## D102. The assistant reads every room in the clear (decided by Clément, 2026-10-08; updates D74)

The listener of the suggestions reads continuously every room that is not
encrypted, in a space or not, for as long as it is a member. It no longer
joins a room outside a space only to leave it. Chat invites it to every room
it creates; the info of any such room shows the switch. Direct conversations
and encrypted rooms stay out: the listener declines them without joining,
and leaves a room that turns encrypted.

## D105. The chat of a call in a channel is a thread of the channel (decided by Clément, 2026-10-08)

During a call, the column beside it showed the channel: what was said in
the call (« can you hear me? », links) drowned the discussion. The chat of
a call in a channel now goes to a thread of its own, in the channel.

- Whoever starts the call (no one in it yet) sends a message to the main
  timeline, « Meeting started at 14:32 » in their language, marked
  `app.twake.chat.call_thread` (`{}`): its thread is the chat of the call.
  A call joined while it goes on sends nothing.
- The client sends it, not ToM nor Synapse: it is encrypted in an encrypted
  room, it is written by a person and not a service account, and nothing is
  added on a server.
- Every member finds the thread the same way (`findCallThread`): the newest
  marked message of the main timeline; two sent within 30 s (two people
  starting at once) give the first. One older than 12 h belongs to an
  earlier call: none, and the column shows the channel, as before.
- Direct conversations, voice rooms (D61) and channels where the user may
  not post keep the channel beside the call.
- A button above the column shows the channel, and the thread again
  (`call_channel_shown`).
- Known limit: a call started by another client (no marked message) within
  12 h of an earlier one takes the thread of the earlier call.

## D106. A call notifies and rings, as a message does (decided by Clément, 2026-10-08; completes D-m and D22)

Asked by Clément: someone who calls sends a push notification, as a message
does, and Chat plays a ringtone.

- **Push**: Synapse has no push rule for the MSC4075 ring. Only
  `.m.rule.is_room_mention` matches it, and only for a caller allowed to
  mention the room (power level 50): a member who calls pushed nothing. The
  app writes the underride rule `app.twake.chat.call_ring` (type
  `org.matrix.msc4075.rtc.notification`, `notification_type: ring`; notify,
  sound `ring`) at each start, inside Twake Space too, so that the phone of
  someone who uses Chat only there rings. It comes after the rules of the
  rooms: a room set to « nothing » pushes no call; a room at « mentions »
  pushes one only from someone who may mention the room. The open app still
  shows the dialog, as before.
- **Closed tab**: the push worker shows « Alice · is calling you »
  (`call_body` of the `default_payload`), tagged `call:<roomId>` like the
  tab, and nothing once the ring is over (`sender_ts` + `lifetime`, 90 s at
  most). An encrypted room too: the ring goes out in the clear (D108).
- **Open tab**: while the dialog rings, `tellIncomingCall` plays a ring every
  2 s (Web Audio, no file). Outside the app (hidden or unfocused tab), it
  also shows a notification of the system. Both stop when the call is
  answered, declined or over, and the notification closes. It rings
  whatever the sound switch of the messages; « Do not disturb » silences
  it. During another call there is only the banner, with no ring. One tab
  rings, the others wait (D108). Limit: the browser keeps the sound
  suspended until the user has clicked or typed on the page once. Inside
  Twake Space, see D110.
- Analytics: none (no new user action).

## D108. The ring of a call goes out in the clear, and rings once (decided by Clément, 2026-10-08; completes D106)

Asked by Clément: a call in an encrypted room shows « Alice is calling
you » with the tab closed, and two open tabs give one ring.

- **In the clear**: the app sends the ring itself (it replaces
  `sendNotificationEvent` of the session of matrix-js-sdk), unencrypted even
  in an encrypted room, as the votes of a poll (D54). Synapse then sees its
  type, the push rule of D106 matches, and the push worker, which has no
  keys, names the call. It tells only that someone calls, audio or video,
  and when: what the membership of the call, a state event in the clear,
  already tells. Checked by `callPush.integration.spec.ts` on a real
  Synapse.
- **One ring**: the tabs and frames of the app share a lock of the browser
  (Web Locks, `twake-chat.ring`); the one holding it rings, the others wait
  and take over if it stops while they still ring (a tab that declined
  stops, another whose dialog still shows rings).
- **Before the first click**: the browser keeps the sound of a page
  suspended until the user clicks or types in it. The ring asks again every
  2 s and skips its notes while suspended, so it starts at the first click
  instead of playing every missed note at once. With the tab closed, a web
  page cannot ring: the notification of the system sounds once.
- Analytics: none (no new user action).

## D110. Inside Twake Space, every call rings and is answered in place (decided by Clément, 2026-10-08; updates D47 and D106)

Asked by Clément: the ring and the notification of a call in Twake Space
too. He chose: every call rings there, the rooms of the space shown and the
others, direct conversations included; « Answer » holds the call over the
page of Space, without leaving the space.

- The frame mounts `EmbedCall` beside its routes: the dialog of D30 for
  the call of any room, its ring (D106, D108), and the page of Space asked
  with `fillPage` while a ring or a call lasts. One owner of the page
  (`claimPage`): a ring and a call may ask at once, the page goes back once
  neither does, and a room changed by Space no longer gives it back
  mid-call. Replaces, in D47, « the rings of the other rooms stay out ».
- « Answer » joins in place: the room shown stays, the call of another room
  covers the frame (`CallCover`, `embed-call`). Space floats a hidden
  Chat frame over any tab while it fills the page, so the dialog shows
  wherever the user is in Space.
- The ring sounds once the user has clicked in the frame, or, with
  `allow="autoplay"` on the frame, in Space. A frame of another origin is
  refused notifications by the browser, even when Chat has them (checked in
  Chrome): the notification of the system comes from the page of Space,
  through `@linagora/twake-embed` (D114). The push worker leaves a call to
  any frame of a visible Twake Space (`isToldByWindow`).
- Limits: the lock of the ring (D108) and the declined calls are shared by
  the frame and a tab of Chat only when both are of the same site (the
  browser partitions them otherwise). With the page of Space hidden, the
  push worker and, later, Space may both notify.
- Analytics: none; the answer is `call_joined`, as before.

## D111. The dialogs of the Chat tab cover the whole page of Twake Space (decided, 2026-10-08; completes D43)

Asked by Quentin: inside Twake Space the image viewer, and every other
dialog of Chat, opened centred in the frame of the tab, while those of Mail
and Tasks cover the whole page. Chat now draws them on its overlay (ADR 010
of Twake Space): `/embed/overlay.html`, the frame Twake Space names
`<name of the frame>:overlay`, shown within the region the app reports
(`twake-embed:overlay-region`).

- The overlay is the reference one of `@linagora/twake-mui` (`SpaceOverlay`,
  from 10.4.0; Chat takes 12, with its peer `cozy-intent`, and a size
  budget raised to 880 kB gzip for its index, which keeps every component).
  On the embed route, `connectChatOverlay` (`src/app/twakeSpace.ts`) connects it
  with `reportOverlayRegion` of `@linagora/twake-embed`, and its
  `overlayThemeOptions` give every `Dialog` the body of the overlay as its
  container. It copies the styles of the app there and gives the focus back
  to the frame when a dialog closes. Off Twake Space, or in a frame Twake
  Space gives no overlay, nothing changes: the dialogs stay in the page.
- One dialog stays in the frame: the verification of a device
  (`DeviceVerificationDialog`, the camera that scans the QR code is the one
  Twake Space gives the frame of Chat). The dialogs of the intents (the
  picker of Drive, the composer of Mail) go to the overlay since D158.
  Menus and popovers stay in the frame too, unless opened from a dialog.
- During a call the frame of Chat floats over the page of Twake Space
  (D47), above the overlay: a dialog opened then stays in the frame
  (`claimPage`). The call itself keeps its frame, unchanged.
- What a dialog listens to is its own element, not the window of the app:
  the keys of the image viewer go to the overlay.
- Known limits, as for Mail and Tasks: a dialog goes full screen on the
  width of the frame of Chat, not of the page (`useBreakpoints` of
  twake-mui reads the window of the app); closed, it gives the focus back
  to what had it in the frame, not to where its own code sends it (the
  link dialog sends it to the composer while Twake Space still holds the
  frame inert).

## D113. Synapse invites the listener of the suggestions to every room in the clear (decided by Clément, 2026-10-08; completes D102)

Only Chat invited the listener (D102), when it created a room: the rooms of
Twake Space (made by ToM-Bridge), of the Flutter client, of Element, and
every room older than D102 went without suggestions unless someone turned
them on. A module of Synapse (`synapse-module/twake_channel_listener.py`)
now adds the listener to the `invite` list of every room creation, so its
creator invites it, whatever the client.

- **Synapse, not ToM**: only a member who may invite can invite, and at the
  creation that is the creator, whose request Synapse alone sees
  (`on_create_room`). ToM sees no creation: it would have to read the state
  of every room, direct and encrypted ones too, and act for a member.
- **Never encrypted, never direct**, decided from the request before the
  room exists: no `is_direct`, no `trusted_private_chat` (its invitees become
  creators), no `m.room.encryption` in `initial_state`, and a preset the
  homeserver does not encrypt by default. When Synapse no longer exposes that
  setting, the module invites no one. The listener keeps its own refusals
  (D102) behind it. A listener that does not exist or is deactivated is not invited.
- **Rooms that existed** (`synapse-module/invite-listener.mjs`, dry run
  unless `--apply`): a channel only, never an encrypted room, a direct one
  (`is_direct`, additional creators, or the `m.direct` of a local member)
  nor a room of two people outside a space; a room where the listener has
  any membership, removed included, is left as its members chose. The
  invitation comes from a local member who may invite, through a token of
  the admin API valid 10 minutes, without a device, logged out at the end;
  its reason names this decision; a user of an application service (the
  bridge of Twake Space) invites through the `as_token` of its service
  (`AS_TOKENS`). A room that fails is counted, and the run goes on. In
  production it runs nowhere before the DPO approves it (D74): it enrolls
  rooms nobody asked for. On the dev cluster Clément asked for it
  (2026-10-08), once the listener reads.
- Chat still invites the listener itself, for a homeserver without the
  module. In a room of Twake Space only the bridge may remove it: its switch
  is the bridge's.
- `synapse-module/check.sh` runs both on a throwaway Synapse; the stack of
  `e2e/` does not load the module, which would invite the listener to every
  room of every test.
- **Order of a deployment**: the module (a configmap mounted in
  `/synapse/modules`, `PYTHONPATH`, `modules:` in `homeserver.yaml`); the
  harness with suggestions on and the listener in the namespace of its
  registration, which creates the account (the module invites no account
  that does not exist); `suggestions_user_id` in the well-known; a dry run of
  the migration, then `--apply`. Run before the harness, the migration would
  leave invitations nobody answers: the harness hears only what arrives once
  the listener is in its namespace.

## D114. Twake Space shows the notification of a call for Chat (decided by Clément, 2026-10-08; completes D110)

- The browser refuses notifications to a frame of another origin, even when
  Chat's origin has the permission (checked in Chrome: `denied` in the
  frame, `granted` on the same origin alone). Inside Twake Space, Chat asks
  the page of Space to show the notification of a ringing call and to close
  it when the ring ends: `twake-embed:notification` `{tag, title, body}` and
  `twake-embed:notification-close` `{tag}` (`SpaceNotifier`, chosen at each
  call, the notifier of the browser off Space).
- Asked by Clément after Quentin's review: the notification says the space
  of the room (`resourceId`, the Matrix space, the resource of Chat in
  Space; none for a direct conversation). One frame of Chat serves every
  space: a click opens that space, not the one the frame shows.
- The contract goes into `@linagora/twake-embed` (`notify`,
  `closeNotification`, linagora/twake-libs#21, `resourceId` in #24): Chat
  calls them from `@linagora/twake-embed` 3.5.0 (D126). Twake Space shows them with the
  Notification API, asks the permission at the next click once an app asked,
  and lets the Chat frame play sound (`allow="autoplay"`):
  linagora/twake-space, PR to come with this one.
- Until Twake Space reads them, the messages are dropped: the frame still
  rings and floats its dialog (D110).
- Analytics: none.

## D115. A public channel has a public page (decided by Clément, 2026-10-08; updates D112; updated by D388, 2026-10-23)

> Since D388 a room with a public page is also published in the room
> directory.

Asked by Clément: his public broadcast channel « Test » had no « Copy the
public link ». A public channel (`public_chat`: anyone may join) keeps its
history to its members, so D112 gave it no page.

- **A room anyone may join has a public page**, as a room whose history is
  `world_readable`: anyone could join it and read it anyway. A private room,
  an encrypted one and a space still have none.
- ToM serves it (`public-pages`, ToM-Server #18: `join_rules` `public` passes
  its gate, for pages, media and sitemap); the client shows the two buttons
  of D112 for it (`Room.isOpenToAll`, `publicPagePath`).

## D116. A link to a room of Meet opens in the call window of Twake Space (decided by Clément, 2026-10-08)

Asked by Clément after the review of #237.

- **In the frame of Twake Space, a link to a room of the Meet of this
  deployment** (`app.meet` of the well-known), in a message or in the shared
  links of a room, asks Space to open it in its floating call window
  (`openPip` of `@linagora/twake-embed`), instead of a new tab.
- **A click that asks for a new tab or window** (Ctrl, Cmd, Shift, Alt, a
  button other than the left one) stays the browser's, as does the address of
  Meet without a room. Off Twake Space, and for any other link, nothing
  changes.

## D126. The notifications of the apps first, a notification center on top (decided by Clément, 2026-10-08; completes D114)

Quentin asked for a notification center common to the apps of Twake Space
before each app sends its own. Decided: the contract of D114 is its first
brick and ships now. `notify({ tag, title, body, resourceId? })` of
`@linagora/twake-embed` (3.5.0) takes optional fields, so what the center
adds never breaks Chat or Mail: the list or bell in Space, the click
opening the space of `resourceId`, then a push from the server for a
Space that is closed (a work of its own). Chat calls `notify` and
`closeNotification` instead of posting the messages by hand.

## D129. The Chat tab of a space is its General room (decided by Clément, 2026-10-08; updates D39 and D117)

Twake Space talks in one channel of a space, General, which ToM-Bridge
creates in its Matrix space (`#twake-space-<space id>-general`). Twake Chat
reaches the other channels of the space; Twake Space does not.

- `/embed/rooms/<space id>`, what Twake Space frames, shows the General room
  of the space (`findSpaceGeneral`, `src/domain/room.ts`); the space itself
  while the bridge has not made one. The URL keeps the id of the space.
- The badge of the space counts General only (or the space without it):
  the other channels, reached from Chat, count in none.

## D131. A call is held by one page of a device, and a vanished page leaves its call (asked by Clément, 2026-10-09; completes D25, D127)

Seen on the dev cluster (2026-10-08, « Product launch »): rings went on after
the call, and a click on the camera of a room whose call had just ended
started a new encrypted call that rang twelve people. The Synapse of the
dev cluster has no delayed events (MSC4140, `docs/deploy-calls.md`): the
membership of a page that closes or crashes mid-call stays up to 4 h, and
no new call of that room rings. Clément: only lasting fixes, no hand patch
of the cluster.

- **Answer**: a call that ended before the click is not joined (answering
  would start one of its own, encrypted, ringing everyone); the ring goes.
- **One page per device**: every tab and frame of a device shares one
  Matrix client and one LiveKit identity, and LiveKit drops the older
  connection. Joining a call this device holds from another page is refused
  (`joined_elsewhere`), the first page stays in the call.
- **Left-over membership**: at start, the device ends the memberships of
  its own in calls it is not in (`MatrixCalls`). Those of other devices end
  when they start again, or within seconds once the homeserver has
  `max_event_delay_duration`, which stays the fix of the server side.

## D132. The other member of an encrypted direct conversation accepts the assistant first, or it never comes (decided by Clément, 2026-10-09; updates D128)

D128 let the owner invite their assistant after a warning, the other member
seeing it and able to remove it. The other member now decides before: the
assistant comes in only once they accepted, and never if they refuse.

- « Invite the assistant » warns its owner, then writes a request:
  `app.twake.chat.assistant_request`, keyed by the user who asks,
  `{assistant_id, requested, ts}`. The header shows « Waiting for their
  agreement ». No invitation goes out.
- The other member sees, in the conversation, who asks, what the assistant
  would read and for whom, with « Accept » and « Refuse ». Their answer is
  `app.twake.chat.assistant_consent`, keyed by them, `{answers: {<assistant
id>: {accepted, ts}}, assistant_id, accepted, ts}`: one answer per
  assistant, so that a yes to one assistant never withdraws another, with the
  answer just given also written flat for a reader that has not learned the
  map (an older harness image, which reads `{assistant_id, accepted, ts}`).
  A key that is a user id is accepted by the homeserver from that user only:
  no one answers in the name of another. The homeserver keeps one consent
  event per member, so the client merges an answer into that member's own
  (`buildAnswerContent`, D156), reading back the former content first. `ts` makes
  each one a new event, as the homeserver keeps the former one when the
  content is the same.
- The rule, the same in Chat and in the harness: the assistant may come in
  only when every other member answered yes after the request
  (`assistantConsentStatus`). An answer older than the request answered an
  older one; the requester's own answer counts for nothing.
- Once the other member accepted, the client of the owner invites the
  assistant (a later opening of the conversation when the owner is away).
  A refusal withdraws an invitation already sent. In the conversation, both
  see that the assistant reads it, for whom, with « Remove »: its owner
  withdraws the request, the other member refuses, so that it comes back
  only through a new request and a new yes.
- A direct conversation where the other member may not write that state (a
  `private_chat` of another client, the invitee at level 0) keeps the
  request waiting: the assistant never comes in.
- The harness applies the same rule before it stays, and leaves once the
  other member refuses (twake-harness #124).
- Analytics: `assistant_requested`, `assistant_request_answered`,
  `assistant_removed`, and their failures.

## D137. A notification of Chat opens Chat, one of Chat inside Twake Space opens the space (decided by Clément, 2026-10-09; completes D70, D114)

« Une notification chat dans chat doit ouvrir chat, une notification chat dans space doit ouvrir le space. »

- Chat alone: as before (D70), the tab and the push worker notify, and a
  click opens the room in Chat.
- Inside a visible Twake Space, the frame notifies the messages that arrive
  elsewhere as it does the calls (D114): Twake Space shows them, with the
  space of the room (`spaceOfRoom`: the room itself for a space, else its
  first parent) as `resourceId`, and a click opens that space. The push
  worker leaves a push to any visible window of the app, the frames of
  Space included.
- Limits: with Space hidden, the frame stays quiet (Space and the worker
  would show it twice: two origins, no shared tag) and the worker
  notifies; its click opens Chat alone, as Space has no message yet to
  open a resource on the app's request. With Chat alone and Space both
  visible, each notifies once. Follow-up in linagora/twake-space-chat#276.
- Analytics: none.

## D142. The assistant comes into an encrypted channel too, once every other member accepted (decided by Clément, 2026-10-09; extends D132)

- « Invite the assistant » shows in the header of any encrypted room its
  user owns, a channel as well as a direct conversation, with the same
  warning and the same request (D132). Every other member sees « Accept » /
  « Refuse »; the assistant comes in only once each of them answered yes
  after the request, and never if one refuses.
- A member who comes in later, joined or invited, without a yes makes the
  assistant leave at once; it comes back once that member accepts too. In a
  busy channel this asks often: it is what Clément chose.
- Bots and the assistants someone asked for ask no yes and give none
  (`peopleOf`). Several members may each bring their own assistant.
- Any member must be able to answer: a channel Chat opens lets every member
  write `app.twake.chat.assistant_consent`, and a request in an older room
  first sets that level to 0 (its owner may).
- The harness applies the same rule (twake-harness #129).

## D144. The frame of Twake Space keeps its one room (decided by Clément, 2026-10-09; completes D39)

- A user reached the rail and the Settings of Chat inside the Chat tab of a
  space: links (« Message » of a profile, a link to a room, a forward, a
  replaced room, the channels of a space) went to `/rooms/…`, which draws
  the frame of Chat.
- A page loaded under `/embed/` never leaves it (`StayInFrame` in
  `RoomsScreen`). A link to another room opens it in a new tab of Chat:
  Space cannot be asked to show a room. Any other path of Chat goes back to
  the room of the frame, under the id Space framed (never that of its
  General: Space would read another resource and load the frame again).

## D156. A member answers each assistant on its own (decided by Clément, 2026-10-09; completes D132 and D142)

The answer of a member was one state event keyed by them, for one
assistant: in a channel of three people or more, a yes to the assistant of
a second member took back the yes to the first, which left without a word.
The assistant of a person never reads the calendar of another, so each
member must be able to bring theirs.

- `app.twake.chat.assistant_consent`, still keyed by the member who answers,
  holds one answer per assistant: `{"answers": {"<assistant>": {"accepted":
true|false, "ts": …}}}`. Chat keeps the others when it writes one.
- The answer just given has no `ts`: its event dates it, by the clock of
  the server, never by that of the device. An answer kept from an earlier
  event keeps that date in `ts`. An entry is never read later than its
  event.
- Chat builds the answers on the copy of the homeserver (`format=event` of
  Synapse, which gives the time of the event), one answer after the other:
  a copy the sync has not updated would put back an answer taken back. Two
  devices answering at the same instant can still lose one answer.
- The fields of a single answer (`assistant_id`, `accepted`, `ts`) still name
  the answer just given, for the harness of before, and are read when
  `answers` is missing.
- The harness reads the same (twake-harness #129).

## D157. « Copy link » gives the link of the message where it was copied (asked by Quentin, 2026-10-09)

A matrix.to link only redirects to a Matrix client: it did not bring the
user to the message. Copied from Twake Chat, the link opens the message in
Twake Chat, `<origin>/rooms/<room>?event=<message>` (`?event=` of D15).
Sent in a message, such a link opens the message in place, as a matrix.to
link does (`parsePermalink` with the origin of the app).

- It is no longer a Matrix permalink: Element or a mobile client open it
  as a web page. Chosen by Quentin: the link follows the app of whoever
  copies it.

- Copied inside Twake Space, it should open the message in the Chat tab of
  the space (`/spaces/<space>/chat?event=<message>`, which Twake Space
  passes to the frame). The frame knows the origin of Twake Space, not the
  id of the space in its address: until Twake Space gives it, the link is
  the one of Twake Chat.

## D158. The frame rules of ADR 010 in the Chat tab (asked by Quentin, 2026-10-10; completes D99 and D111)

ADR 010 of Twake Space sets how an app fills the tab Space gives it.

- The page is the `background.paper` of the theme and nothing else: inside
  Space the conversation and the side pane are no longer cards on grey,
  the room has no grey behind its messages, and the head of the info
  (`DetailHero`) is on the same paper, its tiles and cards outlined, in
  both schemes.
- What scrolls (the timeline, the side pane) keeps 16 px from the edges of
  the frame, the messages at its edge; 16 px below the tabs is the padding
  of the timeline. The composer touches the bottom edge.
- The open side pane is set apart from the conversation by a 1 px line in
  the divider of the theme, as Twake Space between its Feed and its
  members panel.
- The dialogs of the intents (`IntentDialog`: the picker of Drive, the
  composer of Mail) go to the overlay as the others (D111): they cover the
  window and are centred on it. The service posts to the window its frame
  is in, the overlay; cozy-interapp listens on the window of the app only,
  so the messages of the intent, from its own frame only, are passed on to
  it while it runs (`relayIntentMessages`), as Twake Mail listens on the
  window of its picker.
- Still in the frame: the verification of a device, and any dialog while a
  call takes the page (`claimPage`, D111).
- The backdrop stays the default of MUI: its colour is an open question of
  the ADR.

## D160. Meet gives the token of a call to applications only, under its own scope (review of Quentin, applied on Clément's order, 2026-10-12; completes D30; updated by D387, 2026-10-22)

> Since D387 the caller is twake-chat-side-service, not ToM: its
> application, not `tom`, holds the scope and owns the rooms; the fork stays
> linto-ai/meet, and the token lives 6 h.

The route ToM calls on Meet for the LiveKit token of a call
(`rooms/{id}/livekit-token/`, F1 of D30) was open to anyone holding
`rooms:retrieve`, the OIDC token of a user included, and gave the role and the
identity the caller asked for. Fixed in the fork (linto-ai/meet #6):

- **Applications only, scope `rooms:livekit_token`.** The application `tom`
  of every Meet needs that scope (`e2e/docker/meet/seed.py`,
  `docs/deploy-calls.md`); without it Meet answers 403 and ToM signs the
  tokens itself (degraded mode: no recording, captions nor raised hands;
  since D179, no call).
- **The identity is `@user:server:device`**, nothing else: what ToM sends.
- **The `sub` stays** (ToM still sends it): the deliveries of Meet to Twake
  Drive find the user by it. A value Meet refuses is logged there, and the
  call goes on.
- **Only the rooms the application created.** Meet keeps which application
  created a room (`created_by_application`); any other room answers 404 on
  that route, so a leaked secret of ToM opens no room people made in Meet.
  ToM keeps a room that answers 404 and signs the token itself for it
  (ToM-Server #26; it forgot the room before, and split the call going
  on): the call stays whole, without the functions of Meet. Replaced by
  D179: a room Meet refuses is replaced. So the rooms
  ToM made before that rule are given to its application when the
  corrected Meet is deployed (`docs/deploy-calls.md`).
- **The token lives one hour** (`APPLICATION_LIVEKIT_TOKEN_TTL_SECONDS` of
  Meet; it was 6 h, the default of the SDK). LiveKit checks it when a
  participant connects only, so a call lasts longer than it. Chat uses it
  for every action of Meet during the call: once it is over, Chat asks ToM
  a new one before the action (`calls.ts`, `act`), and takes it only when
  it is for the same room of Meet. Whoever was removed from the Matrix room
  gets none: an hour at most after that, they can neither come back in the
  call nor record it.
- The own tokens of ToM (degraded mode, `token_ttl_seconds`) still live
  6 h. Gone with D179: ToM signs no token.
- **Order of a deployment** (Clément, 2026-10-12): Chat with Meet, never
  after it (an older Chat cannot stop a recording once its token is over);
  ToM with #26; the scope given to the application `tom`; then its former
  rooms.

## D164. No « Ask my assistant » inside Twake Space (feedback TWAKE-SPACE-D, issue #242, 2026-10-13; completes D74 and D144)

Twake Space has its own assistant panel, and the request opened the room
of the assistant, which a page under `/embed/` never shows (D144): the
message left, and the tab that should open was blocked. Under `/embed/`
neither the menu item nor the quick button is offered.

## D173. A thread keeps its window: no side panel (decided by Clément, 2026-10-13; confirms D3, closes issue #248)

Issue #248 asked for the thread in the right side panel, as the mockup
« Threads v2 ». Kept as D3: during the hackathon a user asked for this
window, because the thread took too much room in the panel. The window
folds, stays open while the user moves to another room, and closes.

## D178. The public web page of a room is an explicit opt-in (decided by Clément, 2026-10-14; question 26 of the review of ToM-Server#6; replaces the rule of D112 and D115 on which rooms have a page; updated by D388, 2026-10-23)

> Since D896 an open Broadcast is created with the page off (« Creation » below no longer holds).

> Since D388 a page also needs a room open to all (join rule `public`), the
> room is in the room directory while its page is on, and the service of the
> pages, not ToM, lists it in its sitemap.

A room has a public web page, and ToM lists it in its sitemap, only when all
three hold: its history is `world_readable`, it is not encrypted, and it
carries the state event `app.twake.chat.public_page` (state_key `""`) with
`{ "enabled": true }`. A room merely open to join has none (ToM-Server#27).

- **Chat**: `Room.hasPublicPage` reads the event (it is in `REQUIRED_STATE`);
  `publicPagePath` returns no link without it, so the info, the settings and
  the empty channel of a Broadcast show the link only then
  (`canHavePublicPage`, `usePublicLink`).
- **Switch** « Public web page » in the info of the room, as the GIF switch
  (D146): for the owner only (state needs the top level), hidden for a direct
  chat, an encrypted room, a space or a room whose history is not
  `world_readable`. Turned on, its text says the messages are readable on the
  web and can be indexed by search engines. Events `channel_public_page_*`.
- **Creation**: an open Broadcast is created with the event on (its creator
  chose a public page); rooms made by the app give that state event to
  owners only.
- Open Broadcasts made before this keep a history `world_readable` but have
  no page until their owner turns the switch on.

## D179. Calls need Meet: ToM signs no token (decided by Clément, 2026-10-13; question 22 of the review of ToM-Server#6; withdraws D-d of D30; updated by D387, 2026-10-22)

> Since D387 twake-chat-side-service, not ToM, serves `/sfu/get`; it
> signs no token either.

Without Meet there is no call. An outage of Meet is temporary and people
find another way to call; the fallback cost more than it gave: ToM held
the LiveKit secret, which signs a token for any room, a late joiner could
land in another LiveKit room than the others, and the moderators lost
their role without a word (Clément).

- **`sfu/get` answers an error and no token** when Meet is down or refuses
  (502) or when `visio` is off (404) (ToM-Server #28). ToM has no
  `livekit` section any more: no API key nor secret, no `token_ttl_seconds`.
- **The URL of LiveKit comes from Meet.** ToM passes on the `url` Meet
  answers, so the LiveKit URL configured in Meet is the one the browsers
  reach (`docs/deploy-calls.md`; issue #381 on the e2e stack).
- **The Meet room of a Matrix room is a row** of `visio_call_rooms` in the
  database of ToM, shared by its replicas and kept across restarts; Meet
  names its rooms itself. A room Meet refuses with its JSON 404 (gone, or
  made by another application) is replaced once; an HTML 404 (a Meet
  without the route) keeps it (ToM-Server #28, #31).
- Chat changes nothing: any refused token is `token_failed`
  (`MatrixCalls.ts`), « The call server refused the call. Try again in a
  moment. »

## D196. A map from the components of src/ds/ to those of Figma (asked by Clément, 2026-10-15)

- The components of the app must move onto the design system, and many in
  Figma are not in twake-mui yet. Finding which Figma component a React
  one stands for is visual work: it is done once, then written down.
- `src/ds/figma-map.json` has one entry per folder of `src/ds/`: `todo`,
  `mapped` (library, `componentKey` or `componentSetKey`, name) or
  `no-figma`. A key, not a node id: it is the same in every file using
  the library. A test fails when a folder has no entry, for people and
  Claude alike, where a Claude Code hook would stop Claude alone.
- Not Code Connect for now: it needs an Organization plan and its map of
  the file is empty. The JSON can be pushed to it later.
- The reference is Library Twake (`6Sf5ux54xWxOjwN3j7gL78`), the library
  twake-mui follows, not Twake [Matrix] whose components the mockups use.
- How to fill it: `docs/twake-mui-gaps.md`, « Figma map ». The rows of
  shared components move to twake-ui with the components.

## D203. Encryption is a choice, at creation and later; a direct conversation starts in the clear (asked by Clément, 2026-10-16; reverses the first point of D140, updates D17, D104, D187)

- **At creation**: a group keeps its « End-to-end encryption » switch, off by
  default (D187). A direct conversation opens at a click on a person, with no
  form: it starts in the clear. Only the room of the assistant stays
  encrypted from its creation, as its device is trusted on ToM's word (D98).
- **Later**: the pen of the info (D104) has the same switch, for a group and
  for a direct conversation. Matrix cannot turn encryption off, so the switch
  only turns it on, says it is for good, and stays on and greyed once on. In a
  direct conversation the pen shows that switch alone (its name and picture
  stay those of the other person) and only while it is in the clear.
- **Who**: whoever may send `m.room.encryption`, never in a public room nor
  in one whose history is `world_readable` (encrypted or public, never both,
  D187).
- **Synapse module**: it no longer adds `m.room.encryption` to every direct
  conversation; `encrypt-directs.mjs`, the migration of D140, is gone. The
  listener of D113 is still never invited to a direct conversation.
- **Assistant**: in a direct conversation in the clear, the owner still asks
  the other person first (D132), as in an encrypted one. The Scribe follows
  the encryption, not the kind: hidden in an encrypted direct conversation
  only, as before.

## D210. Tokens go only to https services (asked by Clément, 2026-10-16; updates D11, security audit of 2026-10-16, finding 6)

> Its closed `connect-src` and the read of the well-known at start are reversed by D385; the full text is in `docs/decisions-archive.md`.

- `isServiceUrl` (`src/domain/serviceUrl.ts`): `https:`, or `http:` on
  `localhost` / `127.0.0.1` only (dev, e2e stack). Every URL of the
  well-known (ToM, identity servers, LiveKit, Meet) and `ANALYTICS_URL`,
  `TWAKE_PROXY_URL`, `TWAKE_DRIVE_URL`, `SSO_URL` must pass it, otherwise the
  service is absent.

## D212. The assistant's device is trusted only when signed by the key ToM attests (asked by Clément, 2026-10-16; updates D98, D151; security audit finding 5; updated by D386, 2026-10-23)

> Since D386 the master key comes from twake-harness, not from ToM; the
> rule does not change.

`saveTrustedDevice` used to mark the device of the bot verified as soon as
the master key it publishes was the one ToM attests and the device was
tracked. Whoever held the bot account, or a compromised homeserver, could add
a device the master key never signed, and the client would trust it and
approve the identity change on the same word.

Now the device must also be signed by the self-signing key of the bot
(`getDeviceVerificationStatus(...).signedByOwner`, checked by the Rust crypto
against the master key the homeserver publishes, which must be ToM's).
Otherwise the error is `device_unsigned` after the usual wait for the sync:

- « My assistant » still opens the room, with no « Verified by Twake » badge
  and no trust written.
- `watchMyAssistantKeys` approves an identity change only after
  `saveTrustedDevice` succeeded, so an unsigned device leaves the warning.

ToM must keep signing the device it gives (`deviceId`) with the self-signing
key of the bot, which `e2e/scripts/hermes-identity.mjs` already does.

## D214. Error reports and logs carry no Matrix id (asked by Clément, 2026-10-16; updates D40)

Security audit of 2026-10-16 (low findings):

- Sentry drops the `console` breadcrumbs and redacts, in the URLs of the
  other breadcrumbs (`url`, `from`, `to`) and in `event.request.url`, the
  room ids, user ids, event ids, `loginToken` and `access_token`
  (`adapters/sentry/scrub.ts`). The consent filter still runs first.
- In production builds the SDK client gets `quietLogger`: warnings and
  errors only, where the SDK logs everything at debug by default.
- `.gitignore` covers `e2e/.e2e-*/`, `.worktrees/` and `.claude/worktrees/`.

## D211. No link preview in an encrypted room (asked by Clément, security audit of 2026-10-16, finding 3; updates the hover preview of web links, 94f51a7)

Clément: the preview of a link asks the homeserver (`/preview_url`), which
then learns the URLs of an end-to-end encrypted room.

- `ChatApp.attachments.fetchLinkPreview` takes the room, and
  `MatrixChatRepository.fetchLinkPreview` answers `null` without any request
  when the room is encrypted, or unknown. The gate is where every caller
  passes, so a new one cannot forget it.
- No hover preview in an encrypted room (`MessageItem`). The Links tab lists
  its links without preview: the URL is the title.

## D217. A sign-in link is accepted only by the tab that asked for it (asked by Clément, security audit of 2026-10-16, finding 2; updates D4)

Clément: any `loginToken` in `/callback?loginToken=X` was exchanged, so a
link sent to a victim signed them into the account of the attacker (login
CSRF).

- `redirectToSso` (the button, the auto sign-in, the soft logout) asks for
  `/callback?state=<uuid>`; the state is kept in the `sessionStorage` of the
  tab (`src/app/ssoState.ts`). Synapse keeps the query and adds `loginToken`.
- `bootstrap` spends the state on the callback, once. Without the same state
  the token is never exchanged: the login screen says « This sign-in link was
  not asked for in this tab » (`login.rejected`).
- The embed sign-in (`/embed/callback`, its own `state=embed-…`) is unchanged.

## D213. Media shown only under a safe type; SVG is a file (asked by Clément, 2026-10-16)

Security audit of 2026-10-16, finding 4: a blob URL is of our origin and
takes the MIME type the sender chose. An SVG with a script, opened in a
tab, would run next to the worker, the session and the keys.

- `blobSafeMimeType` (`domain/attachment.ts`) keeps a type only from an
  allow-list of images, videos and sounds that run nothing (as Element's
  `getBlobSafeMimeType`); anything else, SVG and HTML included, becomes
  `application/octet-stream`. Parameters and case are ignored.
- Every blob made from a file of the server or a sender goes through it:
  the preview of a message, the media of the homeserver (`useMediaUrl`)
  and the download (`downloadAttachment`, which keeps the file name).
  Blobs of the user's own files (picture picked, voice recorded, staged
  preview) keep their type: no one else chose it.
- `image/svg+xml` is a `file` (`computeAttachmentKind`), so it never shows
  as an inline image, in an album, in the viewer or in the Media tab;
  `isPreviewable` refuses it too.

## D389. SVG shown as a picture, drawn as a PNG (2026-10-23; updates D213)

Clément: an `.svg` shown only as a download chip. It is now an `image`
(`computeAttachmentKind`, `isPreviewable`): the timeline, the viewer and the
Media tab show it. A script can hide in an SVG, so the SVG is never what the
page keeps: `useAttachmentPreview` decrypts the file as any other, loads it
in an `<img>` from a blob URL (no script runs there), draws it on a canvas,
revokes that URL at once and keeps a PNG blob (at least 512 px on its long
side). « Open image in a new tab » thus reaches a PNG, never an SVG of our
origin. The download is unchanged (`blobSafeMimeType`: octet-stream). The
SVG is never inline, in an `<object>`, an `<iframe>` or `innerHTML`.
PDF: already opened in the viewer by the browser (#655); see the CSP below.

## D216. A later member cannot downgrade a call, nor bring the suggestions into an encrypted room (asked by Clément, 2026-10-16; updates D102, D203)

Security audit of 2026-10-16 (low findings):

- **Suggestions**: `setChannelSuggestions` refuses to invite the listener in
  an encrypted room (`encrypted`), not only in the UI (D102). When
  `encryptRoom` turns encryption on (D203) and the listener is a member, it
  is removed in the same use case, after the encryption event is sent.
- **Call encryption**: the flag `app.twake.encrypted` is the one of the
  oldest membership that carries it (`created_ts`, then the event time), no
  longer the first in state order, so a later member cannot turn the call to
  clear for those who join after. Limit: `created_ts` is written by the
  member itself.
- **Bidi**: U+202A-202E and U+2066-2069 are stripped (`stripBidi`) from
  attachment file names, room names, heroes and the names of members and
  senders read in the adapter.
- **Not done**: `BOT_ID_PATTERN` still matches `@bot_` / `@hermes_` on any
  server. Restricting it to the own homeserver needs the server name in
  `parseContactMatches`, `isBotMember` and `normalizeSlidingSyncRoom`, and
  would stop hiding bots of federated rooms: a separate change.

## D215. Scribe stays off in an encrypted room unless its owner turns it on (asked by Clément, 2026-10-16; updates D73)

D73 only hid the Scribe in an encrypted direct room, and by a prop of the
screen: an encrypted channel, and the composer of every thread, still sent the
draft to the AI of the workplace stack, outside the end-to-end encryption.

- **Rule**: in an encrypted room the Scribe is off, unless the room is not
  direct and its owner turned it on. An encrypted direct room never offers it,
  whatever the state. A room in the clear is unchanged. `offersScribe(room)`
  (`src/domain/room.ts`) says it.
- **Switch**: the state event `app.twake.chat.scribe` (`{ "enabled": true }`,
  state key `""`), read with the room list (`REQUIRED_STATE`, `Room.scribeOn`),
  written by `ChatApp.rooms.setChannelScribe` like the GIFs of D146 (same power
  level: the screen offers it to the owner, `isRoomOwner`; Synapse refuses
  nothing more). The section « Writing help (Scribe) » of the room info
  (`ui/RoomScribeSection`) shows for an encrypted channel when the app has a
  Scribe: everyone reads it, only the owner toggles. On, it says a draft a
  member rewrites leaves the encryption and goes to the AI of the
  organisation's workplace, one text at a time.
- **Gate**: the screens hide the chip and the options of rooms that do not offer
  it (main composer and thread composer), but the real gate is the port:
  `app.scribe` is wrapped (`makeGuardedScribe`), and
  `rewrite(roomId, prompt, text)` looks the room up and fails with
  `scribe_not_offered` when it does not offer the Scribe, or is unknown.
- **Notice**: in an encrypted room where it is on, the options of the Scribe
  end with one grey line, « Sent outside the encryption to <host> », the host
  of the workplace stack.
- Analytics: `channel_scribe_enabled`, `channel_scribe_disabled`,
  `channel_scribe_toggle_failed`.
- Twake Chat only: another client still lets a member write the state if its
  power level allows it, and nothing stops a member from pasting a draft into
  another tool.

## D218. The keys of the device are sealed at rest (asked by Clément, 2026-10-16; updates D21, D72; security audit finding 1)

The Rust crypto store (the Olm account, the Megolm sessions, the cross-signing
keys, the backup key) rested in clear in IndexedDB. Now it is encrypted, as
Element Web does, with a key kept beside the session.

- **The key.** 32 random bytes per `(user, device)`, made when a device starts
  with no store, by the owner of the keys store (the lock of D19, so two tabs
  never make two). They are wrapped with AES-GCM by the non-extractable key
  of the session vault (D72), the user and device being the authenticated
  data, and kept in the vault (`store-key:...`,
  `persistentSession.ts`). They go raw, as `storageKey`, to `initRustCrypto`,
  which derives its own key, and are zeroed once the store is open. Element
  makes one `CryptoKey` per pickle key; here one key of the browser wraps the
  session and every device key: the same security class. A saved key that
  cannot be opened fails the start visibly; the store is never opened without
  a key once one exists, and never falls back to a clear store.
- **The search index** (D21) takes a key derived from it (HKDF, its own
  label); database version 3 drops the old index, which is a cache.
- **What it protects**: a copy of the IndexedDB files alone (a backup, a
  disk image, a forensic read of the files). **What it does not**: a copy of
  the whole profile opened in the same browser (the wrapping key and the
  wrapped key travel together), a script in the page or the worker (XSS), and
  the recovery key of ToM (D14). A device the server revoked keeps its store
  readable by whoever holds the profile; the keys of that device are useless
  for new messages, not for the ones it already read.
- **Sign-out and hard logout** delete the key first, then the stores. A soft
  logout keeps both. Before, `clearStores()` was called without the prefix of
  the device and left the crypto store behind: it now names it.
- **An old clear store becomes a new device, never a wipe.** The Rust SDK
  cannot put a key on a store that has none, and wiping it under the same
  device id would make new identity keys that the other devices refuse. When
  a device starts with no saved key but a crypto store exists
  (`indexedDB.databases()`), the old store is opened once more and its key
  backup brought up to date (`KeyBackupSessionsRemaining` is 0, 20 s at most).
  Then the device is signed out on the server (`/logout`), its stores
  deleted, its id forgotten, and the page signs in again: silently with the
  SSO session (standalone: straight to the SSO, in the frame of Twake Space:
  the hidden frame), without an end reason or a pause of the automatic
  sign-in. The new device is verified from ToM (D14) and restores the
  backup, so the user loses nothing but sees one more device in the list.
  When there is no backup, or it lags, nothing is touched: the old store
  stays in use, without a key, and goes at the next sign-out; the next
  sign-in is a new device with a key. A browser without `databases()` (Firefox
  before 126) takes every store for new: an old clear one then fails to open,
  visibly.
- **A key that cannot be opened** (the key of the browser was replaced, the
  D72 race) loses the keys of that device for good: the device is signed out
  when it still can be, its stores deleted, and the page signs in again on a
  new device like above, instead of hanging on a failed start.
- Stores orphaned by earlier sign-outs (see above) stay in clear on disk;
  this change does not sweep them.
- A browser that refuses the storage keeps the store as it is for the life
  of the page, as D72 does for the session.
- **Next step (not done here):** the OAuth 2.0 API of the Matrix spec (v1.15),
  served by the Matrix Authentication Service, for the lifetime of tokens
  (short access tokens, refresh, real revocation). The crypto store key does
  not depend on it.

## D245. The brand colours of twake-mui, without the AA shades (asked by Clément, 2026-10-20; reverses D23)

The design review V2 of Swann Maillard (Twake Notes, 2026-10-20) found the
blue, the red and the shapes of Chat off the Library Twake: the primary is
`#0A84FF`, the destructive red is the error of the palette. Clément chose the
brand colours everywhere over the AA shades of D23.

- `src/app/theme.ts` sets no palette in either scheme: primary, error,
  success, warning and secondary text are those of twake-mui.
- Its other overrides that departed from the library go too: the 12 px
  corners of every button, the slim switch, the darker edge of a text field
  (idle neutral, primary on focus, as twake-mui draws it) and the grey of a
  notice.
- axe keeps every WCAG and best-practice rule but `color-contrast`
  (`e2e/tests/a11y.ts`): the brand blue is 3.6:1 on white, below the 4.5:1
  of AA, so Chat no longer passes AA on colours.

## D248. Every invitation is accepted at once, and a ban asks for no reason (asked by Clément, 2026-10-20; updates D235, D240)

Clément: « Pas besoin de raison pour le ban »; « les demandes messages semblent
toujours pas en auto acceptation… on devrait auto accepter ».

- **Invitations**: `acceptInvites` (was `acceptDirectInvites`, run by
  `LiveUpdates` at start and on each update) joins every invitation: direct,
  group and space. Never one from a person the user ignores or blocked (D186).
  The « Invitations » section of the room list, with its Join / Decline,
  is gone (`InvitesSection`, `InviteList`); the follow requests of a Broadcast
  keep `InviteRow`.
- **Unread** (updates D240): the receipt the SDK invents at the join is ignored
  in a direct room and now in any room whose own join event follows an
  invitation (`unsigned.prev_content.membership` is `invite`), so the history
  of a group joined by invitation counts as unread. A room joined by choice
  reads its earlier history as read, as before. Ceiling: a later change of the
  user's name or avatar rewrites the member event and the room then reads as
  joined by choice.
- **Ban**: asks for no reason. `banMember(roomId, userId, input)` and
  `saveMemberBan(roomId, userId)` lose their reason; the reason of a ban
  someone else gave is still shown in the archive of the room.
- **Members** (asked by Clément, 2026-10-20): the « … » menu of each member in
  room info › Members is removed, with Ban, Transfer ownership and their
  dialogs (`ReasonDialog` stays for the other callers). No other entry
  reaches them: the use cases stay in `ChatApp.members`, « Unban » and the
  remove button stay in the list.

## D252. Bans show only behind a switch of the well-known (asked by Clément, 2026-10-20; updates D248)

- **Switch**: `app.twake.chat.enable_bans` in the well-known of the homeserver,
  read by `discoverTwakeServices` (`TwakeServices.bansEnabled`, `ChatApp.bansEnabled`).
  Off unless it is exactly `true`. It is for B2C.
- **Off** (default): no ban in the members of a room, no « Banned » section, no
  Unban. The told-you-were-banned screen (`RoomUnavailable`) stays.
- **On**: a Ban icon beside the remove one on a member row, by the rights rule
  `canBanMember`, with a confirmation and no reason (as D248), and the « Banned »
  section with Unban. The use cases `banMember` / `unbanMember` are unchanged.

## D269. Resetting the identity destroys nothing before the server accepts it (asked by Clément, 2026-10-20; completes D14)

- « Reset your identity » makes the new cross-signing identity first, the
  one step where the server asks the user to sign in again. Meanwhile the
  secret storage is only set aside (its secrets stay), and put back if the
  server refuses; the key that opens it also puts it back when the tab
  closed in between. The secret storage and the key backup are replaced
  only once the server accepts. Before,
  `resetEncryption` of the SDK deleted the backup and the secret storage
  first: a sign-in refused or a popup cut (the COOP of #350) left an account
  that no device and no key could unlock.
- The key of the old identity is removed from ToM before the new one is
  kept: ToM never replaces a key, and the next device read the old one.
- A popup of the SSO that closes is no longer a refusal by itself: the
  request is replayed with its session, and the server says whether the
  user signed in (a page that lost its opener cannot tell the app).
- A refused re-authentication reads « Your identity was not confirmed… »,
  no longer « An error occurred ».

## D298. Dialogs close with the X in their corner, the footer holds the action (asked by Swann, 2026-10-21; updates D257)

Review V4, point 2: no « Close » / « Cancel » button beside the action. Every dialog has the X at the top right (`ui/ClosableDialogTitle`, an `IconAction` named « Close », beside the heading so the heading alone names the dialog); the footer keeps its actions only. A confirm is one action plus the X. Kept: « Decline » of an incoming verification (a real answer, not a way out).
## D302. The name given to a contact shows everywhere (asked by Clément, 2026-10-21; completes D233)

- The name a user gives a person in « Edit » (address book of ToM) now shows
  in the room list, the header and the senders of messages, not only in the
  info panel. `ChatApp` reads it (`contactNames`, at most once a minute,
  reset by a change) and `fetchRoomList` / `fetchChatView` apply it;
  `Room.directUserId` and `RoomInfo.directUserId` (from `m.direct`) say whose
  name a direct room takes.
- « Edit » is offered for any direct conversation: a person not in the
  address book is added to it under that name.
- Not yet: names inside replies, mentions, reactions and thread summaries.
## D349. Every personalisation choice applies to every screen and component (asked by Clément and Bob, 2026-10-23; updates D328, D321, D250)

- Source: Clément, 2026-10-23: the « Add people » step and the Contacts page
  stayed large in Compact; « every personalisation choice applies to every
  screen, every page, every component », through shared components.
- Rule: a list, a row or a card reads the density of `ds/Density`
  (`useDense`) and the avatar sizes of the room list (`roomAvatarSize`);
  a time reads the clock of the settings (`formatTime` with its `clock`).
  This reverses « Dialogs keep their spacing » of D328.
  Bob, 2026-10-23: the details of some people were blue; « Next » took the
  whole width.
- `ui/ContactRow`, the one row of a person (Contacts tab, Create page,
  `PeopleSelect` of « Add people », Add members, Assign roles), reads
  `useDense` (D328): the avatar of the room list (48 px, 32 px in Compact,
  `roomAvatarSize`), and in Compact one line under the name, as a
  conversation of the list (the last activity, else the e-mail or the id);
  the Matrix id and the e-mail on their own lines only in Comfortable. The
  56 px avatar of D321 goes. `ds/ListRows` drops the line between rows in
  Compact, as the room list. The members and the roles of a room take the
  same avatar sizes.
- Also read the density now: the members (and banned) and the roles of a
  room, the archives, the follow requests of a Broadcast, the rooms of a
  folder, the forward dialog (MUI `dense` and the room list avatars), the
  Activity rows (avatar) and the links of the info (`ds/LinkRow`). The
  Activity times follow the 12/24-hour clock.
- The composer and the voice recording bar: 8 px around in Compact (16 px
  otherwise), the buttons flush in the field, the round Send and microphone
  of 40 px (48 px otherwise), one line of text 28 px high (36 px).
- The blue of « Online » colours the presence only: the id and the e-mail
  of someone online stay grey.
- `ds/PillButton` (« Next », « Create »): the contained button at its own
  width (160 px at least), on the right of the foot of the pane.

## D358. The name given to a contact in mentions, reactions, typing and the lists of people (asked by Bob, 2026-10-23; completes D302)

Bob: « I renamed you, but I still see your default names in autocomplete ».

- The names of D302 now also show in the « @ » suggestions, the members and
  the profile, the call tiles, « Seen by », the reactions, « is typing » (room
  and list), the quote of a reply, the last reply of a thread, pinned and
  searched messages, the Activity and the identity lines. `ChatApp` applies
  them where those use cases answer (`contactNames.ts`: `renamePeople`,
  `renameMessage`, `renameEntries`); the reactions, the quote, the room
  preview and the typing people now carry the user id this needs.
- A search of people (« @ », Add members) finds the person by the name the
  user gave, by their Matrix name (`matrixName`) and by their user id.
- A mention pill in a received message shows the name the reader gave that
  person (`RichText personName`); the text of the event is not rewritten.
- Picking a person after « @ » (or « Mention » on a profile) lists them under
  the contact name but writes their Matrix name into the message
  (`mentionText`): a private name never reaches the other members; each
  reader's pill shows their own name for that person (coordinator,
  2026-10-23).
- Bob saw two profiles of one person: opened from a group (a mention, an
  author: `ProfilePanel`, `?user=`) it showed the Matrix name, the info of
  the direct room the contact name. Both are
  the « Contact info » template (D188) and every entry point already opens
  `?user=`; the names now match. The tiles (« Send a message », « Mention »
  outside a direct room, D197) and « Remove » (a manager, D236) differ by
  design: aligning them is left to Bob and Clément.
- Not yet: the system notifications and the sender names of the Media, Links
  and Files tabs.

## D360. The colour in « Edit » is the colour of the public page, alone (asked by Bob, clarified by Clément, 2026-10-23; updates D350)

Bob, on the « Edit » of a channel: « This screen mixes two types of
settings. Remove the section that describes the public link. »; Clément
crossed out the title « Public page », its help and « Change the cover
image ». Bob also asked that the colour tint the messages and be light;
Clément settled it: the colour is the one of the public web page only, never
a colour of the room in Chat, where every room looks the same.

- **Edit**: under the switch « Public web page », one card « Colour of the
  page », while the room has a public page, for whoever may change the
  settings. No title, no help, no cover button: a cover set before stays on
  the page (saving a colour keeps `cover_url`), it is no longer changed
  from Chat.
- **Palette**: ToM takes any `#rrggbb` in `accent_color` and has no palette
  of its own (default `#2b6cb0`). It paints the accent behind the cover, the
  avatar and the pressed reactions, with white text on them, and as the
  border of the posts; the text of the posts never sits on it. So the light
  pastels Bob asked for would be unreadable there: the dots are the colours
  of the Drive palette on which white text keeps 4.5:1 (8 of 20), as the
  page shows them. Lighter colours need ToM to draw dark text on them first.
  The folders keep the whole palette (`ColorDots` takes a `palette`).
- A colour picked before outside these dots is kept and shows no dot ticked.
## D373. Several Matrix accounts at once, any homeserver (asked by Clément, 2026-10-23; updates D19, D124; reverses « Not in v1 » of the implementation plan)

Updated by D396: lifecycle fixes after the review.

Updated by D395: an added server never gets a token of the deployment.

- Twake Chat holds up to 5 Matrix accounts at once, on one homeserver or
  several, each signed in by the login its homeserver offers (`/login`
  flows of the spec: SSO with the providers of the server, password when
  offered; the OAuth 2.0 API of spec v1.15 last). The plan, in phases, is
  `docs/multi-account-plan.md`.
- An account is its user id: every store, lock and key of an account
  derives from it. No account is privileged: each gets the Twake services
  its own homeserver declares in its well-known (ToM, LiveKit, Meet). The
  first signed in is the default one; the page reopens on the account last
  on screen.
- The services of the deployment (Twake SSO, workplace bar, Drive, Mail,
  scribe, `ANALYTICS_URL`, GIF proxy, public pages) go to the first account
  of the configured homeserver alone; another account never sends them its
  token, and its analytics go to its own ToM, or nowhere.
- One account on screen at a time: the account menu of the app bar lists
  them with what waits in each, and « Add an account »; the settings have
  an « Accounts » section (open, add, sign out of this one, of all), the way
  to them under the bar of the platform. The others keep syncing, joining
  their invitations, notifying and ringing; a click on their notification or
  ring puts that account on screen at the room. The Chat badge, the title
  and the icon of the tab count every account. No account in the URL; a
  notification opened with the tabs closed adds `?account=`, read once.
- Adding an account: a server name, an address or a user id; the
  well-known, `/versions`, then the flows of `/login`. SSO in a popup, one
  button per provider of the server (the `state` checked as D217 asks); the
  password form when the server offers it. An account already there is
  refused, and the device its sign-in just made is signed out again. A
  second account on the IdP of the first: the IdP signs the first in again,
  so the dialog points to the password.
- One call per device across accounts (D131): the media of a call
  connects only once the call of another account is left.
- Storage: one sealed session per account (`session:<user id>`) and the list
  of accounts with the one on screen (`accounts`) in `twake-chat-session`;
  one device id per account (`twake-chat.matrix.device-id:<user id>`); room
  list cache and drafts per account. The session and the device id kept per
  homeserver before are read once and moved; the account of a homeserver
  signed in last (`twake-chat.matrix.last-account:<homeserver>`) keeps its
  device when the sealed sessions are evicted. Signing out of one account
  forgets its own; the browser push subscription goes with the last one.
- Push: the accounts of a browser share its push key, so the pusher is set
  with `append: true` (else the server deletes the others'), and names its
  account (`user_id` in `default_payload`) for the click.
- The shared worker runs one client per account (rpc targets
  `<port> <user id>`). The lock of the keys store (D19) is two Web Locks:
  `twake-chat:<homeserver>`, shared, then `twake-chat:<user id>`,
  exclusive. The accounts of one homeserver share the first; a build of
  before holds it alone and exclusive, so the two kinds never open one store
  at once during a rollout, and a steal (D124) takes it from that build. A
  thief of one gives the other back.
- Inside Twake Space, the frame shows the account of the configured
  homeserver alone (D39).

## D374. Error notices stay until closed; Delete chat explains itself and can be undone (decided by Clément, 2026-10-26; QA audit A10Y-7, UX-3; updates D186)

- A snackbar that shows an error, or carries a button, never hides on a
  timer (WCAG 2.2.1): the failure of leaving or deleting from a row, of the
  selection bar, of the header menu, of the report or the copy of a link,
  the notices of the messages (which can hold a link to copy by hand) and
  the notice of Contacts that offers « Delete contact ». Plain information
  notices keep their timing.
- The dialog of Delete chat says the user stays a member, that the chat
  comes back at the next message, and points to Leave to stop receiving it.
- After Delete chat, a « Chat deleted » notice with Undo, at the root of the
  screens (`DeletedChatNotice`). It has no timer: it stays until closed or
  until the user opens a room. Undo removes the entry of the room from
  `app.twake.chat.deleted_chats` (`ChatApp.rooms.undeleteChat`, event
  `chat_delete_undone`): the room and its history come back.
- A chat that came back (it has a `before_ts` and newer messages) shows one
  line at the top of its timeline: « You deleted the earlier messages on
  <date> ».
## D384. Twake Space creates a conversation and reads the favourite spaces (decided, 2026-10-26; completes D39 and D66)

- `/embed/rooms/<space>?create=<kind>` shows the Create page of that kind in
  place, with the space as parent, as `?call=start` opens the call screen.
  Twake Space reaches only paths under the room route it frames, so
  `/embed/new/:kind` stays for links of ours. Back, after Create or Cancel,
  drops `?create=`.
- The frame reports its metadata through `reportMetadata`: a `badge` entry
  per space with unread messages (what `reportBadges` carried, which is still
  sent) and a `favourite` entry per Matrix space, 1 when its `m.favourite`
  tag is set, else 0. It is sent again when a count or a tag changes.

## D385. The CSP lets the page reach any https homeserver (decided by Quentin, asked by Clément, 2026-10-26; reverses the closed connect-src of D210; follows D373, D381)

An account may be on any homeserver (D373), so a list of homeservers fixed by
the deployment does not hold (Quentin: « On va pas avoir une liste en dur de
homeserver. On va ouvrir »).

- `docker/40-twake-env.sh`: `connect-src` is `'self' https: wss:`, plus the
  `http:` origins of the homeserver, `ANALYTICS_URL`, `TWAKE_PROXY_URL`,
  Sentry and `CSP_CONNECT_SRC` (dev). The entrypoint no longer reads the
  well-known at start.
- Tokens still go only to `https:` services (`isServiceUrl`, D210).
- Framing is unchanged: `frame-ancestors 'none'` everywhere but `/embed/`,
  which only Twake Space may frame. The bar of the platform is in Chat
  (D64), so no other page needs to be framed (Quentin, same day).
- The message of D381 stays for a deployment that narrows the policy.

## D386. The assistants are served by twake-harness, through twake-chat-side-service (decided by Quentin, 2026-10-23 and 2026-10-24; updates D27, D79, D98, D139, D159, D212, D292; updated by D405, 2026-10-27)

> Since D405 the well-known names the side service under `side_service`,
> the former `assistants` read as a fallback until it is retired.

linagora/ToM-Server#6 is closed without its assistants: ToM keeps none of
their code.

- **The assistants belong to twake-harness**, an application service of
  the homeserver: it owns their accounts, devices and cross-signing
  identities, and twake-harness runs them. « No application service, no
  second server » of D27 is withdrawn.
- **Chat calls twake-chat-side-service, which relays to the harness**
  (2026-10-24): `GET` and `PUT /assistants/me` in place of `GET` and
  `POST /_twake/v1/bots/me` (D98), with `/home`, `/recover` and
  `/suggestions` (D139) under the same path. The owner is always the user
  of the token. The side service calls the provisioning API of the harness
  inside the cluster, through APISIX, with a token of its own OIDC client;
  Chat never calls the harness. The contract:
  [Assistants](https://github.com/linagora/twake-chat-side-service/blob/cfd3e61f45af1fa42a691c64c8ffe2fcf81d213a/docs/deploy.md#assistants)
  in the deploy notes of the side service, in progress in
  linagora/twake-chat-side-service#5, and #651 for Chat.
- **The token is a Matrix OpenID token with `X-Matrix-Server-Name`**, both
  required (401 `M_MISSING_TOKEN` without them), as for twake-common-proxy
  (D63) and `/sfu/get` (D387). The URL of the side service is `base_url` of
  `assistants` in the `app.twake.chat` object of the well-known; without
  it, no assistant feature shows.
- **The answers are those of the harness**: `{ userId, deviceId,
  masterKey }`, `409 recovery_needed`, `404 no assistant`; a refusal keeps
  the `error` of the harness and gains a Matrix `errcode`. A 503 with
  `Retry-After` says the assistant is not ready or the harness did not
  answer in time, a 429 with `Retry-After` that the user went past the
  limit; an answer outside the API of the harness is a 502. Chat tries a
  503 or a 429 again after its `Retry-After`, a 502 once.
- **The master key Chat checks (D212, D292) is the one the harness
  gives**, no longer one ToM attests; the rule of D212 does not change.

## D387. The call tokens come from twake-chat-side-service (decided by Quentin, 2026-10-22; updates D30, D160, D179)

linagora/ToM-Server#6 is closed without its call token service: ToM keeps
none of it.

- **The token service is
  [twake-chat-side-service](https://github.com/linagora/twake-chat-side-service/tree/509807008dea7c499f8ea2391506a6b4613a4d73)**
  (first named twake-chat-visio-side-service), a dedicated application
  service, no longer ToM (D30, D179). The contract
  does not change: `POST /sfu/get` with the OpenID token and the identity
  `@user:server:device`. `livekit_base_url` in the well-known (D25) names
  that service; Chat still reads `livekit_service_url` of the spec first.
- **Meet stays the fork `linto-ai/meet`** (linto-ai/meet#6, proposed
  upstream as suitenumerique/meet#1796): it mints the LiveKit token for the
  rooms the application created (`rooms/{id}/livekit-token/`, scope
  `rooms:livekit_token`), as in D160. The application is now the one of
  twake-chat-side-service, in place of `tom`, and its rooms are the
  ones it makes. The token lives 6 h (Quentin, 2026-10-23).
- **No matrix-js-sdk 45 for now**: its token request moves to the contract
  of MSC4195 as merged (`member_id`), so Chat stays on `/sfu/get` until a
  later decision moves it.

## D388. Read-only public pages from a service of their own, rooms in the directory (decided by Quentin and Clément, 2026-10-23; updates D90, D112, D115, D122, D178, D350; updated by D398, 2026-10-26)

> Since D896 the page and the directory are apart: the switch of the page no longer lists the room nor takes it out.

> Since D398 the pages are a module of twake-chat-side-service, not a
> service of their own.

linagora/ToM-Server#6 is closed without its public pages: ToM no longer
serves them (D112).

- **A read-only web service of its own serves the pages**, with no link to
  ToM: the pages, the sitemap and `/robots.txt`, under `PUBLIC_PAGES_URL`,
  drawn from `page_style` (D350). (proposed) It authenticates no visitor
  and keeps no table; it reads the rooms as a plain Matrix user through
  the client API, without the admin API and without joining, so Synapse
  applies `history_visibility` itself.
- **Only a room open to all has a public page** (join rule `public`), on top
  of the gate of D178; a room on invitation has none (Quentin, 2026-10-23).
- **The page and the directory go together**: the switch « Public web
  page » of D178 publishes the room in the room directory (`/publicRooms`)
  as it turns the page on, and takes it out as it turns the page off
  (Quentin, 2026-10-23). As intended, such a room also shows in « Browse
  public groups » (D206). (proposed) The service finds its rooms in the
  directory.
- **Only the reactions of members**: a page shows the Matrix reactions of
  its posts, and a « React in Twake Chat » button that opens the room in
  Chat. Visitors without an account do not react (reverses that half of
  D122): the chip « N visitors » of Chat and `TomVisitorReactions` go.
- **No reports from the page**: it is read only, a post is reported from
  Twake Chat (the other half of D122; Quentin, 2026-10-23).

## D395. An added server never gets a token of the deployment (asked by Clément, 2026-10-26; security audit of D373)

The audit of multi-account
(`docs/research/security-audit-multi-account-2026-10-26.md`) found that a
server added from the menu could steal the main account: its SSO page sends
the popup on to the SSO of the deployment, with the way back and the
`state` it was given; Synapse, the Chat host in its whitelist, answers at
once with a login token of the main account, and the page handed that
token to the added server. A Matrix login token does not say which server
issued it.

- The page asks the deployment first (`claimLoginToken`): a token it takes
  is the main account's; its new device is signed out and the dialog says
  so (`sign_in_hijacked`). Any answer but 403 stops the sign-in.
- An added account comes back on `/accounts/callback`, outside the
  whitelist of Synapse (`docs/deploy.md`): a bounce there shows the
  confirmation page of Synapse.
- The user id an added server answers must be one of its own: its server
  part is the host of the homeserver, or its well-known points there
  (`servesUser`, `account_mismatch`); the deployment is trusted (its server
  name may serve no well-known, as on dev). The shared worker refuses the
  same user id on another homeserver. Homeserver URLs compare without
  their final slash (`sameHomeserver`): a well-known may add one.
- An account already running in another tab joins that session, and the
  device just made goes.
- The popup has no `opener`; the web push subscription goes to the
  accounts of the deployment only, and is dropped with the last of them in
  the whole browser; discovery gives up after 10 s.

Left: the SSO of another added server (not the deployment) can be bounced
the same way, behind its own confirmation page; OIDC-native Matrix
(MSC3861), whose tokens name their issuer, closes it.


## D398. The public pages are a module of twake-chat-side-service (decided by Quentin, 2026-10-26; updates D90, D112, D388)

D388 gave the public pages a service of their own on 2026-10-23, when
twake-chat-side-service served the call tokens alone. Since D386 it is the
service of Twake Chat beside the homeserver, and the pages join it.

- **twake-chat-side-service serves the pages**, the sitemap and
  `/robots.txt`: same repository, image and deployment, still no table.
  linagora/twake-chat-public-pages-side-service is archived and its issue
  moves to the side service, linagora/twake-chat-side-service#7.
- **The pages read the rooms as the account of the service**
  (`sender_localpart` of its registration), never on behalf of a user. A
  room is read only if it is in the directory and passes the gate of D178
  and the join rule of D388, checked again on every read. The registration
  declares no `rooms` namespace, so Synapse applies `history_visibility` to
  that account as to any user who is not in the room: checked on Synapse
  1.162 on 2026-10-26, 403 on every room that is not `world_readable`, and
  the posts sent before a room became `world_readable` left out. It reads
  through the client API (`/state`, `/messages`), without the admin API and
  without joining the room. The `users` namespace of the registration is
  `@.*`, so the code of the pages never passes `user_id`: it could act as
  anyone. No visitor is authenticated.
- **The side service serves the pages on its own host**, under `/b/<slug>`
  or `/b/<room id>`: `PUBLIC_PAGES_URL` of Chat (D112) is its address, and
  Chat builds the links as before. Its `/robots.txt` lets crawlers into
  `/b/` (the media of a page, `/b/<slug>/media/<server>/<id>`, are under it)
  and `/sitemap.xml`, keeps them out of the rest and ends with a `Sitemap:`
  line (Quentin, 2026-10-26):

  ```
  User-agent: *
  Allow: /b/
  Allow: /sitemap.xml
  Disallow: /
  Sitemap: <PUBLIC_PAGES_URL>/sitemap.xml
  ```
- **« React in Twake Chat » opens the room in Chat**,
  `<url of Chat>/rooms/<room id>` as the links of D157, never a matrix.to
  link: matrix.to offers other Matrix clients and their servers. A visitor
  with an account signs in and lands in the room, one without reaches the
  sign-in of Twake. The side service is given the URL of Chat (Quentin,
  2026-10-26). Chat offers to join a room opened this way that the user is
  not in: « Try to join » of `ui/RoomUnavailable`.
- (proposed) If crawlers slow the call tokens down, the same image runs a
  second deployment that answers the pages alone.
- The rest of D388 stands: only a room open to all, the page and the
  directory go together, only the reactions of members, no reports from the
  page.

## D399. A release tag never moves `latest` (decided by Claude for Clément, 2026-10-26)

`docker/metadata-action` adds `latest` to every semver tag by default. On
2026-10-26 the tag `v0.1.3`, on a commit older than main, pushed `latest`
after main had: the dev instances, which run `latest`, restarted on code
without D395. `flavor: latest=false` in `.github/workflows/ci.yml`: `latest`
is the head of main alone; a release keeps its own `X.Y.Z` tag.

## D404. Analytics capture every click, page and visible time (decided by Clément, 2026-10-27; updated by D405, 2026-10-27; every screen named, asked by Clément, 2026-10-28)

> Since D405 the side service the events go to is the one of
> `side_service` in the well-known.

The team starts from zero data, so the app captures what helps improve the
product, once the user consented (D26):

- every click or key activation on a button, link, tab, menu item, option,
  switch, checkbox, radio, summary or text field: `ui_clicked` with the static
  `data-testid` of the control (`unknown` without one), its role, the route
  pattern and the input method;
- every screen left: `page_left` with the visible time on it;
- the screen is the route pattern of `RoomsScreen` (`viewOf`): the room
  (its tabs and panes included), the embedded room, Activity, Contacts,
  Settings and each section, Create and each kind, the folders; `*` only for
  an unknown path (2026-10-28: until then only `/`, the room and Activity
  were named);
- the session: `session_started` once per page load and `session_ended`
  with the visible time, sent in the flush made when the page is hidden.

Never captured: the text, label, value or link of a control, any id of a
room or user (a test id that does not look static is sent as `unknown`),
what is typed.

The events go to twake-chat-side-service (`POST /analytics/events`, OpenID
token), which publishes them on the `user-activity` exchange for
linagora/twake-user-activity, which records them in PostHog with their
properties. This replaces the ToM endpoint of D26, never built: until now no
event left the app. Consent stays the app's (D26), checked in the browser
only, since the side service cannot read account data.

## D405. The well-known names the side service under `side_service` (decided by Quentin, 2026-10-27; updates D386, D404)

`app.twake.chat.assistants.base_url` gives the address of
twake-chat-side-service (D386), which now also receives the analytics
(D404) and serves the public pages (D398): the name no longer says what the
key is.

- **The key is `app.twake.chat.side_service.base_url`**: the base address
  of twake-chat-side-service, which serves the assistants (`/assistants`),
  the analytics (`/analytics`) and the public pages. Chat reads it for the
  assistants and the analytics; the links of the public pages still come
  from `PUBLIC_PAGES_URL` (D398).
- **Chat reads `side_service.base_url`, else `assistants.base_url`**: an
  environment that publishes only the former key keeps its assistants and
  its analytics. When both are there, `side_service` wins; a value that is
  not a usable URL (D210) counts as absent.
- **The environments publish both keys, with the same address**, until
  every one of them publishes `side_service`. Then the former key is
  retired: Chat stops reading it and the well-knowns stop publishing it.

## D411. End-to-end tests and the `latest` image run nightly or by hand, never on a pull request (asked by Clément, 2026-10-28)

The e2e suite takes over two hours and held every pull request back, which
does not fit shipping fast. It no longer runs on a pull request, labelled or
not: `e2e.yml` runs every night on `main` (01:00 UTC) and by hand on any
branch (`workflow_dispatch`). The image `twake-space-chat:latest` is no longer
built on each merge to `main`: the `image` job of `ci.yml` runs every night
(04:00 UTC) and by hand, and still for a `v*` tag. Lint, types, unit tests,
build and budgets still run on every pull request. A fix needed on the dev
cluster before the night: run `ci.yml` by hand on `main`, then roll out.

## D412. A pull request runs the lint alone (asked by Clément, 2026-10-28; updates D411)

The CI of a pull request runs `npm run lint` and nothing else. Formatting,
types, unit tests, build and size budgets run with the image: every night on
`main`, by hand (`gh workflow run ci.yml --ref <branch>`) and for a `v*` tag.
Run them locally before a merge (`npm run format:check && npm run typecheck
&& npm test`).

## D418. Every technical choice follows the Matrix spec, client and server (asked by Clément, 2026-10-28)

Chat, its Synapse module and config, ToM, twake-chat-side-service and
twake-harness follow the
Matrix spec (spec.matrix.org, latest stable version) or an MSC named here.
Before adding an event type, state, account data, endpoint, receipt,
relation or crypto flow, look for the spec or an MSC first and use it. A
name of our own goes under `app.twake.*`. An unstable MSC name is read under
both names and moved to the stable one once the MSC is merged. A deviation
is a decision of its own, with its reason and its risk. A `UserPromptSubmit`
hook of `.claude/settings.json` recalls the rule at each prompt. The audit
of 2026-10-28 (`docs/research/matrix-spec-audit-2026-10-28.md`) lists where
the app stands.

## D425. Re-authentication for any server, a warning for a server without sliding sync, namespaced Twake keys read first (asked by Clément, 2026-10-28; follows D418)

Three alignments with the Matrix spec.

- Re-authentication (resetting the encryption identity, deleting a device)
  was written for the SSO stage only. It now opens the fallback page
  `/_matrix/client/v3/auth/{stage}/fallback/web` of the SSO stage when a flow
  offers it, else of the first other stage the server offers (terms,
  captcha), then replays the request with the UIA session. The first attempt
  without proof stays (MSC3967). The password has no fallback page on
  Synapse: on a password server the request still fails, until the app asks
  for the password itself.
- `discoverLogin` reads `/versions` and warns, never blocks, when the server
  lacks `v1.11` (authenticated media) or `org.matrix.simplified_msc3575`
  (`LoginChoices.warnings`, and a console warning): a newer Synapse may drop
  the unstable flag once MSC4186 is in the spec.
- The well-known is read at `app.twake.tom` before `t.server` (`m.` is
  reserved, `t.server` is not namespaced) and at
  `app.twake.federated_identity_services` before
  `m.federated_identity_services`. The old keys are still read, and the
  well-known still publishes them: Flutter must read the new keys before any
  removal of the old ones.

## D430. A call is encrypted when its room is (decided by Clément, 2026-10-28; reverses D30 D-c; follows D418)

Element Call follows the room, so a call whose encryption was chosen apart
from the room could not be decoded by the clients that join it. The rule is
now the room's.

- **Encryption.** An encrypted room: its call is always encrypted. A room in
  the clear: never. The two buttons before the call are one, « Start a call »
  or « Join the call ». The app no longer writes `app.twake.encrypted` in the
  membership; it still reads it, so that a call already going on under the
  old rule is joined with its own encryption (no longer, D765). In an encrypted room, what Meet
  does beyond the media (recording, captions, transcription) is therefore not
  available: an encrypted call keeps only the raised hand.
- **Legacy `m.call.invite`.** The old one-to-one call of Element Web is
  dropped silently: the timeline shows a line « Call from an app Twake Chat
  does not support », with no answer button, and it counts as nothing unread.
- **Ring cap.** One value, 120 s (the 2 min of MSC4075), in
  `MatrixCalls.ts` and in `public/push-display.js` (a service worker cannot
  import it); the worker said 90 s.
- **Call members.** Only the memberships of the `m.call` application with no
  other `call_id` count as in the call; another RTC application in the room
  does not.
- **Ring push rule.** `app.twake.chat.call_ring` matches
  `org.matrix.msc4075.rtc.notification`; a second rule,
  `app.twake.chat.call_ring_legacy`, matches the older `call.notify`
  (`notify_type`), which the app already reads.

## D440. Pinned dependencies, Dependabot and an audit step (decided by Clément, 2026-10-28)

- `.github/dependabot.yml` (built into GitHub): npm (root and `e2e/`), Docker
  and GitHub Actions, weekly; minor and patch updates grouped in one PR,
  security updates stay separate. `matrix-js-sdk` major and minor bumps are
  ignored: it is patched (D87).
- The CI runs `npm audit --omit=dev --audit-level=high` (and the same on `e2e/`), and it blocks the `check` job
  (no `continue-on-error`).
- The base images of the `Dockerfile` are pinned by digest, keeping the
  `mirror.gcr.io` prefix.
- `matrix-js-sdk` (patch-package depends on it), `e2e` and `@e2e-dev/web` are
  exact versions.
- Out of scope: the CI of `synapse-module/`.

## D441. ChatPane keeps no product rule: a pure `conversationView` (approved by Clément for issue #741, 2026-10-28)

- First slice of the progressive refactor of #741, with no change of
  behaviour. The rules that `src/ui/ChatPane.tsx` computed inline (who may
  post, landing, direct, the peer blocked or gone, the chat of a call split
  into a thread, encrypted, asks for the assistant consent) are pure
  functions of `src/domain/conversationView.ts`, each tested by a table.
- Next slices, one per PR: `RoomList`, `MessageItem`, `InfoPanel`. No cap on
  the size of a file in the build.

## D442. The decisions of the session lifecycle are a pure machine (decided by Clément, 2026-10-28)

Issue #737. What happens when a session ends (taken over, soft, hard or
signed out, the last account or not), when the user signs out, and what
`bootstrap` does with no account to start, is decided in
`src/app/sessionMachine.ts`: `transition(state, event)` returns the new state
and the effects as data (reload, go home, redirect to the SSO, set or clear a
`sessionStorage` flag, forget or drop an account). `session.tsx` runs them
(`runEffects`). Zero behaviour change: the maps (`stops`, `apps`, `leaving`),
`setSessionState` and the worker listener stay module-level for now, and
`matrixWorker.ts` is untouched; both are the next steps of the issue. A flag of
`sessionStorage` is only written through a named effect.

## D443. One registry of query keys, and the sync refreshes only what follows it (decided by Clément, 2026-10-28)

- **One registry** (issue 739, step 1). Every query key lives in `chatKeys`
  (`src/ui/queries.ts`); the screens call `chatKeys.…`, no array literal as a
  `queryKey`. The arrays are unchanged, so is the cache.
- **Allowlist in place of the denylist.** `NOT_FROM_SYNC` is gone. `FOLLOWS_SYNC`
  gives, for the first segment of each key, whether `refreshAccount` refetches
  it at each sync. Its type is a record of every head of `chatKeys`: a new key
  fails the typecheck until it chooses, and a spec pins the set refreshed
  (the former one: all but `media`, `contacts`, `addressBook`,
  `sentInvitations`, `person`, `ownProfileEditable`, `sharedSettings`,
  `status`, `myBot`, `spaceChildren`).
- **Not done yet** (steps 2 to 4): scopes emitted by the worker and a
  `refreshOn` per key, in place of the boolean.

## D445. The shared worker reports its failures, and no catch drops its cause (decided by Clément, 2026-10-28)

- Issue #738. The worker catches `error` and `unhandledrejection` and the
  errors of the SDK logger (first text argument only, cut to 200 characters),
  and sends them to the tab as plain errors (name, message) through
  `SharedSessionTab.report`. The tab hands them to Sentry
  (`reportDiagnostic`): consent and scrubbing apply, one Sentry instance.
  While no tab is attached the worker keeps the newest 100.
- ESLint forbids a `catch {}` without the error and a `.catch(() => ...)` that
  ignores it in `src/adapters` and `src/app`. The sites older than the rule
  are in `eslint-suppressions.json`, which can only shrink. A truly expected
  site carries `expected: <why>` and an `eslint-disable-next-line`.
- Left for follow-ups: the `failed()` helper and the replacement of the
  suppressed sites, one adapter per PR; the health signal and Settings >
  About.

## D446. One contract suite per port, run on its fake and its adapter (decided by Clément, 2026-10-28)

- **Why.** The unit tests run on hand-written fakes that nothing compared to
  the Matrix adapters (issue #740). A fake drifts one feature at a time.
- **How.** `src/application/ports/contracts/<Port>.contract.ts` exports
  `describe<Port>Contract(make)`. It runs in `npm test` on the fake
  (`src/test/fakes/<Fake>.contract.spec.ts`) and in `npm run test:integration`
  on the adapter (`src/adapters/matrix/integration/*.contract.integration.spec.ts`).
  The subject gives a second user (`otherJoins`) and `settle`, which polls the
  sync in the real case and answers at once in the fake.
- **Scope.** `RoomManagement` only for now, with the behaviours that broke
  before (one direct room, unknown user, banned / already a member, archive,
  roles), not every method. The other ports follow one at a time. Update
  (issue #740): `MessageSender`, `ChatRepository` (pins, subscribers), `Calls`
  and `Encryption` have a suite too, and a second `saveLeave` joins the
  `RoomManagement` one. Four cases stay `it.todo` where fixing the fake breaks
  use case specs that pin its recorder behaviour: `room_not_found` of
  `saveMessage` and `saveRedaction`, the members and the listeners of a call.
- **Rule.** A bug from a gap between a fake and its adapter adds a case to the
  contract; a case the fake fails is fixed in the fake, the adapter being the
  truth. `InMemoryRoomManagement` now keeps members, bans and the archive.
  `src/test/fakeContracts.spec.ts` fails when a fake of `src/test/fakes/` has
  no `<Fake>.contract.spec.ts`; the fakes listed there (a ratchet that may only
  shrink) are the ones left.

## D447. One registry of the Matrix extensions and of the browser keys (decided by Clément, 2026-10-28)

First slice of issue #743; behaviour unchanged.

- **`src/domain/extensions.ts`** declares every custom Matrix type the app
  writes or reads (account data, state, event types, content keys, push rule
  ids, well-known keys) with one line each and who else reads it (ToM,
  Hermes, `synapse-module/`), and the content type of the ones it writes. A
  new `app.twake.*` or `org.matrix.msc*` name goes there, never as a local
  constant; a test fails on a stray literal. The old places re-export the
  names they used to define.
- **`src/adapters/matrix/sdkTypes.d.ts`** adds these contents to
  `AccountDataEvents`, `StateEvents` and `TimelineEvents` of matrix-js-sdk:
  the calls need no `as never` (44 casts before, 9 after; those left are
  message contents with extra keys, the pusher with a null kind, the power
  levels and the room type of the directory search).
- **Browser keys** (`twake-chat.*`) are listed in `STORAGE_KEYS`, and a test
  fails on a key that is not. The room list cache is written as
  `{ v, rooms }` (`ROOM_LIST_CACHE_VERSION`): an older or newer version, or
  the bare array of before, is ignored and the list loads from the sync.
- Left for the next slices of #743: the lint rule against `as never`, the
  versioned `folders` / `deleted_chats` / `thread_prefs` contents, a
  `storage.ts` with a lint rule on `localStorage`, and a generated
  `docs/extensions.md`.

## D459. The budget of the first page's JavaScript is 900 kB gzip (decided while deploying, 2026-10-28)

twake-mui 18 adds 29 kB gzip to the JavaScript of the first page (859 kB
before the bump, 888 kB after, measured by `scripts/check-budgets.mjs`);
the main branch reached 891 kB and its build failed the 880 kB budget.
The budget is 900 kB. To win it back: load later what twake-mui 18 pulls
in at start (its markdown parser).

## D466. Presence dot on the avatar, status · presence on the subtitle (Clément, 2026-10-28; updates D54)

Where a person is shown, the presence is a dot at the bottom right of the
avatar (`ds/PresenceBadge`, 10 px, 12 above 40 px, 2 px ring in the paper
colour, `aria-hidden`): green online, amber away (Matrix presence
`unavailable`, `PresenceState.isAway`), no dot offline. The subtitle of a
direct message is `status · presence` (`ds/StatusLine`): the status cuts with
an ellipsis first (whole text in a tip), the presence never; « is typing »
replaces the line. The dot cross-fades in 150 ms, the typing swap fades in
150 ms, nothing on first render or under reduced motion. The dot shows in the
header, the room list (direct rooms), contacts, members, the info panel and
the profile; Compact keeps the dot and drops the presence text of contact
rows. Contact rows show no status: it would double the presence reads of a
long list.

## D488. Toasts are the twake-mui Snackbar, untouched; a composer error is a banner at the top (Clément, 2026-10-29; reverses D393)

- Clément: an error of the composer (« Twake Assistant could not rewrite the message », Drive, voice) sat as an Alert between the conversation and the composer, « cette banner devrait être en haut comme les autres »; « dans les toast de l'app il faut utiliser ceux du design system twake mui et ne pas override le style »; « les toast gardent cette position en bas et les banner sont en haut et les banners peuvent être oranges ou vertes, ce sont deux choses différentes ».
- A toast is the twake-mui `Snackbar` with its `message` and `action`, nothing else: grey, bottom centre of the window where twake-mui puts it, no Alert inside it, no `sx`. `ds/PaneSnackbar` goes (reverses D393). Its close button is `ui/ToastClose`.
- A banner is an `Alert` (orange or green) at the top of the conversation. The error of the composer, in a room or a thread, is such a banner, under the call banner, until closed.

## D498. TypeScript 6, not 7 yet (asked by Clément, 2026-10-29)

The app moves to TypeScript 6.0. TypeScript 7 (the compiler written in Go) waits: `ts-jest` (`<7`) and `typescript-eslint` (`<6.1.0`) do not accept it yet, and `npm ci` fails on it (Dependabot PR 832, closed). With 6.0: the types of Rsbuild declare the stylesheets imported for their side effect, the tests compile with `moduleResolution: bundler` (`node10` is deprecated) and an explicit `rootDir`. The `e2e/` package keeps its own TypeScript.

## D503. The rooms of the last messages are in the list, whatever the server window (asked by Clément, 2026-10-30)

A user with thousands of rooms missed two recent direct chats that Flutter listed. Synapse fills the window of sliding sync (`[0, 99]`) with the rooms of the last event of any type (MSC4186 « Activity ordering »): a bot renamed in many older rooms pushes a recent chat out of it, and the list only showed it after scrolling to the end. When the account has more rooms than the window, the client reads once, after the first response and after an error of the sync, the `bump_stamp` of every room (last message) on a connection of its own, without timeline, state or extensions (`fetchRoomIndex`; a list on the sync of the client would make the SDK build a room for each). The first 100 by `bump_stamp` that the sync has not brought are subscribed to with the full state (`pickCatchUpRooms`), next to the open room, and come to the list as any other. `bump_stamp` chooses, it never sorts: the list keeps the time of the last message. Measured on the stack: 2 000 rooms, 436 kB, 1.1 to 2.6 s, in the background.

## D511. The Twake SSO of the platform bar is asked in a hidden frame first (decided, 2026-10-30)

Amends D64, « the page goes to the Twake SSO once per load ». Standalone with a platform, every load left for the Twake SSO and came back on `/oidc/callback`: the page loaded twice, and with it `config.json`, the splash animation and the discovery of the SSO (#933, seen on chat-ng). The page now asks the SSO in a hidden frame with `prompt=none` (`startLoginSilently`, `signInInFrame`), beside the start of the Matrix accounts, and waits for it before it shows them. The frame comes back on `/oidc/callback` with a `state` starting with `embed-`, which nginx rewrites to a static relay (`public/embed/relay.html`, one small script that posts the URL on the channel, as Keycloak's `silent-check-sso.html` does): the frame never boots the app. `relayEmbedCallback`, before `loadConfig`, still does it where nginx does not serve the page (the dev server). On chat-ng, from a document under the policy of `/oidc/callback`, LemonLDAP gave a code in 259 ms and answers `login_required` at once without a session. With `prompt=none` only a frame that does not load stays silent: after 3 s, counted from the discovery of the SSO (its own timeout is 30 s), or on `login_required`, the page leaves as before, once per tab. The hidden frame only works where the browser sends the cookie of the identity provider to a third-party frame: Chrome by default, with that cookie `SameSite=None; Secure` when the SSO is on another site than Chat. Safari (ITP), Firefox (Total Cookie Protection, by default), a private window of Chrome or the policy `BlockThirdPartyCookies` get `login_required` on every load: there the page leaves as before, after one wasted frame. The lasting fix is a token that outlives the page (a refresh token with `offline_access`), against the memory-only token of D36 and D64; on the fallback the discovery of the SSO is fetched three times (frame, `startLogin`, `completeLogin`) instead of two. The `frame-src` of the main pages adds the origin of `SSO_URL` when the platform is configured (`docker/40-twake-env.sh`), else the browser refuses the frame.

## D525. A video is downloaded when played; media leave memory once off screen (asked by Clément, 2026-10-30)

Chrome held 1.4 GB on a room with many videos: every image, video and voice message was downloaded whole when it rendered, kept as a blob URL, and never freed.

- A video message shows its still (`info.thumbnail_url`, or `thumbnail_file` decrypted), its duration and a play button, at the same size; no still gives the dark box. The file is fetched at the first press on play, mini player, expand or full screen, which then does its job (`VideoPreview` `onRequest`, `Attachment.hasThumbnail`).
- Media queries (`media` keys) keep their blob URL 5 minutes after the last screen using it (`MEDIA_GC_MS`); `revokeMediaUrls` revokes it when react-query drops the entry, unless the corner player plays it.
- The shared worker keeps no copy of a download; `rpc.ts` transfers the buffer of `fetchAttachmentContent` and `fetchMedia` instead of copying it.
- Next, if videos stay heavy: a service worker adding the auth header so `<video>` streams with Range requests instead of a blob.

## D526. Unencrypted media stream through a service worker (asked by Clément, 2026-10-30; completes D525)

After D525 a video was still a whole-file blob in JS memory once played.

- In an unencrypted room the `<video src>` is the homeserver media URL (`/_matrix/client/v1/media/download/...`); `public/push-sw.js` (rules in `public/media-auth.js`) adds `Authorization: Bearer` to the GETs of the media and thumbnail paths and the browser streams it with its own media cache. Only video switched; images, thumbnails and avatars keep the blob path (an `<img>` has no error fallback in each screen, and `img-src` stays closed).
- Encrypted videos keep the blob path (decryption needs the key).
- Tokens: in memory in the worker, by homeserver origin. The page hands its token over at start (`startMediaWorker`, in `ChatAppProvider`; `ChatApp.attachments.fetchMediaAuth`) and forgets it on cleanup; a worker without a token, or after a 401, asks the tabs by MessageChannel, and a tab answers only for its own homeserver. No answer: the request goes out unchanged.
- Fallback to the download of D525: no worker support or control, a failed registration (frame of another site), or an error of the <video> stream.
- `media-src` of the CSP names the homeserver. Synapse 1.163 does not answer `Range` on media (always 200).

## D530. Sentry loads beside config.json; the platform bar still waits for the Twake SSO (asked by Clément, 2026-10-31; keeps D64, D511)

Audit findings 5 and 9 of the start of the page.

- The Sentry chunk is requested before `loadConfig()` and awaited after it, so the two downloads overlap instead of following each other. Errors are not lost: the first render still waits for the handlers, as the feedback button reads them synchronously (`getFeedbackService`). A deployment without a DSN downloads the chunk for nothing.
- `ready` still waits for the hidden frame of the Twake SSO (D511), and this is kept on purpose. It starts beside the accounts, so it costs time only when it answers after them; the common case (an SSO session, a frame answering in a few hundred ms) is hidden behind the start of the accounts. The case it would shorten is a frame that never loads (3 s cap). Showing the room list first would turn the failure into a worse one: where the hidden frame gets `login_required` (Safari, Firefox, private windows), the page leaves for the SSO right after the accounts start, and would do it from a list the user began to use, losing drafts and scroll. The other choice (no redirect after `ready`) would leave those browsers without the platform bar, against D64.

## D536. Images and avatars stream through the service worker, thumbnails are cached (asked by Clément, 2026-10-31; extends D526)

Audit findings 23 and 24: images and avatars were downloaded again after 5 minutes or a reload and lived as blobs; one avatar was fetched once per drawn size.

- Avatars ask a thumbnail of 96 px up to 48 px drawn, 320 px above (`avatarThumbnailSize`): one download per person for the lists and the messages.
- Unencrypted images (not SVG) and avatars use the homeserver media URL as `<img src>`, the worker adds the token (same rules as D526), `loading="lazy"` `decoding="async"`. Encrypted media, no controlling worker, or a failed `<img>`: the blob path.
- The worker caches thumbnails only (cache first, key without token, 300 entries of 160 kB at most, oldest out), one store per account (`twake-chat.thumbnails:<userId>`, never shared; Clément): the page hands the worker its user id with the token, the worker uses the store of the account whose token it adds, nothing is cached without a known account; `forgetAccount` deletes only that account's store. Never decrypted content.
- `img-src` of the CSP names the homeserver (as `media-src` since D526); `connect-src` already allows any `https:`.

## D540. Every e2e run measures the performance (asked by Clément, 2026-10-31)

- `e2e/scripts/run.sh` is the one entry point of an e2e run: the requested tests, then always the tests tagged `perf` alone (one worker, after the others), then `scripts/perf-report.mjs`. It fails when either run failed or a measure regresses.
- The perf tests record their measures in the page (not the driver) in `.e2e/perf/current.jsonl`, a room open as the median of 3; the report keeps a history keyed by machine and compares with the median of the last 5 runs of that machine (tolerance 25 %, two runs in a row; the committed `e2e/perf-baseline.json` only as a fallback for the same machine; the encrypted room measures are reported, never failing). The ceilings of `perf-large` apply with `E2E_APP_URL` (production image) only.
- The nightly keeps the history across nights, uploads it for 90 days and fails on a regression: that is the monitoring signal.

## D541. Oxlint runs the type-aware lint, ESLint the rest (asked by Clément, 2026-11-01)

The lint took 4 min 15 of the 5 min 30 of a pull request check: the type-aware rules of typescript-eslint parse the whole project.

- `npm run lint` runs Oxlint (`.oxlintrc.json`, type-aware through `oxlint-tsgolint`), then ESLint. Oxlint takes every rule it implements, `no-unnecessary-condition` and `prefer-optional-chain` included; Prettier and the TanStack Query rules run in it as JS plugins.
- ESLint parses without the types and keeps what Oxlint lacks: `no-restricted-syntax`, `no-restricted-imports` by folder (Oxlint takes no `ignores` in an override), `react-hooks/exhaustive-deps` with its baseline `eslint-suppressions.json` (#742), and the import order. `eslint-plugin-oxlint` turns off in ESLint what Oxlint runs.
- Locally: about 6 s for Oxlint and 10 s for ESLint, in place of 4 minutes.
- Oxlint now sees one deprecated option, `e2ee` of livekit-client: kept, as `encryption` also encrypts the data channel of the call.

## D543. A public room stays on its server (asked by Clément, 2026-11-02; completes D388, D516)

Clément: as a company, nobody outside our server should join a channel of our server. The directory does not protect a room: it hides it, while its address or id still lets another server join.

- **Three separate things**: the join rule says who may join, the directory says who sees the room in the list, federation says which servers take part. `allow_public_rooms_over_federation` stays off (Synapse default, absent from the pods of dev read on 2026-11-02, same chart as ng): other servers do not list the directory.
- **`m.room.server_acl`, from the spec, no deviation (D418)**: a room with the join rule `public` allows its own server alone, with no IP literal. Synapse checks it on `make_join`, `send_join` and every event from another server. It is a state event, so it reaches existing rooms, and rooms made public later. `m.federate: false` is rejected: it is fixed at creation.
- **`synapse-module/twake_public_rooms.py`**, for every client: on `on_new_event` of `m.room.join_rules` or `m.room.server_acl`, in a room created on this server. A room no longer public gets `allow: ["*"]` back, only if its ACL was ours. The sender is a local member with enough power: the default keeps the ACL to 100, above who may change the join rule. Synapse runs no module callback on a join over federation (`check_event_allowed` only on a knock, `user_may_join_room` only for local users), so no module can refuse one directly.
- **Rule for people of another server**: on invitation only, in a room that is not public. A public room refuses them even when invited. A room on request or restricted to a space keeps its own rule.
- **The public page does not change (D388)**: its room stays `public`, for the accounts of the server, and visitors read it on the web. Forcing it on invitation would close it to colleagues too.
- **Existing rooms**: `synapse-module/close-public-rooms.mjs`, dry run by default. A room with a member of another server is listed and left as it is: the ACL would silence that member, which someone decides.
- **Not chosen**: `federation_domain_whitelist` restricts all federation of a server, and a listed server still joins a public room. It stays a separate choice.
- **Risk**: an admin can still change the ACL by hand; the module closes it again. In a room where no local member has the power, the module logs an error and the migration lists it. Chat does not warn that inviting someone of another server to a public room leads nowhere.

## D544. The federation whitelist applies on the tenant saas-a, and hiding a room is not closing it (decided by Clément, 2026-11-02; completes D543)

Clément: the tenant `saas-a` having no whitelist makes no sense, it must apply. And `allow_public_rooms_over_federation` off is a good option, but it only hides the problem: whoever finds the link could still join.

- **Both stay**: `allow_public_rooms_over_federation` stays off, and only the ACL of D543 refuses someone who has the link.
- **`saas-a`**: its pod has no `federation_domain_whitelist`, while the control plane plans `[twake.app]`, or `[]` for no federation. The `with` of the chart `twake` 0.8.22 renders nothing for `[]`, so such a tenant has no restriction. Sent to Khaled, who owns the control plane.
- **Limit**: the values of `saas-a` were not read (API of the cluster down). The whitelist of ng is a separate choice, still open.

## D554. Every fix and feature follows ub-mode (asked by Clément, 2026-11-02)

Every fix and every feature follows [ub-mode](https://github.com/unclebob/ub-mode), in this repository and all others: make it work, with the failing test first, then make it right, with `crapper` (CRAP under 10), `dryer` (duplication under 0.8) and `mutator`. The rule lives in the user's global `~/.claude/CLAUDE.md`, not in this repository.

The tools run on the changed files only, with the coverage of the Jest spec of each file.

- **Local rules win**: ub-mode pushes to the main line at the end; here a change goes through a branch and a PR, merged on request. It asks for tests first; the e2e tests are still written and not run (D411).
- **Limit**: Twake Chat keeps its own rule on tests (D9), and a function above CRAP 10 elsewhere in a file stays until a change touches it.

## D555. We want federation with matrix.org (Quentin, relayed by Clément, 2026-11-02; updates D544)

Quentin: « On veut être fédéré à matrix.org ». Then, as « un truc du genre », still to confirm: Prod LNG (`linagora.com`) with `twake.app`, the other Twake domains and matrix.org; Prod B2C (`twake.app`) with `linagora.com` and matrix.org; Prod B2B with no server (he first said `linagora.com`, then corrected it). For LNG, the Synapse of ng too: « laisse cette liste ». Clément keeps it commented out, so it takes every server: activating it would cut the rooms of other servers its users are in. The module of D543 protects its public rooms, D549 its users.

- **Whitelists**: a whitelist without `matrix.org` cuts it off. It is in neither the list of `twake` (5 domains) nor the `[twake.app]` the control plane plans for `saas-a`, so D544 cannot apply that value as it stands. The list of ng is commented out: nothing to add there.
- **`saas-a`**: it is a namespace on dev, staging and prod, not a tenant (Khaled, correcting D544). The tenant of D544 is `chat-org-twakespaceibbc4a` on dev. Khaled counted `[]` on 20 tenants of prod, all open today, and on 3 of staging, 4 with `[twake.app]`, and 2 without the key.
- **Order**: fixing the chart makes `[]` real, which cuts matrix.org and every other server in both directions. The tenants that must reach matrix.org need their value first. For Prod B2B `[]` is the right value, so the fix can go once Khaled has checked that no tenant of prod federates today. Synapse applies the list in both directions (`transport/server/_base.py`). With `[]` applied, the module of D543 is redundant on Prod B2B, and is not being prepared there.
- **D543 stands**: a public room still allows its own server alone. An account of matrix.org comes on invitation, in a room that is not public.
- **Public rooms of ng with an outsider** (Clément, on Khaled's count: 16 public rooms, 4 with an outsider): TWP Users Feedback, Internal launch and Twake applications with Cozy wrapper move to invite, their members stay; helo gets the ACL, which cuts its account of matrix.org. Asked of Khaled, as `@cguyon` is in none of them.
- **Risk, open**: matrix.org takes anyone, and `makeAcceptInvites` joins every invitation but those of an ignored person, whatever the server (D248). Once it is reachable, any account of matrix.org can put one of our users in a room.

## D556. An invitation from another server waits for an answer (recommended by CoolClaude, approved by Clément, 2026-11-02; narrows D248)

Federation with matrix.org is wanted (Quentin). matrix.org takes anyone, and every invitation was joined at once: any account there could put one of our users in a room.

- **Rule**: `acceptInvites` joins an invitation only when the inviter is on the server of the user. Any other waits, and so does one whose inviter is unknown. Ignored people stay hidden (D186).
- **Screen**: `ui/InvitesSection`, above the room list and hidden during a search, with Join and Decline. It names the inviter by the Matrix id: a display name can be copied, and the id tells the server.
- **Not on the server**: `m.invite_permission_config` of the spec blocks every invitation, colleagues too. Refusing all of them with `federated_user_may_invite` goes against the federation wanted. MSC4155 could filter by server later: it is open and experimental in Synapse.
- **Limits**: a colleague of another Twake server also waits for an answer. The frame of Twake Space has no room list, so the answer is given in Chat. Requests can still arrive; the person declines them or ignores the sender. The e2e stack has one server, so unit tests cover this path alone.

## D558. A room left behind reads nothing (reported by a user, 2026-11-03; D474 on the frame)

A room open in a window or a tab left behind sent a read receipt for every
message that came: the others saw it as read, and the user lost the unread
count and the separator. `ChatPane` marked the room on any new message and
never looked at the page. It now reads (`useReadOnScreen`) only while the page
is visible and has the focus, what `isRoomOnScreen` of the notifications
already says, and reads on the return of the user. The « New messages »
separator moves to what came during the absence.

In the frame of Twake Space the focus is often in the page of Space, which a
frame cannot see (D474): there, a use of the frame (pointer, wheel, key, touch)
in the last 30 s counts as being there, and ends as the pointer leaves the
frame or as the frame loses the focus, since Space keeps a tab it hides mounted
and visible to itself. The frame reads less than the user does: shown and never
touched, read for over 30 s without a move, or read with the pointer on the page
of Space after a click there, nothing goes out until the next move. And more:
up to 30 s after a use of the frame that gave it no focus, such as a tap or a
wheel before Cmd+Tab; on a pointer passing over the frame of a window left
behind, should the browser report it; and for as long
as a tab hides without a click in Space (the Back button, a link of the frame),
since the frame then keeps the focus and receives no `blur` (measured in
Chromium). Only Space can close these, by telling the frame it is active, not
asked yet. Reading itself stays the whole room at once; nothing looks at what
the scroll shows.

A read refused by the server goes out again at the next change of the timeline
or return of the user, where it waited for the next message alone.

A pointer move at the same place of the screen counts for nothing, as in
`UserActivity` of Element Web: a page moving under a pointer at rest may report
one. The spec defines `m.read` as « has read up to » and says nothing of the
focus. Element goes further than this decision: it sends a receipt only within
a moment of an activity, and up to the last message on screen. Here a focused
page reads the whole room, also when the user has walked away or scrolled up.

## D571. A call goes on in a floating window (asked by Clément, 2026-11-04; updates D105, D195)

Colleagues asked to keep navigating the app during a call, as with the windows of the threads.

- **When**: leaving the room of the call detaches it, and so does « Detach the call » in its controls. Coming back to the room leaves it detached, so the conversation can be read at full width; only « Full screen » brings it back.
- **Window**: free placement up to the edges of the screen, with no magnet; resized by its edges and corners; the grid of the call follows the size of the window. It starts at the bottom right, above the composer, and the browser keeps its last place.
- **Its bar** has one button, which opens a menu as the green button of macOS does: « Full screen », the four corners (three sizes until D645). The menu is also the way without dragging (WCAG 2.5.7). « Full screen » means the call as it shows in its room, not a larger window.
- **Over the thread windows** and the corner player, under the menus and dialogs. Clément chose the bottom right knowing it covers the windows of the threads; the window moves.
- **Call thread** (D105): detached, the room shows the channel and its toggle hides. To write in the thread, the user brings the call back.
- **Phone**: a band with the room name; a press brings the call back.
- **Twake Space**: nothing changes. Its own call window already follows the tabs (ADR 012).
- **Accounts**: changing account ends the call of the account left. An answered call of the account opened stays.
- **Microphone**: the view of a call asked for it at each mount, which would have turned a muted microphone on when the call moved. It now asks once per call.
- **Not done**: Document Picture-in-Picture, a window outside the tab, Chromium only as far as we know.
- **Risk**: the corner player and the feedback button can sit under the window until the user moves it.

## D575. A timeline reads what it shows, while the user is there (asked by Clément, 2026-11-03; updates D558)

D558 stopped a room left behind from reading, and recorded where Element Web goes
further. Clément asked for the same here, as both are the same report: « seen »
by someone who did not see.

- **Up to what is shown.** A receipt goes to the last message of others fully on
  screen (`readShown`, as `getLastDisplayedEventIndex` of Element), never
  back (`chooseReceiptEvent`), once the timeline has settled for 200 ms: after a
  scroll or a new message. Opened at its first unread, a long room stays unread
  until the reader scrolls down; a reader up in the history reads nothing of what
  comes below. A timeline with no height, behind a call, reads nothing.
- **At its end.** With its last message on screen, a receipt goes to the latest
  event of the timeline, which may be no message: a request of an assistant
  (D268), as Element moves its receipt past events without a tile. A room whose
  last message is the user's own is read the same way.
- **Threads.** A thread reads only from its window (`ThreadConversation`), not
  from its room, followed or not: the count of a thread not followed shows on its
  card only, so asking does not depend on the count of the room. A followed
  thread keeps the room unread until it is opened, and its card says so. Risk: a
  thread whose root is far up would leave the badge with no sign in view, and a
  review found no way out in the frame of Twake Space, which has no room list:
  `critiques-element.md` lists stuck counters among the first complaints. So a
  banner says « New replies in a thread » and opens it (`UnreadThreadBanner`),
  rather than reading replies nobody saw, for a mention in a thread not followed
  too, as the row counts it. « Mark as read » also clears it, and
  shows on a « mentions only » room with a grey count. A thread opens at its
  bottom: its replies are read at once.
- **Activity.** A focused page counts for 30 s after a use (`STILL_THERE_MS`, the
  delay of the frame in D558): pointer, wheel, key, touch, the focus coming back,
  the tab showing again. Element is tighter on receipts (about a second). Every
  use asks again, which also reads what it showed: a thread unfolded, a call
  ended. Without a use, nothing is read until the next one.
- **Covered.** A timeline under a dialog, or under a thread over the whole phone,
  reads nothing: its middle and its left quarter must not both be taken (a thread
  window takes the right). The same test at the foot of a message: one under a
  call window enlarged over the bottom half is not shown. In the frame of Twake Space a dialog is on the overlay,
  in another document: only the end of the use (D558) stops the read there.
- **Count first.** Nothing opens or reads before the first sync is whole and the
  room says what is unread (`fetchTimelineUnread`): a timeline placed before it
  opened at the bottom, and read it all. Its count is of the main timeline alone:
  the count of the row holds the threads, and would open a room with an unread
  thread higher up, under a false « New messages ».
- **Requests.** A request of an assistant counts as unread but no timeline shows
  it (`requestCount`): it does not widen what a receipt may go to, never back.
- **Refused.** A read refused goes out again with anything new, or after 30 s: a
  use comes with every move.
- **No timeline.** The card of a space is read whole on opening (`useReadLanding`):
  nothing else could read it.
- **Room marked unread.** The mark goes as the room opens, as the spec asks, and
  stays when the user marks the open room.
- **Stays as it was.** « Mark as read » and Delete chat read all at once: the user
  said so. `m.fully_read` still moves with the receipt of the main timeline.

## D578. The notification of a ring answers it and stays (asked by Clément, 2026-11-05; updates D47, D106; completed by D579)

- The notification of a ring has a button, « Join the call », that joins at
  once, without the screen before the call. D47 still holds for a call started
  from Twake Space.
- Only that click answers, never an address: answering opens the microphone, and
  anyone can send a link (`?call=answer` was the first version, a review showed
  that a caller who also sends a link could listen). The worker tells the open
  tab, or, with every tab closed, leaves the request in its Cache
  (`twake-chat.answer-call`) for the page it opens, which takes it once, at most
  120 s later, never in a frame. `IncomingCallBanner` answers once it knows the
  ring and its room, the ring of that notification first if two ring. The request
  is for that ring and that account: synced with that room no longer ringing, it
  goes, so a caller who hangs up and calls again within the delay rings as usual.
  A date to come in `sender_ts` no longer keeps the notification on screen.
- In « Do not disturb » the push worker still shows the notification: it knows
  nothing of that setting. It does not ring, and a click on its button answers and
  says how it goes.
- It stays on screen until the ring ends, through `requireInteraction`. The
  worker closes it at the end of the lifetime of the ring (`lifetime` of
  MSC4075, 120 s at most, 60 s for a ring of this app, D579); a tab closes it
  as soon as the ring stops, and one closed while it rings leaves that to the
  worker.
- A click on a notification is no click on the page for the browser: the sound
  of the others stays blocked until a microphone is open. LiveKit plays it by
  itself once the microphone opens, late included. With the microphone refused
  it stays silent, so the call shows « Turn on sound » (`isAudioBlocked`,
  `startAudio`), a click on the page the browser accepts.
- Checked by hand in Chrome 156 on macOS against the stack, with a real
  notification clicked through the system and two people talking (speech files
  as fake microphones): tab closed, tab hidden, encrypted room, microphone late
  and refused. The energy of the audio received and played was measured on
  both sides, on the first version, whose click ended in an address. An e2e test
  cannot click a system notification: it leaves the request the worker leaves.
- Limits (MDN compatibility data): Safari shows neither the button nor keeps
  the notification, and ignores its tag; Firefox has the button (152+) and keeps
  it on Windows only. There, the click on the notification opens the room and
  its ring, whose answer is a click on the page. Not tested in those browsers.
  Quitting the browser during a ring leaves it on macOS.
- Analytics: no new event, the sound button is a control captured by its test id.

## D579. A ring is declined from anywhere, and lasts one minute (asked by Clément, 2026-11-05; reverses the « no token » of D22, updates D72, D106, D108, D240)

- A ring started by this app lasts 60 s (`RING_MS`, `lifetime` of MSC4075). The
  cap for the rings of other clients stays 120 s. A direct call rang as long as
  the other was in it: it now rings while its ring lasts, or for 60 s from the
  join of the other when it has none.
- « Decline » is on the notification and in the page. It sends the decline of
  MSC4075 under the name of the SDK (`org.matrix.msc4310.rtc.decline`), read
  under that one and `m.rtc.decline`, as a plain event with no sticky key. The
  ring stops on the other devices of the user from their sync. In a direct call
  the caller leaves and sees « Call declined »; a group call goes on.
- Deviation (D418): the decline goes out in the clear in an encrypted room, as
  the ring (D108), because the worker has no keys. It says what the clear ring
  and memberships already say, plus who declined. Risk: a client that drops
  clear events in encrypted rooms keeps ringing. Not tried with other clients.
  Giving the worker the keys was refused: a second process on the Rust store
  (D19) that can make it diverge from the server (D282).
- The service worker reads the session of the page while a call rings
  (`public/call-watch.js`), for two uses only: sending the decline, and reading
  the newest events of the call every 5 s when no tab is visible, so that the
  notification closes when the caller hangs up, or the user answered or
  declined on another device. It reads the session of the account the push
  names, never logs the token, and finds nothing after sign-out.
- Security: a script running on the origin (XSS) can already use the sealed key,
  and the worker already holds the token in memory for the media (D525+). What
  is new is the token used with no tab open. The worker never reads `/sync`
  (it would take the to-device messages) nor the whole state of a room (every
  member of a channel polls while it rings). A decline that does not reach the
  room opens the room, whose ring declines from the page.
- Measured in Chrome 156 on macOS, push through FCM from a real Synapse (local
  gateway in place of Sygnal), click through the system:

  | Chrome | Notification | Sound |
  | --- | --- | --- |
  | A window open, Chat closed | under 1 s; closes 60 s later, 8 s after a hang-up | none |
  | No window, process alive (3 runs) | none, FCM accepts the push; shows 5 to 6 s after a window opens, if the ring still lasts | none |
  | Quit | none; shows at the next start if the ring still lasts, dropped after | none |

  Decline with Chat closed: the caller left 0.2 to 0.3 s after the click, encrypted
  room too, no window opened.
- So a call does not ring with the browser closed, and this cannot be fixed from
  the web: a worker plays no sound, and Chrome on macOS asks the system for none
  (`hasSound: false` in the log of NotificationCenter, whatever `silent` says).
  This corrects D240, which counted on the sound of the system. Showing the
  notification again every 5 s with `renotify` only updates it there, without a
  new alert (`Updating existing delivered record`), so the worker does not do it.
  Windows and Android were not tried. A real ring with the browser closed needs a
  native app.
- In-app « Do not disturb » lives in the storage of the page: the worker does not
  read it, as before.
- Analytics: `call_declined`, from the page only; the worker sends no event.
- The caller stays in the call when the ring ends with no answer: the app does not hang up for them (Clément, 2026-11-05).
- **Limits**: two accounts of one person in the same room share one notification, whose Decline answers for the account notified; the tag holds no account because a pusher registered before this would not send it, and the page and the worker would no longer close the same notification. A new ring of the same room arriving while the page loads after a click is answered.

## D582. Quality gates as a ratchet: complexity 10, 300 lines a file, knip in the CI (asked by Clément, 2026-11-06)

Agents and people could add long files and tangled functions without anything failing. The gates below fail the CI (`npm run lint`, `npm run knip`) at the first new violation; today's debt is frozen and may only shrink.

- **complexity 10** (`src/**/*.{ts,tsx}`, no spec, no `src/test/`, no port contract suites): CRAP is never below the cyclomatic complexity, so a function above 10 cannot pass ub-mode's `crapper` limit (CRAP < 10) whatever its coverage. The ESLint default is 20. 149 functions frozen.
- **max-lines 300** code lines (blank and comment lines skipped): the ESLint default, also the value of the Airbnb base, which keeps it off. 54 files frozen. Known ceiling: the rule reports once per file, so a frozen file can still grow; a new file is held at 300.
- **Freeze**: `eslint . --suppress-rule complexity --suppress-rule max-lines` into `eslint-suppressions.json`. `scripts/check-suppressions.mjs` lets a rule enter once, then its count may only shrink (`eslint . --prune-suppressions` after a fix).
- **knip** (`npm run knip`, in the check job, pull requests too): unused files, unused dependencies and unlisted dependencies only; 2 s and 270 MB. Unused exports (22) and exported types (51) are not gated yet: a React file is for react-dev, and they are a list to work through before the gate can include them.

## D591. A failed report keeps its dialog; errors of the message dialogs are toasts (asked by Clément, 2026-11-06)

- **Report**: when the server refuses a report, the dialog stays open with its reason and its button enabled, so that the user tries again; the error is the toast « The action failed… », never a block inside the dialog. A report that goes through closes with « Message reported ».
- **Edit history**: when the versions of a message cannot be loaded, or come back empty (the message is no longer known), the dialog closes with the toast « The edit history could not be loaded. » instead of an empty list. The adapter already falls back to the latest edit it holds when the server does not answer, so this is rare.
- **Reason**: stays optional. The Matrix spec takes an event report without one (`reason` optional in `report_content.yaml`); the DSA (art. 16(2)(a)) asks a host to enable a substantiated explanation for illegal content, not to require it, and recital 14 keeps private messaging out of the online platforms. Clément turned down a « Illegal content » category with a mandatory reason.

## D594. Inside Twake Space, a call stays in the Chat tab (asked by Clément, 2026-11-05; updates D47, D91, D110)

« Quand on fait une visio, qu'on détache la fenêtre, l'onglet de chat dans Space devient blanc, on devrait voir le salon. » Space has one frame of Chat, and while Chat asks for the page (`fillPage`) it moved that frame into its floating call window: the Chat tab was left empty.

- On the Chat tab, Space keeps the frame in its panel: Chat draws the call beside the conversation (D195), below 769 px the call alone (D91). The floating window shows on the other tabs and pages only; it is the same frame, so the call goes on (linagora/twake-space#616).
- Nothing changes in Chat: it still asks for the page for the whole call (D110), which keeps the frame within reach on any tab.
- **Limits**: on the Chat tab there is no small window any more, and the dialogs of Chat during the call stay within the frame, as before.

## D595. A tab on an older build offers a reload (asked by Clément, 2026-11-06; follows D124)

A user's message in a thread never left; a hard refresh fixed it. The tab most likely ran a build older than the one deployed (not proven: the Sentry release of that session would tell). Nothing told the user, so it looked like a bug. PR #876 (a reload button in the emoji picker alone) was closed on 2026-10-29; this is the general case.

- **Build id**: each build has its own id, in the bundle (`BUILD_ID`, `src/app/config.ts`) and in `/version.json` (`{ "build": "…" }`, written by `rsbuild.config.ts`). The commit in CI (`build-args` of `ci.yml`, `ARG BUILD_ID` of the Dockerfile), the time of the build otherwise. The version of `package.json` is not enough: the builds of `main` share it until a release.
- **Check**: the tab reads `/version.json` (`no-store`, nginx too) every 10 min, when it gets the focus or becomes visible again, when it comes back online, and at once when a lazy chunk fails to load (`orLoadFailed`), the usual sign of an older tab. A response that is not that JSON (the dev server without the file, an error) is no new build.
- **Dialog** « New version available », « Reload » or « Later »; « Later », Escape or a click outside hide it for 30 min. Reloading is enough: the worker of the new build takes the keys store and the tabs of the old one reload (D124).
- **Sentry**: the release is `<version>+<build id>`. `package.json` stays at the same version across the builds of `main` and the deployment tags, so the version alone named every build alike and could not tell an older tab.
- **Ceiling**: during a rollout with several pods, the old and the new one both answer for a moment, so a tab just reloaded may be offered a reload once more. Accepted: one more click, then the same build everywhere.


## D605. A link to a message far back jumps to it with /context (bug relayed by Clément, 2026-11-06; updates D560)

> « Si je clique sur le lien pinned, ça bouge pas. […] Si le pin est très loin dans le temps, j'ai aucune indication visuelle que c'est en train de faire un truc. »

The pin of « Twake Workplace Environments and Ops support » is 1 579 events back. A link (`?event=`: a pin, a search result) paged the live timeline back 30 events at a time, at most 10 pages, then stopped without a word. Clément refused more pages with an indicator (too many requests) and chose the jump of the spec.

- **Jump**: a message not loaded is fetched with `GET /rooms/{roomId}/context/{eventId}` (`client.getEventTimeline`, `timelineSupport: true` in `startMatrixChat`), once per anchor; the pages above and below it come as the reader scrolls, or at once when the window does not fill the screen. The view reads the chain of neighbouring timelines (`mainTimelineOf`), so pages that meet the live timeline join it.
- **Anchor**: the message jumped to is a parameter of the view (`fetchChatView(roomId, anchorEventId)`), kept by the conversation (`ChatPane`), never in the shared worker, which serves every tab. It is dropped once the window joins live, on « Jump to latest », or when the message cannot be reached (unknown, a reply in a thread): then the live view, no loop.
- **Detached view**: while the newest messages are not loaded (`ChatView.hasNewerMessages`), « Jump to latest » shows and no read receipt is sent (D575): a receipt from an old window would make the room read, or move its read point back.
- Unchanged: a pinned reply in a thread opens its thread window (D438); « Go to date » still pages back (`MAX_DATE_PAGES`), `/timestamp_to_event` would give it the same jump.
- Risk: the SDK keeps every timeline a jump loaded until the page is reloaded (no API to drop one); 10 jumps between two pins kept the heap of the page at 72 to 78 MB (the page before: 178 to 1 155 MB, the pages piling up). Scrolling down by hand from a far pin to the live messages still loads every page on the way, as scrolling up did (5 000 events: about 2.5 GB), since the list is not windowed. The last readers and the missed calls of a far window are read from what is loaded around it.

## D611. The search of a room in the clear asks the server too (reported by Taisiya, #881, 2026-11-06; completes D21, D484)

The search of a room found only what this device had read, so messages the server holds were missing, while the Flutter client finds them (it uses `POST /_matrix/client/v3/search`, Server Side Search).

- For a room in the room list that is not encrypted, `searchMessages` also asks the server (`ServerSearch`, `MatrixServerSearch`), in parallel with the local index. The results go through the same filters (author, date, file, ignored people, Delete chat), once per message, newest first. They are not written into the local index.
- An encrypted or unknown room never leaves the device (D21). A search with no words (author only) stays local. A failing server leaves the local results.
- Limits: one page of server results (`next_batch` is not followed); `isComplete` and « Search older » (D484) are unchanged.

## D616. End-to-end tests run nightly only, never by hand or locally (asked by Clément, 2026-11-09; updates D411)

The e2e suite runs every night on `main` and nowhere else: not on a pull
request (D411), not by hand (`gh workflow run e2e.yml`), not locally. The
tests are still written and updated with each feature (D9, the commit hook
still asks for one); a failure is read in the nightly results. The e2e section
of `AGENTS.md` moves to `docs/e2e.md`, the root keeping a summary;
`docs/release.md` follows.

## D617. Translate received messages automatically with the Scribe, off by default (asked by Clément, 2026-11-09; completes D588; updated by D718, 2026-11-17)

Asked by Clément: an option in the settings so that the messages received show translated into a language of the reader by themselves, by the Scribe only, braked, off by default: every message translated is a request to the Scribe of the workplace.

- **Setting**: Settings › Appearance, under Language, only where the workplace has a Scribe: a switch « Translate received messages automatically » (off by default) and the language, one of the four of the catalogue (`TRANSLATE_PROMPTS`), enabled while the switch is on. Turning it on picks the language of the screen when the Scribe has it, else English. The help says that the text of the messages goes to the Scribe, never in encrypted rooms, and that the first manual « Translate » signs in to the Scribe. Kept in the account data `app.twake.chat.auto_translate` (`{ enabled, prompt }`, D418); absent or malformed is off.
- **Which messages**: a text of someone else the Scribe can translate (`isTranslatable`), in a room that offers the Scribe (`offersScribe`, D215) and is not encrypted, clearly in another language (`isLikelyIn` of `src/domain/languageGuess.ts`: Cyrillic, Vietnamese letters, French or English stopwords on four words or more; short, emoji, links or a tie are left alone).
- **Brakes**, for the tab: only a bubble actually on screen (one shared IntersectionObserver, no margin) while the user is there (`isUserThere` of `useReadOnScreen`: page visible, focus, used in the last 30 s); once per message; one request in flight, in order; at most 20 a minute, beyond which a message is dropped, neither queued nor asked later (it stays in its language, the manual « Translate » still works); a cache in memory of 500 messages, never on disk. The setting is read once per pane, not per message; off, nothing is watched nor asked.
- **Encrypted rooms are left out of the automatic translation**, even where their owner turned the Scribe on: the text would go to the AI without a click of the reader. The manual « Translate » (D588) still works there. Conservative default; Clément can reverse it.
- **Shown** as the manual translation (D588): italics, « Translated by Scribe », « Show original ». « Show original » keeps that message in its language: it is not translated again by itself. A message edited after its translation shows its new original and is not translated again by itself; the manual « Translate » still works.
- **Sign-in is never automatic**: without a session of the Scribe in the page nothing is asked; the SSO popup opens only from a click (the first manual « Translate »). A failure is silent, no toast: the original stays.
- Analytics: `auto_translate_changed` (`prompt` or null, `input`), `auto_translate_failed`, `message_auto_translated` (`roomId`, `prompt`).
- `src/domain/languageGuess.ts`, `src/domain/scribe.ts` (`readAutoTranslate`), `src/domain/extensions.ts`, `src/adapters/matrix/MatrixAccountPrefs.ts`, `src/application/useCases/roomActions.ts`, `src/ui/autoTranslate.ts`, `src/ui/MessageTranslation.tsx`, `src/ui/useMessageActions.tsx`, `src/ui/AutoTranslateSetting.tsx`, `src/ui/useReadOnScreen.ts`.

## D618. A call pops out of the tab when the user switches tab (asked by Clément, 2026-11-09; updates D571)

> « ça peut être pratique pour changer de page d'onglet, genre comme sur youtube sur arc quand tu changes de page t'as un petit player en détaché »

The window of D571 follows the call across the screens of Chat, not across the tabs of the browser: in another tab or another app, the call was out of sight.

- **When**: during a call, switching to another tab opens the call in a window of the system, above every app (Document Picture-in-Picture). The app registers `enterpictureinpicture` of the Media Session while the call lasts, and Chrome calls it on a switch of tab while the page captures the microphone or the camera, without a gesture (Chrome 120, a site setting on by default: https://developer.chrome.com/blog/automatic-picture-in-picture).
- **Back**: Chrome closes the window when the tab is visible again; closing it by hand does the same. The call goes back to where it was, its room or the window of D571; nothing of the call stops. Hanging up closes it.
- **Once**: while the window is open, the call shows nowhere else in the page, so its view mounts once (the microphone of D571).
- **Its size** is the one of the window of D571; its place is the browser's, a page cannot set it.
- **Styles**: the CSS of the app is copied in once, the styles of what renders there are written in its document, and the attributes of `<html>` (theme, language) follow.
- **Where**: Chromium (Chrome, Edge, Opera). Arc has the window but keeps the action for Google Meet alone (flags `MediaSessionEnterPictureInPictureOnGMeetOnly` and `UseChromiumAutoPiPForGMeetOnly` in its 1.172 binary, 2026-11-11; the Meet pop-out seen there is that exception): for any other site, « Pop out of the tab » of D619 alone. Firefox has the window (151) but, as far as we know, not the action that opens it at a tab switch; Safari has neither. There, D571 alone. Never inside Twake Space: the API is only for a top-level page (https://wicg.github.io/document-picture-in-picture/), and Space has its own call window.
- **Not done**: a button to pop the call out by hand; the same window would serve.
- **Risk**: Arc may show its own player of one video first; Playwright cannot switch a real tab, so the end-to-end test calls the action itself.

## D620. The code wins over a stale instruction file, and each mismatch is reported (asked by Clément, 2026-11-09)

In a study of Claude Code and Codex (Xu and Wu, arXiv 2610.30571, 2026-10-22), 90.1 % of the choices followed an instruction file that the code no longer matched; Codex rewrote working code to fit it and broke its tests. One sentence giving the code precedence moved code-following from 4.2 % to 91.4 %.

- `AGENTS.md` carries that sentence as tested: « When an instruction file and the existing code disagree, follow the conventions in the code, and point out each mismatch in your final reply. » Colleagues' agents read it without the user-level files.
- A decision of this file that the code contradicts is reported too, never settled in silence: either the code has a bug or the decision is stale, and a person picks.

## D633. Motion: no animation on keyboard and right-click actions, menus 150 ms, MUI follows reduced motion (Emil skills audit, asked by Clément, 2026-11-09)

The audit of the motion against the Emil Kowalski skills found the defaults of MUI where D34 had chosen nothing: a fade on a palette opened from the keyboard, menus that grow for about 300 ms and make the next click wait for their exit, a search field that gets the keyboard only once its picker has entered.

- **Keyboard and right click: nothing moves.** Spotchat (Ctrl+K) shows at once, its card and the page behind it with no fade. The menu of a message opened by a right click (or the menu key) is just there, as a context menu; so is the one of a row of the room list.
- **Menus and pickers opened by a click: 150 ms in, out at once**, on `EASE_OUT` (`MENU_TIMEOUT` of `src/ds/motion.ts`): the « … » of a message (its submenu, a Popper since D623, is just there), the emoji picker of the composer and « More reactions ». Nothing waits for an exit, so the backdrop never takes the next click. The search of a picker has the keyboard as it opens (`onEntering`), or as it mounts when its chunk comes later (`autoFocus`); never a timer.
- **One entrance per container.** The format toolbar of the composer no longer arrives each time a room or a thread window opens: it is drawn with them. A page of the side pane (the info, Edit, Permissions) has no entrance of its own: the pane carries it, and a page that replaces another is just there.
- **What unfolds**: every `Collapse` takes the 200 ms on `EASE_OUT` of D34 (`UNFOLD`), the people picked in Create and the roles of Permissions too, and the chevrons of a space or a section turn with it, same time, same curve (`CHEVRON_TURN`). The hover of a thread card is a 150 ms change of colour.
- **The question of the assistant** arrives from its edge (8 px, 200 ms, `EASE_OUT`) when it shows at the front; the cards behind move back on the same curve, and one that comes forward does not arrive again.
- **Reduced motion**: the theme sets `motion.reducedMotion: 'system'` (MUI 9): with « reduce motion », the transitions of MUI take no time at all, and nothing waits for them (focus, closing, the backdrop). The CSS rule of D34 that cuts every animation stays. The arrows of the filter chips scroll at once there: a smooth scroll asked from script ignores that CSS.
- **Tooltips** still wait 1 s before the first one (Clément, 2026-10-07); once one shows, its neighbours show at once (`enterNextDelay: 0`, the hysteresis of MUI).
- **Kept**: D34 as it was (little motion, where it helps; nothing waits for an exit), D53, D352.
- **Not done here**: the default Grow of the other menus, the ripple, the indicator of the tabs and the fade of the dialogs come from twake-mui and MUI: to change there, not overridden in Chat.

## D634. Touch: long press opens a message's menu, hover only with a mouse, safe areas (Emil skills audit, asked by Clément, 2026-11-09; completes D234, D478)

The audit of the app against the `mobile-native` and `gestures` skills
(`~/.claude/dev-notes/twake-space-chat/emil-pass/D-mobile-gestes.md`) found
that a touch screen reached the « … » of a message through a hover that
stays after a tap (iOS), and that the page ignored the notch and the
keyboard of Android.

- **Long press on a message**: a finger (or a pen) held 500 ms on a message
  opens the menu of its « … » where the finger is, as a right click does
  (D234) and as a room row does (D478): `watchLongPress`, wired by
  `MessageToolbarFor`. A finger that moves (a scroll), a short tap and a
  held mouse open nothing; the click that ends the press is swallowed. On a
  touch screen the message is not selectable and shows no callout of iOS:
  « Copy » is in the menu (as WhatsApp). Product choice: a part of a message
  can no longer be selected on a touch screen.
- **Hover with a mouse only**: the toolbar of a message (quick reactions,
  Reply, « … ») shows on hover only under `(hover: hover) and (pointer:
  fine)`; on a touch screen the long press is the way in, the keyboard keeps
  its focus. One place says it: `CAN_HOVER` / `CANNOT_HOVER` of
  `src/ds/hover.ts`, used by every hover of `src/ds/` (a MUI button keeps
  its colour at rest under a tap, over the transparent hover MUI gives it
  there). A tap no longer leaves a hover colour behind: the send button and
  « jump to latest » stay blue, the microphone and camera keep the tint
  that tells on from off, rows, chips, tiles and cards keep their look. The
  own answer of a poll keeps its rule, which is its colour at rest. The close button of the mini player
  always shows on a touch screen.
- **Search fields**: a `small` search field (14 px) is drawn `medium` (16 px)
  on a touch screen (`pointer: coarse`), as iOS zooms the page into a field
  under 16 px and never zooms back (`ds/SearchField`): the list, the emoji
  and GIF pickers, the search of a room, the pickers of people. To fix in
  twake-mui too.
- **The page** (`public/index.html`): `viewport-fit=cover` with the bottom
  bar, the app bar and the foot of the composer (the last thing of a room on
  a phone, where the bottom bar is gone) padded by `env(safe-area-inset-*)`
  (0 off a phone),
  `interactive-widget=resizes-content` so that the keyboard of Android
  shrinks the layout instead of sliding the page up, and one `theme-color`
  for the light scheme (`#ffffff`) and one for the dark one (`#4E5052`, the
  paper of twake-mui), the page staying zoomable. A theme picked in
  Settings › Appearance gives every `theme-color` its colour; « Theme of the
  system » gives each its own back (`paintBrowserBar`, run by
  `SharedTheme`).
- **Not done**: the platform bar (`@linagora/twake-bar`) gets no safe area
  yet.
- **Risk**: nothing was tried on a phone; the end-to-end tests emulate a
  touch screen (`e2e/tests/touch.ts`).

## D636. One toast host: a queue, 4 s for information, until closed with an action or an error (Emil skills audit, asked by Clément, 2026-11-09; completes D374, D488)

The audit of the libraries (Emil Kowalski's skills) found 18 toasts built one by one on the twake-mui Snackbar, each with its own open state, two singleton stores copied from one another (`backgroundNotice`, `DeletedChatNotice`), durations from 2 to 10 s, or none, one toast at the top of the window, and two toasts that could show over each other.

- **One host**: `ui/toasts.tsx` keeps one queue for the page; `ToastHost`, mounted once by `App`, draws its first toast with the bare twake-mui `Snackbar` (`message` and `action`, no Alert, no `sx`), at the bottom centre where twake-mui puts it (D488). A screen asks with `showToast({ message, action?, isError? })`; a toast told by a screen that closed since (the selection bar, the page of a new room) still shows. Neither Sonner (it doubles the Snackbar of twake-mui) nor `useAlert` of twake-mui (it puts an `Alert` in the Snackbar, which D488 refuses).
- **One at a time, in order**: a toast asked for while another shows waits behind it. A toast that stays until closed keeps its place, and the later ones wait until it is closed: an Undo is never pushed away (Clément's answer to the open question of the audit).
- **Durations, in one place** (`TOAST_MS`): a toast of information without action goes after 4 s (twake-mui's theme defaults to 2 s, too short to read a sentence); MUI pauses it while the pointer is on it, and a click elsewhere closes it, as before. A toast with an action, or an error, has no timer and a Close button (D374, WCAG 2.2.1), and a click elsewhere leaves it.
- **What is an error**: an action that failed, a copy the browser refused, a link to copy by hand, the people or the picture a new room could not get. The dialogs of a message say a failure through their own `onFailed`, a success through `onDone`.
- « Chat deleted » still closes once a room opens (D374). « The people could not be added » (`backgroundNotice`, D374) now shows at the bottom like the others, as an error. A switch of account no longer drops the toasts: each names its room or its account.
- **Risk**: a forgotten error toast holds the queue; it says what failed, and Close is one click.

## D639. One person card, shared by the author profile and the Contact info of a direct message (asked by Clément, 2026-11-09; completes D188, D466)

> Clément, 2026-11-09: one person card everywhere (« Oui »).

The profile of an author (`ProfilePanel`) and the Contact info of a direct message (`InfoPanel`) each drew the person their own way: the direct message showed the last activity alone, without the status, the bot badge or « verified by Twake ».

- **One card**: `ui/PersonHero` (avatar and presence dot, the name with its badges, the status then the presence on two lines, the picture enlarged with the name alone) and `ui/PersonCard` (the tiles Message / Video / Search / More of the D188 template, the card of ids with Share and Block, the chats in common, the e-mail row of a menu) serve both. The direct message now shows the status and the badges; for it this reverses « member count or last activity » of D188. Still one read of the presence and of the status per person on screen (D466, D474).
- **Kept per place**: the heading levels (h1 title and h2 name in the Contact info; h2/h3 in the profile on wide screens), « Edit », the « … » menu (that of the room in a direct message, with its e-mail row; that of the person in a profile, `ui/PersonMenu`), Video hidden in the direct message with the assistant, no Leave nor Delete in the card of a direct message (D225).
- **Test ids**: the person part answers to `profile-*` in both (`profile-status`, `profile-presence`, `profile-message`, `profile-video`, `profile-search`, `profile-more`, `profile-email`); the tiles of a group room keep `info-*`. Blocking is the same component and call in both (`ignorePerson`, never leaving): `profile-ignore` in a profile, `block-user` in a direct message.
- `src/ui/PersonHero.tsx`, `src/ui/PersonCard.tsx`, `src/ui/PersonMenu.tsx`, `src/ui/ProfilePanel.tsx`, `src/ui/InfoPanel.tsx`.

## D642. A badge says what it counts: blue for unread, red for what targets the user (asked by Clément, 2026-11-09; reverses the all-blue of D615 for mentions and the bell)

The team preferred blue badges; on the bottom bar a blue count sat on the blue of the current tab, and the bell is blue too. Two previews followed: this one, and a WhatsApp-like one (all blue, the Chat tab counting conversations), judged a bit too funky by a colleague for the first and set aside by Clément for the second.

- **Blue** (`primary.main`): unread counts, on a room row, a folded section or space and the Chat tab (still a count of messages); the dot of « Marked as unread » (D615).
- **Red** (`error.main`): what targets the user: the « @ » of a mention wherever it shows, and the count of the bell. `UnreadBadge` takes `isAlert`, `hasMention` by default.
- **Grey**: a muted room, a mention included (D187). The count of the title of the Activity stays as D224.
- **Ring**: a badge on an icon (the bell, the bottom bar) has a 2 px ring of `background.paper` that detaches it from the icon; a row of the list has none (D601).
- Unchanged: the current tab of the bottom bar, its filled grey icon on a grey pill (D615).
- Risk: `isDot` with `isAlert` would draw a red dot; no caller does so today.
- `src/ds/RoomRow/RoomRow.tsx`, `src/ds/IconAction/IconAction.tsx`, `src/ds/BottomNav/BottomNav.tsx`, `e2e/tests/badge-colours.e2e.ts`.

## D651. Analytics name every control, choice and dialog (asked by Clément, 2026-11-09; updates D404)

> « toutes les features, boutons, choix de personnalisation, action, pages vues doivent etre track »

- **Controls**: every control of the screens has its own static `data-testid`; a repeated one (a row, a quick reaction) shares one id, and a suffix only comes from an enum. A test id may hold capitals and underscores (`rule-mentionsOfMe`); `!`, `@` and `:` still make it `unknown`. The chip of a user folder no longer carries the folder name in its id, the providers of « Add account » share one id, and a link of a message is `message-link`: the sanitizer drops any `data-testid` the sender wrote. A spec reads the sources and fails on a control without its id.
- **Choices**: `ui_clicked` of a switch, checkbox, radio, `menuitemcheckbox` or `menuitemradio` carries `checked`, the state chosen. The room access and the page colour carry their value on `room_settings_saved` and `page_style_saved`; the other settings already did.
- **Dialogs**: every dialog closed sends `dialog_left` with the static id of its root, the route pattern and its visible time; a page hidden while it is open reports the time seen so far. A floating window or a popover is not a dialog. Every `<Dialog>` carries an id, the shared ones (`ConfirmDialog`, `ReasonDialog`, `Spotlight`, `CallInvite`) by a required prop, one per action.
- **Twake Space**: clicks and dialogs on the overlay of Twake Space (D111) are captured as on the page.
- **Searches**: `messages_searched` with the count of results, never the query nor its length; nothing for an empty query. The search of the room list stays `room_list_filtered`, the cancel of an attachment `attachment_discarded`.
- **Risk**: `messages_searched` comes from the query of the search (deferred, not debounced), so each settled search while typing and a refetch send it again; a dialog open when the overlay connects is not reported.

## D652. Do not disturb is the account's master push rule (asked by Clément, 2026-11-10; updates D439, D650)

Clément: Do not disturb must cut the notifications and the calls, and stay after a reload.

- **One truth**: Do not disturb is the push rule `.m.rule.master` of the account (Matrix spec, push rules), enabled while on. The moon of the room list and the « Do not disturb » preset of « My status » read and write it; nothing is kept in the browser or in custom account data. It survives a reload, is the same on every tab and device, and follows a change made by another client.
- **What it cuts**: the server sends no push (closed browser, other devices, the Flutter client too); the app shows no notification and no incoming call window or ring. If the rule cannot be read, the app rings: a call is never lost to an error.
- **What it keeps**: mentions, unread counts, Activity and missed calls are computed as if the rule were off (`isShownMessage`, `missedCalls`).
- **Not used**: the « busy » presence of MSC3026, abandoned on 2026-07-20 (matrix-spec-proposals#3026). The presence is `unavailable`; the moon the others see is D893 (a profile field under `app.twake.chat.*`, MSC4133).
- **Risk**: a « mute all » set in another client shows as Do not disturb here, it is the same rule; the mentions are silent too, as on iOS.

## D657. The call moves to an iframe of Meet, end-to-end encryption kept (asked by Clément, 2026-11-11; updates D30, D430, D571, D618)

Product meeting: the LiveKit client rewritten in Chat duplicates Meet. Chat shows Meet in an iframe instead, with the design kept, as it does for Drive and Mail. Clément wants a lasting, solid solution, with as many pull requests on `linto-ai/meet` as needed.

- **Intent**: the platform answers « I want a video call » with the URL of Meet's companion app; Chat puts it in a frame through cozy-interapp (model: `adapters/mail/TwakeMailComposer`). No Meet URL in an env file or in the code: the platform names it.
- **Flag**: a switch of the device, in the Development section of the Settings, shown after ten taps on the version line of the About page (D658). Without it the call is today's.
- **Room**: first the room the side service already creates for the Matrix room (D387), so the two UIs meet in one call; later a room created by the intent.
- **Encryption kept (reverses nothing of D430)**: Chat keeps the Matrix keys and relays to the frame the token of `/sfu/get` (identity `@user:server:device`) and, as a stream, the key of each participant; Meet gives them to the E2EE of LiveKit with the same key provider as Chat (one key per participant, no ratchet). A key shared by all would break Element Call and mixed calls. Meet has no E2EE today: the work is a series of pull requests on Meet (frame-ancestors, host bridge, external token, E2EE, server refusal of recording and transcription in an encrypted room).
- **Signalling stays**: MatrixRTC members, ring, missed calls, badges (D577, D578).
- **Headers (this step)**: `Permissions-Policy` was `camera=(self), microphone=(self)`, which no `allow=` can delegate; it is now `camera=*, microphone=*`: a frame gets them only when the page asks with `allow=`, and `frame-src` bounds which frames exist. The origin of Meet goes to `frame-src` by `CSP_FRAME_SRC`.
- **Open**: end-to-end encryption in a cross-origin frame on Chrome, Firefox and Safari (a throwaway prototype first); accounts of another homeserver (no stack, no intent); the floating window and PiP (D571, D618); `allow=` in cozy-interapp.
- **Risk**: the keys live in the JavaScript of Meet's origin, so the encryption no longer protects against the operator of Meet; until the open points are closed LiveKit stays for what the frame cannot do.

## D660. The call can be drawn in a frame of Meet: the join through the host token (asked by Clément, 2026-11-11; completes D657, D658; updates D25)

Clément chose how the frame enters the room: with the LiveKit token of `/sfu/get` that Chat already asks (identity `@user:server:device`, room still restricted), never a session of Meet and never a room opened to everyone (`trusted`). The pull requests on Meet for end-to-end encryption come after; this step is the application seam only.

- **Port `CallFrame`** (`application/ports/CallFrame.ts`): `open(options, handlers)` with the room, the call server and the token, and the handlers `onJoined`, `onLeft`, `onError`; its `close` silences them. A fake and a contract suite (D446). No adapter yet: the intent of the platform comes with the pull requests of the platform.
- **Frame path of `join`** (`useCases/callFrameJoin.ts`): taken only when asked (`inFrame`), a frame exists, and the room is neither encrypted (D430) nor a voice room (D61). Everything else is the call of today, untouched. The user is announced (`saveJoin`, ring, thread of D105) only when the frame says they are in, never before; the media of Chat is not connected.
- **State**: `frameState()` is `none`, `opening` (asked, the user not yet in: the host of the frame shows it) or `in`; `frameRoomId()` names the room. Leaving, or joining another room, while it opens cancels it: the frame is closed and no `call_failed` is traced; if the user was already being announced, that announcement alone is withdrawn (`saveLeave` of that room), never the call that took over. No answer from the frame within 30 s: `frame_failed`. The frame leaving or failing once in hangs the call up.
- **Risk**: until the host of the frame and the adapter exist, nothing passes `inFrame`; mixed calls (a native peer and a frame) show the frame's identity as the Matrix one only because the token keeps it. A `leave` during the decision awaits of `join` (room encryption, voice room) does not cancel the opening yet.
- `src/application/useCases/calls.ts`, `src/application/useCases/callFrameJoin.ts`, `src/application/ports/CallFrame.ts`.

## D662. Web platform guides before browser code; an Enter that confirms an IME candidate never submits (asked by Clément, 2026-11-11)

Clément asked that the agents stop reinventing what the browser already does. The skill `modern-web-guidance` of Google Chrome ([GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)) is installed in `.claude/skills/modern-web-guidance/` and `AGENTS.md` ("Modern web platform") makes it the first step before HTML, CSS or browser-side JS. It never beats the rules of `AGENTS.md`: twake-mui components stay as they are, and a guide applies only inside the supported browsers.

- **Audit** (`docs/research/modern-web-audit-2026-11-11.md`): the app already uses the platform; the scan found one rule broken in three places, and an inventory of every Enter found four more places.
- **Fix**: `ds/imeEnter.ts` is the one place that decides whether an Enter acts: not while `isComposing`, and not on `keyCode` 229 with `key === 'Enter'`, which is what Safari reports on the confirming key (WebKit bug 165004, guide `ime-safe-enter-submit`). Used by `AddAccountDialog` (server and password fields), `StatusDialog`, the Composer (its `handleKey` guards the suggestion list too), `QuickSwitcher` and `PublicRoomsDialog`. `AGENTS.md` forbids a bare `event.key === 'Enter'`.
- **Risk**: `keyCode` is deprecated; the one `oxlint-disable-next-line` that reads it says why. If a browser stops sending 229, the guide's timestamp strategy replaces it. The e2e tests dispatch a synthetic keydown: a real IME is not driven.
- `src/ds/imeEnter.ts`, `src/ds/Composer/Composer.tsx`, `src/ui/AddAccountDialog.tsx`, `src/ui/StatusDialog.tsx`, `src/ui/QuickSwitcher.tsx`, `src/ui/PublicRoomsDialog.tsx`.

## D665. The call token goes to Meet as `X-LiveKit-Token`, with one fall back to `Bearer` (asked by Clément, 2026-11-12)

Chat sends the call token to Meet as `Authorization: X-LiveKit-Token <jwt>`, and falls back once to `Bearer <jwt>` (same request) on a 401 or 403, for a Meet before v1.27. The scheme that worked is remembered by instance of `MeetActions`; when both are refused nothing is remembered and the error is that of the last answer. A network failure or a timeout never triggers the fall back.

- **Reason**: Meet v1.27 changed the scheme (commit 81876a10, `src/backend/core/authentication/livekit.py`); v1.25 (dev) and the e2e stack (v1.22+12) accept `Bearer` only.
- **Risk**: one extra request on an old Meet at first use, remembered after. The token never goes in a URL or a log.
- `src/adapters/meet/MeetActions.ts`.

## D669. A room is moved to a space from its « Edit » panel (asked by Clément, 2026-11-12; updates D170, D187)
- **Matrix**: nothing moves, links are written. `m.space.child` (state key = room, `via`) in the new space, `m.space.parent` (state key = space, `via`, `canonical: true`) in the room, then an empty `m.space.child` in the old space and an empty `m.space.parent` in the room (spec: spaces, https://spec.matrix.org/latest/client-server-api/#spaces). A room may have several parents on Matrix; the app keeps one, as the creation does. No new event type or account data.
- **UI**: under « Edit » of a channel or group, a row « Move to a Space » (hint: the current space) opens a dialog with the spaces and sub-spaces the user may add to (`canAddChildren`), indented by depth, a check on the current parent, and « No space » to take the room out. One click moves and closes; an error is a toast, the dialog stays open. The row is hidden for a direct chat, a Broadcast (D90), a room managed by Twake Space, a space (no cycles), without the right to edit the room, and when there is nowhere to go and no parent.
- **Access follows the room** (Clément, 2026-11-13): the rule of a room that is open to the members of a space (`restricted` or `knock_restricted`, what a room created in a space gets) is rewritten so that the entry naming the old space names the new one (other entries and no duplicate kept). Out of any space, with no entry left, the room becomes `invite` (`knock` for `knock_restricted`); its members stay. Other rules (invite, knock, public) are never changed. The rule is written after the new links and before the old ones are removed, so a refusal leaves the old links and a retry converges; it is skipped when the user may not change join rules.
- **Order of the writes**: the old links are those the room declares (`m.space.parent`) and those the spaces still list (`m.space.child`), so a half-done move is finished by a retry. Before any write, a known space (old or new) where the user may not add children answers `forbidden` and nothing is written. Then the missing new links first, the old ones removed after: a failure between the two leaves the room in both spaces, never in none. The `via` of `m.space.child` is the room's servers, that of `m.space.parent` the space's.
- **Limits**: a space the user has not joined (unknown, or left: the client keeps its frozen state) is left to the server. Its `m.space.parent` in the room is removed first, then its `m.space.child` best effort (a `M_FORBIDDEN` or `M_NOT_FOUND` is ignored). When the current parent is joined, lists the room and the user may not edit it, every move, « No space » included, answers `forbidden` (a toast); the dialog does not hide the rows in that case. The old links are read from the state the client has synced: a move started in the seconds after the link was written elsewhere (or by the creation of the room) can miss an `m.space.child` not yet synced and answers `ok`, nothing prompts a retry and the room is listed in both spaces until the next move.
- **Analytics**: `room_moved_to_space`, `room_move_failed` (`docs/analytics.md`), recorded after the call.
- **Tests**: unit specs, the contract of the port (D446, on the fake and on the real Synapse), an e2e (nightly, D616). Found in the real app and fixed: the indent was swallowed by `PickRowButton` (it dropped the caller's `sx`), and under React StrictMode (dev only) the focus of the tree was stolen by the dialog root.
- `src/domain/spaceChoices.ts`, `src/application/useCases/moveToSpace.ts`, `src/adapters/matrix/MatrixRoomManagement.ts` (`saveRoomSpace`), `src/adapters/matrix/spaceLinks.ts`, `src/ui/MoveToSpaceDialog.tsx`, `src/ds/SpaceTree/`.

## D672. A room schedules a meeting in Twake Calendar (asked by Clément, 2026-11-05; updated 2026-11-07, 2026-11-11)

Clément wants Chat to organise a team, with the meetings of Twake Calendar in its groups. He first proposed turning the Meet link of an event into a Chat link; his colleagues refused, so `X-OPENPAAS-VIDEOCONFERENCE` stays a Meet link. On 2026-11-07 he moved the item from the « … » of the room header to the « + » of the composer, beside « Create a poll », and asked for the form of Calendar itself in Chat, no copy of it, the room told of the meeting once saved.

Updated 2026-11-11: the reviewers of Calendar asked for a cozy-stack intent rather than a page framed by Chat with its own `postMessage` contract; Calendar serves it (linagora/twake-calendar-frontend#2022, README « Cozy-stack intents »). The embed (`/embed/newEvent`, the `twake-calendar:*` messages) is gone from Chat.

- « Schedule a meeting », in the « + » of the composer of a room or a direct message, opens the form of Calendar for a new event. Without `TWAKE_CALENDAR_URL`, no item.
- **The intent**: with the stack of the workplace (`TWAKE_DRIVE_URL`, `SSO_URL`, `SSO_CLIENT_ID`) and the Twake SSO in the page, the form is the intent `CREATE io.cozy.calendar.events`, data `{ attendees }`, in a dialog of Chat (`IntentDialog`), exactly as the composer of Twake Mail (D65): the ID token of the SSO exchanged for a token of the stack, which sends the intent to the page of Calendar it knows (`calendar.embedded-app-url`), shown with cozy-interapp (`TwakeCalendarScheduler`, port `MeetingScheduler`). Calendar gives back the event created (`uid`, `title`, `start`, `end`, `allDay`, `timeZone`, `videoConferenceUrl`, `url`), null when the form was closed without saving, and throws when it cannot serve it (its session ended, the token or the intent refused). Chat reads that result as untrusted (`readCreatedMeeting`): anything of another shape is no meeting, and a link is kept only as a web link, one line.
- **The dialog**: a progress bar while the attendees are read, then the form. Until Calendar shows it (`readyToUse`), its close button, Escape and a click beside it close the dialog; once shown, only its own close ends it, so a stray key or click never loses what is being written. Calendar hides the close button of Chat when it draws its own (`hideCross`). Inside Twake Space the dialog is on the overlay, as every intent (D111), cozy-interapp listening on the window of the overlay (D158): the former exception to D111, made for the greeting of the embed, no longer applies.
- **Sign-in, as Drive** (Clément, 2026-11-11, « Se connecter comme Drive »): with the stack of the workplace but the Twake SSO not in the page (usual inside Twake Space, before Drive or the Scribe signed the frame in), the click signs in as the Drive picker does (`MeetingScheduler.signIn`, `WorkplaceStack.signIn`: the hidden frame, never a popup since D892), asked within the click, before any await, so that the browser lets the popup open; the click after a refused hidden frame opens the popup at once. Signed in, the form opens in the dialog; the sign-in refused (popup blocked or closed) or the page still signed out, the tab below opens instead, a link when the browser refuses it. `meeting_form_opened` is tracked at the click either way. « Send an e-mail » signs in the same way since D659.
- **Without the intent** (no stack of the workplace, or the sign-in above failed), the item opens `/newEvent?attendee=…` of Calendar in a tab, as « Send an e-mail » does without it: the tab opens during the click, then goes to Calendar once the attendees are read, since a tab opened after a request is blocked; a refused tab gets a link in a snackbar. Only `meeting_form_opened` is tracked there: nothing of the tab comes back.
- The attendees: the other members, by their address in the address book of ToM (`/_twake/addressbook`), one request, read before the form shows. `/_twake/v1/user_info` is not used: it hides the address of a person who keeps it private (D78). Corrected 2026-12-02 (D868): the address book applies the same choice, so a member who hides their address is left out too. The bots and the user are left out, and so is a member the address book does not know (another server, outside the organisation): `missingCount` counts them. Past 50 addresses, nobody is prefilled: a long link can be refused. A failed read opens the empty form; ToM down says so in a toast, and the next opening reads the book again.
- A meeting created closes the dialog and sends one plain `m.text` to the room through the same use case as a typed message: « 📅 » and the title, the date and hours in the language of the sender and the zone of the meeting, named (the zone of the sender when Calendar gives none it knows; an all-day event: its days in UTC, without hours, the end Calendar sends excluded as in RFC 5545, so one day reads as one date), the link of the video conference and the link of the event when there are. It starts with « 📅 » so that a title starting with « / » is never read as a command. No card, no custom event: any client reads it.
- **Fallback**: Calendar failing, or not showing its form within 30 s (`READY_TIMEOUT_MS`: the stack without `calendar.embedded-app-url`, the page of Calendar failing), closes the dialog, removes its frame and opens `/newEvent?attendee=…` in a tab. That tab is opened without a click of the user: a browser that refuses it gets a link to it, in a snackbar. Once the form shows, there is no limit.
- **CSP**: the frame of the intent is on the origin of Calendar (`calendar.embedded-app-url` of the stack, the origin of `TWAKE_CALENDAR_URL`), so that origin stays in `frame-src`, on the main page and on `/embed/`, whose overlay holds the dialog inside Twake Space (`docker/40-twake-env.sh`). A stack whose `calendar.embedded-app-url` is on another origin needs it in `CSP_FRAME_SRC`.
- Analytics: `meeting_form_opened` (`input`, at the click), `meeting_form_closed` (`outcome`: `created`, `cancelled`, `unavailable`; `attendeeCount`, `missingCount`).
- **Limits**: Calendar takes attendees alone, so neither the title nor a link to the room is prefilled. Nothing else is written to Matrix: no state, no event but the message.

## D682. Every call is one bubble in the conversation, written by the caller (asked by Clément from a design, 2026-11-13; updates D577, D108; deviation from the Matrix spec, D418)

Design: a bubble per call, with a plain blue icon, no disc (camera or phone; Clément, 2026-11-16), « Incoming / Outgoing (Video) Call », a status line with its own arrow (call_missed, call_received, call_made; red « Missed » incoming, red « Canceled » outgoing, green duration when answered) and the time; own calls on the right, received ones in the column of received bubbles, same row padding as a message.

- **No event in the spec says a call ended, or for how long** (MSC4075 has the ring and the decline only; the memberships are state, overwritten when a device leaves). So the caller's client writes one timeline event when it leaves, `app.twake.chat.call`: `{ intent: 'audio'|'video', started_ts, answered_ts?, ended_ts, 'm.relates_to': m.reference to the ring }`. Sent in the clear like the ring (D108), by `saveLeave` of `MatrixCalls`; one per call; the callee never writes. `domain/callLine.ts` reads it (`toCallLine`): answered if `answered_ts`, else missed for the reader and canceled for the caller; duration `ended_ts - answered_ts`.
- **`answered_ts`** is the arrival of the first other member after the ring, kept even if that member leaves first.
- **The ring of D577 stays** as the line of a call with no trusted line (an older call, or a caller who closed the tab), now with `call` (incoming, missed) and the intent read from `m.call.intent` (absent on an older ring: voice). A ring that a trusted line covers is not shown a second time.
- **What the reader sees** (`readCallCover`, `adapters/matrix/callLines.ts`, the one place of the rule; `readMessages`, `readMainState` and `readActivity` all call it). The caller: its own line, outgoing, canceled or answered with its duration. A reader who is not the caller: (a) where the D577 inference lists the ring for them and a trusted line exists, the line is drawn incoming « Missed », with no duration, whatever `answered_ts` says (a group call taken by someone else is still missed for them); the ring is hidden; the line carries the ring's unread and mention (D577) and may take the read receipt; the Activity row (`ActivityMissedCall.eventId`) targets the line, with the caller, the time and `canCallBack` of the ring. Without a trusted line, D577 as before: the ring is the missed call. (b) Where the inference does not list the ring (the user was in the call, declined it, was not aimed at, muted, ignored the caller), a line with `answered_ts` is drawn answered with its duration and counts nothing; a line without it is hidden. (c) Of a call line, only an incoming « Missed » counts as unread (`countsAsUnread`); answered, canceled and outgoing lines never do.
- **Risks and limits.** The event tells, in the clear, when and how long a call lasted, in an encrypted room too (as the ring and the memberships already do, D108). The name is ours (`app.twake.*`); to move to a stable MSC if one comes. Calls from before this release show only « Missed ». A caller who closes the tab or crashes writes nothing: its outgoing call has no line (the callee sees « Missed » by inference), and a failed PUT loses the line the same way. The ring must be in the loaded window (`findEventById`): a line whose ring is not loaded is ignored and shows once history pages the ring in. Of a call whose rings were coalesced (MSC4075), `readMissedCalls` lists only the last ring, so a line that names the first ring is not matched as missed (it is drawn as in (b), and the last ring shows as a missed call of its own). The duration is the presence of the caller, written when the caller leaves, not when the call ends for the others. In a channel, the call thread root of D105 and the line both show (until D806: the root carries the card). Two call events of the same sender for one ring both draw a line, and both count as unread when the ring is missed (only a client that writes twice does it; the first line per ring is not enforced, to keep `readCallCover` under the complexity of 10).
- **Forged events.** Anyone in the room may send this event, so a call event counts only when it names a ring that is in the room, is a ring, and has the same sender as the event; else it is ignored (shown nowhere, hides no ring).

**Voice message bubble, same design (D682).** The play button is a round primary disc with a white icon; the played bars are primary, the rest `primary.light`; the time (`00:05`) sits under the waveform. No X while sending: no voice echo exists while the audio uploads (the event is created after the upload), so cancelling needs an optimistic bubble and the abort of the upload (`cancelAttachment`); not done.

## D680. After a transfer the former owner is « Admin », the new one « Owner » (bug relayed by Clément, 2026-11-13; updates D95, D346; follows D236)

> A tester: « Alice is the first owner, she transfers ownership to Bob. Alice should become the admin, Bob the owner. Now Alice becomes the moderator, and on Bob's end nothing makes sense. »

Below room v12 Matrix has no owner rank: the top level, 100, is both. D95 left the former owner at 50 (« Moderator »), and the new owner, at 100 like any « Admin » of D236, was shown « Admin » too.

- The transfer sends the same single `m.room.power_levels` event, the new owner at 100 and the former one at 80 (`HANDED_OVER_OWNER_LEVEL`). `computeRole` reads 80 and above as « Admin »; 50 to 79 stay « Moderator ».
- Below v12 the owner is the sole joined member at level 100 (`ownersOf`, so `isOwner`): « Owner » in « Permissions », fixed there as the creator of a v12 room is. `isCreator` stays v12-only (never banned, above every level) and `isOwner` carries the word, because the « make admin » confirmation of `RoomPermissions` promises the creator « the upper hand ». With two members at 100 (a room with two level-100 members) every screen shows Admin / Admin: no « Owner », no transfer, and neither can change the other.
- Flutter: only read from the enum `DefaultPowerLevelMember` of twake-on-matrix (admin 80, owner 90). The levels of this app stay 100 / 50 (D236), but the former owner goes to 80, not 99.
- **Risk**: an « Admin » given later (100, D236) ends the « sole member at 100 », so « Owner » and the transfer (D95) disappear until only one is left at 100. The former owner at 80 cannot change or ban the one at 100, which is the point. A member at 80 reads « Admin » but cannot do what needs 100 (`isRoomOwner`, power levels, encryption), which a D236 « Admin » at 100 can. « Permissions » offers no « Admin » (100) to someone already « Admin »: there is no one-step promotion to 100 from there. No state outside the power levels was added (D418). From v12 nothing changes: the creators stay owners (D346).
- `src/adapters/matrix/roomPermissions.ts`, `src/domain/roomManagement.ts`; specs `roomPermissions.spec.ts`, `MatrixRoomManagement.spec.ts`, `roomManagement.spec.ts`.

## D685. The call frame of Meet can be a Cozy intent, behind a device switch (asked by Quentin, 2026-11-12; Clément, 2026-11-13)

Quentin refuses a direct iframe to Meet ("embed") and wants the call opened as a Cozy intent, as the Drive picker and the Mail composer. `CozyIntentCallFrame` (`src/adapters/meet/`) implements the `CallFrame` port of D657: it creates the intent `OPEN io.cozy.visio.rooms` through cozy-interapp, with `{ room, token, audio, video, displayName? }` as data (the LiveKit token goes in the data, never in a URL), and gets `{ event: 'joined' | 'left' | 'error' }` back. Closing sends `{ leave: true }`, then removes the frame. `pickCallFrame` (`src/app/`) chooses it over `MeetCallFrame` only with Meet, a workplace and `localStorage['twake-chat.dev.meetIntent'] === 'true'`, read at start (a reload applies it); there is no switch in the Settings yet. The frame is drawn only while the `meetIframe` switch of D657 is on (`useJoinCall`): both switches are needed, and `meetIntent` is set by hand in the console. cozy-interapp sets `allow="clipboard-write"` with no option, so `frameAccess` sets microphone, camera, autoplay, display-capture, fullscreen and full size inside the container's `appendChild` (Chromium reads the policy at insertion), and puts it back on close; it depends on the frame being inserted by `container.appendChild`.

- **Reason**: Quentin's call (the intent is the platform's, the stack redirects to the service); the port of D657 already isolates the transport.
- **Risk**: the service page of Meet, the `service_url_flag` of the Visio manifest, the exchange of the Meet id token for a stack token and the framing of the page at Meet's ingress are not deployed: the switch only works once they are. Off, nothing changes.
- `src/adapters/meet/CozyIntentCallFrame.ts`, `src/adapters/meet/frameAccess.ts`, `src/app/pickCallFrame.ts`, `src/app/wireChatApp.ts`.

## D695. A Matrix id typed in full is offered in every search of people (reported 2026-11-16, #1244; updates the « type at least two letters » entry of the pickers)

- A text that is a whole Matrix id (`@name:server`, `parseMatrixUserId`) gives one row for that person in the search of the room list (under the rooms), of Contacts, of the group picker, of « New chat », of « Add people » and of the quick switcher, whether ToM is there or not (`typedContact`, `src/ui/useContactChoices.ts`).
- No profile lookup: as in the add-members and direct pickers, a wrong id is caught by the `unknown_user` error of the pick. The row shows the localpart as its name and the id under it. The user's own id offers nothing. A person the directory or the book already holds keeps her own row.
- Risk: a typo that is a valid id shows a row; the error comes on the pick, not before.
- `src/ui/useContactChoices.ts`, `src/ui/RoomList.tsx`; specs `src/ui/exactMatrixId.spec.tsx`, `src/ui/RoomList.matrixId.spec.tsx`.

## D706. « Add admin » gives 80, the owner keeps 100 and can take the role back (asked by Clément, 2026-11-16; reverses « Admin = 100 » of D236 and the Risk line of D680; fixes #1206)

- **Why**: an « Admin » given at 100 ended the « sole member at 100 », so « Owner » and the transfer (D95) vanished and the owner could no longer demote the new admin (nobody is above 100).
- **Behaviour**: `levelOfRole('admin')` is 80 (`HANDED_OVER_OWNER_LEVEL`), as the former owner of a transfer (D680). The owner stays at 100, shown « Owner », keeps the transfer, and can change the role of the new Admin back. The confirmation of « Admin » (`members.makeOwnerTextShared`, 7 locales) no longer says « same rights »: the Admin cannot change the power levels or the encryption.
- **Accepted limits** (Clément): an Admin at 80 cannot do what needs 100 (`isRoomOwner`, power levels, encryption); « Assign roles » shows those actions off for Admin. A room that already has two members at 100 stays as it is (Admin / Admin, no « Owner »).
- **Matrix, behaviour**: only the value written in `m.room.power_levels`; nothing outside the power levels (D418).
- `src/domain/roomManagement.ts`, `src/locales/*.json`; specs `roomManagement.spec.ts` (domain, use cases), `RoomPermissions.spec.tsx`.

## D714. A text message of the room can be sent without sound (issue #1185, 2026-11-16; deviation of D418)

- The Send button of the room's text composer has a menu of one entry, « Send without sound », opened by a right click, a long press (about 500 ms) or the menu key (Shift+F10); a plain click sends as ever. It is offered only where it is honoured: the room's text composer, with something to send. No menu for a thread reply, with files waiting, while correcting a message, nor for a voice message. An edit carries no mark.
- The message goes out with the content key `app.twake.chat.silent: true` (`MatrixMessageSender.saveMessage`); its body is untouched. `OutgoingMessageOptions.isSilent` / `SendMessageOptions.isSilent` carry the choice; `message_sent` gets `isSilent: true` only then (absent otherwise).
- On the receiving side `subscribeToIncoming` sets `IncomingNotice.isSilent` when the key is `true`; `watchNotifications` still shows the notification (a mention too) but plays no sound of the app, and `BrowserNotifier` shows it with `silent: true` (no sound of the system).
- Deviation of D418: a custom key under `app.twake.chat.*`, no push rule of the server. Risk: every other client (Element, the Flutter client) and the web push of the side service, which is out of scope here, still ring for it; a client that ignores the key only loses the silence.
- Seven locales, `chat.sendSilently`. `src/ds/Composer/ComposerTools.tsx`; e2e to be written by spec-tester.

## D722. A visit with no session goes straight to the SSO, no welcome page (asked by Clément, 2026-11-17; updates D4, D39)

Outside Twake Space, a visit with no device from an earlier sign-in and no `no-auto-sign-in` flag showed « Welcome to Twake Chat » and a « Sign in with Twake » button, one click before the SSO. `bootstrap-empty` keeps its branches (a known device and no flag: `redirect-sso`; `session-ended`: the message) and its last fallback, which showed the welcome page, now redirects at once (`redirect-sso`, the user of the last device when there is one) unless the flag is set: that fallback is the only change. The person lands on the SSO portal or on the « Continue » page of Synapse, whichever its redirect shows. The automatic redirect replaces its entry of the history (`replacePage`, `src/app/navigatePage.ts`), so Back from the portal does not land on a page that redirects again; the « Sign in » button assigns (`assignPage`).

The welcome page stays where an automatic redirect would loop or hide something: after a deliberate sign-out (the `no-auto-sign-in` flag, also set when the last account leaves from the bar of Twake), when the session ended on the server (`session-ended`, with its message), and after a failed sign-in (`sign-in-rejected`, rate limit, error), which comes back on the page itself and never re-enters `bootstrap-empty`. In Twake Space nothing changes: a silent sign-in in a hidden frame, then the button and a popup (D39).

- **Risk**: a page reloaded after a rejected sign-in link goes to the SSO again instead of showing the page (no flag is set on that error); a person with a broken SSO sees the portal's error, not ours.
- **e2e**: the tests that expect the welcome page set the `no-auto-sign-in` flag before loading (`seeNoAutoSignIn` in `e2e/tests/flows.ts`), `reachSsoLogin` accepts a page already at the SSO; written, not run (nightly).
- `src/app/sessionMachine.ts`, `src/app/navigatePage.ts`, `src/app/session.tsx`, `e2e/tests/flows.ts`, `e2e/scripts/real-devices.mjs`.

## D726. The Meet call frame is the Cozy intent alone, the embed frame is removed (asked by Quentin, 2026-11-12; Clément, 2026-11-17; reverses D663; the frame host of D661, the join sites of D664 and the token of D665 stay)

- **What**: `MeetCallFrame` (the iframe on the `/embed/<room>` page of Meet) and the `meetIntent` switch (`devMeetIntent`) are gone. `pickCallFrame({ meet, workplace })` returns the `CozyIntentCallFrame` when Meet and the workplace are there; the existing `meetIframe` switch turns it on. Without a workplace the call stays native.
- **Reason**: Quentin refuses the embed. The old frame loads `/embed/<room>` of Meet, a page the dev Meet does not have: an error after about 17 s.
- **Risk**: nothing works on dev until Meet linto-ai/meet#18 and the manifest of Visio cozy/cozy-lasuite-visio#17 are deployed.
- `src/app/pickCallFrame.ts`, `src/app/wireChatApp.ts`, `src/domain/extensions.ts`, `src/adapters/meet/CozyIntentCallFrame.ts`; deleted `src/adapters/meet/MeetCallFrame.ts`, `src/test/fakes/FakeMeetPage.ts`.
## D728. Errors reach Sentry without a consent, scrubbed; the consent covers the analytics alone; a root error boundary (asked by Clément, 2026-11-18; updates D40, D26, D567)

Users met errors and Sentry had nothing: `beforeSend` dropped every error until the user answered « yes » to the analytics bar, which shows only once the first sync is ready, and nothing before the sign-in left at all. Clément chose option b of the audit: send the errors anyway, anonymous and scrubbed.

- Errors are sent whatever the consent: `beforeSend` only scrubs the URL (`scrub.ts`); no `setUser`, no screenshot, no replay, no console breadcrumb, as before. This includes the errors of the shared worker (`reportDiagnostic`) and those before the sign-in. `consentFilter.ts`, `ErrorReportingConsent` and `setErrorReportingConsent` are gone.
- The consent (`app.twake.chat.analytics_consent`, unchanged key) covers the analytics alone: no bar and no setting without an analytics endpoint (`consentStore` only with `analyticsUrl`); the scopes `errors` and `both` and their texts are removed. A « yes » given before still holds. The feedback form stays the user's own act.
- `RootErrorBoundary` (`ui/RootErrorBoundary.tsx`, above the query client) shows « Recharger » (`crash.*`) in place of a white page; the error still reaches `onCaughtError` of `createRoot`, so Sentry gets it once. This replaces « there is no error boundary » of D567 for a panel that breaks once drawn.
- **Risk**: an error message can hold what a user typed or a server answered; `scrubEvent` passes the message, the exception texts, the breadcrumb messages and the URL and Referer of the request through `scrubUrl`, which hides Matrix ids and tokens; the worker also cuts its message at 200 characters. The `aria-label`, `title`, `alt` and `name` attributes of the `ui.*` breadcrumb messages (clicks and inputs) are removed, and `code`, `state` and `id_token` are masked like the other tokens. Known limits: `@scope/pkg` and `a !== b` become `[id]` (over-scrubbing); the local part of an e-mail address is kept (`alice[id]`); free text a user typed that is no id or token is not recognised. The privacy text of the deployment must say that anonymous error reports are sent. The SDK sends no user and no IP of its own (`sendDefaultPii` stays off), but the Sentry server may still record the IP of the request: that is a setting of the project, not checked here. Not done here (next PRs of the audit): the ~270 swallowed `catch`, the handled errors shown as toasts, the search-index and E2EE workers, the service workers, tags and tracing.
- `src/adapters/sentry/SentryReporting.ts`, `src/adapters/sentry/scrub.ts`, `src/app/errorReporting.ts`, `src/app/wireChatApp.ts`, `src/app/createChatApp.ts`, `src/application/useCases/analyticsConsent.ts`, `src/ui/RootErrorBoundary.tsx`, `src/ui/AnalyticsConsentBar.tsx`, `src/ui/SettingsScreen.tsx`, `src/app/main.tsx`, `src/ui/App.tsx`, `e2e/tests/root-error.e2e.ts`.

## D745. A forwarded message says so in its bubble (asked by Clément, 2026-11-19; adds to D234, D418)

A forward copied the content of the message as it was: the copy read as if the forwarder had written it. The copy now shows « Forwarded message » with the forward icon (D444) at the top of its bubble, under the name of the author and above a quote, a text, a picture or a file, for every reader, in a thread too. An album forwarded (D730) says it once, on the album. A forwarded image and one its sender wrote never share an album (`groupAlbums`), so the album never says it of an image that is not. A screen reader hears it after the author (`messageLabel`).

- **On the wire**: the copy carries `app.twake.chat.forwarded: {}` (`FORWARDED_KEY`), set by `toForwardedContent`. It says nothing of the origin: neither the room nor the author of the original.
- **Deviation from an MSC (D418)**: the Matrix spec has no mark for a forward. MSC2723 (open since 2020, `needs-implementation`) adds `m.forwarded`, unstable `com.famedly.app.forwarded`, with `room_id`, `sender` and `origin_server_ts` required: writing it would tell the readers of the copy which private room and which person the message comes from. We read both names as a forward (`isForwarded`), never write them, and drop them from a copy, so that a forward of a forward does not pass an origin on.
- **Edited copy**: the mark is read from the first content of the event (`getOriginalContent`), since an edit replaces the content read: an edited forward still says it is one.
- **Risk**: a client that does not know the key (the Flutter client, Element) shows the copy as before, with no mark; no fallback is added to the body. Anyone can set the key on a message they write: it claims nothing about an origin, so there is nothing to forge. To move to `m.forwarded` if the MSC merges with the origin optional.
- **Left open**: the bubble of an album has no accessible name of its own, so a screen reader does not hear the mark there.
- `src/adapters/matrix/forwarded.ts`, `src/adapters/matrix/readMessages.ts`, `src/ds/MessageBubble/ForwardedMark.tsx`, `src/ui/MessageItem.tsx`, `src/ui/ImageAlbum.tsx`, `src/ui/messageLabel.ts`; specs `readMessages.forwarded.spec.ts`, `MessageSender.contract.ts`, `MessageBubble.spec.tsx`, `MessageItem.forwarded.spec.tsx`; e2e `message-extras.e2e.ts`, `image-album.e2e.ts` (nightly).

## D758. Writing to a person opens the conversation that exists, never a new one (bug reported by Clément, 2026-11-20; completes D357, D673, D679)

- **Why**: « Message » on the profile of a colleague opened an empty direct room made a week before by another client, while the user had a direct room with months of messages and an active room of two with her. `m.direct` listed only the empty one. It had lost the old room (likely a client rewriting the map after a failed read: the `dm.mjs` script of the team did so, now fixed), and the `is_direct` invitation was no longer in the state: Synapse keeps it in the `prev_content` of the member event only until that member changes their profile (corrected 2026-11-20, D774), and the person had. The old choice took the last room of the list, not the latest conversation.
- **Rule** (`existingDirectRoom`, `directRooms.ts`): every button that writes to a person (profile Message / Video / Search, contacts, Create, quick switcher, contacts of the room list, support, verification, assistant) ends there. Candidates are the joined rooms of `m.direct` for the person, of an `is_direct` invitation, and the rooms of two of class B of D679 (no name, topic, avatar, space link nor `type` in `m.room.create`, join rule `invite`, the user and the person only). Rooms where the person still is come first (D357 asks them back otherwise). Among them, a room of `m.direct` or of an `is_direct` invitation that holds a message wins, the latest one; only when none does, every candidate competes by its latest message, a room with none last. At a tie, the first of `m.direct` (the oldest). A removed space link (empty content) is no link. A named room of two is a group, never reused.
- **Nothing written for a guess**: a room of two found by its members is opened, never written to `m.direct` (every client reads it); D679 migrates them on the server. Before a new room, the server copy of `m.direct` and the joined rooms are read (the sync may not have loaded the room yet); failing to read them is an error, never a second room.
- **Differs from D679**: before the migration, the client opens the room of two with the latest message, the migration keeps the one with the most messages (the client holds 20 events of each room, it cannot count); once migrated, the room of `m.direct` wins. A room with no join rule event counts as `invite` (the spec default), `migrate-direct.mjs` skips it. The bot and listener exclusion of D679 does not apply: the person is the one the user chose.
- **Deviation from the spec (D418)**: a room of two of class B is no direct room in the spec. Risk: a plain group of two opens as the conversation.
- **Limits**: the latest message is read in the 20 events the sync holds; a room past them counts as empty. Rooms past the window of the sync (more than 500) are found through the server `m.direct` only. Other clients may still make duplicates (the empty room of the report has power levels this app never writes). The empty duplicates already made are left as they are.

## D764. Quiet hours on every device: a Synapse module flips the master push rule (asked by Clément, 2026-11-20; completes D652)

Clément: « une plage horaire de notifications », on every device, « si on peut trouver un moyen d'effacer le risque » of a module that breaks on a Synapse upgrade.

- **Need**: the user chooses when they receive notifications (e.g. 09:00–18:00, Monday to Friday); outside, no device is told, the Flutter client and closed browsers included.
- **Storage**: global account data `app.twake.chat.notification_schedule` = `{ enabled, timezone, days: [1=Mon..7=Sun], start: "HH:MM", end: "HH:MM" }`. Notifications on inside [start, end) of a listed day, in that time zone (summer time followed); an end at or before the start spans midnight and belongs to the start day. Not in the spec: no Matrix spec or MSC covers quiet hours (the « busy » presence of MSC3026 was abandoned, D652).
- **Mechanism**: `synapse-module/twake_quiet_hours.py` turns on `.m.rule.master` (Do not disturb, D652) when the window closes and off when it opens. It acts only at these edges: it turns the rule on only if it was off and remembers it did; it turns it off only if it turned it on. A Do not disturb chosen by hand, before or during the quiet time, is never overridden.
- **Public APIs only** (the risk Clément asked to erase), Synapse v1.160.0: `register_account_data_callbacks`, `account_data_manager`, `looping_background_call` (main process, every 60 s), `http_client` of the module API; the documented admin API « Login as a user » (`POST /_synapse/admin/v1/users/<id>/login`, no device created, token valid 60 s, logged out after use); the spec endpoint `PUT /_matrix/client/v3/pushrules/global/override/.m.rule.master/enabled`. `set_push_rule_action` of the module API changes actions only and cannot enable a rule.
- **Index**: the users who have a schedule are kept in the account data `app.twake.chat.quiet_hours_index` of a service user, read at each tick: a restart or a Synapse worker loses nothing.
- **Never silence by error**: a schedule without a valid time zone, time or day is ignored.
- **Deployment** (Quentin, admin of Synapse): an admin account and its token (`admin_token`, a new secret kept in the Synapse config), a service user (`service_user`, created beforehand), and `"quiet_hours": true` in `app.twake.chat` of the well-known, which shows the settings (D768). No change of `ip_range_whitelist`: the HTTP client of modules has no IP blocklist (proved by `check.sh` on a local `homeserver_url`).
- **Risks**: the admin token can act as any user: it lives where the other secrets of Synapse live. The admin API is disabled under the Matrix Authentication Service (not used by Twake). During quiet time the moon of Do not disturb shows on, as it is the same rule. The edge comes up to `interval_seconds` late. **Stuck on**: if the admin token stops working or the module is removed during quiet time, the users it silenced stay in Do not disturb until they turn the moon off. **Ceiling**: the edges of everyone run in one tick on the main process, a few requests per user, one after the other: fine for a few hundred users at the same hour, to measure before a large public instance. **Concurrency**: the index is guarded inside one process; with the account_data stream writer on another worker, a schedule saved at the very moment of a tick may be lost (the user then saves it again).
- **Not in this change**: the settings of the schedule in the app (another change) and the Flutter client, which only sees the master rule.
- `synapse-module/twake_quiet_hours.py`, `synapse-module/test_twake_quiet_hours.py` (`python3 -m unittest discover synapse-module`), `synapse-module/check.sh` (a real Synapse, schedule in Europe/Paris).

## D765. A call member cannot turn the call of an encrypted room to clear (issue #1374, 2026-11-20; updates D430, D216)

- **No flag read**: the app no longer reads `app.twake.encrypted` of a membership. No client writes it since D430, and a forged one made every later call of an encrypted room clear. The room alone decides (`MatrixCalls.fetchCallEncryption`).
- **Membership lifetime**: a membership without `expires` lasts 4 h after its start, as in matrix-js-sdk (MSC4143, `DEFAULT_EXPIRE_DURATION`); before, it was in the call for ever. `expires: 0` now ends it at once, as the SDK does (`??`); before, 0 meant no end. The service worker that watches a ring (`public/call-watch.js`) follows the same rule.
- **Risk**: a call started before D430 in a clear room with the flag true is now joined in the clear. No such call can still be going on.
- **Not covered**: a huge `expires` or a `created_ts` in the future still keeps a phantom member in the call (its row, the ring), as in matrix-js-sdk; the encryption no longer depends on it. Not capped: the SDK renews `expires` from `created_ts` in a long call.
- `src/adapters/matrix/MatrixCalls.ts`, `src/adapters/matrix/callRing.ts`, `src/adapters/matrix/callEncryption.ts`, `public/call-watch.js`.

## D769. A meeting of Twake Calendar is drawn as a card (asked by Clément, 2026-11-20; updates D672)

The message D672 sends when a meeting is created read as raw text: « 📅 » and the title, the date, two long links, and under them an empty preview « Twake Calendar ». Clément: « faire une vraie card pour les messages des créations de réunion depuis l'intégration calendar ». D672 had said « No card, no custom event »; the card was left for later until asked (notes of 2026-11-07).

- **Format**: the same `m.text`, its body unchanged (every other client reads it), plus the key `app.twake.chat.meeting` (`MEETING_KEY` of `src/domain/extensions.ts`): `uid`, `title`, `start`, `end`, `all_day`, `time_zone`, `video_conference_url`, `url`. Twake Chat draws a message carrying it as a card, without the text nor the preview of its links.
- **Matrix spec (D418)**: no stable spec. MSC4496 (`m.calendar.event`, calendar rooms, invites) and MSC4569 (`m.calendar` rooms, JSCalendar state events) are open, without implementation (searched 2026-11-20), and keep a calendar in Matrix; the event here lives in Twake Calendar (CalDAV). An `m.calendar.event` timeline event would be unreadable to the clients without it. Risk: if MSC4496 lands, the key is read beside its event and the sending moved to it.
- **The card** (Figma, Library Twake, « Calendar / Event Invitation Card », the mobile variant Created, which fits a bubble at any width): the bubble is its surface. A date tile (at the top of the title, however long), the title, « When » with the date and hours in the language and the zone of the reader, named (an all-day event: its days in UTC, as D672), « Join » with a button that copies the link, « See in your Calendar ». The text keeps the zone of the meeting (D672).
- **One line**: a button label holds on one line (design rule of 2026-10-27): « Join » rather than « Join the video conference », which wrapped at 320 px; one or two words in the seven languages, measured on one line in a received bubble at 320 px (Russian « Войти »: « Присоединиться » wrapped).
- **Untrusted**: any member or client can write the key. Read once where the message enters, on an `m.text` only: a title (cut at 200 characters), valid dates with the start no later than the end, links `http(s)` only; anything else leaves the message as text. The orange « Join » only for a link on the origin of Meet (`meet.base_url` of the well-known), « See in your Calendar » only for a link on the origin of `TWAKE_CALENDAR_URL`; any other link is a plain link showing its host. The join goes through the handler of a link in a text (`openCallInTwakeSpace`).
- **The message**: not editable, as a poll; no « Translate » and no automatic translation; a forward keeps the card; the sender's own copy shows the card while it is being sent.
- **Limits**: the card is the meeting as created: a change or a cancellation in Calendar does not reach it. Messages sent before this decision stay text.
- `src/domain/meeting.ts`, `src/adapters/matrix/outgoingContent.ts`, `src/adapters/matrix/readMessages.ts`, `src/ds/MeetingCard`, `src/ui/MessageItem.tsx`, `src/ui/useScheduleMeeting.tsx`, `e2e/tests/meeting-card.e2e.ts` (nightly).

## D770. Desktop and Mobile notifications per room (asked by Clément, 2026-11-20; completes D767, updates D22, D60)

Clément, after Slack's « Advanced settings » of a channel: « Desktop notifications » and « Mobile notifications » per room.

- **Where**: two more switches at the top of « Advanced settings » (D767), in this order: Desktop notifications, Mobile notifications, Follow every thread, Badge every new message. Both on by default; each saves alone.
- **Desktop off**: the web app (every tab, every browser of the account) shows no notification and plays no sound for the room, mentions included, whatever its level. Stored as `desktop: false` in the room's entry of `app.twake.chat.room_notification_prefs` (absent = on). Counts and calls unchanged.
- **Mobile off**: the server pushes no message of the room, mentions included: a user override push rule `app.twake.chat.push_off.<roomId>` (conditions `room_id` = the room and `type` = `m.room.*`, actions `[]`), so the Flutter app and closed browsers get nothing for it; the ring of a call (`org.matrix.msc4075.rtc.notification`) is not matched and still pushes. The switch reads the rule (present and enabled); the rule is enabled again after each write, as another client may have disabled it; deleting an absent rule is a success. Never written in account data: the server is the truth.
- **Client side**: matrix-js-sdk evaluates user override rules before `.m.rule.is_user_mention`; `pushActionsWithoutMaster` now ignores the push_off rules as it ignores `.m.rule.master`, so mentions, the « Mentions only » tab notification and missed calls stay right in such a room.
- **Bug fixed at the root**: any silent override rule naming a room read as « Nothing », so muting one thread (D60) or the new push_off rule turned the whole room into « Nothing ». Only the room's own rule (rule id = room id, override or room kind, as D22 writes it) now decides the level.
- **Deviation from the spec**: push rules are per account, not per device class; « Mobile » means « pushes of the server » (phones and closed browsers), « Desktop » means « the open web app ». No MSC covers per-device rules.
- **Limits**: with Desktop off and Mobile on, a hidden or closed browser can still show the banner of a push (the push worker, D70). Mobile off also silences the pushes of closed browsers.
- Analytics: `room_notification_prefs_changed` gains `desktop`, `mobile`.
- `src/domain/roomNotificationPrefs.ts`, `src/adapters/matrix/roomFlags.ts`, `src/adapters/matrix/MatrixNotificationSettings.ts`, `src/adapters/matrix/pushActionsWithoutMaster.ts`, `src/application/useCases/notifications.ts`, `src/ui/RoomNotificationPrefsDialog.tsx`; e2e `room-desktop-mobile` written, not run (D616).

## D772. Keyboard shortcuts the user sets (asked by Clément, 2026-11-20; updates D42, D379)

Clément: « dans les settings une option shortcut, qui permet à l'utilisateur de configurer ses propres shortcuts », to go from one channel to the next, open and close a thread, open Spotchat.

- **Where**: Settings › Shortcuts (`/settings/shortcuts`, after Appearance). One row per action with its key; « Change » listens to the next combination, « Reset » brings back the default. A refused key says why and the row keeps listening; Escape cancels; Tab leaves (no keyboard trap). A second click on « Change » cancels too (Taisiya, PR #1600). After a save the keyboard goes back to « Change » only when listening started from the keyboard; after a cancel, always. A key pressed while listening never runs its action.
- **Actions and defaults**: Open Spotchat ⌘K / Ctrl+K (D42, now changeable); Previous / Next channel Alt+↑ / Alt+↓ (as Slack and Discord); Open thread Alt+T; Close thread Alt+Shift+T (the same place on QWERTY, AZERTY and QWERTZ: a default has no recorded letter).
- **Refused**: a key without ⌘/Ctrl or Alt (it would fire while typing); keys of the browser and of editing (⌘/Ctrl + W, T, N, Q, R, L, ⇧T, ⇧N, and A, C, V, X, Z, ⇧Z, Y, F, P, S, D: a binding would take copy, paste, undo or find from every field), compared by the letter the key prints, as browsers bind them (on an AZERTY the key printed Q is refused, not the one printed A), by position when the layout prints no Latin letter or is unknown; ⌘/Ctrl+Tab and the keys of the app (the formats of the composer, ⌘/Ctrl+Enter, F6, Shift+F6), by position; a key another action has.
- **Physical keys**: matched on `KeyboardEvent.code`, as the formats of the composer: Option on a Mac and the dead keys of US International never change the key, an AZERTY keeps the place of the letter. On a Mac, ⌘ or Ctrl, either one (Clément: Ctrl+K and ⌘K both open Spotchat, as before), for these keys and for the formats of the composer (Ctrl+B bolds too); elsewhere Ctrl only. The keys read ⌘ on a Mac. AltGr (Ctrl+Alt on Windows) writes characters and is never a shortcut.
- **What the keys do**: Previous / Next channel go through the rows of the room list as shown (filters, folders, folded spaces), a room shown twice counting once; with no room open, the first or the last row; nothing past the ends or where no list shows (Twake Space frame, Contacts, Settings, a phone). A row opens by its address, never by a click: a voice row would join its call (D61). Open thread opens the thread of the newest message with replies in the loaded conversation. Close thread closes a window as its close button does (a window an unread reply opened, D690, counts). The keys of the rooms and the threads wait while a dialog, a menu or a popover is open (Spotchat included). A channel opened by the key takes the caret in its composer, as from Spotchat (D509). Close thread closes the window holding the focus, else the one opened last.
- **Arrows with a modifier belong to the shortcuts**: the parts that move with the arrows (the messages of a conversation, the tree of spaces, the composer and its ↑ to edit the last message, the mentions, the voice player, the emoji picker, the toolbars) leave an arrow, Home or End pressed with Alt, Ctrl or ⌘ (`ds/commandModifier.ts`): Alt+↓ changes channel from a message too. The room list scrolls to the row opened.
- **Focus**: Close thread puts the keyboard on the root of the thread in the conversation, as the close button, unless it was elsewhere (typing in the composer keeps the caret).
- **Labels**: the key as printed on the user's keyboard: the layout of the browser (`navigator.keyboard.getLayoutMap`, Chromium), else the character typed when the key was recorded (not with Alt, which changes it on a Mac), else the US print (« , » for Comma).
- **Per device**: in the storage of the browser (`twake-chat.shortcuts`), as the display settings; a Mac and a PC do not share keys. The settings say so. A key changed in one tab applies in the others at once (`storage` event).
- Help › Keyboard shortcuts (D379) lists the five actions with the keys chosen, then the fixed keys.
- Known cost: Alt+↑/↓ take Option+↑/↓ (caret to the start of the paragraph) in the composer on a Mac, as Slack does; the key can be changed.
- Analytics: `shortcut_used`, `shortcut_changed`, `shortcut_reset` (`action`), `settings_opened` with `shortcuts`.
- `src/domain/shortcuts.ts`, `src/ui/shortcutPreferences.ts`, `src/ui/ShortcutsSettings.tsx`, `src/ui/useShortcutKeys.ts`, `src/ds/platform.ts`; e2e `e2e/tests/shortcuts.e2e.ts` written, not run (D616).

## D774. Old groups of two become the person's direct message, one row per person, nothing lost (asked by Clément, 2026-11-20; updates D758, D773, D503, D559)

- **Why**: Clément wants everyone on direct messages (`m.direct`, the Matrix convention) without a server script: « à terme on veut qu'ils soient dans les DMs ». Measured on a real Synapse, both sides, 26 cases (`directRoomScenarios.integration.spec.ts`): before this, the person who had not clicked kept a group, an empty direct room stayed beside the adopted one (two rows), one case had each side open a different room, and a channel of two listed by a space was taken for a direct message.
- **Rule** (`directRooms.ts`, `directSelection.ts`, `directRoomCleanup.ts`, `directRoomHistory.ts`):
  - **Original invitation**: when no room of `m.direct` holds a message, the first events of the rooms of two are read on the server for the `is_direct` invitation between the two; such a room counts as a direct room. Both sides converge even when one lost it from `m.direct` and both changed their names.
  - **Adoption on open**: opening a room of two that the rule picks as the conversation with its peer writes it to `m.direct` (`app.rooms.adoptConversation`), as Message does (D760). Never a creation or an invitation.
  - **Empty duplicates hidden, never left** (Clément, 2026-11-20 evening): a direct room KNOWN empty is not listed while the same person has another visible direct room with a message (`makeFetchRoomList`, after the chats deleted by D186). Known empty (`RoomListItem.isKnownEmpty`, set by the reader): its loaded timeline reaches its `m.room.create` and holds no message, no call ring, no sticker, no poll; a timeline that stops short of its creation may hide a message the server has not answered yet, so the room stays listed. Never hidden with an unread count, a mention or a mark as unread. Its first message, from either side, lists it again, unread. Never left: the other person, on a client that has not migrated, may still write there.
  - **Rollback record**: every room the rule adds to `m.direct` is written to the account data `app.twake.chat.direct_migrated` (`{ added }`). Writes of `m.direct` and of the record go through one queue per account, so concurrent adoptions lose nothing.
  - **Channels and bots**: a room a space lists by `m.space.child` is never a direct message; a bot (`@bot_`, `@hermes_`) or the suggestions listener is never the person of a room of two (their own direct room, flagged, still opens, D98).
  - **Cost**: the original invitation of a room is read once per room and account.
- **Chosen on complete candidates, never by a timer** (proved 2026-11-21: a click 0.5 s after load chose with 0 rooms in the client and opened the empty DM, or made a new room): the candidates come from the room index, one sliding sync request over every room (`joined_count`, `invited_count`, `heroes`, `name`, and the `m.space.child` of the spaces in a second list), fetched for every account once the room list has stopped widening (min(rooms, 500) held, no step in flight; with the first response when the list fits its first window), so that it competes neither with the first render nor with the widening (perf e2e, 3 pairs: asked with the response +140 ms on 486 rooms, asked 2 s later +186 ms to show the list and +1.1 s to reach every room of 300), and at once by a click on « Message » or a search of the list alone (updates D503, D559: it no longer waits for the list to pass its window); the links of a room and its adoption, read in the background when a room opens, wait for that index with no deadline of their own, answering or failing with it, and ask none (after a failure, once the list no longer widens, they ask it again at once); their candidate rooms are then waited for 20 s from the answer of the index; the banner of an old group opened by a cold page load therefore shows once the list has loaded (about 7 s on 486 rooms locally); a room that is no room of two (named group, three people, channel of a space the client holds) waiting for nothing: no link, no adoption. When the room count of the list changes after the index was read (a room joined or made on another device), the index is stale and read again at the next click or read of the links, so « Message » never makes a second room beside it, and from the server copy of `m.direct` until the local one arrived. The candidates the client lacks are subscribed beside the open room, and the choice runs once a response that holds them completed (D518). A failure of the index or of the sync, or candidates still missing 20 s after the click (one deadline for the first response, the index and the candidates), is an error (`request_failed`): no room made, nothing written; no timer ever picks a room. The index is then read again and the candidates are let go (subscribed for the wait alone), so the next click no longer waits for a room it lists no more. A wait for the whole room list (11 s on 486 rooms) was tried and dropped: it ended on a timer that still chose on part of the rooms.
- **Links, display only** (`app.rooms.fetchConversationOf`): in an old group that is not the conversation, a banner at the top « Your conversation with {name} continues in your direct message » with Open; in the conversation, a line « Earlier conversations with {name} » with a link per older room of two with messages. No message is sent, the rooms are untouched, the old groups stay writable (no tombstone: it closes the room for both, for good).
- **Measured on Clément's account** (43 people with rooms of two): 25 already had their direct message, 13 had a real direct room lost from `m.direct` (found again by its invitation), 4 had only an old group (it becomes the direct message), 1 gets a new one; 18 older rooms get the banner.
- **Not done**: the server script `migrate-direct.mjs` (D679) is not run; it keeps the room with the most messages and would remove what the client adopted. Risk: a group of two left unnamed on purpose becomes a direct message at its first opening; the other side adopts it only when they open it.

## D781. The page reloads by itself when the browser closed the keys store (chat-ng, 2026-11-21, evening)

Every send failed for a user until they reloaded the page, in a room in the clear too. Measured: the IndexedDB connections of the shared worker had been closed under the running client (the LevelDB log of the browser shows the store opened again by a probe from the page, which a healthy worker does not cause; data intact, same device after the reload; sync went on). Reproduced on a bench (Chrome for Testing 156, « Force close » of `chrome://indexeddb-internals`): every connection of the origin gets a `close` event within ~20 ms, in a page and in a shared worker; the Rust crypto then rejects every read with a plain `Error` whose message holds `The database connection is closing`, and never opens its store again; a new connection works without a reload. What closes the store is not known (resource pressure suspected: swap full, disk 96 to 99 % full; not proven).

- **Report**: a failure the SDK logs with that error has the cause `errorClass: 'KeysStoreClosed'` (`findCause` of `quietLogger`, by the static part of the message; the message never leaves). The code shown to the user stays `local_failure` (D776).
- **Detection**: `watchKeysStore` (`src/app/keysStoreWatch.ts`) holds a connection to a small database of its own (one « Force close » closes every database of the origin, in the page and in the shared worker alike: measured with four) and, on its `close` event, reports once, then tells its owner (the report first: the page that sends it is about to reload; the estimate is bounded at 2 s) `area: 'worker'`, `operation: 'keys-store-closed'` (from the page too), with `storageLeft`: the quota left by `navigator.storage.estimate()` as a class (`under_1g`, `under_5g`, `under_20g`, `more`, `unknown`), never the amounts. Sentry tag `storage_left`, out of the fingerprint. The class of the next occurrences will say whether a full disk goes with the closure.
- **Recovery** (Clément, 2026-11-22): the worker stops nothing (the signalling of a call goes through its client); it marks its running clients and sends the session event `'store-closed'`. The page reloads through `reloadPage`, after the call of the tab when one goes on (drawn by Chat or in the frame of Meet), and at most once per tab session in 10 minutes (`RELOAD_WINDOW_MS` of `src/app/storeClosedReload.ts`, mark in `sessionStorage` written at the reload; a tab that cannot write it does not reload). That reload first waits until the error reporting has sent what it holds (`flushErrorReporting`, over `flush` of Sentry), 2 s at most counted from the reload itself, so from the end of the call when it was put off, and happens whatever the reporting answers: the report of the closure reaches the page just before, and a reload at once could cut it; the `taken-over` reload does not wait. The next `control.start` of a marked account stops the dead client, releases its store lock and starts a fresh one, once (no `taken-over`); the worker then watches again. Where the page runs the client itself, it watches and reloads the same way. A second closure inside the 10 minutes: no reload, the `local_failure` sentence stays. The texts left unsent in the open room come back as its draft (D382).
- **Accepted limit**: two tabs of one account, one of them in a call: the reload of the other replaces the client, and that call may drop. A client still starting when the store closes is not marked.
- No e2e: the runner cannot close an IndexedDB connection held by the shared worker.
- `src/app/keysStoreWatch.ts`, `storeClosedReload.ts`, `matrixWorker.ts`, `sessionMachine.ts`, `session.tsx`, `src/adapters/matrix/quietLogger.ts`, `src/adapters/sentry/SentryReporting.ts`, `ports/Diagnostics.ts`; specs `keysStoreWatch.spec.ts`, `sessionStoreClosed.spec.tsx`, `matrixWorkerStoreClosed.spec.ts`, `sessionMachine.spec.ts`, `sendFailureReason.spec.ts`, `SentryReporting.spec.ts`, `ui/drafts.spec.ts`.

## D782. Reactions: one pill per emoji, the user's own shown everywhere, toggled at once; the time under the text, paler (asked by Clément, 2026-11-23; reverses the single pill and the total of D738 and D746; updates D168)

Feedback from Clément and the product owner: « 💜 💪 2 » reads as one 💜 and two 💪 while each was given once; the quick reactions did not show the one the user gave; a reaction was slow to come and to go, and sometimes could never be taken back; the time weighed as much as the text and sat beside a short one.

- **One pill per emoji** (`ds/ReactionChips`): each emoji is its own 24 px pill, a button, side by side with 4 px between them, still straddling the foot of the bubble (D738, D746). Its number shows only when more than one person gave that emoji (« 👍 2 »); there is no total across emojis anymore. A pill the user gave is tinted as in D746 and `aria-pressed`; a click anywhere on it toggles its emoji. Each pill names who gave that emoji on hover (each person once, up to 6, else 5 and « +N »). Past 12 emojis « +N » counts the others, as D632; an own emoji folded there is not shown.
- **Quick reactions**: in the row of the hover and at the top of the « … » menu, an emoji the user already gave on the message is highlighted with the tint of an own pill and `aria-pressed` (`MessageToolbarAction.isPressed`); a click takes it back.
- **Spellings of one emoji**: annotations whose keys differ only by U+FE0F (« 👍 », « 👍️ ») are one reaction (`readReactions`): the key of the first spelling met, the count and the people of both. The toggle takes back the user's own whichever spelling it uses (`makeToggleReaction` prefers the entry with `ownReactionId`). Before, Bob's « 👍 » listed first made a click on the pill send a second reaction instead of removing the user's « 👍️ »: it could never be taken back.
- **At once**: a toggle writes the new state into the cached views and threads of the room before the server answers (`toggleReactionAtOnce`, pure `domain/reactionToggle`), and puts the kept data back when the send is refused. The read of the room follows it: a reaction whose redaction is on its way (status sending, queued, encrypting or sent but not yet synced) is no longer read, nor a reaction of the user that failed to send (its local id has no server id, a click could only fail). matrix-js-sdk, in the « chronological » pending order the app uses, never marks a reaction locally redacted (`room.ts`, `addPendingEvent`): a removal waited the server and the sync, and a refresh brought it back.
- **Time**: always on its own line under the text, on the right, also after one word; in the disabled text colour (`color="textDisabled"`), normal weight, so it weighs less than the text. It had the colour of the text: MUI 9 dropped the system props of `Typography` (#48072), so `color="text.secondary"` matched no variant and the time inherited `text.primary`.

- **Reason**: the feedback above; a count per emoji is what WhatsApp, Slack and Telegram show.
- **Risk**: several emojis take more width than one pill and wrap on a narrow bubble. `text.disabled` is under the AA contrast (axe does not check contrast, D245). Until the next refresh a reaction just added names the user by their Matrix id on hover. An album of several images passes no reactions to its menu: its quick row highlights nothing.
- `src/ds/ReactionChips/ReactionChips.tsx`, `src/ds/MessageToolbar/MessageToolbar.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`, `src/ui/MessageItem.tsx`, `src/ui/useMessageActions.tsx`, `src/ui/toggleReactionAtOnce.ts`, `src/domain/reactionToggle.ts`, `src/adapters/matrix/readMessages.ts`, `src/application/useCases/messageActions.ts`; specs beside them, `ChatPane.reactionInstant.spec.tsx`, `MessageItem.quickReactionsOwn.spec.tsx`, `MessageBubble.time.spec.tsx`, `readMessages.reactions.spec.ts`; e2e `message-extras.e2e.ts` (nightly).

## D791. A browser perf bench of every user action under server load (asked by Clément, 2026-11-21)

Clément asked for a full performance test of every page and feature on a loaded environment, reported per action as twake-hotspot does.

- **Method**: the production image, headless Chromium, timed in the page from the trusted input event to the painted frame; an open-loop load generator (rate delivered against wanted; a run is valid at 95 % answered and 1 % failures at most) in a container of the network of the e2e stack, never from the host (its load breaks the port forwards of the Docker VM). Levels: idle, held (60 accounts, 6 actions/s), saturated (100 accounts, 20 actions/s). Rows measured with the machine above a load guard (12) are flagged.
- **Comparing**: `report.mjs <before> <after>`; two images from the same base, measured in turn, and rows that look slower measured again with the order of the images flipped (2026-11-23: every such row changed sign between rounds, following the load of the machine).
- **Limits**: the calls need the UDP forward of LiveKit; the scenario of the notification level times the menu closing, not the save.
- `scripts/perf-bench/`, `docs/performance.md`.

## D805. Analytics are fully anonymous: a visit id and the deployment, no user (Clément, 2026-11-25; updates D24, D26, D404)

- **What**: no event says who did it. The side service publishes no `twakeactor`, `twakeactorid` nor `twakeorg` (twake-chat-side-service #15), and no stable pseudonym replaces them: a hash or an HMAC of the e-mail or of the Matrix id is still personal data. The pseudonym of D26 is gone with it.
- **Visit**: every batch carries `visit`, a random UUID kept in `localStorage` (`twake-chat.analytics-visit`, `STORAGE_KEYS.analyticsVisit`, `{ id, lastAt }`), the same in every tab of the browser, replaced after 30 minutes without an event, removed when the consent is withdrawn, never written before a yes. The bridge uses it as the PostHog `distinct_id`, with no person profile: funnels and counts work inside one visit, and nothing links two visits.
- **Deployment**: the side service adds `deployment`, the server name of the homeserver it serves (one per deployment and per B2B tenant), so that one PostHog project splits LNG, dev and each tenant on dashboards.
- **Why**: Clément, 2026-11-25, for SecNumCloud: anonymous, not pseudonymous. A shared `distinct_id` per visit, not per tab, so that a funnel across tabs holds and one person is not counted twice in a visit.
- **Lost**: unique users and retention over time, by construction. Two tabs opened at the same instant may start two visits.
- **Risk**: a B2B tenant with very few users makes `deployment` close to a person; accepted, Chat is meant to host about ten tenants.
- `src/adapters/analytics/HttpAnalytics.ts`; twake-chat-side-service `src/analytics.ts`; twake-user-activity (`data.visit` → `distinct_id`); `docs/analytics.md`. Merged: linagora/twake-chat-side-service#17, linagora/twake-user-activity#27.

## D813. A room of two is the conversation with a person only when one of the two made it and its history stays among its members (security, #1445, 2026-11-25)

Reported by rezk2ll (audit): someone on the same server makes an unnamed invite-only room readable by anyone (`world_readable`), invites two people, writes and leaves; the invitations are joined at once (D248) and « Message » opened that room as the conversation of the two, written to `m.direct`, read by its maker from outside.

- A room of two with no `m.direct` entry nor `is_direct` invitation counts as the conversation with a person only when the sender of its `m.room.create` is the user or that person, and its `m.room.history_visibility` is `shared`, `invited` or `joined` (no event reads as `shared`, per the spec).
- The sender, not the `creator` of the content: the auth rules bind the sender, and `creator` is gone from room version 11.
- Rooms of `m.direct` and of an `is_direct` invitation keep their rules: an invitation counts only when its sender and its target are the two people (`hasDirectInvitation`), which nobody else can forge.
- Matrix spec (D418): no deviation, only state of the spec is read.
- Risk: a real conversation made by a third party (a bridge, an admin) and named nowhere is no longer found by « Message »; it stays in the room list, and `m.direct` or an `is_direct` invitation still adopts it.
- `src/adapters/matrix/directPairs.ts` (`isUnnamedPairWith`, shared by `directSelection.ts` and `directRooms.ts`); spec `directRooms.spec.ts`.

## D815. A login token goes to a new server only after every server of the browser refused it (security, #1447, 2026-11-25)

Reported by rezk2ll (audit): adding an account sends the popup to the SSO of the new server H; H can send it on to the SSO of another server C where the user already has an account and a live session, and the token of C comes back to Chat. Only the deployment's server was asked whether the token was its own, so the token of C was posted to H, which could redeem it at C.

- Before `loginWithToken` on the new server, the token is offered to the deployment's server and to the server of every account already in the browser, one server once (`sameHomeserver`), the new server skipped. The first that accepts it has that session signed out, and the sign-in ends with `sign_in_hijacked`, as for the deployment before.
- A server that gives no clear refusal (an error, not a 403) stops the sign-in: the token is never handed on without a clear « no ».
- Matrix spec (D418): no deviation; `m.login.token` of the spec, nothing new.
- Limit: an account on a server that is not in this browser stays unprotected; the client cannot know of it (as the issue expects).
- `src/app/loginTokenGuard.ts` (`refuseForeignLoginToken`), `src/app/session.tsx` (`addAccountWithSso`); spec `loginTokenGuard.spec.ts`.

## D816. A broken escape in a link or an address names nothing, and a message that fails to render takes only its own row (security, #1446, 2026-11-25)

Reported by rezk2ll (audit), reproduced on ng: a link such as `https://matrix.to/#/%40%E0` or `<origin>/rooms/%E0`, typed or sent by any member, made `decodeURIComponent` throw while its bubble rendered; the only error boundary was the root one, so the whole app showed the crash screen, again after a reload, for everyone who opened the room.

- `safeDecode` (`src/domain/safeDecode.ts`): null where an escape does not decode. `parsePermalink` (and `parseRoomAddress`) return null for such a link, which shows as a plain web link.
- The room id of an address (`/rooms/:roomId`, `/embed/rooms/:roomId`) goes through it in `RoomsScreen`, `RoomList`, `AppFrame`, `NotificationsWatcher` and `useShortcutKeys`: an id that does not decode opens no room.
- Each message (and each album) of a conversation has its own error boundary (`RootErrorBoundary` with a `fallback`, in `MessageRun`): a message that fails to render shows « This message cannot be shown. » in its row (`ds/RoomLine`), the rest of the conversation and the composer stay.
- Matrix spec (D418): no deviation.
- `src/domain/safeDecode.ts`, `src/domain/permalink.ts`, `src/ui/MessageRun.tsx`, `src/ui/RootErrorBoundary.tsx`; specs `safeDecode.spec.ts`, `permalink.spec.ts`, `ChatPane.brokenMessage.spec.tsx`, `RoomsScreen.spec.tsx`, `RoomList.spec.tsx`, `AppFrame.spec.tsx`; e2e `broken-link.e2e.ts` (nightly).

## D818. What the encryption did not vouch for is marked, and an encrypted room stays encrypted (security, #1448, 2026-11-25)

Reported by rezk2ll (audit), reproduced on ng: in an encrypted room a message sent in the clear showed like any other, a room whose `m.room.encryption` the sync left out got attachments, scheduled messages and calls sent in the clear, and « Verified by Twake » showed on the assistant's user id alone.

- **Mark** (`Message.shield`): a message in the clear in an encrypted room reads « Not encrypted »; an encrypted one whose shield reason is an unsigned or unknown device, or a sender that does not match (`UNSIGNED_DEVICE`, `UNKNOWN_DEVICE`, `MISMATCHED_SENDER` of `getEncryptionInfoForEvent`), reads « Sent from an unverified device ». In the bubble, beside « Forwarded », and in the name of the message after its author. No mark for an identity not verified by the user, keys from backup or forwarded (`AUTHENTICITY_NOT_GUARANTEED`, frequent), a verification violation, a message being sent or redacted, nor a row built from state. A marked image stays out of an album, which shows no mark.
- **Encrypted for good**: `isRoomEncrypted` is the state, or the crypto store (`isEncryptionEnabledInRoom`, kept even when the event leaves the state); a crypto that cannot tell counts as encrypted. Attachments, scheduled messages, link previews, calls, polls, meetings and the room info read it.
- **Assistant**: « Verified by Twake » shows only when the encryption says its device is verified (`app.encryption.fetchDeviceVerified`). `saveTrustedDevice` checks the master key of the harness on the identity the crypto tracks, the one that signs the device, with no second `/keys/query`.
- **Not done (Clément, 2026-11-25)**: no device isolation mode; room keys still go to devices their owner did not sign. A decision of its own if wanted.
- Matrix spec (D418): no deviation, the shields and the persisted encryption setting are those of matrix-js-sdk.
- Risk: the nightly e2e whose people post through the API in an encrypted room now show « Not encrypted » on those messages.
- `src/adapters/matrix/roomEncryption.ts`, `messageShield.ts`, `MatrixEncryption.ts`, `MatrixTimelines.ts`, `src/domain/message.ts` (`shield`, `groupAlbums`), `src/ui/PersonHero.tsx`, `src/ds/MessageBubble/ForwardedMark.tsx`; specs beside them, contract `Encryption.contract.ts`; e2e `message-shield.e2e.ts` (nightly).

## D819. Bots are also recognised by an id ending in -bot / _bot (2026-11-25, completes D27)

The account « IA de Clément » (`@cguyon-bot`) and the bridge `@cs-bridge-bot` showed as people.

- `BOT_ID_PATTERN` also matches a localpart ending in `-bot` or `_bot`; `@robot`, `@botanist`, `@abbot-smith` and `@alice:my-bot.org` stay people. `ASSISTANT_ID_PATTERN` is unchanged.
- Effect: a Bot badge beside the name, the account left out of the contact search (D79), folder kind `bot`.
- The profile of a bot offers neither Video nor Message, except the user's own assistant, which keeps Message. It carries the note « Automated account: no calls or direct messages » (not shown on the user's own assistant).
- Matrix spec (D418): no deviation. The spec marks no bot, so this is a heuristic on the id, like the `@bot_` / `@hermes_` one of D27.
- Risk: a person whose localpart ends in `-bot` / `_bot` is shown as a bot.
- `src/domain/botCommand.ts`, `src/ui/ProfilePanel.tsx`; specs `botCommand.spec.ts`, `botCommands.spec.ts`, `readMessages.spec.ts`.

## D824. A weekly snapshot of the Personalization options, rage clicks and the kind of a room opened (asked by Clément, 2026-11-25; completes D404, D651, D805)

> « On a ajouté l'analytics trop tard [...] trouver un moyen pour faire une collecte globale [...] periodiquement [...] même sans changement, pour pouvoir dire à chaque instant T on a X personnes qui ont pris option 1-A »

- **Snapshot**: once per ISO week (UTC), each browser that consented sends `settings_snapshot` with the current value of every option of Settings › Personalization, even when nothing changed, after the options kept in the account data are read. The week sent is kept in `localStorage` (`twake-chat.analytics-snapshot`, `STORAGE_KEYS.analyticsSnapshot`), never written before a yes; storage blocked: nothing is sent, so a browser is never counted at every visit. It also carries coarse families of the client: `browser`, `os`, `isInstalled`, `isEmbedded`, `accountCount` (1 to 5), never the user agent nor the status.
- **Rage click**: three clicks or more on the same static control within one second send one `ui_rage_clicked { target, view, count }` when the burst ends; a click without a static id neither counts nor ends it.
- **Room kind**: `room_opened` carries `kind` (`direct`, `discussion`, `broadcast`, `space`, `unknown`), read from the room list in memory beside the open.
- **Why**: the change events existed (D651), but options chosen before analytics reached PostHog were unknown; product wants the share of each option at any time, the clients in use, the DMs opened, and signs of a bug or a misunderstanding. The plan of questions, signals and dashboards is `docs/analytics-plan.md`.
- **Unit**: the browser, not the person (D805): someone on two browsers counts twice, as the display options are kept per browser anyway.
- **Risk**: the combination of about twenty values is close to a fingerprint of the browser; it carries no id and shares the visit id of D805 only. `room_opened` reads the whole room list for one kind (not measured; a port reading one room if the open of a large account slows down).
- `src/ui/settingsSnapshot.ts`, `src/ui/useSettingsSnapshot.ts`, `src/ui/analyticsCapture.ts` (`createRageDetector`), `src/ui/usePageCapture.ts`, `src/application/useCases/navigation.ts`; `docs/analytics.md`, `docs/analytics-plan.md`.

## D827. A link to a message shows the quote card of that message (asked by Clément, 2026-11-26; completes D157, D336)

Clément: a link copied with « Copy link » (D157) showed in the bubble as a bare URL. He chose, among three mock-ups, the quote card.

- **Behaviour**: the first link of a message that points at a message (a link of Twake Chat with `?event=`, or a matrix.to link with an event) draws a card of the linked message: the avatar and name of its sender, the room, the day, its text cut at three lines and, when it has a file, a square thumbnail (a file icon for a GIF or a file without picture). A file sent without text says the word of the room list (« Image », « Video », « Audio », « Voice message », « File »), never an empty line. A message whose text is only the link shows the card in place of the link; otherwise the text stays and the card comes under it. A click on the card opens the message as the link does (`?event=`, `via` kept). A deleted message keeps sender, room and day and says « Message deleted ». One card per message.
- **Matrix**: nothing is added to the sent event, which stays a plain link for every other client. The linked message is read by each reader, with their own rights: from the timeline when it is there, else one `GET /_matrix/client/v3/rooms/{roomId}/event/{eventId}` of the spec, decrypted on the device (`MatrixPins.fetchLinkedMessage`, on `findEvent` of the pins).
- **Security**: the content of the linked message is never copied into the message that links it, so a link sent to a room gives nothing to a reader who is not in the room of the message: no card, the link as before. The same when the server refuses or the message cannot be decrypted. `/preview_url` is never asked, so the card also shows in an encrypted room (D211 holds).
- **Performance**: a bubble without such a link runs no hook and no request. A linked message is asked once per page and shared by every bubble that links it (`staleTime: Infinity`), and is not asked again at a sync (`FOLLOWS_SYNC['linked-message']: false`, as the link previews of D531): a message the reader cannot read is not cached by the adapter, and would cost one request per visible card at every sync.
- **Choices made without Clément**: (1) a message with a link to a message shows no web preview (D336): one card per message, the message card wins; (2) a matrix.to link to a message gets the card too; (3) the sender is named as the address book names them, as on the pins; (4) the card shows the day, not the time; (5) its border, radius and paper are those of `LinkPreviewCard`.
- **Risk**: a card does not follow a later edit or deletion of the linked message until the page is reloaded. A linked message out of the timeline shows what the server answers for the event, which may be the text before an edit (not checked on Synapse). The link shows for an instant before the card takes its place. A link written only in the HTML of a formatted message gets no card. Not looked at in a real browser before the merge: the port of the e2e stack was held by another session.
- `src/domain/message.ts` (`LinkedMessage`), `src/application/useCases/fetchLinkedMessage.ts`, `src/adapters/matrix/MatrixPins.ts`, `src/ds/LinkedMessageCard/LinkedMessageCard.tsx`, `src/ui/LinkedMessage.tsx`, `src/ui/MessageItem.tsx`, `src/ui/queries.ts`; e2e `e2e/tests/message-link-card.e2e.ts`.

## D842. The Scribe and GIFs switches count only from the owner (issue #1375, 2026-11-28; enforces D215, D146)

- **Why**: the rule « only the owner » held in the screen alone. The two switches had no level of their own, so they fell to `state_default` (50): a moderator, or another client, turned the Scribe on in an encrypted channel.
- **What**: a new room gives `app.twake.chat.scribe` and `app.twake.chat.gifs` the owner level, as the public page (D178). The client keeps who sent the latest state of each switch and its value, and judges the sender against the owners of now on every response (a later `m.room.power_levels` alone may demote or promote). An event of a non-owner counts as the default: Scribe off, GIFs on. No older value is kept.
- **Where**: `src/adapters/matrix/roomCreation.ts`, `src/adapters/matrix/roomOwners.ts`, `src/adapters/matrix/normalizeSlidingSyncRoom.ts` (owners and switches are kept in the snapshot, a later response may carry one of them alone).
- **Accepted limits**: owner = level 100 or more, or a creator of a room v12; two admins at 100 can both toggle, and anyone at 100 already controls the room. No membership check for owners. A room made before this change still lets level 50 write the state, which counts as the default.
- **Matrix spec** (D418): custom names under `app.twake.*`, standard power levels.

## D843. A call membership starts no later than the server received it, and ends 4 h after its newest event (issue #1378, 2026-11-28)

- **Why**: a membership dated a year ahead in `created_ts` stayed in the call for a year; one with an honest date and a huge `expires` stayed for years once its device stopped.
- **What**: the start is `min(created_ts, origin_server_ts)`, as a ring counts from its `sender_ts`. The end is `min(start + expires, origin_server_ts of the newest event + 4 h)`: 4 h is `DEFAULT_EXPIRE_DURATION` of matrix-js-sdk, and its device renews the membership before then. `expires` itself is not capped, so a long call that is renewed keeps counting from when it was made.
- **Where**: `membershipStart` and `membershipEnd` in `src/adapters/matrix/callRing.ts`, the one place the call row, the voice room, the ring, the missed calls and `nextMemberExpiry` (the screens listener) go through.
- **Accepted limits**: a device whose clock is behind the server still leaves early (unchanged); a device that does not renew within 4 h leaves the call.
- **Matrix spec** (D418): MSC4143 leaves the start and the lifetime to the sender; the server date is the only one a member cannot write.

## D855. Calls and the Scribe on unless the deployment turns them off (asked by Crash--, CTO, 2026-11-30)

The SaaS of twake.app is to run this client while calls and the Scribe are not released there. Its homeserver already names a LiveKit focus in its well-known, which the Flutter mobile apps read, so the well-known cannot be the switch. Every other deployment keeps both.

- **Calls**: `CALLS_ENABLED`, on unless `false`. Off, `wireChatApp` passes no calls: `callControls` is null, as in the specs, and no entry to a call shows (`useHasCalls`): the call button of the header, the Video tiles of the info of a room and of a profile, « Call back » in Activity; a voice room opens like any other room. The pusher tells the worker (`rings_calls: false`), which then shows no ring.
- **Scribe**: `SCRIBE_ENABLED`, on unless `false`, on top of the stack of the workplace (D53). Off, the Drive picker, the Mail composer, Calendar and Tasks of that stack stay.
- **Deployments**: nothing to set to keep both; a deployment without them sets `false`.
- **Matrix spec** (D418): not concerned, configuration only.
- **Risk**: a ring already pushed by a pusher saved before this version still shows, until the app starts again and saves its pusher.
- `src/app/config.ts`, `src/app/wireChatApp.ts`, `src/ui/calls/useHasCalls.ts`, `src/application/useCases/webPush.ts`, `public/push-display.js`, `docker/40-twake-env.sh`, `rsbuild.config.ts`, `docs/deploy.md`; specs `config.spec.ts`, `wireChatApp.spec.ts`, `InfoPanel.spec.tsx`, `ProfilePanel.spec.tsx`, `ActivityScreen.spec.tsx`, `VoiceRooms.join.spec.tsx`, `pushDisplay.spec.ts`, `webPush.spec.ts`, `MatrixPushPusher.spec.ts`; e2e `calls-off.e2e.ts` (nightly).

## D880. The assistant is measured by anonymous totals, and no room id leaves the browser (decided by Clément, 2026-12-03; completes D805, D404, D193, D96)

Clément asked for usage statistics of the assistant (messages exchanged per user, suggestions accepted, refused or closed, use of the message menu), then chose option A of `docs/assistant-analytics-plan.md` and the fix of the defects found: « A, corrige les défauts ».

- **Messages per user**: anonymous totals and buckets per deployment and day, counted by Twake Harness, never a line per user. D805 stands. Not built yet.
- **Room ids**: `HttpAnalytics` drops `roomId` and `toRoomId` from every event. A direct room id is stable and belongs to two people: on ng, 79 of 119 direct rooms opened in 7 days showed up in two visits or more. The types keep them, one place drops them.
- **Answers**: « Oui » / « Non » under the message send `assistant_question_answered` as the card does, with `surface` (`card`, `inline`), once the answer went out.
- **Kind**: the question events say `meeting` or `other`, so that a suggestion is told from a permission question.
- **Openings**: `assistant_opened` is the user opening the room, no longer a message asked about nor an activation, which have their own events.
- **Lost**: counts per room. **Risk**: older versions and other clients still send `roomId` until the side service drops it; events already in PostHog keep theirs.
- **Matrix spec** (D418): not concerned, analytics only.
- `src/adapters/analytics/HttpAnalytics.ts`, `src/ui/QuestionAnswers.tsx`, `src/ui/AssistantQuestionHost.tsx`, `src/application/useCases/assistant.ts`, `src/application/analytics/events.ts`; `docs/analytics.md`, `docs/assistant-analytics-plan.md`.

## D881. The unit tests run in eight parallel CI jobs (asked by Clément, 2026-12-03: « la dev doit être déployé avec une CI qui prend moins de 20 minutes »; updates D411)

- **Was**: one `check` job played every spec file one after the other on its runner. It went from 24 to 29 minutes in a week, then was cut twice at 30 minutes: no image, no deploy.
- **Now**: the job `test` runs `jest --shard=N/8` on eight runners beside `check`, which keeps the rest. The image waits for both. The limit of both jobs is 20 minutes.
- **Unchanged**: every spec file runs, once. A pull request still runs the lint alone (D412).
- **Risk**: nine runners at once, shared with the other repositories.
- **Matrix spec** (D418): not concerned, CI only.
- `.github/workflows/ci.yml`.

## D884. A pull request runs ESLint on its changed files alone (asked by Clément, 2026-12-03; updates D412, D541)

Clément asked to drop ESLint for Oxlint, to shorten the check of a pull request. Tried on Oxlint 1.93.0 and given up: it has no equivalent of `eslint-suppressions.json` (D582), and it ignores the 118 `eslint-disable` comments of `no-restricted-syntax` once the rule comes from a JS plugin.

- **Now**: `scripts/lint-changed.sh` runs Oxlint on the whole tree, then ESLint on the files that differ from `main`. A change to the lint setup (its configs, `package.json`, the lockfile, `ci.yml`…) runs ESLint on the whole tree.
- **Unchanged**: `npm run lint`, and the whole tree on `main`, every night and on a tag. The ratchet of D582 too.
- **Risk**: an ESLint error that a change causes in a file it does not touch shows on `main` only. Few rules of ESLint read another file.
- **Checked** with planted errors: a layer violation, one more silent catch in a frozen file, and an entry dropped from the baseline all fail; a deleted file and a doc change run no ESLint.
- **Matrix spec** (D418): not concerned, CI only.
- `scripts/lint-changed.sh`, `.github/workflows/ci.yml`.

## D885. A direct call ends on its own only after 15 s of absence, and unasked media disconnections are recorded (asked by Clément, 2026-12-03)

On ng, people are thrown out of calls at random.

- **Was**: in a direct call that had a peer, the one who stays left at once when the count fell to one person (Bob, 2026-10-22).
- **Cause, evidence**: a MatrixRTC membership can vanish for 2 to 3 s and come back: the homeserver sends the delayed leave (MSC4140, delay 8 s, restarted every 5 s) when one restart is late, then the SDK sends the membership again. A real Synapse empties a membership for 2.5 s when one restart stalls 9 s. PostHog on ng: 13 `call_left` with `input: auto` out of 51 in 14 days, several followed by a new join in the same room 6 to 27 s later (the events are anonymous: the same person is a deduction). Both sides hung up.
- **Now**: the automatic leave waits 15 s (`LEAVE_GRACE_MS`, `callSession.ts`), then reads the members again and leaves only if the other is still gone. The timer lives with the session and is cancelled when the count is back above one and when the session ends. A declined ring still ends the call at once.
- **`call_disconnected`** (`roomId`, `reason`): every disconnection of the media the app did not ask for (not `CLIENT_INITIATED`), with the name of the LiveKit `DisconnectReason`, `UNKNOWN` when none. Recording only: the screen does as before.
- **Limit**: the cause of the drops in group calls is not known yet; `call_disconnected` is there to find it.
- **Matrix spec** (D418): MSC4140 as the SDK uses it, nothing new.
- `src/application/useCases/callSession.ts`, `src/adapters/livekit/LiveKitCallMedia.ts`, `src/application/ports/CallMedia.ts`, `src/application/analytics/events.ts`, `docs/analytics.md`.

## D891. The log holds only the rules later changes must follow; the rest is archived (asked by Clément, 2026-12-03; updates D198)

In two months the log reached 878 entries and 1.1 MB: every request, visual
detail and bug fix got a number. Nobody could read it whole, a person or an
agent, and the rules that bind the next changes were lost among entries that
restated the code.

An entry is written only for a rule that the next changes must follow and that
the code does not give, chosen among real options: the two tests at the top of
this file, taken from the `twake-decisions` skill of twake-guidelines (pull
request 109 there), so that Chat follows the same rule as the other Twake
apps. A bug fix, a visual detail or the behaviour of one feature goes in the
commit message and in a test.

The 671 entries that do not pass moved to `docs/decisions-archive.md`, text
and number unchanged; 207 stay here. Each entry was judged twice by a model,
on the whole text, then the list was checked by sample; an entry wrongly
archived moves back with its number.

- **Not renumbered**: the code, the tests and the docs cite the numbers about
  3 000 times.
- **Not deleted**: an archived number cited in the code must still lead to its
  text. `src/test/decisions.spec.ts` fails when a cited number is in neither
  file.
- **A budget**: the same spec fails when this file passes 400 kB. The answer
  is to archive what no longer binds a later change, never to raise the
  budget.

The cost: what the product owner asked for one feature (« a poll shows who
voted ») is now found in the archive, the code and its tests, not here. A
pull request written before this entry that adds its own entry conflicts
with this one: it keeps the entry only if it passes the two tests.

## D892. The stack of the workplace never opens the SSO popup (reported by Clément, 2026-12-04; reverses D469)

A click on a Scribe option opened the Twake SSO in a popup: `WorkplaceStack.signIn`
tried the hidden frame, then fell back to a popup, and the stack token was
only asked for after that sign-in.

- **Now**: `WorkplaceStack.signIn` (Scribe, Drive, Mail) signs in silently in a hidden frame (`startLoginSilently`, `prompt=none`), then exchanges the fresh OIDC ID token for the stack token at once. Never a popup. The intents of Drive and the Scribe call the stack with that token.
- **When the SSO session is gone**: the silent sign-in fails and the action shows its error toast; the user signs in again from the page, not from a popup.
- **Matrix spec** (D418): not concerned, the Twake SSO is no Matrix API.
- `src/adapters/drive/WorkplaceStack.ts`, `src/ui/useDrivePicker.tsx`.

## D893. Do not disturb shows as a moon to the others (asked by Clément, 2026-12-04; completes D652)

Clément: the presence dots must show a moon when Do not disturb is on, and the Matrix status must follow it.

- **Published**: while the master rule is on (D652), the presence is `unavailable` (the status text kept) and the profile field `app.twake.chat.do_not_disturb` is `true` (MSC4133, stable in Matrix spec v1.16: `setExtendedProfileProperty`). Off: the field is deleted and the presence goes back to online if it was Do not disturb. `watchDoNotDisturbPresence` (`ChatApp.profile`, run by `LiveUpdates`) reads the rule at start and follows it, so a reload, another device or quiet hours (D764) keep the presence right.
- **Read**: only for a person whose presence is `unavailable`: one more GET of the field for them alone. Online or offline: no moon, no GET. The poll compares the moon too.
- **Matrix spec** (D418): a custom field under `app.twake.chat.*` of a stable MSC4133 route, no new event type.
- **Risk**: the field is not pushed, the others read it on the presence poll (up to a minute); a server without MSC4133, or a refused read, shows no moon (away only).
- `src/adapters/matrix/MatrixPresence.ts`, `doNotDisturbField.ts`, `src/application/useCases/doNotDisturbPresence.ts`.

## D894. Verify with the Security Phrase, and close the banner of an unverified device (reported by a tester of ng, 2026-12-04)

A tester could not verify a device with what they had, and could not close the
warning banner. On ng every failure of the last 30 days was `invalid_key`:
the phrase of Element was refused, only the base58 recovery key was read.

- **Key or phrase**: `normalizeKeyOrPhrase` reads 48 base58 characters (spaces removed) as a recovery key; anything else is a Security Phrase, trimmed only. The adapter derives the key of a phrase from the `m.pbkdf2` `passphrase` of the default secret storage key, as the Matrix spec defines it (Client-Server API, « Secret storage », key passphrase); another algorithm, or no passphrase, is `invalid_key`.
- **Banner**: the warning of an unverified device has « Dismiss »; closed, it stays closed for that account on this device (`STORAGE_KEYS.verifyBannerDismissed`). The banner that shows a new recovery key to keep never closes.
- **Settings › Security**: « Verify this device » while the device is not verified and the account has a key backup or a secret storage, so that the closed banner never takes away the way to verify.
- **Matrix spec** (D418): follows it, no custom name on the server; the closed banner is a local browser key.
- `src/domain/encryption.ts`, `src/adapters/matrix/MatrixEncryption.ts`, `src/ui/SecurityBanner.tsx`, `src/ui/SecuritySettings.tsx`.

## D895. A Broadcast stays read-only when the server rewrites its power levels (reported by Zoé Bellot, 2026-12-04; keeps D90)

On matrix.linagora.com a new Broadcast came back with `users_default` 10 and
`events_default` 10: the server replaces the `power_level_content_override` of
`createRoom`, so every member could post (#test-3:linagora.com).

- **Now**: after creating a Broadcast or a broadcast channel, the app reads the stored `m.room.power_levels` and, when a member at `users_default` could post, sends them again with `events_default` above `users_default` (at least 50), every other key kept. Best effort: the room exists, a failure never fails the creation.
- **Directory** (D516): « In directory » shows only when the user may send `m.room.canonical_alias`, the level Synapse asks to change the listing. A 403 on `PUT /directory/list/room` is `listing_refused` (the server's publication rules); the switch hides and the alert says the server does not list rooms. The join rule asked in the same change is still saved.
- **Labels**: where members cannot post, a plain member reads « Read only », not « Member », in « Assign roles », the profile and the ownership dialog.
- **Matrix spec** (D418): spec endpoints only (`m.room.power_levels`, room directory visibility). The spec gives no way to know the publication rules beforehand: the switch hides after the first refusal, for the time of the edit view.
- **Risk**: a server that also forbids the second power-levels event leaves the room open to posting, silently.
- `src/adapters/matrix/roomCreation.ts`, `roomAccess.ts`, `roomPermissions.ts`, `src/domain/roomManagement.ts`, `src/ui/RoomEditPanel.tsx`.

## D896. Anyone lists a room in the directory, no public web page by default (decided by Clément, 2026-12-04; reverses the creation rule of D178 and « the page and the directory go together » of D388)

Asked by Clément after the report of Zoé Bellot: everyone may list a room in
the room directory, but a room gets no public internet page unless its owner
turns it on.

- **Creation**: an open Broadcast is created listed, `world_readable`, with its address `#slug`, and without `app.twake.chat.public_page`. The open option of Create reads « Anyone can follow ».
- **Apart**: the switch « Public web page » only sends `app.twake.chat.public_page`; it never lists the room nor takes it out. « In directory » stays free while the page is on; the join rule stays `public` (D388).
- **Sitemap**: the pages service builds its sitemap from the room directory (`twake-chat-side-service`, `src/public-pages.ts`), so a page on a room out of the directory is served at its address but missing from the sitemap.
- **Server**: Prod LNG refuses every publication today (D895); Khaled and Quentin are asked to allow it for all (`room_list_publication_rules`).
- **Matrix spec** (D418): not concerned, `app.twake.chat.public_page` is ours.
- Open Broadcasts made before keep their page on.
- `src/adapters/matrix/roomCreation.ts`, `roomAccess.ts`, `src/ui/RoomAccessSettings.tsx`.

## D897. A reply in a thread dates its room in the list (reported on ng, 2026-12-04)

The room list ranked a room by the last message of its main timeline only: a
reply in a thread left the room where it was, while its unread count grew.
Reproduced on ng: a thread reply in a direct room left it 43rd, dated three
days before.

- **Now**: the date that orders the list (`lastActivityAt`) is the newest of
  the last message of the main timeline and the last reply of each thread
  the client holds (`findLastActivityTs`), with the same filters (a shown or
  deleted message, never from an ignored person).
- **Not changed**: the line under the name stays the last message of the main
  timeline; a reaction, an edit or a state event still never moves a room.
- **Limit**: a thread the client has not loaded does not count until the sync
  brings one of its replies.
- **Matrix spec** (D418): `m.thread` relations of the spec, nothing new.

## D898. The room opened is in view in the room list (asked by Clément, 2026-12-04; completes D890)

A room opened from the quick switcher, a link or the way back was selected
in the room list, but the list never scrolled to it, and a chip could hide
it.

- **Now**: once per navigation, the list scrolls to the row of the room
  opened, as little as possible (`block: 'nearest'`: nothing moves when it
  is on screen), as soon as the row is drawn. A room inside a folded space:
  the row of the space, which stays folded.
- **Chip**: when no row of the room is drawn and the chosen chip hides it,
  the chip goes back to « All » (and is kept so, D890). Only a navigation
  does it: a chip the user picks afterwards stays, even when it hides the
  room opened. A room drawn whatever the chip (the assistant) keeps the chip.
- **Not changed**: a text typed in the search, a folded section.
- **Matrix spec** (D418): not concerned, display only, nothing sent.
- `src/ui/useOpenRoomInView.ts`, `src/ui/RoomList.tsx`; e2e
  `room-list-selected-in-view.e2e.ts` (nightly).

## D899. The page holds the key of the keys store, not the shared worker (bug seen on iPhone Safari, 2026-12-05; updates D218, D19)

On Safari (iOS and macOS) every restart of an account signed the device out
and sent the user to the SSO, losing the keys of the device each time.

- **Cause**: in a WebKit shared worker, IndexedDB cannot store a `CryptoKey`
  (`DataCloneError`) and reads back as null the one the page stored (proved on
  iOS 18.5 and 26.5). The worker made the key of the keys store (D218) itself:
  the save failed in silence, the store was made without key, and the next
  start took it for an old clear store and moved it to a new device.
- **Now**: the worker never reads nor writes the `CryptoKey` of the session
  vault. The tab that starts the account reads or makes the key bytes
  (`SharedSessionTab.readStoreKey` / `createStoreKey`, the functions of
  `persistentSession.ts` run in the page) and the worker receives them. A page
  that runs the client itself (no shared worker) uses its own vault. Deleting
  the record of the key (sign-out, hard logout) stays in the worker: it
  touches no `CryptoKey`.
- **One key, still**: the worker decides when to make it, under the lock of
  the keys store (D19) and once per account (`starting`); the page only runs
  it. A tab that goes away during the start fails the calls waiting on it
  (`rpc` `dispose`), so the start ends instead of hanging.
- **Never in silence**: a key that cannot be saved is reported
  (`sdk` / `create-store-key`); the store is then clear for the life of the
  page, as D218 already allowed.
- **Cost**: the current Safari users, whose store has no key, move once more
  to a new device (one SSO), then stay.
- **Matrix spec** (D418): not concerned, local storage only.
- `src/adapters/matrix/storeKey.ts`, `src/app/matrixSession.ts`,
  `src/app/matrixWorker.ts`, `src/app/sharedSession.ts`, `src/app/rpc.ts`.

## D900. The header of Twake Space folds once the conversation leaves its top (decided, 2026-12-08; issue #1616)

On a phone Twake Space folds the header of a space to one line once its
content has scrolled. Chat scrolls in its frame, so it tells Space
(`twake-embed:scroll`, `@linagora/twake-embed` 3.8.0).

- **Rule**: the conversation is scrolled whenever it is not at its oldest
  loaded message. One that opens at its bottom with history above folds the
  header at once; one that fits keeps it unfolded.
- **Not chosen**: folding only once the reader moves up from the latest
  message, which keeps the full header on every long conversation.
- **How**: `watchScroll` on the timeline, whose `scrollTop` says it (the list
  is not reversed). Only the conversation of a room reports; the other views
  leave the header unfolded.
- **Matrix spec** (D418): not concerned, nothing goes to Matrix.
- `src/app/twakeSpace.ts`, `src/ui/useTimelineHistory.ts`.

## D901. A meeting already in the calendar is associated with a room, series included (asked by Clément, 2026-12-02 and 2026-12-03; completes D810, D769)

Clément: « Associate a meeting » opened the form of a new event, not a choice in the calendar; the daily must be one of the choices.

- **Menu**: « Associate a meeting » (info of the room) opens « Pick from my calendar » and « New meeting » (the form, as before).
- **Pick**: the cozy-stack intent `PICK io.cozy.calendar.events`, no data; its list is drawn by Twake Calendar (linagora/twake-calendar-frontend#2269). The event chosen goes to the room as its card and is associated, as a new one. A failure (a stack or a Calendar without `PICK`, nothing shown in 30 s) is a toast.
- **Series**: the result has `recurrence` (`rrule`, `exdates`, `overrides`), kept in the key and the state `app.twake.chat.meeting`. The section, the card and the text of the message show the occurrence on or next, not the first one.
- **Engine**: RFC 5545 rules are computed in `src/domain` by hand. No ical.js: the domain takes no library, its install failed (ERESOLVE), it weighs 23 kB gzip, and on the rules compared it differs from the RFC (BYSETPOS, BYDAY with BYMONTHDAY). DTSTART always counts as the first occurrence (RFC 5545 3.3.10).
- **Never a made-up date**: a rule the engine does not support (below the day, BYHOUR, BYMINUTE, BYSECOND, BYWEEKNO, BYYEARDAY) or cannot read shows the first occurrence alone; an exception that does not fit the series is ignored.
- **Untrusted**: a rule over 1000 characters is dropped, never cut; the latest 365 exceptions and 100 changes are kept; the walk is bounded.
- **Limit**: the section shows the series as associated; a later change in Calendar is not read again (D810).
- **Matrix spec** (D418): no new type, a key more in `app.twake.chat.meeting`; a client that does not know it shows the first occurrence.
- Analytics: `meeting_associated` with `source: 'picked'`.
- **Duplicate**: picking an event whose non-empty uid is already that of a meeting of the room (`hasMeetingUid`, the rule of « Associate with the room » too) sends and keeps nothing, tracks nothing, and says « This meeting is already in this room. » in an information toast.
- **Order**: Twake Calendar with `PICK` and its manifest go out before Chat; until then « Pick from my calendar » ends in the toast.
- `src/domain/meetingRecurrence.ts`, `meetingRule.ts`, `meetingDays.ts`, `meetingZone.ts`, `meetingRecurrenceContent.ts`, `src/adapters/calendar/TwakeCalendarScheduler.ts`, `src/ui/RoomMeetingAssociate.tsx`, `src/ui/usePickMeeting.tsx`; specs beside them, `e2e/tests/room-meetings.e2e.ts` (nightly).

## D902. « All on the left » follows the Figma: name in bold, count and add button on the reactions, no time on hover (asked by Clément, 2026-12-09; updates D782 in that mode)

Clément compared the flat rows with the Figma « left alignment » and asked to follow it on every point. Only the flat rows change (`bubbleAlign: 'left'`); the bubbles stay as they are.

- **Name**: the author's name of a flat row is in bold (600) in the colour of the text, not the primary blue of the bubbles.
- **Reactions**: a pill shows its count even for one person (« 😊 1 »); D782 keeps « 👍 » alone in the bubbles. After the pills, an « Add a reaction » pill with a smiley opens the emoji picker of the message (`MessageReactions`, shared by a message and an album).
- **Time**: a following message of a group shows no time, not even on hover in the avatar column (the gutter time of the flat rows is gone); its pin and « edited » stay after the text. The first message keeps its time beside the name.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/MessageBubble/FlatRow.tsx`, `MessageParts.tsx`, `src/ds/ReactionChips/ReactionChips.tsx`, `src/ui/MessageReactions.tsx`, `src/ui/ReactionPickerPopover.tsx`; specs beside them, `e2e/tests/all-left-figma.e2e.ts` (nightly).

## D903. « / » offers the app actions; a task by hand and by the assistant (asked by Clément, 2026-12-09; updates D837, D201, D164; builds on D901)

Clément: « / » in the composer should also offer « Create a task », « Schedule a meeting », « Associate a meeting » and the other actions of the app; and both ways of making a task must be possible.

- **« / »**: after the block formats, under the group label « Actions », before the bot commands: the items of the « + » (file from the computer, Drive, Poll, Schedule a meeting, each only where the « + » offers it), « Associate a meeting », « Create a task », « Create a task with the assistant ». Filtered as the formats (the label starts with the query, any case); never inside a code block, nor in the middle of a line. The room composer only for the last three; a thread composer offers the file and Drive.
- **Same action as the other entry point**: picking takes the « /query » out, the rest of the text stays, and runs what the « + », the room info or the message menu runs. « Associate a meeting » opens the menu « Pick from my calendar » / « New meeting » under the field, offered as in the room info (Calendar in Chat, and the user may change the meetings of the room, D901). « Create a task » opens the form of Tasks with an empty draft, only with `TWAKE_TASKS_URL`.
- **« Create a task with the assistant »**: only with an assistant, never inside Twake Space (D164), never in the room of the assistant, and only while the composer holds a text besides the « /query ». It asks the assistant for a task of that text as the message menu does (D201, the quote marked with its author, here the user), clears the composer as after a send, sends nothing to the room, and goes to the assistant room.
- **Message menu** (updates D837, « in place of the request to the assistant »): with `TWAKE_TASKS_URL` and an assistant, both items: « Create a task » (the form, `message-create-task`) and « Create a task with the assistant » (`assistant-task`). The assistant alone: « Create a task » asks it, as before. Tasks alone, or inside Twake Space: the form alone.
- **« + »** (Clément, 2026-12-10): « Create a task » (the form of Tasks) is in the « + » too, after « Schedule a meeting » (`composer-task`), so that both entry points offer it.
- **Test ids**: `slash-action-computer|drive|poll|meeting|associate-meeting|task|assistant-task` on each row.
- **Matrix spec** (D418): not concerned.
- `src/ds/Composer/slashActions.tsx`, `slashFormats.tsx`, `src/ui/useMessageActions.tsx`, `useCreateTask.tsx`, `RoomMeetingAssociate.tsx`, `MessageItem.tsx`; specs `Composer.slashActions.spec.tsx`, `ChatPane.slashActions.spec.tsx`, `CreateTask.spec.tsx`, e2e `e2e/tests/slash-actions.e2e.ts` (nightly).

## D904. Copy a web link, and download to Twake Drive, from the message menu (asked by Clément, 2026-12-09)

- **Copy link**: a message whose text holds web links (`extractLinks`) gets « Copy link » in its menu (« … » and right click); it copies the address, a submenu lists them when there are several. The item that copied the link to the message becomes « Copy message link », so no two items share a label.
- **Download**: with Twake Drive (D36), « Download » of a file or an image opens a submenu « To Twake Drive » / « To my device ». Without Drive it stays one item that downloads to the device.
- **To Twake Drive**: signs in to the Twake SSO within the click when needed, decrypts the file on the device, and uploads it through the UPLOAD intent of Twake Drive (`DriveFiles`, `TwakeDriveFiles`; the file goes at the handshake, never through the files API of the stack) into the folder Chat of Downloads (`io.cozy.apps/chat`); on a name clash Drive keeps both files, the new one with an adjusted name. No folder picker: Drive's picker picks files, not a destination.
- **Risk**: in an encrypted room the file leaves the room decrypted for the Drive of the user, on their own click only, as « To my device » does.
- Analytics: `message_web_link_copied`, `attachment_saved_to_drive`.

## D905. Admins, and both members of a direct message, associate meetings (asked by Clément, 2026-12-09)

Clément, Admin of a channel of ng, could not associate a meeting with it; it must also work in a direct message, and the fix belongs in Chat, not in the room by hand.

- **Cause**: matrix.linagora.com rewrites the power levels of every `createRoom` (`state_default` 100, admins 80, both members of a direct message 10) and drops our `events`. The state `app.twake.chat.meeting` is not named there, so it needs 100: only the owner of a channel may change the meetings, and nobody in a direct message. The homeserver checks the level (auth rules): the client cannot just show the button.
- **Rule**: Chat names the type in `m.room.power_levels`: `MODERATOR_LEVEL` (50) in a group room, `users_default` in a direct message (`withMeetingLevel`, `src/adapters/matrix/meetingLevel.ts`). Only when the type is not named yet, `state_default` asks for more, and the user may change the power levels; nothing else of the content changes, an explicit choice is kept.
- **When**: right after `createRoom` (not a space), on the levels the server stored; and when a room opens (`useOpenMeetingsToAdmins` in `ChatPaneHeader`, `app.meetings.openMeetingsToAdmins`), for the rooms made before. A channel is fixed when its owner opens it; a direct message of ng when either member does.
- **Risk**: one `m.room.power_levels` event per room, once; other clients may show it as a change of permissions. On a server that keeps the default levels, a direct message gets one write that changes nothing for its two members at 100.
- **Matrix spec** (D418): power levels as the spec defines them; the type is the existing `app.twake.chat.meeting`.
- `src/adapters/matrix/meetingLevel.ts`, `MatrixRoomMeetings.ts`, `roomCreation.ts`, `src/application/useCases/roomMeetings.ts`, `src/ui/useOpenMeetingsToAdmins.ts`; specs `MatrixRoomMeetings.level.spec.ts`, `roomCreation.spec.ts`, `roomMeetings.spec.ts`, `useOpenMeetingsToAdmins.spec.tsx`, e2e `e2e/tests/meeting-level-admins.e2e.ts` (nightly).
## D906. On a phone the composer is one row until it is used, and the conversation runs under it (asked by Clément, 2026-12-09, Figma « mobile modern composer »; updates D564 for the `new` layout)

Feedback of the designer: on a phone the composer took too much of the screen while nobody was writing.

- **Collapsed**: below 769 px, in the `new` layout, the composer is one row, « + », the field « Message » and the microphone, while its field has no focus and nothing is in it (text, file, reply or edit, preview, open tool). Scribe, « Aa », the smiley, the eye and the scheduled messages wait.
- **Expanded**: a tap on the field (the keyboard opens) shows the whole composer as before: the text on top, the row of tools under it. It stays so while something is in it, and folds again once the focus leaves an empty composer. A press on a tool of the row is never lost to the blur of the field: a press inside the composer a moment before (600 ms) keeps it open, iOS giving a tapped button no focus (`useCollapsedOnPhone`).
- **Icons**: on a phone, in both states, the icons of the row take `text.primary` (was `text.secondary`), and the microphone is outlined like the others (`MicOutlined`). From 769 px up nothing changes.
- **Under the composer**: on a phone the conversation scrolls behind the composer, which floats over it without its wallpaper box (`FloatingComposer`); the timeline keeps the height of the composer under its last message and fades its messages toward the bottom of the screen (`data-composer-floats`, `--composer-height`, set from a ResizeObserver, never per scroll frame). From 769 px up the timeline keeps its own edge fade (#1612).
- The classic layout keeps D564.
- **Matrix spec** (D418): not concerned.
- `src/ds/Composer/useCollapsedOnPhone.ts`, `FloatingComposer.tsx`, `ComposerBar.tsx`, `Composer.tsx`, `ComposerTools.tsx`, `AttachMenu.tsx`, `ScribeBar.tsx`, `rowButton.ts`, `src/ds/icons.tsx`, `src/ds/Timeline/Timeline.tsx`, `src/ui/ChatPaneFooter.tsx`; specs `Composer.mobile.spec.tsx`, `FloatingComposer.spec.tsx`, `ChatPane.floatingComposer.spec.tsx`; e2e `mobile-composer-states.e2e.ts`.

## D907. The AI actions of the message menu sit in one « AI » submenu (decided, 2026-12-09)

Clément, on the menu of a message (« … » or right click): the reader must
tell at a glance which actions go through an AI, and the menu must stay short.

- **Rule**: the menu has one item « AI » (fr « IA »), with the sparkle of the
  assistant, in a section of its own. It opens a submenu with the AI actions
  the room offers (« Translate with Scribe », the assistant: ask, e-mail,
  task, meeting), each with its own icon; the icons, the item's too, are in the
  primary blue of the theme. « Translate with Scribe » opens a second submenu
  with the eight languages; picking one runs it and closes the whole menu,
  arrow left and Escape go back one level. A room that offers none of them
  shows no « AI » item. A new AI action of the menu goes into this submenu.
  « Create a task » with the form of Tasks (D903) is no AI action: it stays
  in the menu; « Create a task with the assistant » goes into the submenu.
- **Not chosen**: a line titled « AI » over the actions (tried first in this
  PR: the menu stays long), a badge on each row (noisy at five rows), a tinted
  block (contrast in the dark theme), coloured labels (read as links).
- **How**: `submenu` on `MessageToolbarSubmenuRow`; `Submenu`
  (`src/ds/MessageToolbar/Submenu.tsx`) opens a nested `Submenu` for such a
  row, on hover (300 ms), press or arrow right, with the rules of `useSubmenu`.
- **Matrix spec** (D418): not concerned, nothing goes to Matrix.
- `src/ds/MessageToolbar/MessageToolbar.tsx`, `src/ds/MessageToolbar/Submenu.tsx`, `src/ui/MessageItem.tsx`.
## D908. « My notes (you) »: a room of the user alone, typed in its `m.room.create`, found again through the account data (asked by Clément, 2026-12-09)

Clément: a « My notes (you) » channel as in WhatsApp, through Matrix, the same on every device. ToM has no part in it: Matrix already syncs a room and the key backup its keys.

- **Room**: the user alone, encrypted, preset `private_chat`, `m.room.create` typed `app.twake.chat.notes` (`Room.isNotes`). Its `m.room.name` (« My notes » in the language of the user) and `m.room.avatar` (the user's picture) are set at creation, so that every client shows them; the user may rename it.
- **Found again**: the account data `app.twake.chat.notes_room` `{ room_id }`. Opening checks the room on the server, never in the sliding sync window it may be out of: its `m.room.create` must be of that type and the user's own `m.room.member` `join` (Synapse still answers the state to a user who left). Otherwise a new room is made and the account data points at it.
- **Entry points**: the first row of `/new`, « My notes (you) » with the user's avatar; the room shows at the top of the room list, after the assistant room.
- **One room only** (Clément, 2026-12-09): before creating, a joined notes room the client already holds is reused, the oldest first, and the account data points at it. Two devices opening it for the first time at the same moment still make two rooms: at the next open, the other notes rooms are left while empty (their loaded timeline goes back to their creation and holds no message), kept as soon as they hold a note; the first is pinned, a kept one stays in the list.
- **Matrix spec** (D418): no MSC defines such a room (searched 2026-12-09); custom names under `app.twake.*`.
- `src/adapters/matrix/notesRoom.ts`, `normalizeSlidingSyncRoom.ts`, `src/application/useCases/roomManagement.ts` (`openMyNotes`), `src/ui/CreatePage.tsx`, `RoomList.tsx`; specs beside them, `e2e/tests/notes-to-self.e2e.ts` (nightly).


## D909. Notifications are asked by a dialog on arrival, and a refusal gets the steps to undo it (asked by Clément, 2026-12-09; updates D71)

Clément: users of ng report no notifications. On ng, in 30 days, 6 of the 14
answers to the permission are « denied » (`notification_device_changed`): the
browser asked at the first click anywhere, with no word of why, and a site
can never ask again once refused. The browser does not filter the pushes of
two sites (each has its own subscription and pusher); with two browsers on a
Mac, the banner of the second replaces the first after about 1 s.

- **Arrival** (`NotificationPrompt`, beside `NotificationsWatcher`; never in
  Twake Space nor for a background account): with the permission `default`
  and the wish of the device on, a dialog says why and asks on the click of
  « Turn on »; « Later », Escape or the X hide it 7 days on this device
  (`twake-chat.notification-prompt-snoozed`). The first click no longer asks.
- **Refused**: the same dialog, whatever the wish saved, gives the steps of
  the browser (Chromium family, Firefox, Safari: `readBrowserKind`) and
  « Reload », which saves the wish on, then reloads. Settings › This device
  shows the same steps.
- **The device keeps the wish** (updates D71): a refusal no longer saves
  `browser: false`. Notifications show when the wish is on AND the browser
  allows them, so a browser unblocked later notifies at the next load.
- **Test**: with notifications on, Settings › This device has « Send a test
  notification », a notification like a message, and a line: nothing shows →
  allow the browser in the settings of the system, keep a window open, turn
  notifications on in one browser only.
- **Matrix spec** (D418): not concerned, nothing goes to Matrix.
- Analytics: `notification_device_changed` as before (its `browser` is now
  the wish); the other buttons through their test ids.
- **Risk**: a dialog on arrival can annoy; shown at most once a week, and
  never once the browser allows.
- `src/ui/NotificationPrompt.tsx`, `NotificationDeviceSection.tsx`,
  `useUnblockSteps.ts`, `useSyncWebPush.ts`, `src/domain/browserKind.ts`;
  specs beside them, `e2e/tests/notifications.e2e.ts` (nightly).


## D910. The room header floats over the conversation, and the pins sit in its line (decided in the feedback room, 2026-12-09; reverses the pinned banner « A3 » of 2026-11-28 in a room)

Clément proposed the header of WhatsApp (mockups:
https://claude.ai/artifact/CJ64M7rCV31KqPMa1EbZKG). In the feedback room,
Taisiya picked the pins in the header line, Swann agreed for laptops and
asked for the pin icon alone on a small screen, with no preview.

- **Header** (a room, outside Twake Space and outside its call): no band, no
  border; it floats over the conversation (`ds/FloatingTop`, measured by a
  `ResizeObserver`), the notice bar, the ongoing call, the problem and the
  search of the room with it. Its empty parts let the pointer through to the
  messages.
- **Fade** (Swann; removed by D913): the list is masked (`ds/Timeline/underHeader.ts`):
  transparent under the floating block, then 16 px of fade. A mask, not a
  colour, so it follows light, dark, a custom colour or a wallpaper, and a
  message never shows under the header content.
- **Actions** in one pill (`ds/PaneHeader/ActionPill`), in a call too.
- **Pins** (from `md` up): a pill in the header line, before the actions
  (`ds/PinnedPill`, `ui/PinnedChip`): pin icon, first line of the shown pin
  on one line with an ellipsis, « 1/5 » with several, the wheel browses
  them; a click opens the pane of them all. Below `md`: a pin button first
  in the actions pill, no preview. Hidden in the room's call, as the banner
  was. The title keeps priority: the pill shrinks first.
- **Unchanged**: the windows of threads keep their pinned banner; inside
  Twake Space the header floats as before (D135); during a call the header
  keeps its band (the stage is under it).
- **Not decided**: a « New » badge on a pin not seen yet; an A/B of banner
  against no banner.
- **Deviation**: the design principles put the pinned message under the
  notice bar; this moves it into the header line.
- **Matrix spec** (D418): not concerned, nothing goes to Matrix.
- **Risk**: the pins lose the second line of the banner; the pane keeps them
  all. Between 900 and 1199 px the floating info pane (D220) covers the end
  of the header, as it covered it before.
- `src/ui/ChatPane.tsx`, `ChatPaneTop.tsx`, `ChatPaneHeader.tsx`,
  `PinnedChip.tsx`, `shownPin.tsx`, `useFloatingHeader.ts`,
  `src/ds/FloatingTop/`, `PinnedPill/`, `PaneHeader/`, `Timeline/`; specs
  in `src/ui/ChatPane.floatingHeader.spec.tsx`,
  `e2e/tests/floating-room-header.e2e.ts` (nightly).

## D911. The typecheck runs on a GitHub runner (asked by Clément, 2026-12-09; updates D881)

- **Was**: `npm run typecheck` ran in `check`, on a `linagora` runner (2 GiB in all, heap capped at 1536 MB). On 2026-12-09 `tsc` ran out of heap there (it needs about 1.55 GB): no image, no deploy.
- **Now**: a job `typecheck` runs it on `ubuntu-latest` (16 GB, free for a public repository); the image waits for it too. Still nightly, by hand or for a tag, never on a pull request (D411).
- **Why not more heap**: no more memory on `linagora` (Romain, 2026-10-27), and a heap near 2 GiB gets the runner's process killed (exit 137).
- **Risk**: depends on GitHub-hosted runners, and on the repository staying public.
- **Matrix spec** (D418): not concerned, CI only.
- `.github/workflows/ci.yml`.

## D912. Initial JavaScript budget at 660 kB (decided by Clément, 2026-12-09; updates D644)

- **Was**: 650 kB gzip (D644), to go back to 640 once code left the first page.
- **Now**: 660 kB. On 2026-12-09 the first page weighed 654 kB after twenty PRs: #1560 (calendar meetings) added 4 kB, the others about 1 kB each. The calendar meeting code is loaded on use; the budget keeps room to deploy.
- **Risk**: a slower first open on a slow network; the budget still stops the next large addition.
- **Matrix spec** (D418): not concerned.
- `scripts/check-budgets.mjs`.

## D913. Under the floating room header the messages show, except behind its content (asked by Clément, 2026-12-09; updates D910)

Clément, on the dev app: the band under the header hid the messages across
the whole width, even right of the room name where nothing is drawn. The
mockup he showed has the messages beside the name and the pills.

- **No mask** on the list under the header (D910 « Fade » removed,
  `ds/Timeline/underHeader.ts` deleted). The first message still starts
  16 px under the floating block.
- **The title zone** (avatar, name, subtitle) is a pill, as wide as its
  content, with the look of the actions pill (`pillSurface` of
  `ds/PaneHeader/ActionPill`). Its hover is drawn over the paper, never in
  place of it.
- **The pills** (title, actions, pins) are opaque: the paper of the theme,
  no longer at 85 %.
- **The bars** under the header (notices, ongoing call, problem, search)
  sit on the opaque paper (`FloatingBars` of `ds/FloatingTop`), hidden when
  none shows.
- **Matrix spec** (D418): not concerned, nothing goes to Matrix.
- **Risk**: between the pills a message shows under the header and may meet
  them; the pills keep it readable, not the gap.
- `src/ds/Timeline/Timeline.tsx`, `src/ds/PaneHeader/`, `src/ds/PinnedPill/`,
  `src/ds/FloatingTop/FloatingTop.tsx`, `src/ui/ChatPaneTop.tsx`; specs in
  `src/ds/Timeline/Timeline.spec.tsx`, `src/ds/PaneHeader/PaneHeader.spec.tsx`,
  `src/ui/ChatPane.floatingHeader.spec.tsx`.

## D916. The floating room header blurs the whole line, progressively (asked by Clément, 2026-12-09; replaces D915)

Clément found the veil behind the name alone (D915) ugly and asked for the
full line again, most blurred at the top, sharp below, with no edge. One
blur layer faded by a mask (D914) shows the blurred and the sharp text at
once on the fade, which reads as a cut.

- **Progressive blur**: `floating-blur` of `ds/FloatingTop`, full width,
  32 px below the header: five stacked layers blurred 1, 2, 4, 8 and 16 px,
  each masked to an overlapping band (`linear-gradient(to top, …)`), the
  strongest at the top; a tint of the background fades to nothing.
- **Title** without pill, with a text shadow; **pills** in translucent
  glass (`glassSurface`); **bars** under the header opaque (D913).
- **Measure**: scrolling a room of the dev account, 120 fps with and
  without the layers.
- **Matrix spec** (D418): not concerned.
- **Risk**: five backdrop filters cost more on a weak GPU; a browser without
  `backdrop-filter` shows the tint alone.
- `src/ds/FloatingTop/FloatingTop.tsx`, `src/ds/PaneHeader/PaneHeader.tsx`;
  specs `src/ds/PaneHeader/PaneHeader.spec.tsx`,
  `src/ui/ChatPane.floatingHeader.spec.tsx`,
  `e2e/tests/floating-room-header.e2e.ts` (nightly).

## D917. Four more lint ratchets: module `let`, literal query key, `as never`, web storage (asked by Clément, 2026-12-10; extends D582, D445, D443, D447)

Issues #737, #739, #743. Same rule as D582: today's sites are frozen in `eslint-suppressions.json`, a count may only shrink (`scripts/check-suppressions.mjs`, `npx eslint . --prune-suppressions`). Production code only: specs and `src/test/` are out.

- **`ratchets/no-module-let`** (`src/`): a `let` at the top of a module, exported or not, is state shared by every test and every account. 54 sites frozen. The rule lives in `scripts/eslint-ratchets.js`, a small local plugin, because `no-restricted-syntax` is already in the baseline and a second selector would have grown its count.
- **`ratchets/no-as-never`** (`src/adapters/`, not the integration helpers): 11 sites frozen.
- **`no-restricted-globals`** on `localStorage` and `sessionStorage` (`src/`, but `src/adapters/browser/`, which owns web storage): 97 sites frozen, in `ui/`, `app/` and `adapters/livekit`, `adapters/analytics`.
- **`ratchets/no-literal-query-key`** (`src/ui/`, but `queries.ts`): no site frozen; the three that existed moved into `chatKeys` (`preCallDevices`, `mediaAttachmentStream`, `chatViewAll`), same arrays. `pre-call-devices` is listed `false` in `FOLLOWS_SYNC`, as before (it had no account at `[1]`, so no refresh took it).
- **Warnings of the SDK** (issue #738): `quietLogger.warn` also goes to the page, as the first text argument cut to 200 characters, with operation `warn`; Sentry keeps it as a breadcrumb, never an issue.
- **Matrix spec** (D418): not concerned. **Risk**: none at run time; a new `let`, `as never`, storage access or literal key fails the lint.

## D918. Meetings in Chat: share, associate, remind, join (asked by Clément, 2026-11-20)

Clément: « pas avoir besoin d'aller sur Calendar pour faire des trucs depuis Chat ». The plan is `docs/meetings-in-chat-plan.md`; each lot records its own Dnn when built.

- **Asked**: send an event of Twake Calendar into a room as a card; associate meetings, one-off or recurring, with a channel or a direct room from its info pane; at the time of a meeting, a banner in the room and a floating card over the whole app, and « Join » from Chat.
- **Decided by Clément**: the video is the Meet link of the event when it has one, else the call of the room; events already in Calendar and new ones; every member of the room sees the associations; only moderators associate; an association follows its event in Calendar (moved, cancelled); no reminder with the app closed in v1; we write the pull requests of Twake Calendar (intents) and tell its team.
- **Decided by Clément, 2026-11-25**: in an encrypted room the state points to an encrypted event that holds the meeting; in a public room the association is allowed and as public as any message, its Meet link included; both people of a direct room may associate; a moderator may « Share again » a meeting for members who cannot read an encrypted association.
- **Matrix spec (D418)**: MSC4496 and MSC4569 keep a calendar in Matrix and are not followed, as for D769; see the plan.

## D919. With avatars or names under the messages, no read ticks at all (asked by Clément, 2026-12-10; updates D470)

With the avatars style, an older own message kept its blue double tick while the avatars of the readers sat under a later one, some readers missing: two signals that disagreed. When « Read receipts under messages » is Avatars or Names, no own message or album shows a tick, sent or read; the readers under the messages say who read, as on Messenger. The clock of a message being sent stays. Ticks only (the default) keeps its ticks and colours. The ticks of the room list do not change.

- All on the left (reverses the rule of PR #1613, 2026-12-08): the tick of an own message stands right after its text, as the marks, no longer on a line under the message; it shared that line with the avatars, which no longer show beside a tick. A message with no text (an attachment alone) keeps its tick under the attachment. The seen avatars stay under the message.
- **Matrix spec** (D418): not concerned, the same `m.read` receipts. **Risk**: with avatars or names, a sent message nobody read shows no mark once its clock goes.

## D920. Fine notifications of a room (asked by Clément, 2026-12-10; updates D22, D770)

- « Advanced settings » adds the level, a mute duration (15 min to 24 h) and « Suppress @room ».
- `mute_until` in `app.twake.chat.room_notification_prefs`: an open client lifts it. Deviation (D418): push rules have no end; no client open, still muted.
- Suppress: override rule `app.twake.chat.suppress_room_mention.<roomId>` on `content.m\.mentions.room`, put `after` the user's rules.

## D921. A call starts with or without ringing (asked by Clément, 2026-12-10; updates D579)

- **Asked**: start a video call without stopping the other person in what they do: they join when they want.
- **Decided**: the dialog before a call offers « Start a call » (rings, as before) and « Without ringing ». Without ringing, the call sends the notification of MSC4075 with `notification_type: "notification"` instead of `"ring"`: no ringing dialog, no missed call. Joining an ongoing call and a voice room (D61) send none.
- The others get a push with the sound of a message, « <name> started a call », by two underride rules (`app.twake.chat.call_quiet`, and `call_quiet_legacy` for `m.call.notify` with `notify_type: "notify"`), and a call card in the conversation: « Join » while the call goes on, « Call ended » after. In a channel the thread root of the call (D105) stays its only card.
- A direct call whose starter sent no ring (another client) still rings, from 2 s after the other joined (`RING_FALLBACK_GRACE_MS`): the membership arrives before the notification, and would ring a call started without ringing.
- **Matrix spec (D418)**: MSC4075 as is; sent in the clear like the ring (D108), for the same reason.

## D922. A pull request plays the unit specs of the files it changes (asked by Clément, 2026-12-10; updates D412)

On 2026-12-10, `main` was red with 16 spec files: pull requests merged side by side left mocks, fakes and expectations behind the code (#1646, #1648, #1655, #1659, #1660, #1661). No run of a pull request played a spec (D412), so nothing failed before the merge, and the dev and ng deploys waited for a repair.

- **Now**: the `test` job of `ci.yml` also runs on a pull request, on its eight runners: `scripts/test-changed.sh` plays the specs that import, directly or not, a file of `src/` that differs from `main` (`jest --findRelatedTests`). A change to the test setup (jest config and setup files, `package.json`, the lockfile, `tsconfig`, `ci.yml`, the script) plays every spec. No changed source: no spec.
- **Checked**: the change of #1648 to `src/adapters/matrix/quietLogger.ts` selects `matrixWorkerStoreClosed.spec.ts`, the spec its stale mock broke.
- **Unchanged**: every spec on `main` every night, by hand and for a tag (D411); the typecheck, the build and the budgets stay off pull requests.
- **Risk**: two pull requests that are each green can still break `main` together when neither touches the files of the other's specs; the night still catches them. A pull request touching a central file plays most specs (242 for `quietLogger.ts`), as long as a nightly shard.
- **Matrix spec** (D418): not concerned, CI only.
- `scripts/test-changed.sh`, `.github/workflows/ci.yml`.

## D923. A link to a Twake Tasks task shows a live card under its message (asked by Clément, 2026-12-10)

- A message that links to `<TWAKE_TASKS_URL>/boards/<board>?task=<key>` shows, under it, a card with the title, the status (« Completed » when done), the assignees and the due date, read from Tasks by the reader with their Twake SSO token (`GET /api/boards/<board>/task?key=`, linagora/twake-tasks#1070). Three cards at most per message; only the exact origin of Tasks counts. A reader who cannot see the task, or any failure, gets no card, never a sign-in.
- Encrypted rooms too: the reader asks Tasks, the homeserver sees nothing. A task link is never sent to `/preview_url`.
- Read once per account, board and key (60 s), not on every sync. Without `TWAKE_TASKS_URL` or the Twake SSO, nothing changes.
- **Matrix spec** (D418): not concerned, the message stays an `m.text` with its link. **Risk**: Tasks must list the origin of Chat in `TASK_ALLOWED_ORIGINS`, else no card shows.

## D924. Twake Mail shares an e-mail in Chat by the intent SHARE (asked by Clément, 2026-12-10)

- « Discuss in Chat » of Twake Mail opens the cozy intent `SHARE` of `io.cozy.mails`, served by Chat at `/intents` (declared in its manifest). Its screen offers the direct chat with the sender (found by e-mail through ToM, when known) and the rooms of the user; the e-mail goes out as a quote (subject, sender, excerpt) with a link back to Mail, and the intent answers with the permalink of the message.
- `/intents` may be framed by Twake Mail and Twake Space alone (`docker/nginx/intents-headers.conf`), like `/embed/`; it signs in in a hidden frame, then a popup.
- **Matrix spec** (D418): not concerned, the message is an `m.text` with its `formatted_body`. **Risk**: the content of the e-mail excerpt reaches the room, in the clear where the room is.

## D925. A person in a meeting shows « In a meeting until 15:00 » (asked by Clément, 2026-12-10)

- The profile of a person and the header of a direct chat show « In a meeting until <end> » while Twake Calendar has the person busy now: the address of the person from ToM (the first one), their calendar user (`GET /api/users?email=`), then `POST /dav/calendars/freebusy` from now to now + 12 h, with the Twake SSO token of the reader. Read again every minute while shown.
- Only busy or free, never the title of a meeting: free/busy is what Calendar shows to anyone.
- Any failure, an unknown person or an answer of another shape shows nothing. Off without `TWAKE_CALENDAR_API_URL`, ToM or the Twake SSO.
- **Matrix spec** (D418): the presence and `status_msg` are untouched; the busy time is read beside them, never written to the homeserver. **Risk**: a time without a zone in the answer is read as UTC, to check against the Calendar of dev.

## D926. A call started in a room invites the account of the side service (asked by Clément, 2026-12-10)

- Whoever starts a call in a room (any room but a voice room, never an encrypted call) invites `app.twake.chat.side_service.user_id` of the well-known, when set, so that the side service can post the recording, the transcript and the summary of Meet in the thread of the call (linagora/twake-chat-side-service#24, linto-ai/meet#23). Never awaited: a refused invitation changes nothing for the call.
- The account is quiet, like the listener of the suggestions (D74): its invitation and its arrival are no lines of the conversation, and it never makes a room look like a direct chat.
- **Matrix spec** (D418): a plain `/invite`; the key lives under `app.twake.chat` of the well-known. **Risk**: the side service reads the room it joins; an encrypted call never invites it.

## D927. The phone composer: a 28 px pill, keyboard first, folded by the back key, the Scribe blue; the message of an open menu is tinted (asked by Clément and the designer, 2026-12-11; updates D906)

Feedback of the designer on D906: the two states did not flow into each other, and nothing said which message a long-press menu acted on.

- **Shape**: below 769 px, in the `new` layout, the field is rounded 28 px in both states (a pill when collapsed), the radius easing between them (150 ms). From 769 px up it keeps 14 px.
- **Collapsed**: « Message » is centred vertically; 12 px between « + » and it. « + » and the microphone keep the inset the expanded row gives them: they do not move on expand.
- **Keyboard first**: a tap on the field opens the keyboard, and the composer expands once the visual viewport shrinks (the keyboard is up), or after 350 ms without a visual viewport or a change (`useCollapsedOnPhone`).
- **Back key**: the Android back key hides the keyboard and leaves the focus: when the visual viewport grows back and nothing is in the composer, the field is blurred and the composer collapses. A tap outside folds it as before.
- **Scribe**: its icon is `primary.main` on a phone too, as on a computer (reverses the `text.primary` of D906 for the Scribe alone).
- **Open menu**: while the menu of a message is open (long press, right click, « … »), the message is tinted (`data-menu-open`, `text.primary` at 8 %).
- **Matrix spec** (D418): not concerned.
- `src/ds/Composer/useCollapsedOnPhone.ts`, `Composer.tsx`, `ScribeBar.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`, `src/ui/MessageItem.tsx`; specs `Composer.mobile.spec.tsx`, `MessageItem.menuHighlight.spec.tsx`.

## D929. The feedback button sits in the top bar instead of floating (asked by Clément, 2026-12-09; reverses D40 and D848 on the place of the button)

- **Why**: the draggable round button floated over the conversation and fought the composer and the « @ » and « ↓ » buttons (D848).
- **What**: it is an icon button of the top bar, before Help: `slots.right` of `TwakeBar` (`PlatformBar`) and the `feedback` prop of `ds/AppBar` (`LocalAppBar`). Only when the feedback service is enabled (`getFeedbackService`), never on an embed route. No drag, no stored place, no bottom offset (D848 no longer applies).
- **Dependency**: `FeedbackBarButton` of `@linagora/twake-feedback` 2.x, which no longer exports `FeedbackButton`.
- **Matrix spec** (D418): not concerned, display only.
- `src/ui/FeedbackButton.tsx`, `src/ui/AppFrame.tsx`, `src/ds/AppBar/AppBar.tsx`; specs beside them, `e2e/tests/feedback.e2e.ts` (nightly).

## D930. In « All on the left », the hover toolbar holds the right edge of the content column (asked by Clément, 2026-12-11)

- **Why**: the toolbar of a flat row (quick reactions, Reply, « … ») stood at the right edge of the whole row: on a wide screen, about 1000 px from a short message.
- **Options**: the right edge of the row (Slack, Element: stable, far), the right edge of the content column (stable, closer), right after the text (closest, but it moves from one message to the next). Clément chose the column.
- **What**: the toolbar slot is drawn inside the content column of `FlatRow` (at most `FLAT_CONTENT_MAX_PX`, 900 px), above its top right. The tint of the hover stays the whole width of the row. The bubbles do not change.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/MessageBubble/FlatRow.tsx`; `MessageBubble.flatLayout.spec.tsx`.
