# Archived decisions

Entries taken out of `DECISION.md` on 2026-12-03 (D891): a bug fix, a visual
detail or the behaviour of one feature, which the code and its tests already
say. Text and numbers are unchanged, oldest first; the code cites them by
number. Nothing is added here by a new change: a new entry goes to
`DECISION.md`, when it is a rule for later changes, or nowhere.

## D6. What is not designed yet is built, then adapted (decided, 2026-10-05)

No mockup is needed for what has no design yet (threads, E2EE screens, calls):
build it from the product rules, adapt it when the design arrives.

## D7. Entry point from Twake Space (proposed, 2026-10-05)

Twake Space opens the app as a cozy-stack intent handler (`twake-react-app`
section 9): an `/intents` route that receives the id of the space or room, ids
only, never URLs. A change of room while the iframe is open goes through
`postMessage` later.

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

## D12. What the production homeservers say (read 2026-10-05, public GET)

Read from `matrix.linagora.com` and `matrix.twake.app` (the two homeservers of
the `twake-on-matrix` config), no account involved.

- **D4 is confirmed.** Both offer `m.login.sso` with the identity provider
  `oidc-twake`, the id of the test stack, next to `m.login.token` and
  `m.login.password`. They advertise `m.authentication.issuer` but have no
  `auth_issuer` endpoint: it is a hint, not native OIDC, so the Matrix session
  keeps coming from the SSO of Synapse.
- **Sliding sync is there**: `org.matrix.simplified_msc3575` is true (Matrix
  1.11 to 1.12).
- **ToM**: `https://tom.linagora.com` and `https://tom.twake.app`, announced as
  `t.server` and as the identity server. `m.federated_identity_services` points
  to `fed.twake.app` (and a staging host for linagora).
- **Calls**: the well-known lists a LiveKit focus
  (`org.matrix.msc4143.rtc_foci`: `meet.linagora.com`, `meet.twake.app`), which
  settles the question left open in D4. `msc4143` itself is false in the
  unstable features: the focus comes from the well-known, not from the
  versions endpoint.
- **`app.twake.chat`** carries `enable_invitations`,
  `matrix_profile_updates_allowed` (false on both: the app must not offer to
  edit the profile) and `support_contact`.

`discoverTwakeServices` reads all of it and is tested against these two real
documents and against the test Synapse. The environment of the client
(`config.json`: name, links, switches) is `parseClientConfig`, tested with the
file of `twake-on-matrix`.

Still open: the ToM configuration of production (LDAP or not) for the test
stack. The public documents above do not say.

## D13. ToM runs in the test stack, shaped like production (decided, 2026-10-05)

The production homeservers (D12) and the `twake-on-matrix` code told enough to
reproduce a ToM server: the stack now has OpenLDAP (the user directory), the
TLS federation port that ToM requires, and ToM itself. The ToM calls are
written and tested against it. What it took, so that nobody rediscovers it:

- **ToM calls Synapse over TLS only.** It validates an OpenID token on
  `https://<server name>:8448/_matrix/federation/...` and a Matrix access token
  on `https://<matrix_server>/_matrix/client/r0/account/whoami`. So Synapse
  serves `client` and `federation` on a TLS listener (8448, self-signed
  certificate), and ToM runs in the network namespace of Synapse (so that the
  server name `localhost` is Synapse) with `NODE_TLS_REJECT_UNAUTHORIZED=0`.
- **Without LDAP, ToM runs a « fake user database »** and its directory
  endpoints hang or answer `Only LDAP userdb is supported`.
- **Invitations need `twake_chat.enable_invitations: true` and the `urls`
  section** (`signup`, `invitation_redirect`...): without them ToM answers 400
  then 500 (`Invalid URL`). `lookup/match` needs
  `features.user_directory.enabled`.
- **The bearer token is the Matrix access token**, as in twake-on-matrix; the
  identity token also works, the OpenID token does not.

What is written: `TomDirectory` (search contacts, read a person, invite by
e-mail or phone), tested on the real ToM, including the invitation e-mail
arriving in the mail catcher. `searchContacts` and `inviteContact` are
`null` in `ChatApp` when the homeserver announces no ToM, so a screen hides
them. The address book (`/_twake/addressbook`) and the identity lookup by hash
answer in this setup but are not used yet: the app does not offer them.

**Not done, on purpose: the recovery words** (`/_twake/recoveryWords`). D11
says why the recovery key must not go to ToM.

## D9, update: the OpenRouter key (2026-10-05)

The key lives in `e2e/.env` (`OPENROUTER_API_KEY`), untracked and readable by
its owner only, or in the environment (CI secret). Model:
`anthropic/claude-sonnet-5.5`.

## D15. No iframe: Twake Space links to Chat (decided, 2026-10-05)

Replaces the iframe of D1 and the `/intents` and `postMessage` of D7. Twake
Space sends the user to Twake Chat with a normal navigation to a URL that names
the room (`/rooms/:roomId`); Chat is a full page that signs the user in with
its own SSO redirect. The scope of the screen (D1) is otherwise unchanged. What
Twake Space needs from Chat (unread counts, threads of a channel) is to define
with its team: without a frame it cannot come from `postMessage`.

## D16. The Matrix session lives as long as the tab (decided, 2026-10-05; replaced by D72)

Deviates from `twake-react-app` section 8 (tokens in memory only) for the
Matrix access token, not for the SSO tokens. With the token in memory, every
reload signed in again through the SSO, and Synapse limits sign-ins per
account: a few reloads and `POST /login` answered 429, on the real
`matrix.linagora.com`. The Matrix session is kept in `sessionStorage`: it
survives a reload, dies with the tab, is checked with `whoami` before use, and
is removed at sign-out. A 429 at sign-in tells the user how long to wait.

### Found with message actions against the real Synapse (2026-10-05)

- matrix-js-sdk sends `m.reaction` in clear text in an encrypted room, as
  Element does: the server sees who reacted with which emoji, not to what
  text. Edits and replies are encrypted.
- A reaction taken back leaves its key in the aggregation of the SDK with no
  event: without a filter the screen showed « 🎉 0 ».
- A thread reply carries an `m.in_reply_to` to the previous reply, marked
  `is_falling_back`: it is not a quote.
- The demo data of the e2e tests is seeded once by `e2e/scripts/seed.mjs`; an
  integration spec that created rooms with the same names for `alice` made
  the e2e tests pick the wrong copy.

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

## D18. Client environment and profile (found, 2026-10-05)

- ToM exposes no `twake_chat` environment: the Flutter client reads
  `app.twake.chat` from the well-known of the homeserver (`common_settings`,
  `enable_invitations`), which `discoverTwakeServices` already does, and the
  rest from its own static `config.json`. Here that is `/.env.js`, written
  from the environment of the image. Nothing more to read from ToM.
- The profile panel (`ProfilePanel`, `?user=`, also « My profile » of the
  account menu) only shows a person: nothing edits the profile of the user
  yet, so `matrix_profile_updates_allowed` has nothing to hide; an edit of
  the profile must check it first.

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

## D20. Proving identity again goes through the SSO fallback page (decided, 2026-10-05)

When Synapse asks for user-interactive auth (signing out a device, replacing
the cross-signing keys), the app opens
`/_matrix/client/v3/auth/m.login.sso/fallback/web?session=…` in a popup and
waits for the `authDone` message the page posts to its opener (checked in the
templates of Synapse 1.162), then replays the request. A first upload of
cross-signing keys needs no proof (MSC3967) and never opens it. The popup
must come from a click: an automatic run would be blocked by the browser.

## D23. Colours that pass AA, darker than the brand (decided, 2026-10-05; reversed by D245, 2026-10-20)

axe, run at the end of every e2e test, measured the twake-mui palette below
the contrast RGAA 4.1 / WCAG 2.1 AA asks for text (4.5:1): the brand blue
`#0a84ff` (3.6:1 on white, and white on it), the secondary text (3.5:1), the
error red, the success green (2.2:1) and the warning orange. `src/app/theme.ts`
replaces them, for the light scheme, by darker shades of the same hues
(blue `#006bd8`, its dark `#0157ad` for text on light greys, secondary text
`#5d5e61`, red `#d32c3c`, green `#137336`, orange `#94501a`). Public-sector
customers need AA; the design system should take these values so that every
Twake app passes.

## D24. Analytics: asked once, started on a yes, a pseudonymous id (decided, 2026-10-05)

- The user is asked once per browser (a bar at the bottom), and can change
  their mind in the settings. Without `POSTHOG_KEY` and `POSTHOG_HOST` nothing
  is asked and nothing is sent.
- posthog-js is started at the first yes, not at load: started opted out, it
  still fetched its remote config and feature flags with an id of the browser
  (seen in the e2e test). Flags and surveys stay off.
- `identify` uses the SHA-256 of the Matrix id. It tells a user apart without
  naming them, but it is pseudonymous, not anonymous: whoever knows a login can
  compute it.
- `@linagora/twake-oidc` does not give the `sub`: the Matrix session comes
  from the SSO of Synapse (D4), and a second OIDC sign-in only for analytics
  would add a redirect. The adapter stays for the other Twake services that
  will need its token; nothing calls it today.
- posthog-js drops the events of headless browsers (its bot filter): the e2e
  test checks that nothing leaves before the yes and that posthog-js starts
  after it, not the events themselves.

## D26. Analytics go through ToM, which publishes them (decided by Clément, 2026-10-05; replaces the PostHog part of D24)

- Rule of twake-react-app §12 (linagora/twake-guidelines#63): no app talks to
  PostHog; the server publishes. For Chat the server is **ToM**: it is the
  Twake server Chat already calls with the identity of the user (Bearer =
  Matrix token, as the directory and the recovery vault), found by the
  well-known (`t.server`); the Flutter client has no PostHog at all.
- The app sends `POST {t.server}/_twake/v1/analytics/events` in batches
  (`docs/analytics.md`: format, catalogue, what ToM must do). `ANALYTICS_URL`
  in `/.env.js` overrides the base. Without ToM and without it, nothing is
  asked nor sent.
- **That endpoint does not exist in ToM yet**: the ToM team builds it from
  `docs/analytics.md`. Until then the requests fail and are dropped; the app
  works the same.
- The choice also covers the error reports of Sentry when it is configured
  (D40): the bar is shown for an endpoint or a DSN.
- No `identify()`: ToM derives a pseudonym of the user from the session. The
  SHA-256 id of D24 is gone, and so is posthog-js (ESLint bans it).
- The consent lives in the account data `app.twake.chat.analytics_consent`
  (`{ granted, at }`): it follows the user, and ToM reads it before publishing.
- Found on the way: the native `fetch`, called as a method of the adapter,
  threw « Illegal invocation » in a timer: nothing was ever sent, silently.
  A unit test now calls it as the browser does.

## D28. Verification by QR code: this device shows its code, or scans the other's (decided, 2026-10-06)

Element verifies a device with a QR code either way; so does Chat. When
both devices agreed on a verification and the other one can scan
(`m.qr_code.scan.v1`), this device shows its code (`generateQRCode()` of the
SDK, drawn as SVG by `qrcode-generator`, loaded when first needed); the
other device scans it, and the user confirms here that it shows a success
(`m.reciprocate.v1`). When this device has a camera, the user may scan the
code of the other device instead: the frames are read by `jsqr` (MIT, loaded
when first needed), which gives the bytes of the code as they are (a text
decoder, as `BarcodeDetector` offers, would mangle a binary code), and the
bytes go to `scanQRCode()` of the SDK; the other device confirms. The emojis
stay one click away at every step, and are started by the one who asked when
neither device can show a code.

- The code is always dark on white, whatever the theme: a scanner reads it.
- The camera stops as soon as a code is read, on cancel and on close;
  without a camera (or when it is refused) the dialog says so and keeps the
  code and the emojis.
- The e2e suite scans the browser's code with a bare SDK in a process of its
  own (`e2e/tests/alice-other-device.mjs`), and checks the « no camera »
  path: its headless browser renders no camera frame (2 × 2 px, whatever the
  stream), so frames → bytes is proven by the unit round trip of
  `readQrCode` and bytes → SDK by the integration spec.
- `qrcode-generator` (MIT, no dependency) rather than an encoder of our
  own: Reed-Solomon and masking are not a few lines, and a wrong module
  shows as an unscannable code that no unit test would catch.

## D31. What a row of the room list shows (decided, 2026-10-06)

As the Flutter Twake Chat draws it (completes D29):

- Under the name, the author of the last message in a room of several
  people (« You » for the user), then the message: two lines in a direct
  room, one under an author. Its time on the right of the name: the hour
  today, the day this week (« Mon »), a short date before.
- A message the device cannot read (yet) says « Encrypted message », never
  its body; a deleted one « Message deleted »; a file without caption its
  kind (« Image », « Video », « Audio », « File »).
- Under the time, the unread badge, else the ticks of a last message of the
  user: one once the server has it, two in blue once someone read it. The
  bubbles of the timeline use the same ticks (until now one tick meant
  read).
- A muted room (level `mentions` or `none`, D22) shows a crossed-out speaker
  beside its name, named by the level for screen readers.
- No pinned rooms: favourites (`m.tag`, section on top of the list) play
  that part.
- The last message never goes to the storage of the browser (D19): the
  cached list shows names only until the first sync.

## D32. The settings are a screen (decided, 2026-10-06)

As the Flutter Twake Chat (completes D29, where Settings opened a menu):

- « Settings » of the rail goes to `/settings`: the sections on the left
  (notifications, appearance, usage measurement, security, about) under the
  picture, the name and the Matrix id of the user; the one chosen in the
  main area, at `/settings/:section`. Sign out ends the list.
- A wide screen shows the first section until one is chosen; a phone shows
  the list first, then the section with a way back.
- The menu and its two dialogs (notifications, devices) are gone: their
  content is the sections `NotificationSettings` and `SecuritySettings`.

## D33. A reduced view of the room list (decided, 2026-10-06)

Asked by Clément, as the sidebar of Twake Space draws its conversations:

- « Compact », a switch of the Appearance section of the settings (D32),
  kept on the device (`src/ui/displayPreferences.ts`, no content).
- On: a row is one short line, a small avatar, the name and the unread
  count; neither the time nor the last message (D31). Off: D31.
- In both views, a room with something unread has its name in bold, a read
  one in plain weight.

## D35. Formatting in the composer, as in Slack (decided, 2026-10-06)

The composer has a formatting toolbar over the text, as Slack: bold,
italic, underline, struck | link, numbered and bulleted lists | quote, code,
code block, each with its shortcut (⌘ or Ctrl: B, I, U, ⇧X, ⇧U, ⇧7, ⇧8, ⇧9,
⇧C, ⌥⇧C) shown in its tooltip. The text stays plain Markdown under the field
(no rich editor; inline code shows as a chip, D332): a button writes the syntax around the selection and takes
it off on a second press; underline is `<u>…</u>`, the one tag the
Markdown of the app reads. The message is sent as `org.matrix.custom.html`
(`domain/markdown.ts`). A code block is shown as in Slack: a
bordered grey block in a monospace font that keeps every space and scrolls
sideways instead of wrapping. Each use sends `text_formatted`.
In the composer a code block is a card of its own, as in Slack (the code
block button, ⌘⌥⇧C, or « ``` » then Enter): a grey field in the font of
code; Backspace in an empty card or its × turns it back into text, Ctrl/⌘ +
Enter sends. The message underneath is still the same Markdown.

## D37. Sections of the room list that fold (decided, 2026-10-06)

Asked by Clément: Invitations, Spaces, Direct messages and Low priority
fold, as a space does (D34, 200 ms). Favourites and Channels do not.

- The title is the button (`aria-expanded`, a chevron at its end); the `h2`
  stays around it, so the list is still read by its headings.
- Kept on the device (`twake-chat.folded-sections`, fixed keys, never a
  translated title), apart from the folded spaces.
- A search opens every section; once it is cleared, they fold back.
- A folded section shows the unread count of its rooms, « @ » in red when
  someone named the user: the count per section users of Element ask for
  (`docs/research/critiques-element.md`).
  Folded invitations show their title only: the section is there only
  while an invitation waits.
- Each fold sends `room_section_folded`.

## D41. The settings of the Flutter client (decided, 2026-10-07)

Asked by Clément: the settings of Twake Chat Flutter
(`lib/pages/settings_dashboard`), what a browser can use. Completes D32.

- **Profile** heads the list: picture, name, Matrix id with a copy button.
  Chat never edits them (D18, confirmed): « Edit » and « Delete the
  account » open the page of the common settings (D38) when the well-known
  names one, as Flutter does; otherwise the section says the profile comes
  from the Twake account. Unlike Flutter, which ignores it, Chat still
  needs `enabled: true` in `common_settings` of the well-known (D38).
- **Security**: the recovery key ToM keeps (D14), masked as 32 dots,
  copied after the warning of Flutter; absent without ToM or without a
  key. Only whether there is one stays in memory: the key is fetched again
  for the copy. Then the public key of this device (groups of four), the
  ignored people with « Stop ignoring », the rename of a device, and « Sign
  out all other devices » (one re-authentication for all).
- **Appearance**: the language, kept on the device with the display
  choices; « As the browser » by default. It sets `<html lang>`.
- **About**: the help page, `support_url` of `config.json`.
- Left out: the « Chat » switches of Flutter (FluffyChat preferences with
  no equivalent here), data and storage and the app lock (mobile), the
  chat backup switch (the backup is set up at sign-in, so it would always
  be on), and the visibility of the contacts (ToM `/user_info`: nothing in
  Chat calls it yet; to add with that endpoint).

## D57. Inbox in the activity view (decided, 2026-10-07)

- **Inbox** (ORG-10): the first section of the activity view lists every room
  with something unread, from the room list already held: the room, its unread
  count and its last message. Nothing new is asked of the server.
- **Mark read per room**: a button on each row runs `markRoomAsRead` (main
  timeline and unread threads); the room leaves the inbox. Clicking the row
  opens the room. No « mark all read », no folding yet.
- Analytics: `inbox_room_opened`; the marking is `room_marked_read`.

## D58. Reactions in the activity view (decided, 2026-10-07)

- **Reactions** (NOT-02): after the mentions, the activity view lists the
  reactions of other people on the messages of the user: the emoji, who, an
  excerpt of the message, the room and the age of the reaction. A click opens
  the message (`?event=`). Same source as the mentions: the history the client
  holds (main timeline and threads), already decrypted. Nothing is asked of the
  server, so a reaction on a message out of the loaded history is not shown.
- Newest first, 50 at most. A reaction taken back is dropped.
- Analytics: `activity_reaction_opened`.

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

## D60. Follow and mute a thread (decided, 2026-10-07)

- **Follow** (THR-03): taking part in a thread (replying, or having started
  it) still follows it. The thread panel adds two buttons: « Follow the
  thread » / « Unfollow the thread », and, while following, « Mute the
  thread » / « Unmute the thread ». A followed thread counts in the unread of
  its room and is listed in the activity view, even when
  the user never wrote in it; an unfollowed one is in none of them, even when
  the user did write in it.
- **Storage**: the account data `app.twake.chat.thread_prefs`,
  `{ threads: [{ roomId, threadId, pref }] }`, `pref` being `follow`,
  `unfollow` or `mute`; 500 at most, the oldest dropped. A choice beats the
  implicit follow; without one, taking part decides. Ids only, no text.
- **Mute**: a muted thread is still followed but counts nothing (no unread,
  no mention) and, so that the server and the other devices stay silent too,
  `saveThreadPref` writes an override push rule `app.twake.chat.thread.<root
id>` with no action, matching the room and the thread relation of the root
  (`event_property_is` on `content.m\.relates_to.rel_type` and `.event_id`).
  Any other choice removes the rule. A mention in a muted thread is silenced
  too; mute the thread only when that is meant.
- Analytics: `thread_follow_changed` (with the choice), `thread_follow_failed`.

## D69. The theme of Twake Space, in its frame (decided, 2026-10-08; completes D68; withdrawn by D94)

In the frame of Twake Space (D39), Chat shows the theme of Space's page.

- Space sends it (`twake-space:theme` of `@linagora/twake-embed`, light or
  dark) with each greeting and whenever it changes: a theme changed in the
  common settings shows in Chat as soon as Space shows it, without waiting
  for ToM to be asked again.
- Chat keeps the last one from boot (`src/app/twakeSpace.ts`), from the
  parent only, and sets it (`src/ui/EmbedTheme.tsx`) only when it differs
  from the theme shown: a choice of the system stays one.
- The language has no such message: it still follows D68.

## D75. The info of a room takes the place of its conversation (decided by Clément, 2026-10-08; updates D34)

As the Flutter Twake Chat: a press on the header of a room (its avatar, its
name, its member count) opens its info in the detail pane, in place of the
conversation, with a way back; no « i » button (inside Twake Space, where
the header has no title, the button stays, and the info opens beside the
conversation: D103). The conversation stays mounted
under it (`ds/DetailPage` `KeptPane`): its call, scroll and draft wait for
the way back. A message opened from the info (a search result, a pinned
message, a date) closes it. The info reads, top down: header « Room info »
with back and a ⋮ menu (go to a date, invite the assistant), avatar, name,
member count, three tiles Message / Sound / Search, the description card,
then the tabs Members / Media / Links / Files, Members first. A profile
(`?user=`) stays in the side pane.

The pinned messages show under the header as the Flutter Twake Chat:
« Pinned message » and its text behind a blue bar, a press shows the next,
the list icon on the right shows them all. A new conversation is a page of
the detail pane, never a dialog: the pen of the room list opens a « New »
menu (direct message, group chat, feed, space, voice room), each entry
`/new/<kind>` (`?parent=` a space, `?name=` from Spotchat; `/embed/new/`
inside Twake Space). A feed is a broadcast room, a group chat a discussion.

> Since D680 level 100 reads « Admin » in Members and Profile, « Owner » only for an owner (`isOwner`).

## D76. An archive of the rooms the user left, in the account data (decided by Clément, 2026-10-08; completes D17 and D32)

Asked by Clément, for parity with the Flutter client (« Archive »): rejoin a
room one left, or forget it.

- Sliding sync does not list the left rooms (D17: they leave the room list),
  and the homeserver has no call for them. The app keeps the list itself:
  account data `app.twake.chat.archived_rooms`, `{ rooms: [{ roomId, name,
isDirect, leftAt }] }`, newest first, 200 at most. It follows the user to
  their other devices and clients, and holds no content of the rooms.
- A room is added when the user leaves through the app (`saveLeave`, so the
  bulk leave of the room list too) and when the sync reports the own
  membership going from `join` to `leave` or `ban` (kicked, banned). Joining
  a room again drops it from the list.
- The view is a section of the Settings (D32), « Archive ». Rejoin joins the
  room by its id; a refusal says a new invitation is needed. Forget calls
  `POST /rooms/{id}/forget` and drops the room from the list. The events
  are `room_joined` (Rejoin) and `room_forgotten`.

## D77. A moderator deletes the messages of others (decided by Clément, 2026-10-08; completes D59)

Asked by Clément, for parity with the Flutter client: Delete is offered on a
message of someone else when the power levels of the room allow `redact`
(`m.room.power_levels`, 50 unless the room says otherwise:
`RoomPermissions.canRedact`).

- The confirmation says it removes the message of someone else, for everyone,
  and takes an optional reason (the `reason` of the redaction).
- The Delete of the message multi-select includes them; one reason for all.
- `message_deleted` has `own`: false for these.

## D78. The user chooses who sees their e-mail and phone (decided by Clément, 2026-10-08; completes D41)

For parity with the Flutter client (`settings_contacts_visibility`). ToM has
the call (`GET`/`POST /_twake/v1/user_info/{id}/visibility`, `visibility` of
`private`, `contacts` or `public`, and `visible_fields`).

- The choice is in Settings › Profile, three radios: nobody, my contacts,
  everyone. Both fields (e-mail and phone) follow the one choice: the body
  sent has `visible_fields: ['email', 'phone']`.
- Offered only with ToM, and only once ToM answers the read: otherwise the
  radios are not shown (`ContactsVisibilityStore`, `TomContactsVisibility`).
- Events: `contacts_visibility_changed` (`visibility`) and
  `contacts_visibility_failed`.

## D79. The search of contacts leaves the assistants out (decided by Clément, 2026-10-08; completes D27; updated by D386, 2026-10-23)

> Since D386 the assistants come from twake-harness, not from ToM.

ToM's `/lookup/match` also answers the assistants it provisions
(`@bot_bob` for « bob »). The client drops every id that names a bot
(`@bot_`, `@hermes_`, `BOT_ID_PATTERN`) from the matches
(`parseContactMatches`): one invites a person, not their assistant, which
its owner reaches by « My assistant ». The address book is not filtered.

## D82. An empty broadcast channel invites its followers (decided by Clément, 2026-10-08)

Asked by Clément: under the mascot of a broadcast channel without any message
yet, the day it was made, `dd/mm/yy` (the `origin_server_ts` of its
`m.room.create`, `Room.createdAt`), then « Channel "name" is created », then
« Invite followers ».

- The button opens the dialog of Add members; it is shown only to who may
  invite. The other rooms keep their empty state.
- No new event: the invitation already has its own.

## D83. The conversation follows new messages only at its bottom (decided by Clément, 2026-10-08)

A reader at the bottom of a conversation (16 px) sees each new message,
received or sent, whole, without scrolling. A reader who scrolled up is
never brought back down by a message of someone else: a button at the
bottom right of the messages shows how many came below (a badge, « 1 »,
« 2 »…) and goes down to them. Sending a message goes down to it. The
window of a thread follows the same rule, without the button.

## D84. The « … » of a message stands at the foot of its bubble (decided by Clément, 2026-10-08)

The avatar and the « … » of a message line up with the bottom of its
bubble, never with its reactions under it. The « … » sits beside the
bubble, on the side of the middle of the pane, inside the grey highlight
of the message under the pointer; its place is kept while it is hidden, so
the bubble never moves when it comes. Its menu, and the emoji picker that
takes its place, open above it.

## D85. Switches for mentions, invitations, member events and notices (decided 2026-10-08; completes D22)

- Settings > Notifications shows the four switches of the Flutter client,
  each one writing the default push rules of its kind
  (`EVENT_RULES`, `roomFlags.ts`): mentions of my name or user name
  (`.m.rule.is_user_mention`, `.m.rule.contains_display_name`,
  `.m.rule.contains_user_name`), room invitations (`.m.rule.invite_for_me`),
  member events (`.m.rule.member_event`) and notices
  (`.m.rule.suppress_notices`). A switch is on when one of its rules notifies;
  a rule the server lacks is skipped, and without any the default of the
  spec applies (mentions and invitations on, member events and notices off).
- The rooms keep their level (D22): a room at « nothing » stays silent, as
  its override rule comes first.
- Analytics: `notification_settings_changed` carries the four switches.

## D86. The kind of a conversation shows on its avatar (decided by Clément, 2026-10-08; completes D61 and D75)

Initials avatars look alike, and the people icon on every channel made a
channel read as a group of people. The small round badge in the corner of the
avatar now tells the kind (`RoomRow` `kind`, `data-kind` on
`room-kind-badge`): a grid for a space, « # » for a channel, a megaphone for
a broadcast channel, one person for a direct message, a microphone for a
voice room. The assistant has none: its shimmering border already marks it.
The badge stays decorative (`aria-hidden`); the name and the list give the
rest.

## D87. A device of the user can be blocked from this browser, through a patch of matrix-js-sdk (decided by Clément, 2026-10-08)

Settings › Security and devices offers Block / Unblock on the other devices
of the user that have encryption keys, with a « Blocked » badge and a
confirmation. A blocked device gets no message keys from this browser; the
choice is local to it (nothing is sent, the other devices of the user keep
sharing keys). The Rust crypto does it (`LocalTrust.BlackListed`) but the
public `CryptoApi` of matrix-js-sdk 43 does not expose it. The change is
proposed upstream (matrix-org/matrix-js-sdk#5613: `setDeviceBlocked`,
`DeviceVerificationStatus.blocked`) and applied meanwhile by
`patches/matrix-js-sdk+43.0.0.patch` (`patch-package`, `postinstall`; the
Dockerfile installs with `--ignore-scripts` and runs `patch-package` itself).
Drop the patch once a release holds the PR. A device has one local trust
state: blocking replaces a local verification and `setDeviceVerified`
replaces a block.
Events: `device_block_changed`, `device_block_failed`.

## D88. An attachment sent during a reply answers the quoted message (decided by Clément, 2026-10-08)

Asked by Clément: with a message quoted in the composer, a photo or a file
went out alone and the quote was lost.

- The file sent while a reply is in progress carries the same relation as a
  text reply (`m.in_reply_to` in its content, `replyToId` of `saveAttachment`).
  The id is taken when the user confirms the file, and the reply ends then,
  as after a text.
- A quoted message still on its way has a local id: it waits for its server
  id (`sentEventId`), as the other relations do.
- In a thread nothing changes: replies there have no quote, the file goes
  into the thread.

## D92. A conversation is put in favourites from its header (decided by Clément, 2026-10-08)

Testers looked for the star in the conversation, not in the menu of the room
list.

- The header of a conversation has a star next to search and call: filled
  when the conversation is a favourite, outlined otherwise, `aria-pressed`
  reflecting it. It uses the same use case as the room list menu
  (`setRoomTag`, same analytics event).
- Inside Twake Space the header shows it too, as long as the room is in the
  list of the account.

## D93. The caption of an attachment can be edited (decided by Clément, 2026-10-08)

The user corrects the caption of their own image or file as they correct a
text: « … », Modifier, and the composer opens with the caption (empty if
there is none). Sending an `m.replace` whose `m.new_content` is the whole
content of the file with the new caption as body (Matrix 1.10: the name stays
in `filename`); with an empty caption the body is the name again and
`filename` goes. The file is not sent again, encrypted rooms keep their
`file`. Voice messages, polls and places stay as they are.

## D95. Transfer of ownership, only below room v12 (decided by Clément, 2026-10-08)

Flutter lets the owner of a room hand it to a member. Chat offers it in the
menu of a member (« Transfer ownership »), with a confirmation, and sends one
`m.room.power_levels` event that sets the member to 100 and the owner to 50:
a single state event, so the room never has two owners nor none. Only the sole
owner of a room whose `room_version` is below 12 sees it. From room v12
(MSC4289, the default of Synapse 1.162) the creators have unbounded power and
cannot be demoted, so there is nothing to transfer: the action is absent
there, not disabled. Rooms below v12 are those made by Flutter or by older
servers. Only the new owner can give ownership back.

> Since D680 the former owner is left at 80 (« Admin »), not 50.

## D97. The Link button asks for the text and the address (decided by Clément, 2026-10-08; issue #166)

Writing `[text](url)` by hand was too hard (Sentry feedback TWAKE-CHAT-9).
The Link button and its shortcut (⌘⇧U, Ctrl⇧U) open an « Add a link » dialog
with two fields, text and address, in place of writing `[selection](url)`.

- The text starts as the selection. When the caret or the selection is in a
  Markdown link `[t](u)` of the text, the dialog opens with its values and
  the link is replaced; else the link is written over the selection.
- The address must be a web one (http or https); `www.` gets `https://`.
  Anything else shows an error and keeps « Add » disabled. An empty text
  becomes the address.
- Confirming writes `[text](address)` and puts the caret after it; cancel or
  Escape puts the focus back in the composer.
- Pasting an address over a selection still makes a link at once (the
  `pasteLink` of the composer).
- No new event: the Link button still sends `text_formatted`
  (`format: link`), when the dialog opens.

## D99. No wallpaper of Twake Chat inside Twake Space (decided, 2026-10-08; completes D39)

Asked by the team: « remove background twake chat when in space. Cause we
are in space no twake chat ». Under `/embed/` the timeline and the composer
take the plain background of the theme, without the paper and drawings of
Twake Chat (`src/ds/wallpaper.ts`). The page marks its root
(`data-embedded`, `src/app/main.tsx`) once, as being framed is known when
the page loads. The standalone app keeps its wallpaper.

## D100. The empty broadcast channel says what it is for (decided, 2026-10-08)

Asked by Clément: the empty state of a broadcast channel explains, under its
name, that it shares news with its followers and that only the owner and
moderators post in it (`chat.broadcastExplainer`). The button that invites
followers stays its call to action, shown to whoever may invite.

## D101. The room list follows the last message, not the last event (decided by Clément, 2026-10-08)

Reported by Clément: rooms swapped places in a loop while nobody wrote. The
bridge of Twake Space (`@cs-bridge-bot`) rewrites the members and power
levels of the rooms of a space in bursts, and the list was ordered and
dated by the last event of the timeline, whatever its type. A room is now
ordered and dated by its last message, else by its creation
(`MatrixRoomListReader.fetchRoomList`): a state event never moves it.
When more than the 20 events of the sync hide the last message, it is asked
once to the server (`/messages` backwards, filtered on message types), as
the Flutter client does; the list refreshes when it comes. Not the
`bump_stamp` of MSC4186: a stream position, it cannot give the time shown.

## D103. Inside Twake Space, the info of a room opens beside its conversation (decided by Clément, 2026-10-08; updates D75)

Asked by Clément, after the mockup of the Chat tab of Twake Space: the
button at the top right of the frame (a side pane icon) opens the info of
the room in the side pane, the conversation stays beside it. A cross at
the top right closes it; no « Room info » title (read by screen readers
only) and no Message tile, the composer being already there. Below 769 px
the info shows alone, as a profile does. Chat on its own keeps D75: the
info in place of the conversation.

## D104. A pen in the info of a room changes its picture, name and description (decided by Clément, 2026-10-08; completes D75)

Who may change a room (the right to send `m.room.name`) finds a pen in the
header of its info, beside ⋮. It opens one dialog with the picture (shown as
soon as it is chosen), the name and the description, saved together by
« Save », or left by « Cancel ». The same for a room, a channel or a space.
The fields no longer sit under the tabs of the info, where no one found them;
« Leave » stays there. A space of Twake Space keeps the name Space gives it:
its bridge may write it again. Since D203 it also turns encryption on, and a
direct conversation in the clear gets a pen for that alone.

## D107. Message and room list menus (decided by Clément, 2026-10-08)

- « Invite my assistant » is not offered in an encrypted room: there the
  assistant reads one message on request only (D74).
- On hover, a blue assistant icon sits over the « … » of a message: « Ask my
  assistant » in one click. The menu keeps its entry.
- « Edit » and « Delete » of the message menu have an icon.
- The « New » menu of the room list no longer offers a voice room; the page
  `/new/voice` stays.
- The « … » of a row of the room list offers « Leave », after a confirmation.

## D109. No Broadcasts page: a filter of the room list; a direct message is never left (decided by Clément, 2026-10-08; updates D90 and D104)

Asked by Clément: the Broadcasts page of the rail said « You follow no
Broadcast yet » while he had broadcast channels. These channels were made
before D90 (posting needs moderator), not typed `app.twake.chat.page`, and
a room's type is fixed at its creation.

- **No Broadcasts page**: the entry of the rail and `/broadcasts` are gone.
  A Broadcast (`Room.isPage`) is listed with the discussions; the filters of
  the room list (All, Unread, Favourites, Direct) gain « Broadcasts »: the
  Broadcasts and the channels where only moderators post (`kind`
  `broadcast`). « New Broadcast » is in the « New » menu of the room list.
  « Discover » (the Broadcasts of the public directory) goes with the page:
  `app.pages.fetchPublicPages` and `followPage` stay, unused by the screens.
- **A direct message is never left**: no « Leave » in its info, and the
  « Leave » of the selected rooms is disabled while one of them is a
  direct message.
- **A direct message keeps its picture and name**: no pen (D104) in its
  info; it shows the other person.
- Analytics: `app_frame_used` loses the target `broadcasts`;
  `room_list_view_chosen` gains the view `broadcasts`.

## D112. The public link of a channel, served by ToM (decided by Clément, 2026-10-08; updates D90; updated by D388, 2026-10-23, and D398, 2026-10-26)

> Since D388 ToM no longer serves the pages, and since D398
> twake-chat-side-service does, under `PUBLIC_PAGES_URL`.

> Which rooms have a page is changed by D178 (opt-in per room).

Asked by Clément: « Copier le lien public » beside « Inviter des abonnés » in
the empty broadcast channel, and beside « Rechercher » in its info. The
public link is the web page of the room for people without a Twake Chat
account, and ToM serves it.

- **Only a room already public has one** (Clément's choice): its history is
  `world_readable`, it is not encrypted and not a space. The button never
  changes the room; a channel kept to its members shows none. No setting
  makes a channel `world_readable` yet.
- **ToM serves the pages**: the module `public-pages` of ToM-Server replaces
  the service `broadcast-pages/` of D90, which is gone with its container of
  the e2e stack (Clément's choice). ToM reads the room with the admin API of
  Synapse and checks the history itself: it is the only gate between a
  private room and the web.
- **The address**: `/b/<slug>` for a room with an address (`#slug`), else
  `/b/<room id>`, encoded. `PUBLIC_PAGES_URL` is now the public base of
  ToM.
- Every page of D90 keeps its behaviour, a broadcast channel too: escaped
  text, only the media the page shows, sitemap and robots.
- Analytics: `page_link_copied` counts the three buttons (empty channel,
  info, settings of a Broadcast).

## D117. The badge of a space counts its own timeline only (decided by Clément, 2026-10-08; updates D66; updated by D129)

The Chat tab of a space in Twake Space showed 5 while its conversation had
nothing new: the 5 were in « General », a room of the space, which the tab
does not show (it frames the timeline of the space alone, D39).

- The badge of a space is the unread count of its own timeline, as its row
  shows it (`computeRoomUnread`), threads included
  (`src/domain/spaceBadges.ts`).
- The rooms and sub-spaces under it no longer add to it: a sub-space has its
  own badge, a room none.

## D118. A reaction shows the faces of who gave it (asked by Clément, 2026-10-08)

As in Telegram, a reaction given by three people or fewer shows their
avatars after the emoji, in place of the count; beyond three, the count comes
back. The names stay in the tooltip and in the name of the chip
(`ds/ReactionChips`, `Reaction.senders`).

## D119. Inside Twake Space, the side pane button alone above the conversation (decided by Clément, 2026-10-08; updates D103)

Asked by Quentin with a mockup of the Chat tab of Twake Space: above the
conversation, only the small side pane button at the top right, which opens
the info of the room beside it (D103). No favourite and no call button in
the frame: Twake Space has its own call button, which opens the screen
before the call through `?call=start` (D91); a call already running still
shows its banner. Chat on its own keeps all its buttons.

## D120. The profile of a person: the icon of Twake Mail, no « Send a message » in a direct room (asked by Clément, 2026-10-08)

- « Send an e-mail » shows the icon of the Twake Mail app (`Mail` of
  twake-icons), as « Send a message » shows that of Twake Chat.
- In a direct room, the profile of the other person offers no « Send a
  message »: the user is already writing to them.

## D121. No « Message » tile in the info of a room (asked by Clément, 2026-10-08; updates D75)

Asked by Clément: the info of a room showed a « Message » tile beside
Notifications and Search. It only closed the info to reach the composer, which
the back arrow of the info already does. The tiles are now Notifications and
Search, in Chat as inside Twake Space (D103).

## D122. Visitors of a public page react and report without an account (asked by Clément, 2026-10-08; completes D112, D115; reversed by D388, 2026-10-23)

> Reversed by D388: visitors without an account neither react nor report;
> a page shows the Matrix reactions and opens the room in Chat, where posts
> are reported.

Asked by Clément: the visitors of a public page report a post and react with
emojis, without an account; the page shows the picture of the channel as Chat
does, and the reactions of the members too.

- **Reactions**: Matrix has no reaction without an account, and one account
  gives an emoji once: ToM counts the visitors (`public-pages`, ToM-Server
  #19: six emojis, one per post, emoji and browser, cookie `tom_visitor`,
  table `public_reactions`). The page shows members and visitors together.
  In Chat, a chip adds the visitors to its count (« 2 visiteurs » in its
  names), read from `GET /_twake/v1/public-pages/reactions` every 30 s
  (`TomVisitorReactions`, `app.pages.fetchVisitorReactions`); its faces show
  only when members alone gave it. A press still toggles the member's own.
- **Reports** go to the event reports of Synapse, as ToM's admin, with the
  reason of the visitor (Clément's choice), never their address. Limited
  by address: 30 reactions a minute, 5 reports in 10 minutes.
- **The page** shows the initials of a channel without a picture, as Chat,
  and speaks the language of `public_pages.lang`. It still runs no script:
  plain forms (`form-action 'self'`).

## D123. The tiles of a call wrap on several rows (asked by Clément, 2026-10-08)

Asked by Clément: the tiles of a call wrap on several rows and resize
themselves, rather than one row that scrolls sideways.

- **Filling** (a call beside the conversation, or alone): the grid tries every
  number of columns and keeps the one that gives the largest 16:9 tiles
  (`tileWidth` of `ds/CallStage`), measured with a `ResizeObserver`. Four
  people on a wide screen make two rows of two.
- **Above the conversation** (narrow screen): tiles of 160 to 480 px wrap,
  the grid never more than half the screen, and scrolls beyond.

## D124. A new build takes the keys store without asking (asked by Clément, 2026-10-08; updates D19)

Each deployment gives the shared worker a new URL (hashed file), so a tab
opened after it got a worker of its own, found the keys store held by the
worker of the tabs left open, and asked to « Use it here ». The tabs never
have to choose: the worker waits for the store as before (up to 5 s in
Twake Space), then takes it; the worker that loses it stops its client and
its tabs reload into the new build. « Use it here » stays only for a
browser without shared workers, where each tab runs its own client.

## D125. No star in the header of a conversation; an encrypted direct conversation says what the assistant may do there (asked by Clément, 2026-10-08; completes D74)

- The header of a conversation loses its star: a room goes to the
  favourites from the « … » of its row in the list, as before.
- In an encrypted direct conversation, with assistants on the deployment
  (activated or not), the header shows « Invite the assistant » (icon and
  text). It invites no one: it opens a dialog that says the conversation is
  encrypted end to end, that the assistant is never added to it nor reads
  it on its own, and that « Ask my assistant », in the menu of a message,
  sends that message alone to the conversation with the assistant, quoted
  with its author (D74). The other end of the conversation never sees the
  assistant.
- Analytics: `assistant_privacy_opened`.

## D127. An answered or declined call goes quiet in every page at once (asked by Clément, 2026-10-08; completes D108)

Clément saw a call ring on after it was answered or declined, in Twake
Space and in Chat: one page rings at a time (D108), and when it stopped,
another tab or frame of Space took the ring over. Now:

- **Answered or declined anywhere**: the refusal is kept in `localStorage`,
  shared by the tabs and the frames of Space (a `storage` event), no longer
  in the storage of one tab, and forgotten once the call ends (not once it
  stops ringing: left while others stay, it would ring in the other pages).
  Answering writes it too, before the call connects, so no other page takes
  the ring over meanwhile; a failed answer takes it back.
- **In the call from any tab, frame or device**: a call where the user is a
  member rings no more (`isRinging`).
- **Answer at once**: the ring stops on the click and the dialog says
  « Connecting… » with its answer button disabled, while the media connects
  (seconds); a failure is said in its place.

## D128. The owner of an encrypted direct conversation invites their assistant into it, warned first (decided by Clément, 2026-10-08; updates D74 and D125)

« Invite the assistant » in the header of an encrypted direct conversation
(D125) now invites, for real, the assistant of the user who clicks it: in
an encrypted room, the assistant reads on its own only by the choice of a
member, visible to both, and either can take it back.

- The button shows when the user has an assistant, may invite (owner of
  the room, as both are in a direct conversation of Chat) and the assistant
  is not a member yet. It opens a warning: the assistant would read the
  messages sent from now on (Chat shares no key of the history), to propose
  actions to its owner alone, such as a meeting; it never writes there; the
  other person sees it among the members and either can remove it;
  « Ask my assistant » remains the way without it. « Invite » sends the
  invitation (`inviteMyAssistant`, `assistant_invited`).
- The client of the other person shares its keys with the device of the
  assistant as with any member: it reads both sides. The DPIA asks the DPO
  whether that person must agree first.
- Channels keep D74: no invitation of the assistant into an encrypted
  channel; the listener of D113 never enters an encrypted room.
- **Harness first**: the harness of today joins, sees a third member, and
  leaves with its notice « direct rooms only », which the other person reads.
  The listening mode of the assistant (join an encrypted room with others
  on its owner's invitation, never answer in it, propose to its owner alone)
  is twake-harness work; this Chat is not deployed on an organisation whose
  harness still declines.

## D130. « Copy message » in the menu of a message (asked by Clément, 2026-10-08)

The menu of a message offers « Copy message », with the copy icon, before
« Copy link »: it puts the text of the message in the clipboard and says so
(`message_copied`), or says the browser refused. A message without text (a
file alone, an undecryptable one) has no such entry. Several messages at
once are still copied from the selection mode, with author and time.

## D133. A shared screen takes the stage of the call, the people a row under it (asked by Clément, 2026-10-09; completes D30)

When someone shares a screen, the call shows it as large as the room above
a row of the other tiles (200 px wide at most, narrower when many), as Meet
and Zoom do. A shared screen is shown whole (`object-fit: contain`), never
cropped, in the grid too. A second screen waits in the row. Above the
conversation (a phone, the call not filling), the screen stays one tile of
the list. Not the full screen of the browser: the call already takes its
frame; a button for it is for later.

The tiles of a filling call (« as large as they fit », 2026-10-08)
were never sized by the measure: the sx of MUI writes the nested rule
`& > li` of the base after its media queries, so the 160 to 480 px rule of a
call above the conversation won, four tiles on one line (seen on the dev
cluster, 2026-10-09). That rule now applies only where the call does not
fill; the e2e checks the tiles take the measured size.

## D134. A group call rings with who calls and where: « Clément is calling you in General » (asked by Clément, 2026-10-09; completes D106)

The ring of a group call named only the room: « General is calling you ».
It now names the first other person in the call, then the room, in the
dialog, the banner during another call and the notification of the system
(title: the caller; body: « is calling you in General »). A direct call
keeps « Pierre is calling you ». The ring waits for the members of the call
not to ring twice; without a known caller it says the room as before. The
closed-tab push already names the sender in the room (D22).

## D135. Inside Twake Space, no band above the conversation (asked by Clément, 2026-10-09; updates D119)

The side pane button of D119 still sat in a band of its own above the
conversation. The band goes: the button floats at the top right of the
conversation, under the pinned message and call bars
(`PaneHeader isFloating`). The heading stays, for screen readers only.

## D136. The caption of an attachment grows with its text (asked by Quentin, 2026-10-08)

The caption field of the attachment dialog is a text area that grows up to
eight lines, so the whole caption shows while it is written. Enter sends, as
in the composer; Shift+Enter goes to a new line.

## D138. A click on the quote of a reply goes to the message answered (asked by Clément, 2026-10-09)

« Quand on clique sur une réponse à un message ça devrait nous emmener sur le message auquel le user a répondu. »

The quote above a reply is a button: it opens the room on that message
(`?event=`), as a link or a pinned message does, loading older history when
needed, and highlights it. Analytics: `quoted_message_opened`.

## D139. Each user turns the suggestions of the assistant off in the Settings (asked by Clément, 2026-10-09; completes D74; updated by D386, 2026-10-23)

> Since D386 the switch goes to twake-harness, through
> twake-chat-side-service (`/assistants/me/suggestions`), not through ToM.

D74 promised that the user can turn the analysis off for their messages;
only the harness offered it (`/v1/suggestions/settings`), with a token Chat
does not hold. The Settings now have an « Assistant » section with one
switch, « Suggestions of the assistant », on by default. Off, the harness
reads none of the user's messages in channels and offers them nothing; the
rooms they muted stay muted. The way goes through ToM, as for « My
assistant » (D98): `GET` / `PUT /_twake/v1/bots/me/suggestions` with the
Matrix token, and ToM, the provisioner of the harness, calls
`/v1/provisioning/assistants/{owner}/suggestions` (linagora/ToM-Server#22,
linagora/twake-harness#126). The section is absent where ToM does not answer
(no ToM, assistants off, Hermes). The channel switch of the room info (D74)
stays: it turns the listener off for every member.

## D140. A direct conversation is always encrypted; the assistant reads a room in the clear on its own, an encrypted one on request only (decided by Clément, 2026-10-09; completes D113, D132)

Its first point is reversed by D203: a direct conversation is in the clear
unless asked.

- **Direct conversations are encrypted, whatever the client.** The Synapse
  module adds `m.room.encryption` to the creation of every direct
  conversation (`is_direct`, or the preset `trusted_private_chat`) that lacks
  it; Twake Chat already opened them encrypted.
- **The ones created in the clear before** are encrypted by
  `synapse-module/encrypt-directs.mjs` (dry run unless `--apply`), in the
  name of a local member who may, as the migration of D113 invites. A room
  counts only when it is in the `m.direct` of one of its local members:
  turning encryption on cannot be undone, and both members see it in their
  conversation. Done on the dev cluster on 2026-10-09 (4 conversations);
  production waits for the DPO, as D113.
- **The rule of the assistant**: a room in the clear (a channel) is read by
  the listener on its own (D113); an encrypted room, direct or channel, only
  once someone asks and every other member accepts (D132). The encrypted
  channels follow in the harness and in Chat.

## D141. A conversation joined from an invitation to a direct one is direct (asked by Clément, 2026-10-09)

A direct conversation accepted by another client, or before Chat wrote
`m.direct` on accepting, could miss from the `m.direct` of the invitee: Chat
read it as a group of two, without « Invite my assistant » (D132), seen
with four conversations of Clément on the dev cluster. A joined room whose
own membership replaced an invitation with `is_direct` now reads as
direct, and Chat writes it to `m.direct` under the inviter, once a session.

## D143. The request of an assistant shows in the conversation, with « Yes » / « No » (asked by Clément, 2026-10-09; changes D132)

- The request is a card below the messages of the encrypted conversation
  (`AssistantRequestCard`, `ds/RequestCard`), no longer a band above them.
- A member whose answer it waits for reads « Clément asks to bring their
  assistant into this conversation. Do you agree? », what the assistant
  would do, and answers « Yes » / « No » there.
- Its owner reads « You asked to bring your assistant into this
  conversation », whose agreement it waits for, and what happens next.
- The refusal and the assistant at work stay bands above the conversation.

## D145. The ring dialog stays small in a narrow window (asked by Clément, 2026-10-09; completes D134)

- In a split screen, the dialog of an incoming call took the whole width:
  the theme of twake-mui gives every dialog `width: 100%`.
- `CallInvite` is sized to its content (at least 320 px, or the window less
  its margins), at any width.

## D146. The owner of a channel turns its GIFs off (asked by Clément, 2026-10-09; completes D63)

- A switch « GIFs » in the info of a channel, beside the suggestions of the
  assistant: every member reads whether GIFs show, only its owner
  (`isRoomOwner`) turns them off or back on. Never for a direct conversation.
- The state event `app.twake.chat.gifs` (`{ "enabled": false }`, state key
  `""`) holds it, read with the room list (`REQUIRED_STATE`, `Room.gifsOff`).
- Off: no GIF button in the composer, of the room or its threads; a GIF file
  (`image/gif`) attached, dropped or pasted is refused; every GIF of the
  room, from the picker or sent as a file by any client, shows as « GIF
  hidden », never downloaded, out of the albums, the Media tab and the
  viewer; the GIF picker asks the proxy nothing; a GIF is never forwarded
  to such a room. A direct conversation ignores the state (it has no
  switch).
- Clément chose all GIFs, not only those of the picker: a GIF sent as an
  `m.image` carries no mark of the picker.
- Twake Chat only: Synapse refuses nothing, and another client still sends
  and shows GIFs. The server cannot see the type of a file in an encrypted
  room anyway. The public web page of the room (D112, ToM) still shows
  them. The texts of the switch say so (« Twake Chat neither sends nor
  shows them ») and never promise who may post: a follower of a broadcast
  reads them too.
- Analytics: `channel_gifs_enabled`, `channel_gifs_disabled`,
  `channel_gifs_toggle_failed`.

## D147. The search of the room list finds contacts too (asked by Clément, 2026-10-09; completes D11)

- Two letters typed in the search of the room list also ask ToM for the
  people who match (`searchContacts`, as the people picker does). They show
  in a section « Contacts » under the rooms, the letters typed in bold, the
  Matrix id under the name.
- A contact opens the direct conversation with them, the one that exists or
  a new one (`startDirectChat`), and the search empties.
- A contact with a direct conversation shows twice, as the conversation and
  as the contact: both open the same room.
- Without ToM nothing changes; with it the field reads « Search a
  conversation or a contact ».
- Analytics: the existing `contacts_searched` and `direct_room_created`.

## D148. An assistant brought into a conversation keeps its name and shows as a mark (asked by Clément, 2026-10-09; completes D132)

Once the assistant of a member came into a conversation without a name,
Chat named it « Michel and bot_clement » in the header, « Michel,
bot_clement » in the list, with the initials of both.

- A room without a name is named after its people only: no bot
  (`BOT_ID_PATTERN` or announced commands) in the name nor in the picture
  (`peopleRoomName`, the `roomNameGenerator` of the SDK, named again once
  the SDK stores the room; the `heroes` of sliding sync for the list). The
  name reads as the SDK's (« Anna and Zoe », « Anna and 3 others »), the
  members not loaded yet counted; the picture is the one person's only
  once every member is loaded.
- The assistant shows as its mark (`ds/AssistantMark`) right of the name,
  in the list (`Room.hasAssistant`, an `@bot_` among the joined `heroes`,
  beside a person: never in the conversation with one's own assistant, nor
  while it is only invited) and in the header of the open conversation (the
  list's mark, or a member some request brought in). The list marks a room
  without a name only: Synapse sends the heroes of a named one on a change
  of members, never when it first sends it, so its mark would come and go.

## D149. In Twake Space, an empty conversation is drawn as the empty states of Space (made by Théo, 2026-10-09; PR 305; updates D82 and D100)

Inside Twake Space (`/embed/`), an empty conversation no longer shows the
mascot card: it shows the empty state of the Figma of Twake Space
(`ds/EmptyState`): the chat illustration (`/images/empty-chat.svg`) and
« There are no messages in this chat yet » (`chat.emptyEmbed`), centred
over the conversation. It has no hint and is no button there: a press no
longer puts the caret in the composer, just below. An empty broadcast
channel shows its title « Channel "…" is created » and its buttons (invite
followers, copy the public link, D112) in the same layout, without the date
of D82 nor the explainer of D100. The standalone app keeps its mascot card
(D82 and D100 for a broadcast channel). This settles the question of the
mascot of the empty embed asked to the designers.

## D150. The menu of a room row has the look of the menu of a message (asked by Clément, 2026-10-09)

The « … » of a row of the room list opens the menu of the « … » of a
message (`ds/MessageToolbar` `MessageToolbarMenu`), below the button: same
dense items, rounded rows, icon column kept for every label (only « Leave »
has one). Without the toolbar of the quick actions, the keyboard starts on
its first item.

## D151. The commands of the creator of the platform are offered to everyone (asked in cozy-apps #287, 2026-10-09; completes D27 and D96)

- The creator of the platform (`ASSISTANT_CREATOR_USER_ID`, D96) is the bot
  every user talks to about their assistant: `/newbot`, `/mybot`, `/rename`,
  `/delete`, `/recover`, `/help`. The harness announces these commands in
  its rooms (MSC4332), as the creator, with the words of its help.
- The composer offers them after « / » to every user, as it offers those of
  the user's own bot (`offersCommandsOf`), and sends one as `!delete` with
  the MSC4332 content, which the creator reads. Before, Chat refused
  `/delete` as a command nobody knows, and only `//delete` reached it.
- The commands of any other bot stay offered to its owner only (D27).
- Once it announces commands, the creator is a bot for Chat: its messages
  and its profile get the « Bot » badge.

## D152. Chat reads the assistant again once it leaves its room (asked by the user, cozy-apps #288, 2026-10-09; completes D98)

After /delete, « My assistant » stayed until the next load, and a click on
it opened an empty room with the deleted bot: Chat kept the bot ToM gave
for the page (D98), and the room the bot left no longer counted as its
room. The harness has the assistant leave every room before it erases it,
so ToM may still give it for a moment after the leave.

- When the bot leaves its room, Chat reads it again (`fetchMyBotAgain`): at
  once, then after 1, 2, 4 and 8 s while ToM still gives a bot or fails. A
  404 `M_BOT_NOT_FOUND` puts « Activate my assistant » in place of « My
  assistant », with no reload. A bot still there after 15 s stays: the user
  left the room, and the assistant is still theirs.
- « My assistant » reads the bot again before it makes a new room, and makes
  none once ToM no longer has it: the room list offers the activation then.
  A room it has with the bot opens without a read.
- The activation opens the room of the bot its `POST` gave, without another
  read (D98): a new room, the bot having left the former one.
- A click in the moment between the leave and the erase may still meet the
  former bot, which ToM gives until then.

The e2e tests of `e2e/tests/assistant.e2e.ts` answer for ToM: the bot
leaves its room, and the room list offers the activation with no reload;
« My assistant » with a bot ToM no longer has makes no room.

## D153. The first opening of the assistant shows what it does (asked by Clément, 2026-10-09; completes D96 and D98)

Asked by Clément: the empty conversation with the assistant said « No
message yet », nothing of what it does or of what it will ask. It now
reads « Your assistant is ready »: it acts in the Twake apps (Calendar,
Mail, Drive, Tasks) with the rights of the user, and the first time it
opens an app it asks their agreement, « Yes » / « No » (D96). Five first
requests sit under it (`AssistantOnboarding`): the agenda of the day, the
unread mails, a file in Drive, the open tasks, and « What can you
access? ». A press sends the request as the user would type it
(`sendMessage`, as the answers of D96): no event of its own.

- The permissions stay those of the harness: its first access to an app
  asks in the conversation, and the user takes an access back by asking
  it. Chat holds no token of the harness to show or change them (D139).
- The card goes with the first message, as the empty state did.
- Only in the room of the assistant of the user, standalone: the frame of
  Twake Space shows a space, never that room.

Proven on the test stack (2026-10-09, `e2e/tests/assistant-onboarding.e2e.ts`):
a new user plays the assistant, its empty room shows the card, and a press
sends « What can you access? ».

## D154. Every item of a menu has an icon (asked by Clément, 2026-10-09; replaces the icons of the main actions only of D150)

« I want to see icons for all menu items »: every context menu shows an
icon before each label, not only its main actions as in the menus of macOS.
`MessageToolbarMenuItem.icon` is required: the menus of a message, a thread
and a room row; and the menus of MUI: the account, the notifications of a
room, a member, the pinned messages, a phone number and the options of the
Scribe (`iconFor`, beside `labelFor`). The lists of a select field (role,
language, parent space) stay without icons: they are fields, not menus.

Proven on the test stack (2026-10-09, `e2e/tests/menu-icons.e2e.ts`): no
item of the account menu nor of the room row menu is without an icon.

## D155. Every option of a select field has an icon (asked by Clément, 2026-10-09; completes D154)

The select fields follow the menus of D154: the access of a Broadcast, the
parent space of a new room, the author of a search, the language and the
role of a member show an icon before each option. The field shows the
icon of its choice beside the label, one line high (`MuiOutlinedInput`
of `src/app/theme.ts`).

Proven on the test stack (2026-10-09, `e2e/tests/menu-icons.e2e.ts`): every
option of the language field has an icon, and the field stays one line high.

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

## D159. The README shows the architecture as an animation, above its diagram (asked by Clément, 2026-10-11; updated by D386, 2026-10-23, and D550, 2026-11-02)

> Since D386 the agent the animation shows is gone: the assistants run on
> twake-harness. Since D550 the animation is gone too: the diagram stays.

« How it works » of the README opens with `docs/architecture.gif`: a bench
where each service is a machine with its name (the browser and its four
layers, Synapse, ToM, LiveKit, Meet, the Twake identity provider, the Hermes
agent, the LLM) and each link of the diagram a cable that lights up in turn;
a message goes to the assistant and back under a locked lid, the end-to-end
encryption. The PlantUML diagram stays under it, and stays the reference.

- The animation is drawn with the anatomy skill
  (github.com/wheresryan22/anatomy) and captured frame by frame; its build
  script is not in the repository, as it needs the kit of the skill.
- The captions of its steps are in French.

## D161. No members tab in the info of a direct message (asked by Quentin, issue #315, 2026-10-13; updates D75)

« In a one on one chat, there's no need to display the user's tab at all »:
the info of a direct message listed its two members under « Add members ».
Its tabs are now Media, Links and Files, Media first. The profile of the
other person stays a press on their name away.

## D162. Info of a room: « Mute » and « Search » share the row, no alias of the bridge (feedback TWAKE-SPACE-N, issue #247, 2026-10-13; updates D75 and D121)

- The tiles share the row by their count (two, or three with the public
  link of D112): no empty third column.
- The notification tile says what a press does, as the mockup: « Mute »,
  or « Unmute » once the room is on mentions only or silent. The level
  itself is in its menu and on the icon.
- The alias the bridge of Twake Space gives (`#twake-space-<id>[-general]`,
  `isSpaceManaged`) is no « Share link »: it means nothing to a user.

## D163. The menu of a message has three sections, « Delete » in red (feedback TWAKE-SPACE-G, issue #246, 2026-10-13; completes D154)

The « … » of a message listed its actions flat. They are now three
sections with a line between them (`MessageToolbarMenuItem.startsSection`):

1. what changes the message: Edit, Forward;
2. what reads or keeps it: Select, Copy, Copy link, Save, Pin, Versions,
   Seen by, Ask my assistant;
3. what takes it away: Report, Delete.

An empty section draws no line. « Delete », and « Leave » in the menu of a
room row (D150), are in the colour of an error (`isDestructive`), as the
menu of Twake Drive. The quick actions (reactions, reply, thread) stay at
the head of the menu: on hover of the message they wait for the mockup.

## D165. A file of the info of a room is saved by a press, with its sender and its date (asked by Quentin, issue #314, 2026-10-13; completes D75)

« I can't view or download the files and there's no timestamp either »:
the Files tab listed names only. A row is now a button that saves the
file as its chip in the conversation does (`downloadAttachment`,
decrypted if need be), and says who sent it and the day, « alice ·
13/10/26 ».

The scroller of a detail page (`ds/DetailPage`) is `position: relative`:
the texts hidden for screen readers only are absolute and, placed against
the page, let it scroll under the app bar when the keyboard reached the
foot of the info.

## D166. A room the user is no longer in leaves the screen (feedback TWAKE-CHAT-J, issue #309, 2026-10-13)

Removed, banned, or gone from another device while reading a room, the
user kept its messages and its composer: the SDK keeps the room, with a
membership `leave` or `ban`, and only the room list looked at it.
`fetchRoomInfo` now answers no room for these two, so the conversation
gives way to « This conversation does not exist, or you are not in it »
and its « Try to join » (`RoomUnavailable`), in Chat as inside Twake Space.

The page does not go home by itself, as the feedback asked: the notice
would go with it, a removed member of an open channel may come back in one
press, and under `/embed/` there is nowhere to go (D144). An invitation
keeps its room. The info of such a room, when it is open, says the
same.

## D167. The message field has the shape of the typing bar of the Feed (feedback TWAKE-SPACE-1Q, issue #320, 2026-10-13)

From the mockup of Twake Space (Figma TwakeSpace, « Typing Bar web »): 16 px
around the bar, 8 px between the field and the send button, the field
rounded as a pill (24 px, half its height of one line). The tab of the
formats starts past the round corner. The edge of the field keeps its own
colour, darker than the mockup: 3:1 against the page (WCAG 1.4.11, D23;
since D245, the edge of twake-mui).
The field stays 48 px high, with buttons of 40 px, where the mockup has
44 and 36.

## D168. Reactions are the chips of the Feed (feedback TWAKE-SPACE-1Y, issue #321, 2026-10-13)

From the mockup of the Feed of Twake Space (Figma TwakeSpace, « React »):
a chip 28 px high with round ends, the count in 14 px medium. One person
gave the emoji: their face beside it; several: the count (it was the faces
up to three). With several emojis under a message, a « … » chip opens who
gave what, each emoji with the names. The user's own stay highlighted.
The « + » chip of the Feed is not taken: reacting stays in the menu of the
message, and on its hover (issue #246).

## D169. Reply and react on the hover of a message (feedback TWAKE-SPACE-G, issue #246, 2026-10-13; completes D163)

From the mockup (Figma Twake Matrix, page Space, « Contact info » frame):
hovering a message shows, beside its bubble, « Reply », « Add a
reaction » (the emoji picker opens on the button) and the « … ». The menu
keeps the quick reactions, reply and thread at its head: nothing moves for
the keyboard nor for a touch screen, which has no hover. The assistant
button stays between them and the « … » (D74).

## D170. A space is no conversation: its row opens what it is (mockup given by Clément, issue #252, 2026-10-13; replaces D2a in Chat alone, completes D129)

A simple space showed two conversations, the space and its « General »,
and nobody knew which one was the chat of the space. The mockup (Figma
Twake Matrix, page Space, frame « space ») settles it: in Twake Chat the
row of a space opens no conversation but a card, its picture, its name,
« Private space » or « Public space », its member count, its description,
and what to do there: « Invite people », « New channel », and its info
(the gear). No message field. Its channels, « General » among them, are
the conversations, listed under it.

- The messages already written in the room of a space are no longer shown
  there (nor the root of a call started from it). Nothing is deleted.
- Inside Twake Space nothing changes: the Chat tab shows « General », or
  the room of the space while it has none (D129), with its message field.
- The header of a space keeps its search and its call button; « More » of
  the mockup and its « Share link » are not taken.
- Opening the card still marks the room of the space as read, and the
  badge of a space without « General » inside Twake Space still counts the
  messages of that room (`computeSpaceBadges`), which the Chat tab shows.
- A call started from a space still sends its root there (D105): the
  column beside the call is its thread, the root itself is not shown.

## D171. The menu of a message is two cards, and opens on a right click (mockup given by Clément, 2026-10-13; completes D163 and D169)

From the mockup (Figma Twake Matrix, frame « chat », node 43810-35836):
the « … » of a message opens two cards one under the other, 4 px apart,
each with its own round corners and shadow: the quick actions in a pill,
then the menu. It was one card holding both. A right click on a message
opens the same menu (« on the bubble only, on desktop », page « right click
option »); a link and a selected text keep the menu of the browser. It
opens beside the bubble, where its « … » is, not under the pointer.

Not taken: a « + » chip under the reactions, since the « … », the hover
and the assistant button are already there (Clément).

## D172. Under the card of a space, the threads of its calls; « Share link » in the menu of the info (asked by Clément, 2026-10-13; completes D170 and D105)

- D170 hid every message of the room of a space, the root of a call
  started there among them. « The thread of the call should show in the
  room »: under the card of a space, the roots of its calls stay, with
  their thread; no other message, no message field.
- The « ⋮ » of the info of a room has « Share link », as the menu of the
  mockup (Figma Twake Matrix, page Space, « Copy link / Share link »): it
  copies the link of the room in Twake Chat (`roomLink`,
  `<origin>/rooms/<room>`), which the app opens. Event `room_link_copied`.

## D174. Reactions, the emoji picker, the composer and the image viewer after the QA run (issues #357, #369, #370, #375, #376, #378, 2026-10-13)

Found by the automated QA (label `ai-driven-qa`), each checked in the code.

- **One emoji, one reaction** (#376): « 👍 » and « 👍️ » (with U+FE0F, as
  the picker writes it) are the same reaction. The quick reactions hold it
  once, the spelling used last; a reaction joins the chip already on the
  message, under its key, so that one of another client aggregates.
- **The picker starts with the emojis used lately** (#357), in the composer
  as on a message; an emoji picked there or after « :sm » is remembered.
- **A tooltip goes with its button** (#369): when the button it names is
  hidden, the tip hides and takes no click. It stays hoverable otherwise
  (WCAG 1.4.13). A guard: the stuck tip seen on 617cd59 no longer shows
  since the menu of D171. Not taken: a tip that never takes the pointer,
  which drops « hoverable ».
- **A refused « /word » stays in the composer** (#370), to be corrected.
- **« Jump to latest »** (#375) leaves when the bottom comes back in view
  without a scroll (messages deleted, a window resized), never shows « 0 »,
  and does not count a deleted message.
- **The image viewer reads oldest first** (#378): « 1 of 5 » is the oldest
  and → goes to the next newer one, from an album as from the Media tab.

## D175. The room list and the drawing of a message after the QA run (issues #356, #359, #360, #361, #363, #364, #366, #367, #374, 2026-10-13)

Found by the automated QA (label `ai-driven-qa`), each checked in the code.

- **An ignored person counts for nothing in the room list** (#360): no
  preview, no unread count, no mention, in the main timeline as in the
  threads. The homeserver only filters what it sends after the ignore.
- **The times of the rows follow the 12/24-hour setting** (#366), as the
  timeline; Spotchat too.
- **A code block previews its first line of code** (#367), never its fence.
- **The « Broadcasts » filter hides the invitations** (#374): an invitation
  carries no power levels, so the app cannot tell a room where only
  moderators post.
- **« /me waves » is an action** (#363): « * alice waves » in the bubble and
  the notification, « alice waves » without an author in the row.
- **A mention in a caption is a pill** (#356), as in a text message.
- **A file shows its size** (#359), « name · 3 kB », in its chip and in the
  Files tab; units of 1000.
- **The notice of a call shows the time of its event** (#364), in the zone
  and the clock of the reader (bubble, thread, row). The body sent keeps the
  time of the caller, for the other clients (D105).
- **A deleted message leaves the announcement** of the last message (#361).

Kept as decided, not bugs: no « You: » in the row of a direct room (#372,
D31), the `dd/mm/yy` of an empty broadcast (#371, D82), no link for an
address without `http(s)://` or `www.` (#354: « file.txt » or « e.g » would
become links).

## D176. Bans, the archive, calls and roles after the QA run (issues #352, #353, #358, #362, #368, #377, 2026-10-13)

Found by the automated QA (label `ai-driven-qa`), each checked in the code.

- **A banned member is told so** (#353): « X banned you », with the reason
  when the ban gives one, the name of the room in the header, and no
  « Try to join ». The archive of the rooms left (D55) keeps who and why.
- **The archive** (#352): « Rejoin » of a room nobody is left in says an
  invitation is needed (Synapse answers 502 there, read as a closed room for
  a join only); « Forget » asks first, as it cannot be undone. Leaving a
  room open to anyone says it can be joined again at any time.
- **Who cannot post starts no call** (#358): the call would send its
  « Meeting started » message, refused. They still join a call going on.
- **An empty room invites only who can write** (#377): « No message yet »
  alone for a read-only member.
- **« Add members » of a channel offers the members of its space** (#368)
  before any letter is typed, those already in the channel left out.
- **« Make owner » asks first** (#362). It is the grant of the highest role
  (level 100), not the transfer of D95: the creator of a room v12 is told
  they keep the upper hand, anyone else that only the new owner could undo
  it.

## D177. Asking to join from Spotchat, the SSO popup, and the frame after the QA run (issues #349, #350, #351, #373, 2026-10-13)

Found by the automated QA (label `ai-driven-qa`), each checked in the code.

- **Spotchat asks to join a room on approval** (#349, completes D90). Since
  the Broadcasts left the rail (D109), no screen sent the knock, and
  Spotchat sent a join the homeserver refuses. A room of the directory
  whose join rule is `knock` reads « Ask to join »: picking it sends the
  request and says an administrator has to approve it; Spotchat stays open.
  « Ask to follow » of D90 is that entry: Spotchat does not tell a Broadcast
  from a channel.
- **`Cross-Origin-Opener-Policy: same-origin-allow-popups`** outside
  `/embed/` (#350, updates D39). With `same-origin`, the browser cut the page
  from the popup it opens on the homeserver to confirm a sensitive action
  with the SSO: the popup read as closed at once, and signing another device
  out always failed (the same for « Reset your identity »). The page is
  still cut from any window that opens it. The dialog now reads « A device
  signed out… », true for one device and for all the others.
- **A reaction on the root of a thread shows once** in the Activity (#351):
  the root is in the main timeline and in its thread, and was read twice.
- **Inside Twake Space, the bubble of someone else has a line** (#373,
  completes D158): it is the paper of the page, as its tiles and cards.

## D180. The second QA run: calls on the test stack, leaving, reading offline (issues #381 to #392, 2026-10-14)

Found by the automated QA (label `ai-driven-qa`), on the QA environment of
`scripts/qa-environment`; each checked in the code.

- **Meet shares the network of Synapse on the test stack** (#381, follows
  ToM-Server#28). ToM now gives the browsers the LiveKit url of Meet, which
  was `http://synapse:7880`: Meet uses `http://127.0.0.1:7880`, LiveKit for
  Meet and for the browsers alike. The CI builds Meet from the branch of
  linto-ai/meet#6, as the QA environment does. On a tenant, Meet's
  `LIVEKIT_API_URL` is the one the browsers reach (`docs/deploy-calls.md`).
- **The last member of a public room is told no one can join it again**
  (#386, corrects D176): Synapse cannot join a room nobody is in. Its info
  and the menu of its row both say it (`Room.isAlone`, from `joined_count`).
- **A member made read-only reads « You can read this conversation but not
  post in it. »** (#389): « Only moderators can post » stays for a broadcast.
- **The address error goes with the address** when « Who can follow »
  changes (#390, completes D177).
- **No cover nor colour without a public page** (#382, follows D178).
- **The reactions of an ignored person are hidden** wherever a message
  shows (#384, completes D175).
- **A profile reads the person again when it opens** (#388): nothing
  announces the e-mail and phone a person starts sharing.
- **The arrows of the image viewer stay focusable at an end** (#385,
  `aria-disabled`): a disabled button dropped the focus out of the dialog,
  and Escape no longer closed it.
- **« ```code » then Enter keeps the code** in the code card (#383).
- **Pinned previews show the text, not its Markdown** (#392), as the row of
  a room.
- **« 144 bytes »**: the plural of a size under 1 kB comes from Intl (#391).
- **The room list, a conversation and a thread are read while offline**
  (#387): they read the client as synced, with no network; a paused read hid
  the message just sent until the connection was back.

## D181. The composer as in the Figma mockups (asked by Clément, Figma mockups, 2026-10-14; updates D167)

- The field is one pill: « + » (the menu « Add »: computer, Twake Drive,
  poll) on the left, the placeholder « Message », then GIF and emoji on the
  right. The round button outside it is the microphone while the field is
  empty and Send once there is text, as in messaging apps; the recording bar
  is unchanged. A reply or an edit with an empty caption keeps Send.
- The « Formatting » tab, the Scribe, the banner of reply or edit, the
  suggestions (@ # : /), the drafts and the paste of files stay as they were;
  the shortcuts are untouched. The tab stays on the edge of the pill: the
  mockups do not show it, and the menu of « + » stays about sources.

## D182. A bottom bar replaces the rail (asked by Clément, Figma mockups, 2026-10-14; updates D29)

- The vertical rail (`src/ds/NavRail`) is gone. `src/ds/BottomNav`, wired in
  `src/ui/AppFrame.tsx`, sits at the bottom of the left column, under the
  list (`bottomBar` of `ChatShell`, not full width): Contacts, Chat, Activity,
  Settings, the icon above its label, the current one on a pill.
- Chat carries the unread count of the account, Activity the mentions.
  Activity is a tab of the bar (route `/activity`), no longer a fixed row of
  the room list.
- The account avatar of the rail is gone; the account menu (My profile, Set
  my status, Sign out) stays on the avatar of the app bar. With a Twake
  platform (D64) the bar is the platform's and Chat's own account menu is not
  drawn: its Log out signs out of Chat, and « Set my status » is a button of
  Settings > Profile (which is the profile of the user).
- On a phone the bar shows with the list pane only, hidden while a
  conversation is open. Inside Twake Space (`/embed/`) there is no bar.

## D183. Messages as the Figma mockups: bubble, hover, menu, selection bar (asked by Clément, Figma mockups, 2026-10-14; updates D163, D169, D171)

- **Bubble**: rounded 16 px, the avatar 32 px at the foot of the last bubble
  of a group, the time and ticks inside the bubble at the bottom right, the
  reactions at the bottom left on the same line (as the mockup with an
  image), a pin before the time when the message is pinned
  (`MessageActions.isPinned`, from the pins of the room). The wallpaper is
  the light blue paper of the mockups, with the same drawings.
- **Hover** (replaces D169): beside the bubble, « Forward » and the « … »
  only. « Reply », « Add a reaction » and « Ask my assistant » left the hover
  (the assistant stays in the menu, D74; never inside Twake Space, D164).
- **Menu** (updates D163, D171): the quick reactions (❤️ 👍 👎 😂 😮 😢, the
  recent ones first) in their own card with a chevron that opens the whole
  picker; then the list: Forward, Copy, Report, Ask my assistant, Pin,
  Select; a line; Reply, Start a thread, Edit; a line; Copy link, Save,
  Edit history, Seen by; a line; Delete, in red, last. The conditions of each
  entry are unchanged (`useMessageActions`).
- **Selection**: while messages are ticked, a dark bar at the top of the
  conversation (the message field stays): « N selected » (« N files » when
  all are files), Forward, Download (only when a file is ticked: each file
  is saved), Copy, Delete, and a cross. « Move to… » of the mockup is not
  taken. Event `message_bulk_action` gains `download`. Escape still leaves
  the mode.

## D184. The third QA run: a missing microphone, a favourite out of its space (issues #395, #396, 2026-10-14)

- **A missing microphone is told as such** (#396): `getUserMedia` failing
  with `NotFoundError` says « No microphone was found », no longer that the
  microphone was refused.
- **A favourite channel of a space shows once when its space is out of view**
  (#395, follows D2b): under a filter or a search that leaves its space out,
  it stays in Favourites only, no longer also under « Channels ». With its
  space in view, it still shows in both.

## D185. Activity and Contacts redrawn after the Figma mockups (asked by Clément, Figma mockups 11, 25, 28, 2026-10-14; updates D57, D58, D60)

- **The Activity sits in the left column**, in place of the room list (its route `/activity` is kept; the
  centre says « Pick a conversation »). Title with the count, « Mark all read », and the chips All /
  Unread / Mentions / Replies / Saved (kept from the old « Saved messages » section) filter one list
  grouped by day (Today, Yesterday, then dates). An item: avatar, the author in bold and what they did,
  time, room, the message quoted with a grey bar. Unread rooms keep their per-room check, saved
  messages their star.
- **Mapping**: Inbox is Unread, Mentions is Mentions, followed threads are Replies. « Replies to my
  messages » are not computed (no cheap source): Replies lists the threads the user follows. Reactions
  to the messages of the user show in All only. All is every kind but the saved ones, newest first.
- **Contacts**: the title carries a « add a contact » icon that takes the keyboard to the search (an
  e-mail typed there offers « Invite … » as before); a row shows « Last seen … » (the presence of the
  person, as in their profile), the e-mail when the server hides it.

## D186. The header of a conversation, its « … » menu, blocking, Delete chat and the empty card (asked by Clément, Figma mockups 8, 16-24, 2026-10-14; updates D75, D121, D162, D109)

- **Header** (image 8): avatar of 32 px, name, « 8 members » (a direct
  message keeps typing, status and « Last seen »), then the sparkle of the
  assistant (D128, same test ids), the search and « … ». The call button
  leaves the header, except to **join** a call going on (the label says how
  many are in it). Inside Twake Space the header is as before (D135, D103).
- **« … » menu** (`RoomHeaderMenu`, images 18-19). Direct message: View
  contact (the profile in the side pane), Notifications (every message /
  mentions / nothing: the use case of the Mute tile), Video call, Add to /
  Remove from contacts (ToM, as the profile), Medias (opens the info), then
  « More »: Report, Block user, Delete chat (red). Channel: Room info,
  Notifications, Video call, Medias, Go to a date, Share link, Invite my
  assistant (the conditions of D27 and D128), then « More »: Report room,
  Delete chat, Leave (red). **« Clear history » is dropped.** The info keeps
  its own menu.
- **Block user** is the « Ignore » of the profile (`m.ignored_user_list`):
  « Block X? ». While the other person of a direct message is blocked the
  composer gives way to « Unblock user »; a press asks « Unblock X? » (they
  can write again and see when the user is online, and are not told).
- **A user who is gone** (images 22-24): in a direct message where the other
  person is no longer a member (Synapse makes a deactivated account leave
  its rooms), « This user is no longer available. Messaging and interactions
  are disabled. » replaces the composer. Matrix has no « deactivated » flag
  a client can read: a person who left by choice reads the same.
- **Delete chat** (new): the conversation is deleted for the user alone,
  as in a messaging app, **without leaving**. The account data
  `app.twake.chat.deleted_chats` holds `{ [roomId]: { before_ts } }`
  (`ChatApp.rooms.deleteChat`, `AccountPrefs.saveDeletedChat`): the room
  leaves the room list until a newer message arrives
  (`fetchRoomList`) and the timeline hides what is older (`fetchChatView`,
  `domain/deletedChats.ts`), in every tab and device. The other members keep
  the room. The search of the room and of Spotchat, the Activity and the
  threads of a channel ignore what is older than `before_ts` too; the
  thread window and the unread counts still read it.
- **Empty conversation** (image 16): a translucent card with the mascot and
  « Congratulations on your new chat! »; the broadcast, the assistant and the
  space cards keep their content in the same style.
- **Add to contacts** (image 17): in a direct message with someone not in the
  contacts of ToM, a light-blue band under the header, « Add X to contacts »;
  a press adds them and the band goes.

## D187. The room list and the Create page of the Figma mockups (asked by Clément, Figma mockups, 2026-10-14; updates D75, D90, D107, D109)

- **Room list header**: « Chats » (fr « Discussions »), the folder with a
  plus (« New Space », opens `/new/space`) and the pen (« New conversation »),
  which no longer opens a « New » menu: it opens the Create page. The
  fixed « Activity » row is gone from the top (the bottom bar reaches
  Activity). The assistant buttons (open, activate, recover) stay in the
  header.
- **Search and chips**: the search field says « Search » only. The chips
  are All, Spaces, Broadcast, Direct as in the mockup, then Unread and
  Favourites, which the list had (every current feature stays); they scroll
  on one line. « Spaces » is a space and every room inside a space of the
  user (`parentSpaceOf`); `room_list_view_chosen` gains `spaces`.
- **Rows**: the avatar is 40 px, its type badge moves to the bottom-left; a
  favourite shows a pin beside the name (the « pinned » of the mockup); a
  muted room keeps its speaker-off icon and its count turns grey; « @ » is
  a red badge beside the count, not in place of it.
- **The Create page** (`/new`, `ui/CreatePage`): in place of the room list,
  with a back arrow and a search. Entries with a round tinted icon: New
  group chat, New feed, New Space, and New broadcast (D90, kept); a voice
  room stays at `/new/voice` only (D107). Below, the contacts of the address
  book of ToM and, from two letters typed, the directory, A to Z under
  letter headers with « Last seen … » (presence, when the person shows it).
  A contact opens its direct conversation (`startDirectChat`, made if
  need be). The page of a person (`/new/direct`) stays by its address; a
  contact is no longer chosen in a menu. Known direct partners that are in
  neither the address book nor the directory are not listed.
- **A new group, in two steps** (`/new/group`): « Add people » (search, the
  a checkbox list with the count of the picked, « Next », no chips since
  D408; nobody picked is
  allowed), then « Create a group »: round picture (optional, set after the
  creation with `saveRoomAvatar`), name, the switches « End-to-end
  encryption » and « Public group », the description and « In the space »
  (kept). The people are invited after the creation. Where the link already
  names a space or a name (`?parent=`, `?name=`), only the second step shows.
  A group is created **in the clear unless the creator asks**: `NewRoom.isEncrypted`
  adds `m.room.encryption` to the initial state; encrypted and public exclude
  each other (one switch disables the other, and the adapter never encrypts a
  public room). The listener of the suggestions is not invited to an encrypted
  room (it could not read it, D102). `room_created` gains `isEncrypted`.
- Feed, Space and Broadcast keep their forms, with the picture and the
  switches as the group (the encryption one for a group only).

## D188. Info of a room and profile on the « Contact info » template (asked by Clément, Figma mockups, 2026-10-14; updates D75, D109, D121, D161, D162)

The info of a room and the profile of a person follow one template (Figma
« Contact info »):

- **Header**: back arrow, title (« Contact info » for a direct message,
  « Group info », « Channel info » for a channel of a space or a broadcast,
  « Space info »), and a text button « Edit » for whoever may change the room
  (never for a direct message, D104).
- **Hero**: round avatar, name, then when the other person was last active
  (direct) or the member count (group), and four tiles **Message / Video /
  Search / More**. This reverses D121 (no Message tile): Message goes back to
  the conversation, on its composer. Video opens the screen before the call
  (`?call=start`, D91). Search is the search of the room. More holds the
  notification levels (the former Mute tile, D162), Go to a date, Share link
  (D172), the public link (D112), Invite my assistant, Report.
- **Direct message card**: Username (Matrix id), Phone and E-mail (what ToM
  knows) each with a copy button (`contact_field_copied`), « Leave chat » and
  « Block user » in red (= ignore, with confirmation). A direct message can be
  left again: this reverses that half of D109.
- **Group card**: description (« Read more » past three lines), share link
  with copy (rules of D162), the assistant / GIFs / public page switches,
  pinned messages, « Leave group » in red.
- **Tabs** Members (group only, D161) / Media / Files / Links, with their
  count; the media are a grid of three squares a row, without gaps.
- **Profile** (`?user=`): same template; tiles Message / Video / Mention /
  More (e-mail, add to or remove from contacts); the card has the Matrix id,
  phone, e-mail, the role, « Remove from the room » and « Block user ».
- Inside Twake Space the info keeps opening beside the conversation (D103).

## D189. The info of a space, of a channel and beside the conversation (asked by Clément, Figma mockups, 2026-10-14; updates D103, D146, D170, D188)

- A space is no conversation (D170): its info has no Message and no Video
  tile (Search and More stay), no GIFs section (D146: no composer), and its
  red row reads « Leave space ». A channel (in a space, or a Broadcast) reads
  « Leave channel », a group « Leave group », a direct message « Leave chat ».
- Beside the conversation (`isSide`, D103) the Message tile is not offered.
- The blocked people of the Security settings are named « Blocked people »
  (the button is « Unblock user »), as « Block user » says.

## D190. The room list as the Figma list (asked by Clément, Figma mockups, 2026-10-14; updates D2b, D37, D187)

Clément: « pour la liste de gauche t'as pas respecté le design », with the
list and a space with its rooms of the mockups.

- **One list, no titles** by default: the pinned rooms (favourites) first,
  then every room by its last activity, whatever its kind. A space sits
  where its most recent room would, its rooms under it; low priority stays
  at the end, under its title that folds. The former order by kind under
  titles (Favourites, Spaces, Channels, Direct messages, D37) is the switch
  « Group by kind, under titles » of Appearance (`roomOrder: 'sections'`);
  the stored `category` of the former default reads as the new list.
- **Rows**: edge to edge, a 56 px avatar, the name in 17 px regular, read or
  not (the badge tells), « You : » before the last message, a line across
  the list between two rows. The badge of the kind sits bottom-right in a
  white circle: a cube for a space, people for a channel, a globe for one
  open to anyone, the megaphone of a broadcast, the microphone of a voice
  room; a direct conversation has none. « @ » is blue as the count.
- **A space and its rooms**: its rooms indented under it with a 32 px
  avatar and no badge, no tree lines and no line between them; the
  chevron sits under the time. A favourite of a space still shows in the
  pinned rows and in its space; its space out of view, once (D184).

## D191. The sizes of the Figma list, read in Figma (asked by Clément, 2026-10-14; updates D190)

Clément: « les images sont beaucoup trop grosses regarde les tailles avec
le MCP Figma ». Read in the « Twake MUI design » page of the Twake Matrix
file (chat sidebar `43719:143032`):

- **Row**: 48 px high, 8 px around and between, a line under each; avatar
  32 px (20 px for a room under its space, 24 px in the reduced view),
  smaller than the 48 px of Figma: « Réduis-les encore », « passe à 32 »
  (Clément); name 14 px medium, time and
  last message 12 px medium; pin 16 px; counts 16 px round.
- **Badge of the kind**: 14 px, bottom-right over the avatar.
- **Chips**: All, Unread, Broadcast, Direct as in Figma, then Spaces and
  Favourites, which the list had; 32 px pills, 12 px medium, the chosen one
  light blue with the blue for text of the theme (AA).

## D192. The gradients of Figma behind a conversation, and the info beside it (asked by Clément, 2026-10-15; updates D75, D103, D183)

« Récupère les background des conversations privées et de Twake Chat sur
le Figma ». Behind the messages and the composer of Twake Chat on its own:
the « gradient bg » of the Twake Matrix file (`Rectangle 2` of the frames
`43820:96378`, light, and `43820:96717`, dark), exported as two small
images (`public/images/chat-bg-light.jpg`, `chat-bg-dark.jpg`), in place
of the blue paper and drawings of D183 and of the grey in the dark scheme.
Inside Twake Space, still the paper of the theme (D99).

« On devait pas avoir le panel de détails en plus petit ? »: as in the
mockup, the info of a room opens beside its conversation, in a 360 px
pane, in Chat on its own too; it keeps its title, its back arrow and its
Message tile there. Below 769 px it shows alone, as before.

## D193. A card for the question of the assistant, and a band when only another assistant reads (asked by Clément, 2026-10-14; updates D74, D96, D132, D143)

Incident: Clément wrote « on se fait un call demain 8h ? » in an encrypted
direct conversation with Michel. Only the assistant of Michel was in the
room, so the harness proposed the meeting to Michel alone (D128, D140);
Clément saw nothing. And a suggestion reaches its owner only as a yes/no
question (D96) in the room of their assistant, which they rarely open.

- **Band** (`AssistantConsentBanners`): in an encrypted room where the
  assistant of another member reads (D132, D143) and the user may bring in
  their own (`canInviteAssistant`: owner, has an assistant, none asked yet),
  the band that says it reads (« The assistant of Michel reads this
  conversation… », with « Remove ») gets a second button, « Invite mine »:
  one band, not a second one that says it again (Clément, 2026-10-15). The
  same button as the header (the warning of D128, then the request of D132);
  not offered once that member refused it. Local, nothing is written to the
  room.
- **Card** (`ui/AssistantQuestionHost`, `ds/AssistantQuestionCard`): the open
  yes/no question of the assistant of the user or of the creator of the
  platform (the askers of D96), each read in its direct room with the user,
  looked for again at each change (the assistant gets a new room after
  /delete, D152), floats top right over the
  whole app, whatever room or page is open. Not a system notification (the
  `Notifier` is unchanged). Assistant avatar, a line of context, the title
  in bold on one line, the text, « Yes » / « No » (sent as the buttons of
  D96 send them), « Open » and ×. No keyboard shortcut: the card only
  saves a trip to the room. Escape closes the card when the focus is in it
  (no listener on the page); the card never takes the focus, except that
  when the front card closes with the focus in it, the next one gets it.
  It floats under the dialogs (`zIndex.modal - 1`), which cover it.
- **One source, one path to send**: `AssistantQuestions` is a port of the
  shared worker (D19). `subscribeQuestions` reads the assistant room already
  synced and applies `findOpenQuestion`; the use case is
  `app.assistant.watchQuestions`, which stops at once if the page leaves
  before ToM answers, drops the question of a room that is gone, and still
  watches the creator when ToM does not answer. The card answers exactly as
  the buttons under the message do, `answerOnce` around
  `app.messages.sendMessage` (no second port, no list of answered ids in the
  worker); `assistant_question_answered` is tracked by the card once the
  send went out.
- **One display**: the tab that holds the Web Lock
  `twake-chat.question:<id>` shows the card, and only while visible (the
  lock passes to another visible tab, as the ring does, D108). A
  `BroadcastChannel('twake-chat.question')` closes it in every tab and frame
  when dismissed. Without locks every tab shows it; without the channel only
  the answer and the timeline close the others.
- **Where**: beside `NotificationsWatcher` and `EmbedNotifications`; under
  `/embed/` on the overlay of Twake Space (`OverlayPortal`) and « Open in
  Chat » opens a tab of Chat (D144). Nothing during a call nor while one
  rings (`useIsRinging`, the banner's own reading, D108); it shows after, if
  still open. Hidden in the assistant room (the buttons are under the
  message). When the notification setting « show text » is off (a shared
  screen) the question is not shown at all: a generic title (« Your
  assistant has a question »), no context line, no text, and no « Yes » /
  « No » (the user would answer a question they cannot see); only « Open »
  and ×. It closes at `closesAt` and when the user answers anywhere.
- **Context**: the mark `app.twake.assistant.question` takes optional
  fields from the harness: `kind: 'meeting'`, `room_id`, `with` (Matrix
  ids), `start_ts`, `end_ts` (epoch ms), `title`. With them the card says
  « <room> · tomorrow 8:00–8:30 » and the title is bold; without, the title
  is « Your assistant » and the text is the message. `{ id, expires_ts }`
  stays valid. The harness adds the fields in a separate PR, not merged when
  this was written.
- Analytics: `assistant_question_shown`, `_answered`, `_opened`,
  `_dismissed`.
- **The people by name**: with `with`, the context line names them, from the
  members of `room_id`, else from ToM (`fetchPerson`): « Michel · tomorrow
  8:00–8:30 », « Michel, Paul », « Michel +2 » beyond two, counting the
  people without a name too. A person without a name is never shown as a
  Matrix id; with none named, the name of `room_id` stands.
- **One answer from every tab, with or without the shared worker**
  (`ui/answerGuard.ts`): a Web Lock `twake-chat.answer:<id>` makes the tabs
  take turns; inside it the mark `twake-chat.answered:<id>` of the
  `localStorage` (its value is its expiry, stale marks are pruned) refuses a
  second answer. The mark is short (60 s) while the send goes, so a tab
  closed mid-send frees the question within a minute, then the expiry of the
  question once it went out; a send that fails or throws takes it back.
  The buttons under the message (`QuestionAnswers`) go through it too.
- **A stack of cards**: `watchQuestions` tells every open question, the newest
  first (the assistant and the creator each have their room). The newest is
  in front and alive; up to two more show behind it, 8 px lower and a little
  smaller, inert and `aria-hidden`; beyond, « +N ». Answering or closing the
  front card brings the next forward (a short transition, none under
  `prefers-reduced-motion`). Each question has its own lock, so a card shows
  only in the tab that holds it. Beyond three, « N more questions »
  (plural by `smart_count`, in text). Escape closes the front card when the
  focus is in it.
- **Screen readers**: the host keeps one polite live region, always mounted
  and visually hidden (`ds/LiveAnnouncement`), and puts the label and title
  of a new front question in it (the generic title when the text is off); the
  card itself has no `aria-live`.

## D194. Square panes, rounded search, bubble tails, a disabled composer that says why (asked by Clément, Figma, 2026-10-15; updates D65, D188)

- The panes of Chat on its own are no longer cards: square, no border,
  4 px apart and from the app bar, flush with the edges of the page (frame
  « chat » `43810:35836` of the Twake Matrix file).
- The search fields follow its SearchBar (`43810:35906`): round, grey, no
  border.
- The first bubble of a group has the tail of Figma (`bubbletail` of
  `43850:6309`) at its foot, towards its author; the text keeps 16 px on
  each side.
- The tabs of the info (Members, Media, Links, Files) show no count.
- Who cannot post sees the composer, disabled, its hint saying why
  (« Only moderators can post in this room. », « You can read this
  conversation but not post in it. »), in place of a line of text.
- « Send an e-mail » is a tile again (D65), as before D188, not an item
  of « More »: in the profile of a person, beside Message, Video and
  Mention, and in the info of a direct conversation, once ToM knows the
  e-mail of the other person.
- « Add from this computer » becomes « Add from device ».

## D195. Inside Twake Space, the conversation of a call beside it, whichever room it is in (asked by Clément, 2026-10-15; updates D110)

« Il faut la conversation à droite pendant l'appel ». A call answered or
started in the frame of Twake Space shows its room while it lasts, its
conversation (the thread of the call, D105) beside it, as a call of the
room shown already did, under the band of its name when it is not the
room Space framed (Space names that one). The frame keeps its address,
drops what it points to in the room left (`?thread=`, `?user=`,
`?event=`), and shows its room again when the call ends (`RoomScreen`);
`StayInFrame` (D144) still compares links with the room Space framed. The call alone over the frame
(`EmbedCall`) is left to the pages that show no room. The toggle of the
call thread keeps to the start of its row there: the side pane button
floats at its end (D135).

## D197. A direct message: the video call in its header, no « Message » nor « Mention » in the profile (asked by Clément, 2026-10-16; updates D188)

« Sur un DM il faut que le bouton d'appel vidéo soit à gauche de la loupe ;
retire le bouton Mentionner et Envoyer un message quand on est dans un
DM ». Outside Twake Space, the header of a direct message starts the
call with its own button, left of the search; a channel still starts it
from its « … » menu, the button there only joins a call going on. The
profile of the other person, in that direct message, has no « Message »
nor « Mention » tile: the room already writes to them. The members list
keeps a long Matrix id within its column, ending in « … », under the
name, beside the role (`ds/FitWidth`).

## D209. Names start with a capital letter (design review, Swann, asked by Clément, 2026-10-16; completes D205)

Some names came with a capital, others without, as their owners typed
them. The lists (rooms, contacts, members, search), Activity and the
author of a message now show the first letter of a name in capitals
(CSS `::first-letter`): the name stored in Matrix stays as typed, and so
do mentions and the copied text.

## D205. Contacts and Activity drawn as the room list, one title for the tabs (design review, asked by Clément, 2026-10-16; updates D185, D191)

The design review asked for the same rows, avatars and titles when moving
between Chats, Contacts and Activity. The room list keeps its sizes (D191,
smaller than Figma on Clément's request); the other tabs take them.

- **Title**: the h4 of Figma (22 px, semi bold) for Chats, Contacts,
  Activity and Settings, with no line under it (`PaneHeader isSidebar`).
- **Rows** (`ds/ListRow`): 8 px around and between, 48 px high, a 32 px
  avatar, a line across between two rows. A contact: the name in 14 px
  medium, primary colour; under it, in 12 px medium and the secondary
  colour, the last seen or the e-mail, cut by an ellipsis and whole on
  hover. An activity: the author in the primary colour, what they did in
  the secondary.
- **Members of a room**: the name and the Matrix id cut by an ellipsis,
  whole on hover.
- The microphone stays in the empty composer (D181, Clément).
- **Spaces stay in « All »**, with their rooms under them (D190, Clément),
  although the review asked for them folded there.

## D204. Library filter chips, a round send button, the people icon for Contacts; the assistant stays apart (design review, asked by Clément, 2026-10-16; updates D181, D182, D191)

The first design review asked for the chips of the Twake Library, the send
button of the Feed and the people icon of Figma in the bottom bar.

- **Filter chips**: the « Filter chip » of the Library
  (`6Sf5ux54xWxOjwN3j7gL78`, `16377:3292`): 32 px, filled with the
  default background, no border, 8 px corners, 12 px medium; the chosen
  one tinted with 8 % of the primary blue, its text the blue for text of
  the theme (AA). Replaces the outlined pills of D191. Replaced in turn by
  the outlined « 🔷 chip » of D221.
- **Send button**: round, as in the Feed. The 12 px corners the theme gives
  every button squared it; empty it stays the light blue of a disabled
  button, with text the primary blue (Clément).
- **Contacts**: the two-people icon (`Peoples`), the `people` glyph of the
  bottom bar in Figma (`43850:36498`), not the one-person `People`.
- **The assistant stays apart** at the top of the list, with its own
  drawing (Clément), although the review asked for a plain conversation.

## D206. « Browse public groups » under the search of the room list (asked by Clément, 2026-10-16; completes D42, beside D199)

« Sous la barre de recherche mets un text button Parcourir les groupes
publics ». A text button under the search of the room list opens a dialog
of the whole public directory of the homeserver (`publicRooms`, the
homeserver alone, as D42), page after page up to 1,000 rooms
(`fetchAllPublicRooms`): the spaces, sub-spaces, channels and Broadcasts
the user has not joined yet, each with the badge of its kind, its members
and its topic, and a search over their names.

- A press joins and opens it; one on approval (knock) sends the request and
  says so, as Spotchat does. A failed join says so.
- A channel or sub-space created public by the app is in the directory
  (`visibility: public`, D42): the hierarchy of the spaces is not read.
  The channels of a space open to its members only (`restricted`) are not
  public and stay out.
- Threads are not rooms: they come with the channel joined (D3).

## D202. The sub-spaces of a space a member may join show under it before they are joined (asked by Clément, 2026-10-16; updates D2b)

« Il devrait voir les subspace public dans les space dans lesquels il est
invité ». A member of a space saw only the sub-spaces they had joined or
been invited to.

- The room list reads the hierarchy of each space of the user
  (`fetchSpaceChildren`, kept a minute) and shows, under the space, the
  sub-spaces the user may join without an invitation and has not joined:
  public ones (`public`) and those open to the members of the space
  (`restricted`, what « Add subspace » makes without « Public », D17).
  « Join · N members »: a press joins and opens it.
- A sub-space on invitation or on request (`invite`, `knock`) stays hidden
  until the user is in it; a channel not joined still shows in the
  channels of the info of its space only.
- Shown in the views « All » and « Spaces », and by a search on its name.

## D201. The assistant beside a message, blue, with what it can do (asked by Clément, 2026-10-16; updates D74, D183)

« À la place de l'icône partager, l'icône de l'assistant, en bleu ; un clic
ouvre un menu comme celui du message, avec ce que peut faire l'assistant :
envoyer un mail, créer une tâche, créer une réunion ». On hover, a message
shows the assistant in the primary colour in place of forward, whenever
« Ask my assistant » is offered (D74, never inside Twake Space, D164);
otherwise forward stays. Its menu: « Ask my assistant », « Send an e-mail »,
« Create a task », « Create a meeting ». Each sends the one message of D74
to the assistant room, the request of the user on its first line
(`AssistantTask`), the message still quoted as data under it. Forward
stays in the « … » menu.

## D200. A file of Twake Drive as an attachment or as its link (asked by Clément, 2026-10-16; reverses part of D36)

« Quand on veut pick un fichier depuis Twake Drive sur Twake Chat il faut
avoir le choix d'envoyer soit en pièce jointe soit en lien ». The picker of
Drive now shows two buttons: « Attach » (as in D36: downloaded, sent as
attachments, encrypted in an encrypted room) and « Send a link », which
creates a permanent public sharing link of Drive (read only) for each file
or folder picked. The links go out at once as one message, one Markdown link
per line, in the room or the thread, answering the message being answered.
Whoever has the link reads the file without Drive nor Matrix, even from an
encrypted room: the user chooses it in Drive.

## D199. The search of the room list finds the public directory too (asked by Clément, 2026-10-16; completes D42 and D147)

A public space was not found by a user of the same server who typed its
name in the search of the room list: only Spotchat (Ctrl+K) asked the
directory.

- Two letters typed in the search of the room list also ask the public
  directory of the homeserver (`publicRooms`, the homeserver alone, as
  D42). The spaces and channels not joined yet show in a section
  « Channels you can join », under the contacts.
- A press joins and opens it; one on approval (knock) sends the request and
  says so. A failed join says so.

## D198. Every heading is dated (asked by Clément, 2026-10-16)

Every section of this file, `##` and `###`, carries in its title the date it
was decided or found, and the date of each update, so that the decisions can
be reviewed day by day (`grep` on a date, see the top of the file). The
headings that had none got the day of the commit that wrote them
(`git blame`): all on 2026-10-05. `src/test/decisions.spec.ts` fails on a
heading without a date.

## D207. The new poll of the Figma mockup, with several answers and no anonymous votes (asked by Clément, 2026-10-15; updates D54)

The poll dialog follows the « New poll » frame of Figma (node
`1220:45695`): a header with its avatar, title, subtitle and close
button; « Question » and « Options » above their fields, « Add option »,
the switch « Allow multiple answers », then « Cancel » and « Send poll »
(`ui/PollDialog`, `ds/DialogHeader`). The fields keep the flat look of
the app (`FlatDialog`) and the buttons its 12 px corners.

With « Allow multiple answers », the poll goes out with `max_selections`
equal to its number of answers; on the card a press adds or takes off an
answer (`pressAnswer`), and the response carries every one picked. The
summary says « Several answers allowed ».

No « Anonymous votes » (Clément): a vote is a room event, signed by its
sender and readable by every member, so no client can hide who voted.

## D208. The steps of a new group in place of the room list, and the empty conversation of the Figma card (asked by Clément, Figma mockups, 2026-10-16; updates D75, D187)

Clément: the flow of a new group must be the one of the Figma screens,
Create, then « Add people », then « Create a group », then the new
conversation with its card; and our empty states must follow Figma.

- Every `/new/:kind` takes the place of the room list, as the Create page
  (D187): back arrow and title, the form, its button wide and round at
  the foot (`ds/PillButton`). The main pane says that no conversation is
  open, as on the Create page; the mockup shows the conversation left
  open behind, not kept (it would need the last room remembered). Inside
  Twake Space, which has no room list, the same view fills the main pane.
  This reverses « in the detail pane beside the room list » of D75.
- « Add people »: the people picked as chips inside the search field, the
  contacts A to Z with their last activity (`ui/ContactSections`, shared
  with the Create page), a filled tick at the end of a picked row, light
  blue as a selected conversation (`ds/PickRowButton`). « Next » stays
  shown with nobody picked: a group may start with its creator alone
  (D187); the mockup shows it once someone is picked.
- « Create a group »: a grey circle with a camera until a picture is
  picked (`ds/PicturePicker`), « Group name », the switches with a shield
  and a globe before them (`ToggleRow` `icon`). The description and the
  space, which the mockup does not have, stay under them (Clément,
  2026-10-14: what exists and is not in Figma is kept).
- The empty conversation: the card of Figma (node `43856:44718`), 268 px,
  the mascot holding a heart (`public/images/mascot-new-chat.svg`, from
  Figma), « Congratulations on your new chat! » on two lines, then ticked:
  « Up to 200,000 members » and « Admins with different rights » for a
  group, « Persistent chat history », « End-to-end encrypted messages »
  only where the room is encrypted (a state the room does not have is
  never shown). A room where the user may not post gets the same card
  with « No message yet », no longer the large illustration; inside
  Twake Space the empty room keeps the illustration of the Space mockups.

Not done: « New contact » of the Create page (no address book to write
to yet), the emoji button of « Group name », the preview « You created
the group » in the room list.

## D219. The rows of the room list follow « Message list » of Library Twake (asked by Clément, 2026-10-16)

`RoomRow` was compared with « Message list » (page « ❖ Chat / Chat message »
of Library Twake, D196), variant by variant; Clément asked to close the gaps:

- **Typing**: the others typing in the room take the place of its last
  message, as the header says it (« bob is typing… »), before a draft.
  `RoomListItem.typingNames`, read from the members with the list; never kept
  across reloads.
- **Reaction**: a reaction of someone else to a message of the user, newer
  than the last message of the room, takes its place: « Reacted 👍 to your
  message », with its author in a room of several people
  (`findLastReactionToMe`, `RoomListItem.lastReaction`); a reaction still
  encrypted is skipped until it is decrypted. It neither moves the
  room in the list nor changes its time, and the Activity tab keeps quoting
  the last message.
- **Media**: a picture or a video as last message has its icon before the
  text.
- **Selection**: the checkbox of a row is a square at its end, no longer a
  circle before the avatar; the chevron and the « + » of a space give it
  their place while the list is being tidied.
- **Unread**: « @ » comes before the count.

Kept apart: the sizes of the avatar and the row (D190, Clément), the
« Photo » wording, the badge of the kind on the avatar, the encrypted mark and
`verified_user`.

## D220. The side pane is a fixed column beside the conversation, never the whole screen (decided by Clément, 2026-10-16; updates D103, D192)

Clément: the designers want three columns, the list, the conversation and
the right panel, and the panel must not look like it takes the whole screen
on a laptop or a tablet. Before, only `main` shrank: at 1024 px with the
info open it kept 256 px, at 769 px about 1 px.

- From 769 px up, the side pane (room info, profile) is a column of
  `PANE_WIDTH` = 360 px, the same as the room list (the mockup draws them
  equal; the list was 384). Never full width at 769 px or more. Below
  769 px nothing changes: the pane shows alone (D103, D192).
- Between 769 px and what the list, the conversation (at least
  `MIN_CONVERSATION_WIDTH` = 360 px) and the pane need (1104 px), the pane
  does not squeeze the conversation: it floats over it from the right, at
  its 360 px, with a shadow. Escape closes it while it floats
  (`ChatShell` `onEndClose`); the focus stays where it was. Inside Twake
  Space there is no list, so the pane always fits beside the conversation.
  While a call folds the list, the pane is a column again.
- The widths live in `ds/ChatShell/layout.ts`: `PANE_WIDTH`, the thread
  window (420 open, 320 folded) and the conversation column of a call
  (380). The thread stays a floating window (D3, D173), untouched: it
  still covers the pane when both are open. Clément keeps it so until
  Swann (designer) delivers a design for threads (asked 2026-10-16).

## D221. The sidebar of Library Twake: outlined chips, the bottom bar, a search in Activity (asked by Clément, Figma « ❖ Chat / sidebar », 2026-10-16; updates D204, D205)

The designer sent the sidebar template of Library Twake (`6Sf5ux54xWxOjwN3j7gL78`,
`18718:42072`), built from « Chat message », « Contact list », « List table »
and « bottom nav ». What changes:

- **Filter chips**: the « 🔷 chip » of the Library (`232:14205`), no longer the
  « Filter chip » of D204: a pill of 32 px with a thin line around, 12 px
  medium; the chosen one filled light blue, its text the blue for text of the
  theme (AA). They go on a second line when they do not fit, never a scroll
  bar. Reverses the filled chips with 8 px corners of D204.
- **Bottom bar**: the current item on a grey pill (44 × 28, `action.selected`),
  icon and label in blue; the others in the secondary colour; icons 20 px,
  labels 11 px; the count in red (`error.main` of the theme).
- **Header**: the folder and the pen of Chats, and « Invite » of Contacts, in
  blue at 24 px.
- **Search**: a blue line around the field while typing (« Search » variant).
- **Activity**: the search field of the room list above the chips, which keeps
  the lines whose author, room, thread or quote hold every word typed
  (`searchFeed`); « Mark all read » with two ticks in the colour of the text;
  the day in 12 px; what the person did in regular weight; the quote in 11 px
  under a thin line.
- **Contacts**: « Online » in blue.

Kept apart, asked by Clément: the 32 px avatars (D191) against the 48 px of
the template; the six chips of the room list (with Unread and Favourites)
against its four; « Invite » in the header of Contacts against the folder and
pen copied there. Also kept: the chevron of a space under its time (D190),
« Browse public groups » (D206). The « File type list » (`18703:9084`) and the
roles of « Contact list » belong to the info pane, not done here.

## D222. Counts of a « mentions only » room, the title and the invitations (third QA run, issues #452, #457, #460, #465, 2026-10-19; updates D22, D182, D187)

- D22 (a muted room does not count) and D187 (a muted room keeps its count,
  in grey) disagreed: the row showed no count at all. Both hold now. The
  **row** of a « mentions only » room shows its unread messages in grey
  (`RoomListEntry.silentCount`); every **total** (the Chat badge, the title of
  the tab, the title of a section) leaves them out and counts its mentions
  only, as D22 says. A room that says nothing shows and counts nothing.
- The title of the tab carries the same total as the Chat badge (D182,
  `computeTotalUnread`): unread messages, no longer unread rooms.
- The « Invitations » section follows the search (on the name of the
  invitation) and the chips: Direct and Spaces keep the invitations that are
  one (`isDirect`, `isSpace`); Unread and Favourites hide them, an invitation
  being neither.
- A search that finds nothing says « No conversation found. », not « No
  conversation yet. ».

## D223. A room is named, listed and forwarded to by one rule (third QA run, issues #451, #453, #461, #462, 2026-10-19; updates D170, D186)

- A room without a name whose other members all left keeps the name of the
  one who left, in the header, the row, the tab title and the forward list
  (never the SDK's « Empty room (was …) » nor a Matrix id).
- « Forward to… » offers only rooms one can write to: no space (D170), no
  upgraded room, no direct room whose other person left, not the room of the
  message itself.
- A direct room with a blocked person, empty of visible messages, says that
  the person is blocked and their messages hidden, not « Congratulations on
  your new chat! ».
- A room upgraded (`m.room.tombstone`) whose replacement the user joined
  leaves the room list; its link to the history of the predecessor is left
  open.

## D224. The rows of the Activity follow the « activity » mockup (asked by Clément, 2026-10-19; completes D221, updates D185)

After D221 (search, outlined chips, Mark all read), the rest of the
« activity » frame of Twake Matrix and the screenshot Clément gave:

- **Header**: the count in a grey pill (the muted badge of the room list);
  the two ticks of « Mark all read » in blue, its words in the colour of
  the text.
- **Rows**: no line between them; a 48 px avatar, 4 px above and under;
  the author (14 px medium) and what they did (14 px regular, secondary);
  the time at the right, which the action of the row (mark read, unsave)
  replaces on hover; the room on the second line (12 px); the quoted
  message under the avatar's right half behind a 1 px line (11 px, two
  lines at most). The day (« Today ») in 12 px, 16 px between days.
- The search and the chips keep the 16 px of the room list (D221), not the
  8 px of the mockup, so that both tabs line up.

## D225. A direct message is deleted, never left; no « Message » beside the conversation (asked by Clément, 2026-10-19; updates D186, D188, D220)

- Clément: « Leave » is for a group, a channel, a space, a thread; a direct
  message is not a room of two people but a direct message, so it is
  **deleted** (« Delete chat », the action of D186: its history hidden for
  the user alone). The red row of its info and the menu of its row in the
  list say « Delete chat » and ask « Delete this chat? »; neither offers
  « Leave chat » any more.
- From 769 px the info is a column beside the conversation (D220): its
  « Message » tile had nothing to open and is gone. Below 769 px, where the
  pane shows alone, it stays and brings the conversation back.

## D226. A message of 1 to 3 emoji alone is drawn big (asked by Clément, 2026-10-19; updated by D499)

- A text message made only of 1 to 3 emoji (spaces allowed; a skin tone, a
  ZWJ sequence, a flag or a keycap counts as one) is drawn at 48 / 40 / 32 px
  for 1 / 2 / 3 emoji, without bubble colour, shadow or tail, as WhatsApp and
  Element do (`countJumboEmoji`, `MessageBubble.jumboEmoji`). The time, the
  « edited » label, the quote and the reactions stay.
- Never for an attachment, a place, a poll, a notice, an unreadable message,
  a `/me` or a question of the assistant.

## D227. The image viewer is full screen; videos play muted in the timeline (asked by Clément, 2026-10-19)

- The image viewer was a `large` dialog (a card with an image at most 80 vh
  high). It is now a full-screen dialog (`fullScreen`): it covers the whole
  viewport, over the app bar and the panes, image as large as fits. Arrows,
  Escape and the focus are unchanged. No button for the browser Fullscreen
  API: the dialog already fills the page, and the frame of Twake Space may
  lack `allow="fullscreen"`.
- A video in the timeline starts on its own, **muted**, in a loop and
  `playsInline`, while it is on screen (IntersectionObserver), and pauses
  off screen. Under `prefers-reduced-motion: reduce` it does not start. Its
  controls stay: the user unmutes or pauses there. Only a video already
  downloaded and decrypted (the blob URL of the preview) is played, so
  autoplay costs no extra bandwidth and no encrypted media is fetched for it.

## D228. The search of the room list finds messages, and marks the words (asked by Clément, 2026-10-19; updates D147, D21)

- Two letters typed in the search of the room list also look in the messages
  this device has read (the local index, D21, the use case of Spotchat; the
  index never leaves the device). They show in a section « Messages » under
  the contacts: the room as name and avatar, the author and the excerpt
  (cut around the first match) with the typed words in bold, the date.
  At most 20, asked 250 ms after the last letter.
- A row opens the room at that message (`?event=`) with the words in the
  address (`?q=`): the message is highlighted as for any jump and its text
  marks the words too (RichText `highlight`: never inside a spoiler). The
  search of the room and Spotchat set `?q=` the same way; clearing the
  search drops it with `?event=`.
- Analytics: `room_list_message_opened` (never the text).

## D229. Several messages stay pinned, even pinned at once (asked by Clément, 2026-10-19; updates D75)

- Clément: « On devrait pouvoir pin plusieurs messages ». The list of
  `m.room.pinned_events` already held several, and the bar already shows one
  at a time (a click shows the next, « Pinned message 2 of 3 »), the list
  icon and the info list them all, each bubble shows its pin. What lost a
  pin was two changes sent at once (two members, two clicks before the
  first answered): both read the same list and the second overwrote the
  first.
- `MatrixPins.savePinned` now runs the changes one after the other, each
  from the list the previous one wrote. Unpinning one keeps the others.

## D230. A row of the room list takes the colours of NavItem of twake-mui (asked by Clément, 2026-10-19)

Clément: « Suis les couleurs de la library twake mui », « primary, secondary,
tertiary ». The row keeps its layout and takes the colours of `NavItem`,
`NavLink`, `NavText` and `NavDropdown` of twake-mui:

- the name in `text.primary`, the lines under it in `text.secondary`;
- the selected row: the grey `action.selected` (in place of the light blue of
  the mockup), `action.focus` on hover, its name in `primary.main`, in the
  full and the reduced view (the name goes back to `text.primary`, D241);
- the chevron of a space in `text.primary`; « + » and « … » stay the
  `IconButton` of twake-mui.

## D231. The menus of a room hold less, and open on a right click (asked by Clément, 2026-10-19; updates D186, D188)

- Clément: « afficher que report, room info, leave room ; no media, no go to
  date, no share link, no notifications ». The « … » of the header of a
  group holds Report, Room info, Delete chat and Leave room (what « More » held, now
  the main menu), plus « Video call » for a
  channel (its only way to start a call, D197). Media, Go to date, Share
  link and Notifications are in the info panel (D188, D162); the assistant
  invitation is there too (D27).
- A direct message keeps the person's equivalents: Contact info, Report, Block
  user, Delete chat (D186). « Add to contacts » stays the banner's.
- « Retire l'option low priority » : the menu of a row of the list no longer
  files a room in Low priority (the section stays for rooms filed so by
  another client, and the bulk bar is unchanged).
- « Le right clic doit trigger le context menu » : a right click on a row opens
  its menu at the pointer; the « … » button stays the way in for the
  keyboard.

## D232. Create takes the place of the room list while the open room stays; one row for people; no « Browse public groups »; quiet scroll bars (asked by Clément, 2026-10-19; updates D187, D202)

Clément: « Pas la même tile de contact entre la création de contacts et page
contact », « je dois pouvoir créer un groupe tout en restant dans une room »,
« Retire le bouton Browse public groups », « cache ça » (the « Channels of the
space » header), no constant scroll bar on the filter chips or the messages.

- Create from a room opens `/rooms/:roomId/new[/:kind]`: the room stays in the
  centre, the Create page and the group steps replace the room list (back
  arrow). Without a room, and inside Twake Space, `/new/...` is unchanged.
  After creating, the new room opens.
- The contacts of Create and of « Add people » are the `ContactRow` of the
  Contacts tab; in the group step it carries the tick.
- The button and dialog « Browse public groups » are removed (reverses the
  button of D202; the public directory is still found by the room search).
- The header « Channels of the space » with « Mark all as read » and « New
  channel » is gone from the info of a space; « New channel » stays on the
  card of the space (D170).
- The filter chips are one line scrolled by dragging (no scroll bar); the
  message list shows its scroll bar under the pointer only.

## D233. The right panel: generic Message icon, e-mail under More, in-panel search, file download, Edit on a person (asked by Clément, 2026-10-19; updates D188, D162)

- The Message tile (info and profile) draws a generic speech bubble
  (`ds/icons` `ChatBubble`), not the logo of the Chat app.
- « Send an e-mail » is no tile any more: it is an entry of the « More » menu
  of the info of a direct room and of the profile of a person.
- The Search tile turns the panel into the search of the room: arrow back,
  round field with the focus, results, « No message matches » when none. The
  advanced search (author, date, files) is hidden for now (`SHOWS_ADVANCED`
  in `RoomSearch`), its code stays.
- Each row of the Files tab has a download icon button with its date above.
- « Edit » on a person: another person of the address book of the user is
  renamed there (ToM `PUT /_twake/addressbook/:id`, `display_name` only: ToM
  stores no e-mail or phone on a contact, they are the person's own). One's own
  profile has no write path in Chat (D18, no Matrix profile edit): « Edit » opens the
  common settings of Twake, when the well-known names them. A person outside the
  address book has no « Edit ».

## D234. The hover of a message: reply and « … »; fixed reactions; right click under the pointer; forward to several (asked by Clément, 2026-10-19; updates D171, D183, D201, D74, D164)

Clément on the dev build:

- **Hover toolbar**: Reply first, then « … ». Forward leaves the hover (it
  stays in the menu). The blue assistant button leaves the hover too: « Ask
  my assistant », « Email », « Task » and « Meeting » (D201) are items of the
  « … » menu, in the section of Forward / Copy / Report. **To discuss with
  Clément**: where the assistant action belongs. It is still never offered
  inside Twake Space (D164) nor in the room of the assistant.
- **Reactions of the menu**: the fixed row ❤️ 👍 👎 😂 😮 😢, never the recent
  ones, then the chevron that opens the whole emoji picker. The picker keeps
  its « recent » tab.
- **Hover**: no change of background under the pointer; the zone that shows
  the toolbar is the same (the bubble, its avatar and reactions).
- **Right click**: opens the menu of the « … » at the pointer
  (`anchorReference="anchorPosition"`), everywhere on the message, links
  included (a link has « Copy link » in the menu). Only a selected text keeps
  the menu of the browser, so that it can be copied. The keyboard path stays
  the « … » button.
- **Low priority** is not an item of the message menu; nothing to remove
  there (the room row menu is the object of another change).
- **Forward**: the dialog lists the conversations as rows of people (avatar,
  name) with a checkbox; several can be ticked, « Forward » sends the
  message(s) to each, one conversation after the other. The targets are the
  same as before (no space, no replaced room, no direct room whose peer left,
  not the current room, no GIF to a room with GIFs off). The notice names
  every target.

## D235. Direct invitations are accepted, rooms are centred, the banner, the sound (asked by Clément, 2026-10-19; updates D186, D153)

Clément: « On doit avoir l'auto-acceptation des DMs, donc quand on nous envoie
un DM ça doit s'afficher comme un nouveau message »; empty states centred both
ways; « Utilise la banner de la library twake mui »; push notifications play
« le même son que sur le Twake Chat Flutter actuel ».

- An invitation to a direct room (`is_direct` in the invite) is joined at once
  by `acceptDirectInvites`, run by `LiveUpdates` at start and on each update.
  Never from a person the user ignores or blocked (D186), never a space. The
  Flutter client has no such rule: it lists the invitation. A new direct room
  reads as unread: the receipt the SDK invents at the join of the user
  (their last own event) is ignored (`ownReadEventId`), so the messages
  before the join count.
- `EmptyConversation` (empty room, empty broadcast, assistant onboarding, D153)
  is centred horizontally and vertically over the conversation area, as
  `EmptyState` is.
- `ds/Banner` (Library Twake « banner », which twake-mui 12 lacks) replaces
  `ActionBanner`: the action (icon and text button) centred, a close button at
  the right. « Add to contacts » uses it; closing it hides it until the room
  is opened again. Drawn from the screenshot of Clément: the Figma component
  node was not read.
- The sound of a new message is the one of the Flutter client
  (`public/message.ogg`, `WoodenBeaver_stereo_message-new-instant.ogg`),
  played by `BrowserNotifier.playSound`, once for a burst (1.5 s). Browsers
  ignore the `sound` of the Notification API: it plays only while a tab of the
  app is alive, never for a push shown by the worker with the tabs closed.
  It follows the existing rules: the sound setting of the device, the
  notification level of the room, and no sound for the room on screen. The
  sound setting stays off by default.



## D236. « Edit » is a view of the right panel, with the roles in « Permissions » (asked by Clément, 2026-10-19; updates D104, D109, D139, D146, D178, D192)

Clément: « Le clic du edit ne doit pas afficher une dialog mais changer le right
panel », « avec bouton Done »; « Assistants suggestion et gifs doit être dans
le EDIT mode »; « pas de assign role depuis la liste des membres »; « un delete
btn qui s'affiche » on hover.

- « Edit » replaces the info in the panel (`RoomEditPanel`): back arrow, title,
  « Done », the avatar with a pen, Group name, Description, Encryption (turned
  on for good, never off, never with a public room, D187, D203). A direct chat
  shows the Encryption switch only. « Done » saves, the back arrow drops the
  changes.
- Under them, the per-room switches of the owner: assistant suggestions
  (D139), GIFs (D146), public page (D178), Scribe (D215). The info keeps the
  description and the share link.
- « Administration » › « Assign roles » opens « Permissions »: every member
  with a role on the right. The creator is « Owner », fixed; the others have a
  menu Admin / Moderator / Member / Read only (levels 100, 50, 0, and the one
  below `events_default`, as D109; no « Read only » in a broadcast channel,
  where nobody posts). Admin asks first, as « Make owner » did.
- The button « Add Admins/moderators » opens « Assign roles »: pick members,
  then Moderator or Admin; each lists, read only, what it can do, taken from
  the power levels of the room (`fetchActionLevels`), not from a fixed table.
- « Danger zone » › « Leave this chat » ends the Edit view.
- The members list holds no more action on roles (Make owner / moderator /
  member, Make read-only): roles change only here. « Ban » and « Transfer
  ownership » stay in its « … » menu. Removing a member is a delete button on
  the right of its row, shown on hover and on focus, always without a pointer.

## D237. « New folder » in place of « New space » in the room list, one chip per folder (asked by Clément, 2026-10-19; updates D187)

Clément: « le bouton New space ne doit pas être New space mais NEW FOLDER avec
nom du folder et ensuite sélection de chats ou groupes etc pour les regrouper,
et avoir un chip en plus dans ces filtres ».

- The folder icon at the top of the room list opens a dialog: the name, then
  the chats, groups and direct messages to put in it (a tick each), « Create ».
  A Space is still made from the Create page (`/new`, « New Space »): only
  the shortcut went.
- Each folder is an extra chip after the filters; it shows only its rooms. A
  right-click (or the menu key) on the chip opens « Rename folder » and
  « Delete folder ».
- Storage: Matrix user tags `u.<name>` of `m.tag` on each room. The app
  already reads `m.tag` per room (favourites), so sliding sync brings them,
  and other Matrix clients understand them. No account data needed.
  A folder exists as long as one room holds its tag: a folder needs one room
  at creation, and deleting one removes the tag from its rooms (the rooms
  stay). Rename adds the new tag and removes the old one on each room.
- Spaces are not put in a folder (a space is a card, D170).


## D238. The search of the room list is in sections: Groups, Direct messages, Messages, Global (asked by Clément, 2026-10-19; updates D147, D228)

- While something is typed, the list shows only the titled sections that have
  rows: « Groups » (spaces and channels matching by name), « Direct messages »
  (people matching), « Messages » (the local index, D21, D228), « Global »
  (the people of the directory, ToM `searchContacts`, D11), then the public
  channels to join. Pins, low priority and the folding of sections do not
  apply to a search. Nothing found keeps the « No results » text.
- « Global » is not filtered by the direct rooms already open: a person who
  has one is in the list twice, as in D147.

## D239. « Edit » on one's own profile changes the name and the picture in Chat (asked by Clément, 2026-10-19; updates D233, D18)

- As the Flutter client does (`settings_profile`, `UpdateProfileInteractor`):
  « Edit » on one's own profile (the right panel and Settings › Profile)
  opens a dialog with the picture (pick, or remove) and the display name,
  saved through the Matrix profile API (`setDisplayName`, `uploadContent` +
  `setAvatarUrl`; an empty `avatar_url` removes the picture).
- Each field is offered only if `/capabilities` allows it (`m.set_displayname`,
  `m.set_avatar_url`, allowed when the server says nothing). When both are
  refused, « Edit » keeps going to the common settings of Twake, as D233 had it.
- E-mail and phone stay read-only (not editable in Flutter either), and
  nothing is editable on another person: the rename of a contact of the
  address book (D233) stays.
- The name and picture of the user are read from the Matrix profile
  (`useOwnProfile`, then ToM, then the id): after a save the profile, the
  account menu and the people queries are read again, and the sync brings the
  new member events to the messages.
- Port `OwnProfile` (`MatrixOwnProfile`, served by the shared worker), use case
  `profile.saveOwnProfile`, events `own_profile_saved` and
  `own_profile_save_failed` (never the name nor the picture).

## D240. The sound is on by default and plays in the background; only auto-accepted direct rooms start unread (asked by Clément, 2026-10-19; updates D235)

Clément: « Activer le son par défaut : oui »; the unread change of D235 « comme
tu veux »; « Le son de notification doit être joué même en background ».

- The sound setting of the device is on by default. A save made before this
  decision holds the old default (off) without a choice: it reads as on. The
  save now records `soundChosen`; once the user touched the setting, their
  value, off included, stays.
- Unread (updates D235): the receipt the SDK invents at the join of the user
  is ignored only in a direct room (`m.direct`), where the join is the
  auto-accepted invitation (`ownReadEventId`). In any other room the history
  before a join counts as read, as before D235.
- The sound does not look at the visibility of the page: it plays for a room
  the user is not looking at (`isRoomOnScreen`), page hidden, another tab
  focused or window minimised. Inside Twake Space a hidden frame leaves the
  notification to the push worker (`isShownByWorker`) but plays the sound. The
  audio element is unlocked at the first click or key (`BrowserNotifier`), as
  browsers allow no sound before one.
- Ceiling: with no tab of the app open the push worker shows the notification
  alone. A service worker cannot play a file, so the sound is the one of the
  system, which plays it because the notification is explicitly `silent: false`
  (`public/push-sw.js`, `BrowserNotifier`). The Flutter sound cannot play there.

## D241. The selected row and the marks of a search keep AA contrast (2026-10-19; updates D228, D230)

axe failed on two colours drawn by the batch of 2026-10-19:

- the name of the selected row, `primary.main` (#006bd8) on the grey
  `action.selected`, is 4.18:1. It stays in `text.primary`, bold as before;
  the grey selection of `NavItem` is kept;
- the mark of a search (`ds/Highlight`, and the same in `RichText`) tinted
  `warning.main` at 30 %, which left the text under 3:1 on some rows. The
  tint is 15 %; the text keeps its colour and the bold.

## D242. One « Edit » for a direct message; a search lists low-priority rooms; e2e write `m.direct` under a lock (asked by Clément, 2026-10-19; updates D233, D236, D238)

Four e2e failures after the batch of 2026-10-19.

- **« Edit » of a direct message** had two meanings: D233 renamed the contact
  (a dialog), D236 turned the encryption on (the Edit view). With the person in
  the address book only the first showed, and the encryption switch of a DM
  was out of reach. Now a DM has one « Edit », the Edit view of D236: the
  contact name (only when the person is in the address book; the picture stays
  the person's) and the Encryption switch (while off). The pen stays while one
  of the two can change. The profile of a person (D233) keeps its dialog.
- **Search and low priority** (D238): a search ignores pins and low priority,
  but the room list kept low-priority rooms out of the search sections, so a
  match in low priority found nothing. Every match is now in its section.
- **E2E**: the helpers that write `m.direct` of alice or bob read, then write,
  from several spec files at once, and lost rooms (a DM shown as a group, a
  left DM with a composer). They take a lock shared by the files.

## D243. Header icons at the size of the list, a generic e-mail icon (asked by Clément, 2026-10-19; updates D237)

- The assistant, New folder and Create icons of the « Discussions » header (and
  « Add contact » of Contacts) were 24 to 32 px, bigger than the icons of the
  list. They are 20 px, as before D237.
- « Send an e-mail » and the e-mail of a contact showed `Mail`, the coloured
  app icon of Twake Mail. They show `Email`, the plain envelope of
  twake-icons, as the other actions of the panel.

## D244. Messages never move under the pointer; the banner of Library Twake; room for the count of « Assign roles » (asked by Clément, 2026-10-19; updates D234, D235, D236)

- **Scroll bar**: the timeline showed its scroll bar on hover only by giving
  it a width then: on a desktop with a mouse the messages moved by its width
  at each hover or right click. The bar keeps its place
  (`scrollbar-gutter: stable`) and only its thumb shows on hover.
- **Banner** (D235): it was the info `Alert` of twake-mui, teal in the theme.
  The banner of Library Twake (node 435:274) is the neutral grey of the theme
  (#1d212a at 5 %), so `ds/Banner` draws that bar, with the action centred
  and the close « x » at the right as before. twake-mui still has no banner.
- **Assign roles** (D236): the member count and the arrow at the end of the
  row were stuck together; the end of a panel row spaces them by 8 px.

## D246. Room list header, rows and icons (asked by Clément, 2026-10-20; design review V2 of Swann; updates D98, D191)

Swann's items 7, 8, 9 and 14.

- The room list header holds the folder and the « Create » actions only: the
  assistant button is gone. « My assistant », « Activate my assistant » and
  « Recover my assistant » (D98, D152) live in Settings › Assistant
  (`ui/MyAssistantSetting`), which shows when ToM answers for the assistant or
  the suggestions. Once its room exists, it stays pinned at the top of the
  list.
- « Create » is the `edit_square` icon of Library Twake, in a primary icon
  button, in place of the pen.
- A row of the list has the 48 px avatar of Figma (32 px under a space);
  name in the primary text colour, preview and time in the secondary one;
  the pin, mute and kind icons use the `action.active` token (the
  « action/icon » of the library). The selected item of the bottom bar is the
  primary blue on the `action.selected` pill, as Figma.

## D247. Row menu with Mute and Pin, selection mode with a cross (asked by Clément, 2026-10-20; design review V2 of Swann; updates D225)

The « … » menu of a room row gets Mute / Unmute, and its favourite item
becomes Pin / Unpin. In the room list a favourite already shows as a pin, so
Pin is the favourite tag (`m.favourite`), not a second action.

- Mute / Unmute calls `setNotificationLevel` (`none` / `all`), as the
  selection bar does; the muted icon of the row follows the room list cache.
- Leave and Delete chat draw their icon in the colour of their label (the
  error colour): the icon takes `currentColor`, not the grey of the library.
- The selection boxes are twake-mui checkboxes, checked in primary. Their
  input is disabled: the row is the control, and a focusable input in it
  fails the axe rule `nested-interactive`.
- The selection bar closes with a small × icon button (named « Done » for
  screen readers) in place of the « Done » text button; its actions are
  primary text buttons and Leave stays red, disabled when a direct message
  is ticked.

## D249. Room info tabs on paper, Activity text colours (asked by Clément, 2026-10-20; design review V2 of Swann; updates D75, D179)

- The Members / Media / Links / Files tabs and their content sit on the
  `background.paper` of the theme, apart from the grey info area above them
  (`info-tabs-surface` in `InfoPanel`). Selected tab and primary buttons keep
  the primary colour of twake-mui.
- Activity rows follow Library Twake 18798-2695: the author in the primary
  text colour, the action, time, room and quoted message in the secondary one
  (set by `sx`, as the `color` prop of a caption was drawn primary), the
  action at weight 400.

## D250. Create forms, settings rows and dialog buttons as twake-mui (asked by Clément, 2026-10-20; design review V2 of Swann; updates D75, D187)

- **Create** (items 2, 3): « Create » and « Next » are the contained primary
  button of twake-mui, without the 100 px corners of `PillButton`. `FlatDialog`
  and `FlatFields` (12 px corners, grey flat fields) are removed: the dialogs
  are the twake-mui `Dialog` and the fields keep their idle neutral border,
  primary on focus.
- **Create page** (item 4): as the Figma node 18782:29071, each entry is a
  48 px round icon, primary on primary light (no more green, brown and grey
  tints). « New broadcast » stays (D187); the Figma has « New contact »
  instead, which the contacts below already cover.
- **Settings** (item 5): the icon and the label of a row are the primary text
  colour, the chevron the `action.active` colour.
- **Dialog buttons** (items 6, 21, 22): one pattern in every dialog, as Library
  Twake: a text « Cancel » and one contained primary action (error colour for
  a destructive one). « New poll » had an outlined Cancel; « Before the call »
  keeps « Encrypt the call » as the secondary action, now outlined, beside the
  contained « Join the call ».
- **Destructive** (item 20): every destructive label and icon already uses
  `error.main` of the palette; no hard-coded red remains but the unread dot of
  the tab icon (`NotificationsWatcher`, a canvas that cannot read CSS variables).

## D251. The message field and the assistant follow Library Twake (asked by Clément, 2026-10-20; design review V2 of Swann; updates D167, D164, D234)

From the typing bar of the Twake Matrix mockups (« Input typing bar », « Typing
Bar web ») and « Bubble message »:

- **Message field**: corners of 22 px (was 24), the edge is `divider`
  (`border/main`, was a darkened secondary text), the text 17 px
  medium on 24 px; the field and the send and microphone button stay 48 px
  (buttons of 40 px inside, D167), `primary` blue. Buttons inside the field keep their 24 px icons
  (the mockup has 20). Rest of D167 (16 px around, 8 px before the button)
  stands.
- **Sender name** of a bubble: `primary.main`, 12 px medium, 0.5 px spacing.
- **Yes / No** of an assistant question: the default outlined button of
  twake-mui (primary, round), no longer grey and small.
- **Assistant avatar**: a light gradient of the primary colour with the
  outlined AI icon in `primary.main`, in place of solid blue and white.
- **« Ask AI »** is the label of the message menu item (still never inside
  Twake Space, D164). The hover already shows Reply, not the assistant (D234).
- Not done: the quoted-reply indicator. Library Twake and the Matrix mockups
  have no quoted reply to copy, so the 3 px primary bar stays until Swann
  sends its design. (Replaced on 2026-11-27 by the ghost bubble of
  D???.)

## D253. A larger room-type badge on the room list avatars (asked by Clément, 2026-10-20; updates D191, D246)

- The badge telling the kind of a room (space, channel, public, broadcast,
  voice) on its avatar in the room list is 20 px with a 12 px icon, in
  place of 14 px and 9 px: those sizes were set for the 32 px avatars of
  D191, and stayed tiny on the 48 px avatars of D246. Same corner, same
  colours.

## D254. The Activity row is drawn as a Contacts row (asked by Clément, 2026-10-20; updates D179, D191)

- Measured in the browser, light and dark: the avatar (48 px, 16 px from the edge, 4 px from the top), the padding and gap of the button were already those of a Contacts row. The name line was 24 px high and the room line 16 px; both now take the line height of the Contacts row (18.4 px and 15.8 px), so the text sits as in Contacts.
- The Activity row has no separate person kind (unread, mention, reaction, thread, saved all use the one `ListRowButton`), so it does not use `ContactRow`. Its height still grows with a quoted message.
- `activity-row-aligned.e2e.ts` keeps the two rows aligned.

## D255. Dialog cleanup and a hidden timeline scroll bar (asked by Clément, 2026-10-20; updates D75, D109)

- **Deleting the message of someone else** (moderator): a plain confirmation
  (title, text, Cancel / Delete), no reason field; the message is redacted
  without a reason. The report dialog keeps its reason.
- **« Go to a date »** leaves the « More » menu of the room info. The date
  filter stays in the advanced search of the room.
- **Timeline scroll bar**: hidden (`scrollbar-width: none`), wheel, keys and
  touch still scroll. The `scrollbar-gutter: stable` of PR 496 still moved the
  messages on hover. The e2e `message-stable` checks that the bar takes no width.

## D256. One people picker for Add members, Assign roles and the Create flow (asked by Clément, 2026-10-20; updates D75, D187, D208)

Clément: for adding members the dialog must show the contacts with their
photos and the search field, and this component must be shared and reused
everywhere, following the Figma design.

- **`ui/PeopleSelect`** is the one picker (Figma « Add people », D208): the
  people picked as chips inside the search field, then the people given to it
  A to Z (`ContactSections`, the row of the Contacts tab), a filled tick at
  the end of a picked row. The data source is the caller's: it passes the
  people already filtered by the query it owns.
- **Add members** lists at once the address book of the user, the members of
  the space, and (from two letters) the directory of ToM; a Matrix id typed
  in full is offered. The hint « Type at least two letters » is gone.
- **Assign roles** uses it over the members of the room (those whose role may
  change), listed before anything is typed.
- **New group** (« Add people ») and **new direct chat** (single pick, the
  field of `PeoplePicker` is gone) use it over the contacts.
- Test ids: `{prefix}-search`, `-option`, `-picked` (`add-member`, `assign`,
  `create-people`, `create-person`).
- The Figma file lists only its cover page to the tools here, so the node was
  not read again: the existing « Add people » mockup is followed.

## D257. Create a contact by hand, invite a friend with a personal link and QR code (asked by Clément, 2026-10-19; Notion comparison)

- « + » of the Contacts header opens « New contact »: a Matrix id (checked
  with `parseMatrixUserId`) and a name, written to the ToM address book
  (`app.contacts.addContact`, already used by the profile). Absent without
  ToM. It replaces the old « + » that only focused the search (the search
  still invites by e-mail or phone).
- The share icon of the same header, and « Invite a friend » in the profile of
  the Settings, open `InviteDialog`: the matrix.to link of the user
  (`userPermalink`; Chat opens it as a direct conversation, `parsePermalink`),
  as a QR code (`ds/QrCode`), a text with « Copy link » and, where
  `navigator.share` exists, « Share ». Events `invite_link_copied` and
  `invite_link_shared`.
- Not done: the list of sent invitations is « Not on Web » in the Notion
  comparison; the old `contacts.sent` section stays as it was.

## D258. An audio file gets a player; one sound at a time (asked by Clément, 2026-10-19; Notion comparison)

- An `m.audio` that is not a voice message (an mp3 sent as a file) used to
  show as a file chip. It now shows `ds/AudioPlayer`: play / pause, a slider
  to seek, the time, the speed (1×, 1.5×, 2×, 0.5×, in the order of the
  Flutter client) and the download. Over 20 MB (`MAX_PREVIEW_BYTES`) it stays
  a file chip (`isPlayableAudio`).
- One sound at a time, voice messages included: playing one pauses the one
  before (`ds/playAlone`), as the Flutter client does.
- Analytics: `audio_played`; the download is `attachment_opened`.

## D259. Animated images play by themselves only if the user wants it (asked by Clément, 2026-10-19; Notion comparison)

- A switch « Autoplay animated images » in Settings > Appearance, kept per
  user in the account data `app.twake.chat.autoplay` (`{ enabled }`), so it
  follows the user on every device. As in Flutter, one switch.
- Without a choice saved, it follows `prefers-reduced-motion`: reduced
  motion means no autoplay.
- Off, a GIF of the timeline (single message or album tile) shows its first
  frame; a click opens the viewer, which plays it. Videos already wait for a
  click. WebP and APNG are not covered.

## D260. The selection bar pins or unpins all the ticked messages at once (asked by Clément, 2026-10-19; Notion comparison; completes D183)

- The bar of the message selection mode (D183) gets « Pin », or « Unpin »
  when every ticked message is already pinned. One `m.room.pinned_events`
  update holds all of them (`savePinned` takes a list of messages), in
  timeline order.
- Offered only when the user may send that state (`RoomPins.canChange`).
  The event is `message_pinned`, with `count`.

## D261. A Personalization section and a dialog at the first visit (asked by Clément, 2026-10-20; updates D32, D190, D192)

- The settings section « Appearance » is now « Personalization » (same route `/settings/appearance`). It holds the theme, the language, the layout (compact or airy), the order of the room list (by category or most recent first), the chat background, the text size, the alignment of the bubbles, the clock, shades of grey and « Do not disturb », which moves there from Notifications.
- The first time the web app opens in a browser, once signed in, a dialog asks for the layout, the order of the room list and the theme. Each choice applies at once; « More options » opens the section, « Done » closes it. It never shows again in that browser (`twake-chat.personalized` in the storage of the browser), nor inside Twake Space, whose frame draws no app bar.
- By category, a « New messages » section comes first, to keep the grouping without missing new messages, with the rooms and direct messages that have unread messages, newest first; they leave their own section while unread. A channel of a space stays under its space.
- The compact view is now in between: 32 px avatars (24 px under a space) and tighter rows, but the last message and its time still show (updates D190, which showed the name and the count only). No separate avatar size: the compact view is the way to smaller avatars. The avatars of the messages stay 32 px.
- The info of a room: the paper of the tabs goes down to the end of the side pane, so a short member list leaves no grey under it.
- Chat background: the Figma gradient (default), none (the paper of the theme), ocean, sunset, forest: CSS gradients, each with its dark version. Offered only while the theme does not come from the common settings, as asked. None inside Twake Space (D99).
- Shades of grey for colour blindness: `filter: grayscale(1)` on the root element.
- Not done: the paddings of the room list (the compact view already reduces them) and a larger text size (« Large » already exists). The design waits for the review of Swann.

## D262. Three fixes from the feedback of 2026-10-20 (asked by Clément, 2026-10-20; updates D170, D187)

- The user is never one of their own contacts: the Contacts screen and the
  people of the Create page leave out the account itself, which the address
  book of an organisation lists (a conversation with oneself does not open).
- The card of a space (D170) sits in the middle of the conversation pane,
  not at its bottom near where the composer would be.
- A contact renamed with « Edit » in the info of a direct room shows under
  that name in the info: the name the user gave in their address book wins
  over the Matrix name there. Only for a person the user added to their
  address book (the people of the organisation keep their Matrix name).

## D263. Picker, picture, highlight and folders after the feedback of 2026-10-20 (asked by Clément, 2026-10-20; updates D237)

- The emoji picker no longer shows the name of the emoji in focus under
  the grid; the search by name stays.
- In the info of a person or a room, a press on its picture shows it across
  the pane, up to the header, its name and last activity (or member count)
  on it, as the Telegram reference; a second press brings the round picture
  back. Only when there is a picture, never for the assistant.
- The message a search result or a link led to (`?event=`) is
  highlighted for 2 s, or until the next press (D693); a search match stays while the bar is open.
- « New folder » (D237): a search field above the chats to put in it, and
  no chat without a name, which could not be told apart.

## D277. The children of a space are not fetched again at each sync (asked by Clément, 2026-10-20; fixes D202)

« Dans le right panel dans edit les toggle se réactivent ou se
redésactivent tout seuls. » The GIFs switch of a channel failed with
« The server did not accept the request » and went back: Synapse answered
429. The room list asked `/hierarchy` of every space of the user at each
sync (the sub-spaces of D202 were refreshed with the account), thousands of
requests an hour for an account with a dozen spaces, until the server rate
limited every request of the user, the state of the switches among them.
The children of a space now keep their stale time of one minute, and are
fetched again by their screen and after a join, as the address book.

## D264. The attachment dialog uses the round field of the room composer (asked by Clément, 2026-10-20; updates D89, D136)

« When sending images as gallery or individual files, replace the "caption" field with the main round input field, similar to the chat room, with a send button and an icon to open the file picker. Remove the other buttons and add a "X" to close the modal window. In the field, change the placeholder to "Add caption." »

- The dialog under the files holds the `Composer` of the room (`plain`: no wallpaper; `allowEmpty`: a file may go without a caption), with its « + », emoji button, mentions after « @ » and round Send button. Enter sends and Shift+Enter goes to a new line, as in D136.
- The « + » of the field picks files of the computer and adds them to the dialog (a gallery of several images, as in D89).
- Cancel and the old Send button are gone. An « X » (named « Close ») at the end of the title closes the dialog and sends nothing.
- The placeholder is « Add caption » (the label « Caption (optional) » goes), in the seven languages.

## D265. The Message tile draws its icon like the others (asked by Clément, 2026-10-20; fixes D236)

« Les icônes sont vraiment bizarres, il y a un bug de taille, de couleur,
sur mobile »: the Message tile of the info of a room and of a person put
the bare SVG of its bubble in the tile, without the `Icon` of twake-icons
that gives the other tiles their size and the blue of the theme: it filled
the tile, in black. It now goes through `Icon` as Video, Search and More.

## D266. A video shows its first frame in the media of a room (asked by Clément, 2026-10-20)

« Missing video thumbnails »: the Media tab of the info of a room or of a
person drew a video as a grey tile with a play mark. It now shows the first
frame of the video under the mark, from the same file the timeline already
fetches and caches for the message (no thumbnail is sent with a video). The
cost: a video not yet shown in the timeline is fetched to draw its tile, as
an image is.

## D267. The pen on the picture of a room is a visible button (asked by Clément, 2026-10-20; fixes « broken icon button », D104)

- In « Edit » of the info of a room, the pen over the picture was a pale
  circle with no pen in it (the tester's « broken icon button »): a bare
  primary icon button, transparent, drew a blue pen over the edge of the
  photo, and only its hover tint showed. It is now
  the Fab of twake-mui, small and primary, the tinted round button meant for
  an action over a picture, kept named and with its tooltip.
- The end-to-end test asserts the button is not covered or clipped, its pen
  has a size and a colour other than its background.

## D268. A request to bring an assistant in notifies the other members (asked by Clément, 2026-10-20; fixes D132)

- The request is a state event (`app.twake.chat.assistant_request`), which no
  default push rule matches (`.m.rule.message` wants `m.room.message`) and
  which the client counted as no incoming message: the other member got no
  notification, in the app or with the tab closed.
- The client writes an underride push rule for it (`app.twake.chat.assistant_request`,
  type and `content.requested` true, action notify), as it does for the ring
  of a call (D106); a room set to « nothing » stays silent, and Synapse never
  pushes a user their own event. The push worker words it with
  `assistant_body` of the pusher.
- The open app tells it as a mention with its own text, never the text of the
  event (it has none).
- A request from someone else, still standing and not answered by the user,
  counts as one unread and one mention on the row and in the totals
  (`readMainState`), as a mention does. It stops counting when the user
  answers it (Oui / Non) or the room is read up to it: the read receipt
  points to the request, which is the latest event of the room while it
  waits.

## D278. Loading screen of the Flutter client, with its Lottie (asked by Clément, 2026-10-20)

Request: « Pour le loader au début, là c'est une sorte de circular avec truc
connexion : reprends le design de l'écran de loading de Flutter pour ce
loading state, et prends le lottie du repo Flutter pour le mettre sur la
version React. »

- The first loading state (session starting) is the Flutter splash: the
  page background, the Twake Chat animation (`public/lottie/lottie-chat.json`,
  identical to `assets/lottie-chat.json` of twake-on-matrix) 176 px in the
  middle, played once, and the Twake Workplace logo 210 px wide, 40 px from
  the bottom. No visible text; « Connecting to … » stays as the accessible
  status. It is the `background.paper` of the theme, so it also fits dark
  and the embed in Twake Space (same state).
- Player: `lottie-web` 5.13.0, light build (SVG renderer, no expressions;
  the file uses none), loaded by a dynamic import so the main bundle does
  not grow. Chosen over `@lottiefiles/dotlottie-web` (WASM, heavier) for a
  plain JSON file. With `prefers-reduced-motion` the last frame is shown
  still. The animation is `aria-hidden`.
- Other spinners of the app are unchanged.

## D270. The Space icon in place of the folder, and an illustration on the empty states (asked by Clément, 2026-10-20; design review V3 of Swann; updates D187)

- Item 9: « Replace the folder icon with the Space icon from the Twake UI library » (Library Twake 18833:19628). `@linagora/twake-icons` has no such icon, so its path is exported from Figma into `src/ds/icons.tsx` (`Space`). « New Space » on the Create page and the spaces of the parent list of the creation form use it. The folder of the room list stays: it files rooms in folders, it is no Space.
- Item 10: « Pick a conversation to start. » and « Pick a contact to write to them. » show the illustration of the Figma « no chat selected » (Twake [Matrix] 44070:46082, `public/images/no-chat-selected.svg`, a panda sitting in lotus), through the `image` prop of `CenteredState`. Same text as before.

## D271. A device nothing can unlock is led to the reset (asked by Clément, 2026-10-20; completes D269)

- The banner of an account without key backup and without secret storage
  no longer says « Create it from another Twake client », which no client
  can do: it says that no recovery key nor backup exists and offers
  « Reset », which opens the section where the reset is confirmed. Not
  inside Twake Space, whose frame shows the room alone.
- An account with a secret storage but no backup (set up by another client)
  is offered « Verify », as with a backup: the key or another device still
  unlocks it, and a reset would lose its history.
- The popup of the SSO opens in the tab the user last clicked or typed in,
  no longer in the last tab that called the shared client (a hidden tab
  polls too, and the browser blocks its popup).

## D272. The first-visit dialog goes step by step with a live preview, the Figma backgrounds only, the text size over the whole app (asked by Clément, 2026-10-20; updates D261)

« L'écran de personnalisation doit être étape par étape et il faut avoir une
vue en direct de ce à quoi ressemble le choix qu'on fait […] Les fonds
d'écran de conversation doivent être ceux du Figma, pas inventés genre
forêt etc. Quand dans taille du texte je mets grande, le texte ne passe pas
grand sur toute l'app en direct. »

- The first-visit dialog is large (full screen on a phone) and asks one
  thing per step: layout, order of the room list, theme (« Step n of 3 »,
  Back, Next, Done; « More options » stays). Beside the choices, a preview
  drawn with the real room rows and section titles on made-up rooms shows
  airy or compact rows, a flat list or titled sections, in the theme
  chosen. It is inert and hidden from assistive technologies; each choice
  still applies at once.
- Chat background: the Figma gradient (default) or none. The invented
  ocean, sunset and forest gradients are gone; a stored one reads as the
  default.
- Text size: small, normal and large scale every size of text of the app,
  live: the type ramp of twake-mui and the `pxToRem` of its components are
  multiplied by 0.9, 1 or 1.15 in a theme nested under the one of twake-mui
  (`src/app/textScale.tsx`), and the text sizes the app sets itself in
  pixels go through `ds/rem`. Emoji, icons and avatars keep their size.
  Never a CSS `zoom` of the page: tried first, it opened menus and tooltips
  up to 90 px away from where they were asked. The bubbles have no text
  size of their own any more.

## D273. Encryption row only when it can be turned on, and the contact toast at the bottom centre (asked by Clément, 2026-10-20; updates D203, D236)

- Tester: « do not understand this option. If I can't edit it, we should [not]
  show it to me. When I can, let's show it. » The « End-to-end encryption »
  row of the « Edit » view (rooms and direct chats alike) shows only when the
  room is not encrypted yet and the user may send `m.room.encryption`. An
  encrypted room no longer shows a disabled switch there.
- Tester: « wrong place to display toast ». Clément: « as usual, in the center
  of the screen, please take a toast from the components ». On the Contacts
  page, « Contact added. » (and the other results: invitation sent, failures)
  show in the twake-mui Snackbar, bottom centre of the window, with a close
  button, no longer as an inline alert under the search field. It stays a
  polite status (`role="status"`).

## D274. The message menu follows the design review, the composer « + » shares its items (asked by Clément, 2026-10-20; design review V3 of Swann, items 4 and 6; updates D163, D171, D183, D201, D234)

- Item 4: « Apply transparency to the emoji toolbar's background only, … rounded corners, and center the context menu directly below it. » The toolbar card has a see-through background (the buttons stay opaque) and round ends; the menu is centred under it. « Select » uses the outlined round check icon of the library; the arrow of the toolbar is a chevron; « Delete » is last, in the error red.
- Order of the menu, with a line between groups: Reply, Copy message, Pin, Forward, Select / Start a thread, Edit / Ask AI, Send email, Create a task, Create a meeting / Copy link, Save, Edit history, Seen by / Report, Delete. An action the user cannot do stays absent.
- Item 6: the « + » menu of the composer is drawn by `MessageToolbarMenu`, as the menu of a message and of a room row: same icon size and font.

## D275. Room list rows: text colours, assistant as a regular row, bigger badge, shield (asked by Clément, 2026-10-20; design review V3 of Swann; updates D246, D253)

Items 1, 2, 3 and 5 of the review of Swann Maillard:

- « Use the primary text color for the channel name and the secondary text
  color for the subtext »: the name is always `text.primary` (selected or
  not), the sender, preview and time stay `text.secondary`.
- « Display the AI chat as a regular channel, using the same list item layout »:
  the assistant row keeps its place at the top but has the layout of any
  row (48 px avatar, no shimmering border, no special list size). Its avatar
  is the Figma « avatar IA » (18801:8656): light gradient, sparkle icon.
- « Increase the group, channel, and space icons … keep the grey icon inside
  at 14 px »: the badge frame stays 20 px (D253), its icon goes from 12 to
  14 px, in `text.secondary`.
- « Show a shield icon in encrypted chats »: a 16 px shield after the name
  (Figma 18827:12892, `verified_user`), named « End-to-end encrypted »,
  from `Room.isEncrypted`.

## D276. One picker for emoji and GIFs, the reply inside the composer (asked by Clément, 2026-10-20; design review V3 of Swann, items 7 and 8; updates D63, D146)

- Item 7: « the reply preview in the composer go out of the frame of the composer »: it sits inside the container of the composer, 4 px from its edge, rounded on every corner (no bar on the left).
- Item 8: « Emoji picker and gif picker combined »: the picker is 352 × 552 px, with the tabs « Emoji » and « GIFs » (pills) at the bottom; the search field at the top searches what the tab shows; one popover for both. The composer keeps the emoji button only, the GIF button is gone. Without GIFs (no proxy, or the channel turned them off, D146) there is no GIFs tab. The GIF dialog of D63 is now the GIFs tab; the reaction picker of a message has the new size and no tabs.

## D279. A reset cut after the new secret storage keeps its key (asked by Clément, 2026-10-20; review of D269 and D271)

- The SDK names the new key of the secret storage before it makes the key
  backup. A backup the server refuses then no longer loses that key: the
  reset hands it back (kept by ToM or shown), and the next verification
  makes the missing backup. Before, the account was locked by a key nobody
  had.
- A failure that is not the re-authentication reads « The server did not
  accept the request », no longer « Your identity was not confirmed ».
- The key of the secret storage that the sync does not bring back stops the
  reset, which puts the former one back, instead of going on with it.
- The popup of the SSO opens only in a tab the user clicked or typed in;
  a tab that just connected is never chosen.

## D280. The popup of a re-authentication opens from the click (asked by Clément, 2026-10-20; completes D269, D271)

- The reset of the identity failed with « the sign-in window was closed or
  blocked »: the browser allows a popup only a few seconds after a click,
  and the reset waits up to 10 s for the sync to echo the secret storage
  set aside, then asks the server, before the popup of the SSO opens.
- The confirm buttons of the reset and of signing devices out open the
  popup at once, blank; the SSO page of Synapse loads in it when the server
  asks. It closes when the server asked nothing, even when the screen that
  asked is gone, and no second one opens while one is open (the same name
  would load it blank again).

## D281. A typed recovery key makes the missing key backup (asked by Clément, 2026-10-20; completes D271, D279)

- D271 offers « Verify » to an account with a secret storage but no key
  backup (set up by another client). The recovery key typed there failed
  (`backup_not_ready`): the storage holds no backup key and nothing made one.
- A key typed on an account without backup now makes it
  (`createMissingBackup`), as the unlock with the key of ToM does after its
  wait. Never over a backup the server has, asked just before: a device
  setting up writes its backup a moment after its identity, and a reset
  would delete it (the roast of the change found that race).
- The device downloads the public keys of the identity before that step:
  a device just started has not, and importing the identity failed.

## D282. The reset keeps its new private keys through the proof of identity (asked by Clément, 2026-10-21; completes D269, D271)

- On the dev cluster a reset said « Your identity was reset », yet the
  secret storage held no identity and the device stayed « Not verified »:
  neither the key kept by ToM nor the typed one verified any device after.
  The crypto makes the new private keys, then asks the server to publish
  them, which asks for the proof (the SSO popup). Meanwhile the sync brings
  the identity the server still publishes, the old one, and the Rust crypto
  drops private keys that match no published identity. The storage was then
  built around an identity nobody holds, the backup unsigned.
- The reset keeps the new keys from before the proof (`exportSecretsBundle`)
  and puts them back once the server publishes the new identity, if they
  were dropped. Dropped before the proof: the reset fails and the old
  identity stays on the server, nothing lost.
- `reauthentication_failed` only when the server asked for the proof and it
  failed; a request refused otherwise is `request_failed`, never « the
  sign-in window was closed ».
- Before that, the device had a fresh keys store under its kept device id
  (D72): the server refused its one-time keys (400, « already exists »)
  every 30 s, and the reset with them. A store that is not the one the
  server knows for the device is abandoned at start, as a store whose key
  is lost (D218): signed out, and a new device signs in.
- `strandedReset.integration.spec.ts` runs the sequence of the cluster on
  the stack; `identity-reset.e2e.ts` the reset of the app and the unlock of
  the next device from the key kept by ToM.

## D284. The identity alert shows once, in plain words, and accepts in one press (asked by Clément, 2026-10-21; updates D75)

- The designer did not understand the same warning twice: a banner above the
  composer (« View ») and a card in Contact info (« Accept »).
- Only the banner stays. Its button is now « OK » and accepts the identity
  at once (`approveIdentity`); the card of Contact info is gone.
- The text says what happened: « X reset their encryption keys (new device
  or new sign-in). If you expected it, press OK. » The device is never shown
  as verified by this press.
- The banner also says why (asked by designer Bob, 2026-10-21: « why should
  I accept it »): the keys keep the messages private, so the user checks it is
  really that person, and asks them before writing when it was not expected.

## D285. The tabs keep the open room (asked by Clément, feedback of designer Bob, 2026-10-21; updates D182, D187)

- On a wide screen, Contacts, Chat and Activity of the bottom bar change the
  left pane only: with a room open, they go to `/rooms/:id/contacts`,
  `/rooms/:id/activity` and `/rooms/:id`, the room staying in the centre with
  its address (as Create does, `/rooms/:id/new/...`, D187). Before, they went
  to `/contacts`, `/activity` and `/`, which closed the room.
- On a narrow screen, one pane shows at a time: the tabs still replace the
  room with the list. Outside a room nothing changes.

## D286. A pinned space shows once, and no filter lists a space it should not (asked by the designer, 2026-10-21; updates D187, D238)

- A pinned space was listed twice: on top and in the tree. It now shows once,
  on top, with its channels; it leaves the tree. A pinned channel of a space
  keeps the documented rule (on top, naming its space, and in its space).
- A space is never a Broadcast: its posting power level made it look like one
  under that chip.
- The open room stays in « Unread » as Slack keeps it (reversed by D666), but a
  space is no conversation (D170): it does not.
- The rule of the chips is `isInView` (`src/domain/roomListView.ts`).


## D287. The requester cancels a pending assistant request (asked by Clément, 2026-10-21; completes D132)

- The card « You asked to bring your assistant… » has a « Cancel request »
  button while the request waits for the other member.
- It withdraws the request as the owner already does once the assistant is in
  (`requested: false` on `app.twake.chat.assistant_request`, no new
  protocol): the other member no longer sees it as pending. Nothing is kicked
  when the assistant is not a member yet.

## D288. The picture of a profile opens large (2026-10-21)

A press on the avatar in the profile pane (`?user=`, a member) shows it across the pane with the name on it, as in the room info; a second press brings it back. Not for the assistant. Feedback of Bob.

## D289 (2026-10-21): « New contact » asks first name, last name and Matrix ID

The mockup (« create new contact ») has First name, Last name and Username. ToM address book keeps one `display_name` per contact, so the dialog joins the two names; no e-mail or phone field is added, as ToM would not store it.

## D290. « Load earlier messages » only when a message waits behind (asked by Clément, 2026-10-21; completes D21)

- A new room, or one with a short history, showed « Load earlier messages »
  though nothing was left to load: the sync window can stop before the
  creation of the room and leave a pagination token, with only setup events
  behind it.
- Before the view says a room has older messages, `hasMessagesBeyond` asks
  the server for one message beyond the timeline (once for each token). None:
  the token is dropped, so the button, the reading back to a linked message
  and the search stop at once. A failed probe keeps the button.

## D291. A direct room no longer turns into a group, nor is made twice (asked by Bob, 2026-10-21; updates D75)

- A DM is a DM only through `m.direct` (or `is_dm` of sliding sync, itself read
  from `m.direct`). Every write to `m.direct` (new direct room, accepted
  invitation, repair of a room another client accepted) started from the local
  copy, which is empty until the sync brings the account data: the write then
  wiped every other conversation, which read as a group of two.
- Writes now start from the server copy (`getAccountDataFromServer`), merged
  with the local one. « Message » on a person also reuses the room of an
  `is_direct` invitation that `m.direct` lacks, instead of making a second one.

## D292. A changed identity is a line in the conversation, pinned again as it shows (asked by Clément, 2026-10-21; replaces the banner of D284, updates D75; updated by D386, 2026-10-23)

> Since D386 `watchMyAssistantKeys` trusts what twake-harness gives, not
> what ToM attests.

- The banner above the composer asked the user to accept something that never
  blocked them: matrix-js-sdk sends to a user whose identity changed unless
  that user was verified (`errorOnVerifiedUserProblems` is off).
- The new identity is pinned again (`approveIdentity`, the path of D284) as
  the line « X has new security keys (new device or new sign-in) » shows,
  after the messages, like the request card of the assistant. The identity is
  never marked verified.
- The line stays in the screen after the pin (`IdentityLines`), as the room
  no longer reports the person once pinned.
- The assistant of the user has no line and is not pinned here:
  `watchMyAssistantKeys` trusts only what ToM attests.

## D293. Status icons of a room row at 12 px (asked by Swann, 2026-10-21; updates D187)

The encryption, pin and mute marks beside a room name are 12 px, the icon size of the Twake UI library, so they no longer stand out. Their accessible names are unchanged.

## D294. One card for every empty area (asked by Swann, 2026-10-21; updates D186)

The empty channel of Twake Space, the pane with nothing selected and the new
chat card share one surface, radius and spacing (`emptyCardSx` in
`ds/EmptyConversation`), as the « Congratulations on your new chat! » card.
`EmptyState` and `CenteredState` (with an illustration) draw it too.
## D295. Own profile screen redone as the Twake profile page (asked by Swann, 2026-10-21; updates D239)

The own profile of the settings follows the Figma Profile page: avatar, name and Matrix id with a blue copy icon, a thin-outlined card of rows (Status, Invite a friend, Edit) with chevrons, then the e-mail and phone visibility as a card of rows where the chosen one ends with a blue check. No shadow, no heavy fill. The card (`ui/ProfileCard`) is local to this page: the shared settings layout belongs to another change. Behaviour is unchanged.
## D296. The people picker keeps its search in view; « Assign roles » lists every member (asked by Clément, 2026-10-21; completes D187)

- The search field of `PeopleSelect` is sticky at the top of the dialog
  (`Stack sticky`): it stays in view while the list scrolls, in every dialog
  that uses the picker.
- « Assign roles » lists all the members. Those whose role cannot change
  (`canChangeRole`: creator, same or higher level, invited) are greyed, not
  pickable, with their role at the end of the row, so the list is never empty.
## D297. No sender name or avatar in a one-to-one room (asked by Bob, 2026-10-21; updates D190)

In a direct room (`Room.kind === 'direct'`) the messages of the other person show neither their name nor their avatar, and the bubble no longer leaves a gap for the avatar: with two people the author is known. Groups, channels and broadcasts are unchanged (`MessageBubble` `isHideAuthor`, set by `MessageItem`).
## D299. The encryption switch is on the card of the contact (asked by Clément, 2026-10-21; design review V4 of Swann, item 9; updates D203, D273)

- Swann: « Add an Enable end-to-end encryption setting to the chat's contact information. Display it only when encryption is supported for that conversation. Use the Twake toggle component with brief helper text. »
- In the info of a direct conversation, under the card of the person, an « End-to-end encryption » switch shows when the user may send `m.room.encryption` (same rule as D273: never a public room). Turning it on encrypts the room at once; Matrix cannot turn it off, so the switch then stays on and greyed. Without the right, nothing shows.
- The helper text says encryption protects the messages from being read by others, that it is for good, and that the assistant stops reading the chat (a direct conversation starts in the clear, D203).
- The pen of a direct conversation now edits the name in the address book only; the switch of a group stays in its « Edit ».
## D300. The video of a message has three sizes and a banner slot (asked by Swann, 2026-10-21; updates D227)

The video of a message (`ds/VideoPreview`) keeps its place in the message and can become a compact player (floating, bottom right, above the composer), an expanded one (centred over a dimmed page, aspect ratio kept) or the whole screen (Fullscreen API on the box, a fixed box when the browser refuses). It is the same `<video>` in all four, only its box changes, so the position and the play state are kept. The resize buttons sit in a bar at the top of the player; closing the expanded or full screen returns to the previous size, Escape too.

The information banner (message and one action button, over the top of the video, clear of the controls) is a `banner` prop of the player; no message passes one yet, as the mockup does not say which information it carries.
## D301. The Archive page: outlined Rejoin pill, red trash icon to forget, dividers (asked by Swann, 2026-10-21; updates D76)

Swann's review V4, point 8, from the Figma « Archive » page. The behaviour
of D76 is unchanged (Rejoin, with the error when the room is closed; Forget
with a confirmation).

- Rejoin is a small outlined button; Forget is a red trash icon
  (`IconAction`, named « Forget » by its tooltip) beside it.
- Each archived room is a row with a divider.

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

## D303. Settings pages follow the hierarchy of Notifications (asked by Swann, 2026-10-21; updates D32)

Every settings page uses the layout of the Notifications page: the page title, bold section headings (`SettingsSection` in `src/ds/SettingsSection`), regular labels with their control first, a small muted helper (`SettingHelper`) under the setting it explains, sections 16 px apart and controls 8 px under their heading. The list of settings draws its icons in the secondary text colour, and the chosen item on the select state (`action.selected`) with the primary blue for icon and label.

## D304. Settings blocks 610 px wide, hover on the list, choices as cards (asked by Swann, 2026-10-21; updates D303)

On a wide screen the content of every settings page stays 610 px wide (`Stack maxWidth`), not stretched. The rows of the settings list get the hover background of the theme (`action.hover`). In Notifications and Personalization, each radio group becomes the selection list of the Figma: a card of rows with a blue check on the chosen one (`ProfileChoices` in `src/ds/ProfileCard`), with the same hover. Switches stay switches.
## D305. The icon of a destructive menu item is red too (asked by Swann, 2026-10-21; updates D154)

Swann's review V5, points 7 and 8.

- `ds/MenuAction` (the « … » menu of the room header) coloured the label of a
  destructive item (Delete chat, Leave) but not its icon: twake-mui colours
  the icon of a menu item with a rule of two classes, which beat the `sx` of
  the icon. The item now sets the colour of its icon itself.
- Focus border of text fields: no deviation in the app, every field is the
  `TextField` of twake-mui. The grey border seen on a focused field is
  twake-mui's: its hover rule (`.root:hover .notchedOutline`, `text.disabled`)
  has the specificity of MUI's focus rule and comes later, so a focused field
  under the pointer shows grey. To fix in twake-mui, not overridden here.

## D306. The folder chip has a « ⋮ » menu; Delete asks first and says it is done (asked by Bob, 2026-10-22; updates D237)

Bob (designer): « how to rename or delete folder? » The right click of D237 was
the only way in. Figma « Folders » (44037:20025):

- The chosen folder chip shows a « ⋮ » at its end; it opens the menu with
  « Edit » and « Delete » (icons, Delete in red). The right click and the menu
  key on the chip still open it. Other chips show no « ⋮ ».
- « Delete » opens a confirmation (« Delete this folder? », the chats stay
  where they are), then a snackbar « Folder deleted ».
- « Edit » is still the rename dialog (D237). Not done, shown by the design:
  the « Edit folder » page that also adds or removes the chats of the folder
  (name + ticked chats, Cancel / Save), and « Create folder » as a page
  instead of the dialog.

## D307. Add members row, Permissions button and checked rows per the Library (asked by Swann, 2026-10-22; updates D256)

- The « Add members » row of the members list follows « Contact list » of
  Library Twake: a light blue 48 px avatar with the person-add icon and a
  14 px medium label (`ds/AddRowContent`).
- In Permissions, « Add Admins/moderators » is the ghost button of twake-mui
  with the person-add icon, its former shadow kept (`ds/FabDock`).
- A row whose checkbox is checked also shows the selected state (grey
  `action.selected`), the checkbox staying checked (`ds/ListRow`).

## D308. « Create folder » and « Edit folder » are pages of the left column, with the chats ticked (asked by Clément, 2026-10-22; updates D237)

Clément asked for the rest of the Figma « Folders » (44037:20025) after the
« ⋮ » menu.

- « New folder » and the menu's « Edit » no longer open a dialog: a page takes
  the place of the room list, with the back arrow, the folder name, a search,
  the chats with a tick each, « Cancel » and « Create » / « Save ».
- « Edit » shows the chats already in the folder, ticked; unticking one takes
  it out, ticking another puts it in, and a new name renames the folder on its
  rooms. A folder needs one chat at least (it lives in its rooms' tags).
- Not drawn: the number of members under each chat (the room list entry does
  not carry it).

## D309. Several thread windows at once; the own camera as in a mirror (asked by Clément, 2026-10-22; updates D3 and D173)

- Opening a thread no longer replaces the window already open: each thread has
  its own window, side by side at the bottom right as the drafts of Gmail, the
  newest on the right. Each folds and closes on its own; opening a thread
  already open leaves its window as it is. Three at most: a fourth closes the
  oldest. On a phone, the folded ones stack at the bottom.
- In a call, the own camera tile is flipped left to right, as in a mirror and
  as Meet shows it; the others see the picture unflipped, and a shared screen
  is never flipped.

## D310. « Channels » folds like « Spaces » and « Direct messages » (asked by Clément, 2026-10-22; completes D37)

- In the list gathered by type, the « Channels » section has the same title
  expander as « Spaces » and « Direct messages »: folded, its rooms hide and
  their unread count shows on the title; the choice is kept on the device.
## D311. Icon discs follow the dark scheme (asked by Clément, 2026-10-22; updates D187)

- The round icons of the Create page and of the « Add … » rows (`ds/TintedIcon`)
  were the pale blue of the light scheme in the dark one: a pale disc with a
  pale icon. On the dark scheme the disc is the primary colour at 16 %, the
  icon the primary colour. `AddRowContent` draws the same disc.

## D312. A screen recording (.mov) shows as a video, not as a file chip (asked by Clément, 2026-10-22; updates D3)

- Cause: a video over 20 MB (the limit of images) was shown as a file to
  download; a .mov of 36 MB never reached the player.
- Videos now show inline up to 100 MB; images keep 20 MB.
- A file with no type, or `application/octet-stream`, takes the video type of
  its extension (.mov, .mp4, .m4v, .webm, .ogv, .mkv, .avi), when it is sent
  and when it is read: it goes as `m.video` with its size, width, height and
  duration, and a received `m.file` of that kind shows as a video.
- A video the browser cannot decode (a codec it lacks) falls back to the file
  chip.
## D313. A new folder is selected and confirmed by a toast (workshop Taya, Diana, Quentin, 2026-10-22; updates D237)

- After « Create » on the folder page, the room list shows « Folder created »
  (the same snackbar as « Folder deleted ») and opens the chip of the new
  folder as its view. Editing a folder does neither.
## D314. A new group is made in the centre, not in the left panel (asked by Taya, Diana and Quentin, workshop 2026-10-22; updates D208, D232)

Source: workshop Taya, Diana, Quentin, 2026-10-22, item 1.3 « Move the group
chat creation interface from the side panel back to the main, central panel ».

- `/new/group` and `/rooms/:roomId/new/group`: the two steps (« Add people »,
  « Create a group ») fill the main pane; the room list stays at the left.
  Reverses « in place of the room list » of D208 and D232 for the group.
  Opened from a room, the form replaces that conversation, which comes back
  with the back arrow.
- The Create page and the other flows (feed, space, broadcast, voice, direct)
  stay in the left panel, as D187 and D232 say: the workshop names the group
  only. `CreateRoomView` is the same component in both places
  (`isCreatedInMain`). Inside Twake Space the form already filled the main pane.

## D315. Every room starts its video call from the header, left of the search (asked by Clément, 2026-10-22; updates D197)

« Je veux le bouton de video call à gauche de la loupe dans la barre des
conv quand c'est possible de faire un call. » A channel no longer starts its
call from the « … » menu: the header of any room that takes a call (not the
assistant, not a space) has the camera button left of the search, as a
direct message had (D197). It shows only when the user may start the call
(may post) or a call is going on to join. Inside Twake Space nothing
changes: Space starts calls with its own button. The « Video call » entry
of the « … » menu is gone.
## D316. Personalization choices are cards, each with its own preview (asked by workshop Taya, Diana, Quentin, 2026-10-22; updates D261)

- Source: workshop Taya, Diana, Quentin, 2026-10-22, item 1.2: a radio list
  beside one preview becomes one card per option, side by side, the radio and
  label on top and the option's own preview below (`ds/OptionCards`); a click
  anywhere on a card chooses it.
- First-launch dialog: the density and room order steps use the cards
  (Airy shows larger rows, Compact smaller ones; by activity or by kind).
  The theme step keeps its radio list beside the live preview: a preview per
  theme would need a nested colour scheme.
- Settings, Personalization: the density and room order switches become the
  same cards (`density-*`, `order-*`); the other choices stay selection lists,
  having no preview.
## D317. Contact info: no Delete chat, chats in common, Share contact (asked by the workshop of Taya, Diana and Quentin, 2026-10-22; updates D186, D225, D231)

- Source: workshop Taya, Diana, Quentin, 2026-10-22, items 2.4 and 2.5. « Delete
  chat » leaves the contact info of a direct message and the « … » menu of its
  header (reverses D225 and the Delete chat of D186 for a direct message): it
  stays in the row menu of the chat list only. A group keeps the « Delete chat »
  of its header menu: its row has none, so removing it would remove the action.
- The contact info (`InfoPanel` of a direct message and `ProfilePanel`) lists
  the chats in common (rooms where both are members, the direct one excluded;
  a press opens the room) and has « Share contact »: the matrix.to link and the
  name to the Web Share API, copied where the browser has none
  (`contact_shared`).
- Not done: a wallpaper per direct chat. The wallpaper is a device setting
  (`displayPreferences`, D261); a per-room override needs a new room account
  data port through the adapter, worker and fakes, and the workshop leaves its
  priority open.

## D318. Activity is a bell in the chat list; « Create folder » is a round chip (workshop Taya, Diana, Quentin + Clément, 2026-10-22; updates D182, D285, D308)

- Activity leaves the bottom bar, which keeps Contacts, Chat and Settings. A
  bell (`ds/IconAction`, name « Activity ») takes the place of the « New
  folder » button in the header of the chat list. It opens the same route as
  the tab did (`/activity`, or `/rooms/:id/activity` with a room open, D285)
  and carries the mentions count of the tab (D182). Inside Twake Space there
  is no room list, hence no bell, as there was no bottom bar.
- « Create folder » is a round chip (circle, icon only, named « Create
  folder ») left of « All » in the filter chips (`ds/FilterChips`, `create`);
  it opens the page of D308.

## D319. Message navigation: Go to date back, a round « Jump to latest », jump to the beginning (workshop Taya, Diana, Quentin, 2026-10-22; updates D231, reverses the removal of « Go to a date » of 2026-10-20)

- **« Go to a date »** is back (`ui/JumpToDate`, `?date=`), as an item of the
  « … » menu of the header, for a channel and for a direct message. It left the
  info panel on 2026-10-20 (the menu was trimmed by D231; workshop: « Restore
  the Go to date button »).
- **« Jump to latest »** is a round filled arrow down (`ds/IconAction`) at the
  bottom right of the conversation, in place of the centred pill; same name,
  same unread count badge.
- **« Jump to the beginning »**: a second item of the same menu. It is a jump to
  1970-01-01 (`BEGINNING_DATE`): the history is read back, with no page limit,
  to the first message, which is shown as a linked one. Diana's upward arrow in
  the top right corner still needs validation (workshop): not drawn.

## D320. Only the own selfie camera is mirrored, not a back camera (asked by workshop Taya, Diana, Quentin, 2026-10-22; updates D309)

- Source: workshop Taya, Diana, Quentin, 2026-10-22, « video is displayed as mirrored ».
- The rule is one function, `shouldMirror` (`domain/call.ts`): the own
  camera tile, never a shared screen, never another participant, and never a
  camera that faces away from the user (`facingMode: 'environment'`, read by
  `LiveKitCallMedia` from the track settings). A webcam that reports no
  facing mode is a selfie camera.
## D321. The « Add people » step looks like the Flutter client's (asked by Clément, 2026-10-22; updates D187)

Source: Clément, 2026-10-22, the layout of the Flutter client. In
`PeopleSelect`: the search sits in the header row after the back arrow (`leading`),
the people picked are chips under it, then « Selected users: n » with
« Deselect all », then rows with the checkbox first, a large avatar, the name
(match in the accent colour), the Matrix id and the e-mail on their own lines.
The group step has no `PaneHeader` band any more (a hidden title keeps the h1).
The same component serves Add members, Assign roles and the direct chat: they
get the rows, the chips and the checkbox; the single pick (direct chat) has
no count nor « Deselect all »; only the group step has a back arrow.

## D322. A file going up shows in the timeline, with its progress, a stop and a retry (user feedback relayed by Clément, 2026-10-22)

Source: user feedback relayed by Clément, 2026-10-22: « When I upload a video
in the new chat, the progress bar is fine, but I prefer the current chat's
system: I see what I am uploading. Here it is a bit blind. »

- As in the Flutter client, every file confirmed shows at once at the end of
  the timeline, from the file itself: an image, the first frame of a video
  with a play mark, or the name and size of any other file. Its box has the
  size of the message it becomes (`fitPreview`), so the swap does not jump.
- The file going up carries a ring with its percentage; the files waiting
  their turn a ring without one. A × stops it: the upload is aborted in the
  worker (`cancelAttachment`, an `AbortController` on `uploadContent`) and no
  message is sent. Once the bytes are up, the message goes out anyway.
- A failed upload stays in place with « Not sent. », « Retry » and
  « Discard », as a failed message does; too large or empty files are dropped
  with their error, as before. Stopping or dropping one is
  `attachment_discarded`.
- The previews are object URLs, released when the bubble goes and when the
  pane closes. The linear bar under the timeline is now the GIFs' only.

## D323. « Edit » on the own profile goes to the common settings (asked by Clément, 2026-10-22; updates D239)

« Can we please have an edit button here that redirects straight to common
settings? » The Settings > Profile header has an « Edit » button, right of the
picture and name, whenever the well-known names the common settings of Twake
(`commonSettingsUrl`); it opens them in a new tab, and is hidden without them.
It shows even where Chat edits the name and picture itself (D239): the dialog
row stays, since it changes the same fields without leaving Chat. The picture
opens full size on a press, as in the info of a person (`HeroPhoto`).

## D324. Ending a call never rings the one who ended it (asked by Bob, 2026-10-22; updates D25, D108)

Bob (designer, 2026-10-22): after Alice ended a video call while Bob stayed in
it, Alice got an incoming call. It should simply end the call.

- Cause: the memory of the calls the user attended (`attended`) was purged
  whenever a poll found the room without a call, which happens right after
  joining, before the membership events reach the room. Once Alice left and
  Bob remained, the direct room rang her as a new call.
- The memory is no longer purged for the call the user is in.
- In a direct call, when the other person leaves (after having been in it),
  the one who stays leaves too: the call ends, nobody rings (as WhatsApp and
  Signal do). Waiting alone for the other to answer does not leave.
- A group call goes on when someone leaves, and the leaver is not rung.
- Ringing comes from the ring of a new call, never from someone who stays in
  a call the user attended. Analytics: `input` of `call_left` may be `auto`.
- The memory of attended calls lives in one app instance; a call left from
  another tab, frame or device rang the instance that stayed. The room state
  now says it: the empty call membership of the user is stamped when they
  left (`fetchLeftAt`); someone who joined the call before that stays in it
  and does not ring; one who joins after it is a new call.
## D325. Encrypted indicator: a key, not a shield (workshop Taya, Diana, Quentin, 2026-10-22; updates D275)

- The encrypted chat indicator keeps its place (after the name in the room
  list, the « Encrypted » switches of the create and info panels), but its
  symbol is the `Key` icon of `@linagora/twake-icons` in place of `Shield`.
  The security-key line of the identity change is unchanged.

## D326. Create and the folder pages take the main view, the room list beside them (asked by Clément, 2026-10-22; extends D314 to every flow; reverses D232 and the « in place of the room list » of D187 and D308)

Feedback: creating a new chat should not keep the current conversation on
screen; the whole flow belongs in the main view, not in the left column.

- The Create page (`/new`, `/rooms/<id>/new`), its steps (`/new/<kind>`) and
  « Create folder » / « Edit folder » (`/folders/new`,
  `/folders/edit/<name>`) show in the main view, 610 px wide and centred as
  the settings (`ds/MainColumn`); the room list stays on the left.
- The open conversation, its info and the profile pane give their place to
  the flow; back, Cancel or the end of the flow return to it.
- On a phone, the flow takes the screen, as a conversation does.
- Inside Twake Space nothing changes: the frame has no room list, the flow
  already took the frame alone.

## D327. « Seen » is a submenu of the message menu, not a dialog (asked by Bob and Clément, 2026-10-22; updates D274)

- Source: designer Bob (« closer to this flow », Telegram), Clément (« very
  useful in group chats »), 2026-10-22. The « Seen by » dialog is gone. The
  « … » menu and the right-click menu of a message have an item with the
  double tick, « N Seen », up to three stacked avatars of readers and a chevron.
  A press, the pointer or arrow right opens a submenu of every reader (avatar,
  name, the time of their receipt); a row opens that person's profile; Escape
  closes the submenu only.
- The item shows only when at least one other person has read the message (a
  direct chat shows 1). It sits in its own section just before the destructive
  group; the rest of the order of D274 is unchanged.
- The readers are fetched when the menu opens (`message_readers_opened` now
  fires then). `MessageReader` carries `avatarUrl` and `readAt` (the receipt
  may be on a later message: the time is when they last read).

## D328. Compact density shrinks every inner padding (asked by Clément, 2026-10-22; updates D261)

- Source: Clément, 2026-10-22. In Compact (D261) the settings menu, the
  Language field and the switches stayed big: only the chat list shrank.
- One context, `ds/Density` (`useDense`, `DensityProvider` in `app/main.tsx`),
  true in Compact from 769 px up; a phone keeps the normal size for touch.
  The ds components read it: list rows, menu actions, settings list and
  sections, profile rows, pane headers, filter chips; the switches and the
  language field of the settings use MUI `size="small"` and `dense`. No theme
  override. Targets stay at 24 px at least (WCAG 2.2). Dialogs keep their
  spacing.
## D329. The search of the people picker sticks flush under the dialog header (asked by Bob, 2026-10-22; updates D296)

A sticky block stops at the content edge of its scroller, so in a dialog the
24 px top padding of the twake-mui `DialogContent` stayed open and the rows
scrolled through it, above the search. `Stack sticky` now paints a band of
the paper above itself that covers that padding: nothing shows between the
header and the search, in every dialog of `PeopleSelect` (Add members, Assign
roles), light and dark.
## D330. A file with an empty body is drawn, not « cannot be shown » (asked by Clément, 2026-10-21; updates D54)

Feedback: a video showed « This kind of message cannot be shown here. ».

- The Twake Flutter client sends a file without a caption with `body: ""`
  and its name in `filename`. An `m.image`, `m.video`, `m.audio` or `m.file`
  with its `url` (or `file` when encrypted) is drawn whatever its body; its
  name is `filename`, else the body, else its kind (« video »).
- A message without `msgtype`, an empty text, or a file without its file
  keep the « cannot be shown » line.

## D331. Code block beside code in the formatting bar (asked by Clément, 2026-10-22; updates D35)

Feedback: the `<>` button wrote single backticks, where a code block was
expected; the code block button hid behind the arrow.

- The code block button joins the main formats, beside inline code, as in
  Slack: it opens the code card of D35 at once.
- Inline code shows as a chip in the field (D332).

## D332. Inline code as a chip in the composer (asked by Clément, 2026-10-22; updates D35)

Feedback: in the field, inline code should look as in Slack, not as
backticks around the text.

- The text of the composer is a field of our own (`ds/Composer/MarkdownField`,
  contenteditable), no editor library: inline code shows as a chip in the
  font of code, without its backticks. Bold, italic and the rest keep their
  Markdown visible.
- The Markdown stays the model, as in D35: the backticks stay in the page at
  a size of zero, so an offset of the text is an offset of the Markdown, and
  the formats, mentions, drafts and paste work on the same string.
- After the closing backtick the caret is out of the chip; → at the end of
  the chip steps out of it before moving, as in Slack.
- A paste gives plain text only; text dropped on the field is refused; a
  change of the chips empties the undo of the browser.
- Inline code is an orange block, as in Slack: orange text on an orange
  tint with an orange border. The code button on an empty selection opens an
  empty block with the caret in it, never two visible backticks; typing
  fills it (Clément, 2026-10-22: « le code inline affiche toujours les
  backticks », « bloc orange comme sur slack »).
- A sent message draws its inline code as the same orange block; a code
  block keeps the grey of D35 (Clément, 2026-10-23).

## D333. A pick clears the people search; « Add to contacts » shows a toast (asked by Quentin, 2026-10-22; updates D187, D186)

Sentry feedback (#570, #571).

- `PeopleSelect`, the one picker of people, empties its search once a row is
  picked, in every picker (new group, direct chat, Add members, Assign roles).
- Adding a person to the contacts, from the « … » of their profile or the
  banner of a direct message, shows « <name> added to your contacts » at the
  bottom for 4 s.
## D334. The image viewer is dark and never enlarges a picture (asked by Quentin, 2026-10-22; updates D227)

- Issue #576: in the light scheme the full-screen viewer was white, so a light
  picture had no edge, and a small picture was blown up blurry (the image was
  a flex item stretched to the width, then `object-fit: contain`).
- The viewer is dark in both schemes, as the video player (`data-theme="dark"`
  on the dialog: the dark variables of twake-mui, no colour of its own). The
  picture is centred in the space under the header, whole, at most its own
  size.

## D335. Each send of images is its own album (asked by Quentin, 2026-10-22; updates D89)

Issue #567: two images sent through Attach a few seconds apart were drawn as
one album, as D89 joined images of one person within a minute.

- Each confirmed send of the attachment dialog marks its files with one id in
  the content, `app.twake.chat.batch` (`Attachment.batch`). `groupAlbums`
  joins two images only when their batch is the same: two sends stay two
  bubbles, however close.
- Images without the mark (other clients, older messages) keep the rule of
  D89: the same person, within a minute, the same day.
- Inline code keeps its backticks in the field: the text stays Markdown
  (D35, no rich editor).

## D336. A link is previewed under its message, no longer on hover (asked by Quentin, 2026-10-22; updates the hover preview of 94f51a7 and D211)

Issue #568: a link sent showed its preview in the Links tab of the info but
not in the timeline, where it only showed on hover.

- The first web link of a message (not a person, a room or a message of the
  app, not matrix.to) gets its card under the text: picture, site, title,
  description, from the same request as the Links tab (`useLinkPreview`).
- Nothing while the homeserver is asked, nor when the page says nothing of
  itself (no title, description or picture): no empty card under every link.
- The hover preview is gone, as in Element, Telegram and the Flutter client.
- An encrypted room still never asks the homeserver about a link (D211).
## D337. « Groups » names the rooms without a space in the room list (asked by Clément, 2026-10-22, Quentin's issue #575; updates D37, D310)

Feedback: « New group chat » makes a room that the list then shows under
« Channels »: two words for one kind of room.

- The section of the rooms without a space is titled « Groups » (fr
  « Groupes »), as the search already does (D238); the preview of the
  Personalize steps follows. « New group chat » keeps its name.
- Its fold state keeps its key (`channels`): a folded section stays folded.
- The section of the search for the public rooms is « Groups you can join »
  (fr « Groupes à rejoindre », in place of the mixed « Channels à
  rejoindre »).
- The rooms of a space stay its channels (« Channels of the space »); its
  button « New channel » became « New group chat » (D368 below).

## D338. An upgraded room leads back to the history of the old one (asked by Clément, 2026-10-23, Quentin's issue #462; completes D223)

Since D223 the old room leaves the list once its replacement is joined: its
history was out of reach.

- The room reads `predecessor.room_id` of its `m.room.create`
  (`readPredecessorRoom`, `RoomInfo.predecessor`).
- At the start of its history, above the first message, it says « This chat
  continues an older one » with « See older messages », which opens the old
  room. That room opens at its end, which is its tombstone: no `?event=`, the
  tombstone is no message the timeline could scroll to.
- A user not in the old room gets what any link to such a room gives (D166):
  the offer to join.
## D339. A Drive shortcut is never sent as a file (asked by Quentin, 2026-10-23, issue #245; refs D200)

Twake Drive's picker offers a shared drive as its shortcut, a `.url` file
(linagora/twake-drive#4297), which Chat downloaded and sent as a file.

- The entries of the picker that are shortcuts (type
  `application/internet-shortcut`, or a name ending in `.url`; the picker
  sends no `class`) are left out of the files: never downloaded, never sent.
- Whenever one is left out, even beside files that go up, the conversation
  says « Shortcuts can't be sent as files; use « Send a link » » (D200).
- The card of a Drive file waits for its mockup.

## D340. Create and the folder pages take the whole width of the main view (asked by Clément, 2026-10-23; updates D326)

- The Create page, its steps (new group, feed, space, broadcast) and
  « Create folder » / « Edit folder » fill the whole main view beside the
  room list, with the usual padding of a page: no longer a column 610 px
  wide in its centre (`ds/MainColumn`). Feedback: « ça devrait prendre
  toute la page, pas juste en colonne au milieu ».
- The settings keep their 610 px blocks (D304).

## D341. The message keeps the frame of its video while it plays elsewhere (asked by Bob, 2026-10-23; updates D300)

When the video of a message becomes the compact, expanded or full-screen player, its place in the message shows the frame it left on (drawn once on a canvas, never a second `<video>`), not an empty box. Back in the message, the video covers it again.
## D342. The attachment dialog shows a frame of each video (asked by Bob, 2026-10-23; updates D264)

« When I upload a video, there should be a static preview image in this
window »: the dialog showed images only, and a video (a `.mov` screen
recording) left it with its title and the caption field.

- A video shows a frame of its first tenth of a second, from the file itself,
  where an image shows (one large, several as squares), with the play mark
  of the bubble it becomes. It never plays in the dialog.
- A video the browser cannot read (no picture) shows its name and size
  beside a camera icon.
- The title stays on one line; a long file name ends with « … ».
## D343. The top of the left column is the same in every tab (asked by Clément, 2026-10-23)

Going from Contacts to Chat, the title, the buttons and the search moved:
each tab drew its own top (the room list ignored the compact view, Activity
had a larger search).

- One component, `ds/SidebarHeader`, draws the title (22 px), the actions
  (small icon buttons, or a small text button) and the search (small size)
  of Chats, Contacts, Activity, Settings and a folder page.
- The title row is 56 px high, 48 px in the compact view, whatever it holds:
  the height of the header of the room beside it. The search follows 4 px
  under it, 16 px from the sides.
- Switching tabs keeps the title and the search at the same pixels, in both
  densities and both themes.
- Its action icons are outlined, as the bell and the pen of Chats: share and
  add a contact no longer use the filled icons (asked by Bob, 2026-10-23).
## D344. Poll texts stop at 150 characters (asked by Bob, 2026-10-23; updates D54)

- The question and each answer of a new poll take 150 characters at most:
  the fields stop there (a paste is cut), a counter « 132/150 » shows under
  a field from 130 characters, and `readNewPoll` refuses a longer text.
- A poll of another client with longer answers stays readable: each answer
  shows three lines at most, cut by an ellipsis; its whole text stays the
  name of the button and shows on hover. Feedback: answers of Lorem Ipsum
  paragraphs grew into huge rounded blobs.

## D345. A pinned reply opens in its thread (asked by Bob, 2026-10-23; updates D3)

A message pinned from a thread shows in the pinned banner and list of the room like any other. A click on it opens the window of its thread (`?thread=` and `?event=`), scrolled to the reply and highlighted, each time; the conversation of the room stays where it is. A pinned message of the room still scrolls the room to it.
## D346. Ownership from « Edit »: transfer below room v12, add an owner from v12 (asked by Bob and Clément, 2026-10-23; updates D95, D248)

« How do I transfer ownership of a group or channel? I couldn't find it »
(Bob): the action of D95 lived in the « … » menu of a member, which is gone
and stays gone. Clément: « faut peut-être qu'on le mette dans Modifier ».

- The « Edit » page of a group, channel or space shows, under
  « Administration », one ownership row for its owner, never for a direct
  conversation (`ownershipAction`).
- Below room v12, for the sole owner: « Transfer ownership », as D95 (one
  `m.room.power_levels` event, the member to 100, the owner to 50; since D680: 80).
- From room v12 (MSC4289), where a creator stays owner for good and nothing
  can be handed over: « Add an owner », with that reason under it. It sets
  the member to 100 as « Admin » of the permissions does; the creator stays
  owner (`canAddOwner`: an owner of a v12 room not managed by Twake Space).
- The row opens the one people picker (`PeopleSelect`, single choice) over
  the joined members, the owners greyed, then a confirmation: red for a
  transfer, primary for an added owner.
## D347. A bare domain is a link (asked by Bob, 2026-10-23; updates D175)

A message « facebook.com » showed as plain text, without link or preview.

- An address without `http(s)://` or `www.` is a link when its ending is a
  known one (facebook.com, linagora.com/path, bbc.co.uk), as in Slack and
  WhatsApp, and opens as `https://`. D175 kept them as text so that
  « file.txt » or « e.g » would not become links: they still do not.
- The endings are a short list in the code, not the public suffix list
  (41 kB gzipped). Those that are also file extensions (md, sh, py, rs, pl,
  so, zip, mov) stay out, so that README.md or run.sh is no link; a domain
  after « @ » or « / », a version number and a word inside a code span stay
  text.
- Its https address is the one previewed under the message and listed in
  the Links tab (D211 still: no preview in an encrypted room).
## D348. Folders as in Telegram: Settings › Folders, kinds of chats, exclusions, colour (asked by Clément, 2026-10-23; updates D237, D308, D313, D318)

A colleague, relayed by Clément: « check in Telegram logic how to create and
situate "folder". It's very good and flexible. And you can change colours like
we do in Drive ». Clément: « retire la bulle avec l'icône dedans au début des
folders ».

- The round « Create folder » chip left of « All » (D318) is gone. Folders are
  made and managed in Settings › Folders (`/settings/folders`), also reached by
  « Edit folders » in the « ⋮ » menu of a folder chip.
- Settings › Folders: the folders in their order (emoji or folder icon in its
  colour, name, number of chats, chevron to its page), « New folder », drag a
  row or use its menu (Move up, Move down, Delete) to reorder or delete, and
  « Recommended »: one folder per kind of chat (Direct messages, Groups,
  Channels, Bots) with « Add », offered while no folder takes in exactly that
  kind. Telegram's « New » (unread) is not offered: the Unread chip is there.
- The folder page (D308) adds: an emoji beside the name, « Included chats »
  by kind (direct = a direct chat whose peer is not a bot; bot = `@bot_` /
  `@hermes_`; channel = a Broadcast or a room where only moderators post;
  group = any other room; a space is in no folder), and a colour among the
  Drive palette (`COLORS` of twake-mui), shown as a dot before the name on the
  chip, never as the colour of the text (several fail AA in one scheme). The
  chats are listed ticked when in the folder: ticking one not of an included
  kind picks it (its `u.<name>` tag, D237); unticking one of an included kind
  excludes it. A folder holds a chat picked or a kind: it may have no tag.
- The rules are evaluated at each read of the list: a new direct chat lands in
  a folder of direct messages by itself.
- Storage: the tags of D237 stay for the chats picked one by one (other
  clients read them). The order, emoji, colour, kinds and exclusions are in
  the account data `app.twake.chat.folders` (`{ folders: [{ name, emoji?,
  color?, include?, exclude? }] }`, in order). A folder only the tags know (made
  before) comes after them, by name, with no rule. Deleting a folder takes its
  tag off its rooms and its entry out.
- A folder made from Settings returns to Settings: the toast and selection of
  D313 are no longer reached.
- Not done: Telegram's invite link of a folder, and « Show folder names in the
  chat list » (a line of folder names on each row of the list).
- The `ColorList` of twake-mui gives its dots no name and no checked state
  (axe); `ds/ColorDots` is a radio group over the same `COLORS`.





## D350. The public link sits under the description; the cover and colour of the public page move to « Edit », the colour a dot of the palette (asked by Bob and Clément, 2026-10-23; updates D178; updated by D388, 2026-10-23)

> Since D388 the service of the pages, not ToM, draws the page from
> `page_style`; a read-only page shows no pressed reactions, and visitors
> no longer react.

Bob, in the info of a new Broadcast: « What's that? Do we need that? »,
then « can we have public link next to description », then « color picker
doesn't work; can we move color picker to the edit mode ».

- **Info**: the link of the public page is a « Public link » row in the
  card of the description, under a line, with a copy button, beside
  « Share link » when the room has an address (as Telegram). The info keeps
  the requests to follow a Broadcast, nothing else of the page.
- **Edit**: under the switch « Public web page », a « Public page » group
  for whoever may change the settings, while the room has a public page
  (any room, D178, not only a Broadcast): one line that says what it is
  (« Anyone with the public link, under the description, can read the
  posts of this channel on the web, without an account »; visitors may
  also react and report, D122), « Change the cover image », and « Colour of
  the page ». Each choice is saved at once, as the switches beside it.
- **Colour**: no longer the native colour input. It saved only when the
  field lost the focus: closing the panel with the field still focused, or
  leaving the picker of the browser open, saved nothing, and the colour
  came back after a reload. It is now a row of dots, `ds/ColorDots` (the
  folder colours, D348) on the Drive palette of twake-mui, laid out as the
  colour picker of Figma (Twake [Matrix] 37196:22613): 48 px dots (40 px
  compact), a tick on the picked one in a colour legible on it, the label
  above. The palette stays the Drive one, not the pastels of that mockup:
  ToM draws the cover, the borders and the pressed reactions, white text
  on them, in this colour. The folders take the same look. No « none » dot
  here: the stored format cannot clear the colour.
- **Format**: unchanged, the hex of `accent_color` in
  `app.twake.chat.page_style`, which ToM reads as `--accent` of the page
  (read at most once a minute). A colour picked before, outside the
  palette, is kept and shows no dot ticked.
## D351. Names stop at 100 characters (asked by Bob, 2026-10-23)

- Every name the user types takes 100 characters at most (`MAX_NAME_LENGTH`
  of `domain/text.ts`): their own name, a contact (new, renamed), a group,
  channel, feed, broadcast or space, created or edited. The field stops
  there (a paste is cut) and shows the counter of D344 (« 92/100 ») from 80
  characters; the use cases refuse a longer name (`name_too_long`). A new
  contact keeps a first and a last name of 100 each; joined past 100, it is
  refused.
- « Add to contacts » keeps the Matrix name of the person cut to 100.
- Folders keep their 60 characters. A longer name from another client
  stays as it is: rows and headers cut it on one line.
- Feedback: a group named with a Lorem Ipsum paragraph filled its info.

## D352. Four more arrivals, from a second animation pass (asked by Clément, 2026-10-23; updates D34)

A pass of « find animation opportunities » (method of Emil Kowalski) kept
four places that popped in or swapped at once; the rest of D34 stands.

- The dark bar of ticked messages (`ds/SelectionBar`) pushes the
  conversation down: it arrives from 4 px above, 150 ms.
- The « offline » banner pushes the whole frame down, rarely: it arrives
  from 8 px above, 200 ms.
- The tick of a row picked in a list (`ds/CheckCircle`) grows from
  `scale(0.6)`, 125 ms, on a press only: a row drawn ticked with its list,
  or scrolled back into view, does not move (`useHasChanged` of
  `ds/motion.ts`).
- The icon of the round button of the composer, mic or arrow, grows from
  `scale(0.8)` in 100 ms when it swaps (seen tens of times a day, so barely
  a motion); the composer drawn with its room does not move.
- Turned down: the pinned, ongoing call and « add contact » banners (drawn
  with each room, they would move at every switch), the exit of the yes/no
  answers (nothing waits for an exit), the card of a space (opened as
  often as a room).
## D353. Long names from other clients are cut; no role select in a profile (asked by Bob, 2026-10-23; complements D351, updates D236)

Bob: a group named with a whole Lorem Ipsum paragraph (made by another client,
before the 100-character limit of D351) filled « Chats in common » on twelve
centred lines and hid its avatar; « I think we don't need to display the role
selector in the common groups block ».

- A row shows a room or person name on one line, cut by an ellipsis, the
  whole name on hover (`title`) and in its accessible name, as the room list:
  every `PanelAction` of the info and profile cards, « Chats in common », the
  rooms of Forward, the archived rooms, the « @ » and « / » suggestions of
  the composer.
- « Chats in common » uses the rows of the room list (`ListRows`,
  `ListRowButton`): the room avatar, then its name, at the sizes of the
  density (`roomAvatarSize`), in a flush card (`PanelSurface isFlush`).
- The name under the avatar of the room info and of a profile, and on the
  large picture, stops at three lines with an ellipsis (`HeroName`); a word
  with no space breaks anywhere.
- The profile of a person opened from a group no longer has the « Role »
  select under its cards (there since the profile's first version): roles
  change in « Assign roles » and « Permissions » of Edit (D236). The profile
  shows the role read only.

## D354. The built-in filters are folders: ordered, renamed, deleted; « All » stays first (asked by Clément, 2026-10-23; updates D348, D187, D109)

Clément, on Settings › Folders: « cette page dossier devrait permettre de
trier, modifier, supprimer ceux par défaut autre que "Tout" ». As in Telegram,
« All chats » is fixed and everything else is a folder.

- Unread, Broadcast, Direct, Spaces and Favourites (the chips of D187 and
  D109) are listed in Settings › Folders among the folders of the user, in one
  order, which the chips of the list follow. « All » is no folder: always the
  first chip, not listed, never moved or deleted.
- A built-in is moved (drag, Move up / Move down), edited (name, emoji,
  colour) and deleted like any folder. Its rule stays its own: its page shows
  it as a line under « Included chats », without the kinds or the chats to
  tick. Its default name follows the language; only a name the user typed is
  kept. Its chip keeps its value (`room-view-unread`…) and gets the « ⋮ » menu
  of a folder.
- A built-in deleted is offered under « Recommended » with « Add », which puts
  it back last. Deleting it touches no tag.
- Storage: the same account data `app.twake.chat.folders`, an entry `{
  builtin, name?, emoji?, color? }` at its place among the folders, `{
  builtin, hidden: true }` once deleted. A built-in the account data does not
  know (none saved yet, the content of D348, a built-in added later) shows
  first, in the order of the chips before: an account that never touched its
  folders sees the same chips as before. Older clients skip these entries
  (they have no `name`).
- Left as is: « Recommended » still offers « Direct messages » (direct chats
  but the bots) while the built-in « Direct » (every direct chat) is there.
## D355. One set of tiles for a person everywhere (asked by Bob, 2026-10-23; updates D188)

Bob: « There's some new set of actions here. Could you please make the
action set standard everywhere? » The profile of a member opened from a
group showed « Send a message / Video / Mention / More », the info of a
direct room « Message / Video / Search / More ».

- A person has the tiles of the info of a direct room, wherever the
  profile opens (a group, a direct room, Contacts): **Message / Video /
  Search / More**, same labels, icons, order and size (`ds/PanelTile`,
  the one row of both panels).
- **Message** opens or starts the direct conversation. **Search** searches
  in it: from a group it opens that conversation with its info on the
  search (`?search=1`, as `?call=start`); in the direct room itself, the
  search of the room takes the place of the profile.
- **Mention** moves into **More**, first, before the e-mail and the
  contacts; More is no longer disabled outside a direct room.
- D197 holds: in the direct room with that person, no Message and no
  Mention.
- The info of a room keeps its own set (D188, D189), on the same tiles.
- The tiles follow the density (D261): less padding in the compact view.
- Bob: « When I'm in DMs and open your profile, I see your role. We don't
  need to show the role in DMs ». The role (read only, D353; a menu where it may change, D727) shows only for
  a member of a group, channel or space: not in a direct room, nor where
  there is no room (Contacts).

## D356. The notices of a conversation share one bar (asked by Clément, 2026-10-23; updates D132, D186, D193)

- Under the header of a conversation, the notices take one bar,
  `ds/BannerStack`, in place of a band each: the most urgent shows, « 1/3 »
  and ‹ › (« Previous notice », « Next notice ») page through the others.
  Each keeps its own buttons (Remove, Invite mine, Add to contacts) and its
  close « x »; closed, it gives its place to the next. All take the neutral
  grey of the banner of Library Twake and one height, 48 px (40 px
  compact, D261).
- Order: a failure (removing an assistant), then the assistant that reads
  the conversation, then the refusal of yours, then « Add to contacts ».
- Not in that bar: the pinned message, the ongoing call and the search
  (state of the room, below it); the replaced room (in place of the
  composer); the identity changes and the requests of an assistant (in the
  timeline); the security of the device (above the whole screen).
- Feedback: three bands stacked above the pinned message in a direct
  message (refused assistant, assistant at work, add to contacts).

## D357. One room with the assistant; chats in common without stray conversations (asked by Bob, 2026-10-23; updates D291)

- Feedback: the contact info of Bob's assistant listed eight « Assistant de
  bpodvalnyi » under « Chats in common », each a room of Bob and the bot.
- Cause: until D291 every write to `m.direct` wiped the others. The room with
  the assistant then read as a group of two, and the next « Ask my assistant »
  or « My assistant » made a new one. Two holes stayed after D291: a room
  whose other member was not loaded yet (sliding sync loads only the senders
  of the last events) and a room the other member left (an assistant does on
  /delete) were both passed over for a new room.
- Now `saveDirectRoom` reuses the latest direct room the user is in: one where
  the person is not loaded counts when the room holds two people; in any other
  they are invited back (they left, or their leave is out of the sync), and
  the room written to `m.direct`. A new room only when there is none, or the
  invitation fails. The rooms the user left are not reused: an invite-only
  room cannot be joined again.
- « Chats in common » leaves out, besides the direct room, a room of the two
  of them alone that is empty or named after the person (a stray
  conversation), and lists the latest first. The row itself (last activity,
  member count, long names) is left to the work on long names.
- Rooms made before stay. Each can go with « Leave » in its info; no cleanup
  runs from the app.

## D359. The channels of a space are rows, as « Chats in common » (asked by Bob, 2026-10-23; updates D353)

Bob, in the feedback room: the channels in « Space info » were text with an
« Open » button, no avatar; « It should be the same type of block as the
list of common chats. Same styles: avatar and name. Clickable. Can be opened
without a button ».

- The channels of a space are a titled card « Channels of the space » with
  the block of « Chats in common » (`ui/ChatRows`): the room avatar (from the
  hierarchy of the space, `SpaceChild.avatarUrl`), its name on one line, the
  whole row opens the channel. No « Open » or « Join » button: a channel the
  user is not in is joined, then opened, by its row. The member count is no
  longer shown, as « Chats in common » shows none.
- A space with no channel shows no card.
- The Space landing card lists no channels: nothing changes there.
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
## D361. The fields of a form in a centred column of 680 px (asked by Swann, decided by Clément, 2026-10-23; updates D340)

- Feedback (Swann): on a large screen « New broadcast » ran its fields and
  its button across the whole main view, and the eye travelled from one edge
  to the other. A column of 600 to 700 px, centred.
- Decision (Clément): the page keeps the whole width of the main view
  (D340): its header, its background and its lists (contacts A to Z, the
  people of a new group or a direct message, the chats of a folder). Only
  the fields of a form (picture, name, description, switches, choices) and
  its buttons go in a centred column of 680 px at most (the value Swann
  confirmed), `ds/FormColumn`;
  « Create » ends at the right edge of that column.
- Where: every create form of the main view (group « Create a group »,
  feed, space, broadcast, voice) and the « New folder » / « Edit folder »
  page (fields and Cancel / Save). Below 680 px nothing changes.
## D362. The picture of a linked page, whole and at its shape (asked by Bob, 2026-10-23; updates D336; updated by D508, 2026-10-30)

- Feedback: « can we have also image in preview: title, description,
  image », showing Telegram's card of a GitHub link.
- The card already showed `og:image` (the copy Synapse keeps, `mxc://`), but
  asked a 640×640 crop: a wide picture (GitHub, news sites: 1.91:1) came
  cut to its middle square, then cut again to the card.
- Now the picture is asked whole (`scale`), on top of the card, at the shape
  the page gives (`og:image:width`/`height`, 1.91:1 when unsaid), never
  taller than 200 px (cover), as Slack and Telegram. The room is kept before
  it loads.
- The Links tab keeps its small square picture beside each link.
- The missing picture could not be reproduced on dev (Synapse answers the
  picture and its thumbnail): a page whose picture Synapse could not fetch
  still shows title and description alone.
- An encrypted room still asks nothing of the homeserver (D211).

## D363. The button of a space that creates a group says « New group chat » (asked by Bob, 2026-10-23; updates D337, D170)

Feedback: « New channel » on the card of a space opens the group creation
screen; the button should name what it creates.

- The button of the space card (`ui/SpaceLanding`) reads « New group chat »
  (fr « Nouveau groupe »), the label of the Create page (`create.new.group`);
  the key `space.newChannel` is gone.
- « Channels of the space » keeps its name: it lists every room of the
  space, broadcasts and voice rooms too. The broadcast and feed entries are
  unchanged.
## D364. A PDF opens in the viewer (asked by Bob, 2026-10-23; updates D334)

- Feedback: « It would be nice to be able to view PDFs ». A PDF was a chip
  that downloaded it.
- Now its chip (a file icon, « Open ») opens the viewer of the images: dark,
  full window, its name, download and close. The browser's own PDF viewer
  shows it in a frame of the file, decrypted in an encrypted room; no
  library added. A PDF is known by its type or its `.pdf` name.
- Where the browser shows no PDF (`navigator.pdfViewerEnabled` false: phones),
  the chip downloads it as before.
- The CSP lets the app frame its own `blob:` URLs (`frame-src`): without it
  the frame stays empty. The file is typed `application/pdf` only for this
  frame; a download keeps its opaque type.
- No first-page picture in the bubble; the Files tab still downloads.

## D365. A contact nobody answers to never holds the Contacts list (asked by Bob, 2026-10-23)

- Feedback: « I broke the contacts section — created a user with a wrong
  matrix id and everything froze ». The id was `@twake:ssdsd.com`: right by
  the grammar, but no homeserver answers at that domain.
- Cause: opening the contact asks Synapse to create a direct room and
  invite them; Synapse creates the room, then waits on the remote server
  (136 s measured on the e2e stack) before it answers 502, leaving an empty
  room behind. Meanwhile every row of the list was disabled.
- Now a new direct room first asks for the person's profile: 404 (nobody)
  or 5xx (their server cannot be reached, about 10 s) makes no room and
  answers `unknown_user`; a hidden profile (403) still makes it. Only the
  row being opened waits. The toast says « No account answers to … » and,
  for a contact the user added, offers « Delete » (the edit dialog changes
  the name only).
- « New contact » checks the grammar of the spec (a localpart of printable
  ASCII but « : », a host name or an IP, a port) and adds the « @ » to
  `name:server`. It saves an id nobody holds yet; the toast says so on
  opening.

## D366. A video in the timeline plays only when the user starts it (asked by Bob, 2026-10-23; reverses the autoplay of D227)

Bob heard the sound of an mp4 start by itself while he scrolled. The video of
a message started on its own whenever it came into view (D227, muted on the
first render only): once its sound was turned on, every scroll back to it
played it aloud, and with `loop` it never stopped. Now a video waits, paused,
for its play button; leaving the screen still pauses it, coming back never
starts it. Without autoplay it is neither `muted` nor `loop`: the play button
plays it once, with its sound. The animated images (GIFs) keep their own
autoplay setting.
## D367. The assistant is invited from the header of a group too (asked by Bob and Clément, 2026-10-23; updates D128, D107)

> Reversed by D553: no invitation in a room in the clear.

- The ✦ « Invite the assistant » button of the header of a conversation
  shows in a group or channel too, under the rule of the « … » of the info
  (D27): the user owns the room, it is in the clear, they have an assistant
  and it is not a member yet. One rule for both (`canInviteAssistant` of
  `domain/assistantConsent.ts`).
- A press opens the warning of D128 (what it reads, who sees it, how it
  leaves, « Ask my assistant » as the way without it), without the line on
  the others' agreement; « Invite my assistant » brings it in at once
  (`inviteMyAssistant`), no one asked.
- A direct conversation, in the clear or not, and an encrypted room keep
  the request and the agreement of the others (D128, D132, D203).
- The mark of an assistant beside a name, in the room list and the header,
  is grey as the other marks of the row (key, pin, muted); in the row it is
  12 px as they are. « Invite my assistant » in the « … » of the info takes
  the same outlined assistant icon of `@linagora/twake-icons`, grey as the
  other items, not the blue square `Ai`.
- Feedback: Bob could not find how to add his assistant to a group.

## D368. Settings spacing: left-rooms rows, one language label, room order a section (2026-10-23)

- The rows of the left rooms (D76) have 8 px above and below, so the buttons of two rows no longer touch; the buttons stay the twake-mui ones (`outlined`, `small`, no `sx`).
- The Language field has no floating label: the section title names it (`aria-label` keeps the accessible name).
- « Liste des discussions » is a section of its own, 16 px under the previous one, as the other sections of the Appearance page.

## D369. Media shimmer and one video shape (2026-10-23)

- An image, a video and the picture of a link preview show a wave skeleton
  (`Skeleton`, `animation="wave"`) until the media itself is loaded (`load`,
  `loadeddata`), not only until its URL is known. The global
  `prefers-reduced-motion` rule of the theme stills it.
- A video whose sender gave no dimensions takes a 16:9 box, not a square: a
  square box made Chrome draw its floating audio-like control pill, a wide one
  its usual bar with the timeline above the buttons.
- Feedback: Clément saw a flat grey box while media loaded, and two videos
  with two different players.

## D370. « Send an e-mail » in the e-mail row, room under the right pane (2026-10-23)

- The « E-mail » row of a profile and of a contact card has a text button
  « Send an e-mail » (`profile.sendEmail`, already translated) beside the
  copy icon. It goes through `useComposeMail`, as the « … » item does: the
  composer of Twake Mail in a dialog when Chat is signed in to the Twake
  SSO, a tab of Twake Mail or `mailto:<address>` otherwise (D65).
- The end of the right pane's scroll keeps 16 px of room under its last row
  (`ChatShell`, every view of that pane); `DetailPage` takes it off its
  minimum height so a short page does not scroll.
- Feedback: Clément, 2026-10-23.

## D371. The composer: a chip keeps the line height, the code card has room (2026-10-23)

Asked by Clément. Inline code in the composer no longer makes its line 6 px
taller (the zero-size backticks kept the 24 px line height of the field, which
raised the text out of its centre while the code was on). The code card has
8 px around it and 16 px before its text, as the code of a sent message.

## D372. The thread window keeps the send button free (2026-10-23)

- The floating thread windows, open or folded, sit above the room's
  composer, measured as it grows (`--composer-clearance`, 88 px until it is
  found), so they no longer cover its send button; the folded tab is a rounded card there, not
  flush with the edge. On a phone the windows stay full width and flush.
- The subtitle of a pane header (the thread's first message) takes
  `theme.vars.palette.text.secondary`, the grey of the secondary line of a
  room row.
- Feedback: the window hid the send button; its subtitle was too white.

## D375. Filters show they scroll; calm call buttons; searches announce their count (decided by Clément, 2026-10-26; QA audit UX-8, UX-10, A10Y-6)

- A row of filter chips that overflows fades at the edge that hides chips and
  shows an arrow button there (« More filters », « Previous filters »,
  `ds/FilterChips`); the chosen chip is scrolled into view. Nothing shows
  when all chips fit.
- Before a call nobody is in, the notice about encryption is an info notice
  (not red) and the buttons read « Start a call » and « Start encrypted »;
  joining a call going on is unchanged.
- The room list search, the people search and the Activity search and chips
  say their result in a polite status (« N conversations found », « N people
  found », the items shown, or the empty text).
## D376. People you talk to in every picker, directory search in Contacts (decided by Clément, 2026-10-26; QA audit UX-2, A10Y-8, A10Y-3)

Wherever people are picked (Create page, « Add people » of a new group, « Add members »), a section « People you talk to » is shown before any search: the other person of each direct room, most recent first, never a bot or the assistant (`BOT_ID_PATTERN`), nor someone who left. The Contacts tab searches the address book and then the directory, as the Create page does (`useContactChoices`; from 2 letters, D147; without ToM the address book alone). In the people picker, the cross of a picked person is announced « Remove <name> », and picking or removing a person returns the focus to the search field.
## D377. Settings and Create name the tab, devices read plainly, an empty room name is explained (decided by Clément, 2026-10-26; QA audit UX-6, A10Y-9, A10Y-11, A10Y-5)

- The title of the tab names the section of the settings (Personalization, Security and devices…) and the Create page (« Create », « New group chat »…), after the unread count, as it already does for Activity and rooms.
- A device without a name reads « Unnamed device »; its id stays under it, small and grey, for support. The label « No encryption » becomes « Can't read encrypted messages », and one line above the list says to sign out the devices not recognised.
- The theme choices are named « Theme », not by the page; the name field of the profile has `autoComplete="name"`.
- Done in the edit page of a room stays enabled: with an empty name it says « Give it a name. » under the field and focuses it, as the Create form does (D326 pattern).

## D378. Messages read aloud, keyboard position kept (decided by Clément, 2026-10-26; QA audit A10Y-2, A10Y-3, A10Y-4, A10Y-10)

- A message's accessible name is author, text, time, read state and the
  message it answers (`messageLabel`).
- The « … » menu has a name and opens on its first action; the emoji picker
  of a message opens in its search field. The hover layout is unchanged.
- Initials of avatars are `aria-hidden`.
- Closing a thread window focuses its root message; deleting a message
  focuses the next one, else the previous.
## D379. Create describes each kind; Help opens a menu (decided by Clément, 2026-10-26; QA audit UX-4, UX-5)

- Each entry of the Create page (D187) has a line under its title: a group
  chat (everyone in it writes), a feed (only the creator and the moderators
  post, D109), a Space (people and several channels), a broadcast (posts for
  followers, with an optional public web page, D90, D178).
- The Help button of the local app bar opens a menu: « Keyboard shortcuts »
  (a dialog listing only the keys the app handles: Ctrl or ⌘ K, F6 and
  Shift F6, Enter, Shift Enter, ↑ in an empty composer, Esc), « Contact
  support » (the direct room of `support_contact`, D12; disabled without one)
  and « About » (name and version). The quick search holds a button to the
  shortcuts. The bar of the Twake platform (D64) is untouched.
  Events `help_menu_opened` and `shortcuts_opened`.
## D380. Lines for who created, added, joined or left (decided by Clément, 2026-10-26; QA audit UX-1)

The conversation shows small grey centred lines among the messages: « alice
created the conversation » above the first message, « alice added Bob »,
« Bob joined », « Bob left », « alice removed Bob », « alice renamed the
conversation to X ». They are no messages: `Timelines.fetchRoomEvents` reads
them from the state events of the main timeline already loaded, and
`toRoomLines` (`src/domain/roomLine.ts`) folds them into `ChatView.lines`.

- An invitation accepted at once (invite then join of the same person, nothing
  in between) is one line « alice added Bob ». The creator's own join and the
  first name of the room are part of the creation: no line.
- A run of three lines or more with no message in between folds into one
  « N changes » line with a Show more / Show less button: the bridge of Space
  rewrites members in bursts (D101).
- No line for the listener of the suggestions (D102), the bots (D27) or the
  bridge of Space (`@twakespace`), so a conversation does not open on
  « alice invited the listener ».
- They never count as unread and never are the preview of the room row (D101:
  the list follows the last message), because they are not messages. The
  history hidden by Delete chat (D186) hides them too. Threads show messages
  only.
- Names, not « you »: the same sentence reads right in every language.

## D381. Adding an account names a server the installation does not allow (decided by Claude for Clément, 2026-10-26; follows D373 and D210)

- The policy of the page (D210) lets it reach only the servers of its
  deployment. A blocked request fails like a server that does not answer,
  so adding `@someone:matrix.org` read « No Matrix server answers at this
  address ».
- Discovery now watches the violation reports of the page while it runs
  (`app/cspBlocked.ts`) and then says « This installation of Twake Chat does
  not allow this server ». Chromium reports a violation about 20 ms after
  the fetch failed: on a failure, the check waits 250 ms for it.
- The policy itself is unchanged. Whether it should let the page reach any
  homeserver, as Element Web does, is a question put to Quentin, still open.
## D382. An unsent text comes back as the draft after a reload (decided by Clément, 2026-10-26; issue #685)

- A message left « Not sent » lives only in the memory of the client: a reload
  loses it. When the page is left, the text of the failed messages of the open
  room is put in the draft of that room (D16, tab storage), unless the user
  already wrote another draft there.
- It is never sent again by itself: the user sends or drops the draft.
- Only text: a failed upload is not kept.
## D383. A consent bar that hides nothing, capitals for names only (issues #690, #696, 2026-10-26; updates D209)

- The consent bar of analytics stays at the bottom of the screen, but the
  frame (`ChatShell`) keeps that room free under its content while it is up
  (`--consent-bar-space`): the composer and the last controls stay reachable,
  on a phone too.
- The capital of D209 is set on names only (class `capitalised-name`, from
  `ds/capitalisedName`): never on a Matrix id, a file name or an e-mail.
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

## D393. Toasts are centred in the main pane, at the size of twake-mui (asked by Clément, 2026-10-26; Notion feedback 2026-10-23 #1; updates D273)

- Tester: « Contact added. » showed centred on the whole window, over the
  composer. Clément: « centrer dans le panneau et faire une taille normale
  pour une notif comme sur le figma ».
- Every toast is a `ds/PaneSnackbar`: the twake-mui Snackbar, bottom centre of
  the main pane (`#conversation`, the column right of the room list), kept
  there as panes open and close; on a phone the pane is the whole screen. Only
  its place changes: no restyle (Figma « Library Twake », Snackbar: 8 px
  radius, 16 px text, 56 px high, close button of 40 px; twake-mui draws the
  Material one, a size gap to take to twake-ui if it matters).
- The rules of D374 stay: `role="status"`, a close button, and errors or
  toasts with an action stay until closed.

## D390. The attachment dialog shows a tile for every file, and its caption is centred (Notion feedback 2026-10-23; updates D342)

« Send 3 files » showed two tiles: the third file, not an image or a video,
had none. The placeholder « Add caption » sat lower than the icons beside it.

- Every file of the dialog has a tile: an image or a video its picture, any
  other file (`kind: 'file'`) a file icon with its name and size, the tile
  of a video the browser cannot read (D342). The title counts the tiles.
- The title stays on one line, a long name ends with « … » (D342).
- The placeholder of the field is centred in it, in the dialog and in the
  composer of the room.
## D391. « Download » in the message menu; the selection bar mutes or unmutes (Notion feedback 2026-10-23, 2026-10-26; follows D234)

- A message with a file or media shows « Download » in the first section of its
  « … » menu, after Forward (`message-download`, the same menu in a thread).
  It saves the file as the viewer and the file chip do.
- The multi-select bar of the room list says « Unmute » (level `all`, as the
  menu of a row) when every ticked room is muted, « Mute » (level `none`)
  otherwise.
## D392. A word closed with a space matches whole; the chips filter the search results (Notion feedback 2026-10-23, #4 and #5; updates D228, D21)

- A search ending with a space matches its last word as a whole word, not
  inside a longer one (« ann » finds « Anna », « ann » followed by a space
  does not). Case and accents are still ignored. The rule is in
  `holdsWord` / `isClosedQuery` (`domain/search.ts`) and in `findMatches`
  (the highlight); the room list, its messages and the search of a room all
  share it. The message search is given the text with its trailing space.
- In the room list, the chips filter the messages found too (the room of the
  message must pass the chip). The people of the directory stay under « All »
  and « Direct »; the public rooms under « All » only.

## D394. The folded video stays in the corner while the chat scrolls or changes (Notion feedback 2026-10-23, #3; updates D300, D341)

« Fold to the corner » no longer moves the `<video>` of the message into a fixed box: it hands the video (source, time, playing) to one player mounted above the screens (`ds/VideoPreview/MiniPlayer`, in `FramedShell`), which carries on from the same second. The message shows its normal tile again, paused. The player stays across scrolling, rooms and threads until its close button is pressed; a second folded video replaces it. Above the composer, at the bottom right, as before.

## D396. Multi-account lifecycle (asked by Clément, 2026-10-26; follows D373, D395)

Fixes of the engineering review of the multi-account audit
(`docs/research/security-audit-multi-account-2026-10-26.md`).

- Whether another account stays is read from `stops` (the accounts of the
  page at this moment), not from the state of the last render: two accounts
  ending in one flush no longer leave a dead one on screen, and the last one
  restarts the page. An account that ended while the others started is not
  put on screen.
- `isSessionValid` forgets a session on a 401 only; a 429, a 5xx or a lost
  network keeps it and the account starts.
- The worker sends `started` when it runs an account: the other tabs that run
  the page start it in the background (notifications, rings, switcher). Not
  in Twake Space, which serves one account.
- The notice of an account the server ended (or that could not start) has an
  « Add it again » button: the add-account dialog opens on its user id, so
  the sign-in reuses the device (the soft logout keeps it).
- The login screen needs no change: the accounts of other homeservers stay
  stored, start with the page, and start again after a sign-in at the
  deployment (`validOthers`).
- Twake Space serves the active account when it is of the configured
  homeserver, else the first (`pickEmbeddedAccount`).
- The declined calls, the folded spaces and sections and the answered
  questions are kept per account. The old shared keys are not read again.
  Drafts stay in the `sessionStorage` of their tab, which no other tab sees.
- `ownsWorkplace`: when the Twake SSO names the user otherwise than the
  Matrix localpart, the only account of the configured homeserver in the
  browser still owns the workplace (as before D373), since the real identity
  provider may name its users differently. With several accounts the names
  must match.

## D397. A new direct chat says whether it is encrypted and offers to encrypt it; the empty card is no button (asked by Clément, 2026-10-26; updates D203, D299, D208)

- Clément: a click on a person opens the direct chat at once, with nothing saying whether it is encrypted. Three places were weighed: a choice before the room is made (a step on every click on a person, from six places: Contacts, Create, profile, room list), a band (it stays after the first message, beside the notice bar) and the empty card. The empty card wins: it shows only while the chat has no message, which is when the choice matters.
- The card of an empty direct chat in the clear says « This conversation is not encrypted. » and, for whoever may send `m.room.encryption` (same rule as D299), shows « Encrypt this chat » with the helper text of the switch of the info (for good; the assistant stops reading). A press encrypts at once; the card then ticks « End-to-end encrypted messages ». The switch of the info stays (D299); the chat still starts in the clear (D203).
- The empty card is never a button: a press on it no longer puts the caret in the composer, just below it. Only its own buttons react (Broadcast, assistant, encryption).

## D400. The card of the assistant stays above its messages; all the assistants of dev were removed (asked by Clément, 2026-10-26; updates D153)

The harness greets the owner as they first open the room of their assistant:
that first message ended the empty room, so the card of D153 (« Your
assistant is ready » and its five first requests) never showed. Clément also
asked that the assistant never write first; that change belongs to the harness
(branch `feat/no-owner-greeting` of twake-harness, not opened: its tests wait
on the greeting) and is not done. Until then the greeting still goes out.

The card no longer goes with the first message, in the room of the assistant
of the user only (`assistant.isRoom`, never another bot): it stays at the top
of the conversation, its messages under it (`EmptyConversation isInline`),
so its first requests remain a press away. Every other empty card still goes
with the first message.

On the same day, the 14 live assistants of the dev platform were deleted by the
harness's own deletion (`assistants.remove`, as `/delete`): each `@bot_…` left
its rooms, its record was marked deleted, the Matrix accounts kept, since an
identifier is never reused. Each user activates theirs again from Chat.

## D401. « @room » notifies everyone in a room (asked by Clément, 2026-10-27)

Matrix has no `@all` or `@everyone`: its mention of the whole room is
`@room`, sent as `m.mentions: { room: true }` (spec v1.7) and allowed from the
level `notifications.room` of the power levels (50 unless the room says so).
Chat already counted a received `@room` as a mention; it now sends one.

The « @ » list offers « @room » first to whoever may notify the room
(`RoomPermissions.canMentionEveryone`), once a word of it, « all » or
« everyone » is typed; never first for a bare « @ », where Enter would
notify everyone by mistake (D431 offers it last there). The text keeps
« @room », never a link.

## D402. The badge of the kind on every room avatar (asked by Clément, 2026-10-27; updates D253)

- The room list had dropped the badge of the kind (space, channel, public,
  broadcast, voice) in the compact view and on the rooms under a space
  (since 2026-10-14). It is back on every row that has a kind: 20 px with a
  14 px icon on the 48 px avatar (D253), 14 px with a 9 px icon on the
  smaller avatars of a room under a space or of the compact view (D191).
  A direct conversation still has none.

## D403. An unreadable message says why, by the failure code of the SDK and the state of the device (found by QA, 2026-10-27; updates D14)

Every unreadable message said « Verify this device with your recovery key to
read it », even on a verified device and when no key could ever come (#756).
`readUndecryptableReason` now maps `event.decryptionFailureReason`
(`DecryptionFailureCode`) to a domain reason, and `undecryptableHelpKey`
picks the sentence from that reason and `isDeviceVerified`:

- `HISTORICAL_MESSAGE_USER_NOT_JOINED` gives `before_joined`: « sent before
  you joined this chat », for any device.
- `HISTORICAL_MESSAGE_NO_KEY_BACKUP`, `…_BACKUP_UNCONFIGURED` and
  `…_WORKING_BACKUP` give `historical`: unverified, the advice to verify (the
  backup may restore it); verified, « sent before this device existed, and
  your backup does not hold its key ».
- `MEGOLM_KEY_WITHHELD*` gives `withheld` (« the sender did not share the
  key ») and the sender-trust codes `untrusted_sender`, for any device.
- Every other code, and an event still waiting for its key, gives
  `missing_keys` or `unknown`: unverified, the advice to verify; verified,
  « no key has reached this device, it was probably sent before it could
  receive it ».

The advice to verify never shows on a verified device. While the state of the
device is unknown, the former advice shows.

## D407. Every creation flow ends with « Cancel » and « Create », compact, at the bottom right; the folder keeps its chats in its column (asked by Clément, 2026-10-27; updates D187, D361)

Design feedback:

- Each step of the creation flows (group « Add people » and details, feed,
  space, broadcast, direct, « New folder ») shows a secondary « Cancel »
  (outlined) right before the primary button (« Next », « Create »), both 160
  px wide, grouped at the right of the column, never stretched. Both come
  from the one `PillButton` of `ds/` (its `cancel` prop), no per-screen style.
- « Cancel » does what the back arrow of the header does: one step back in a
  group, else back where the user was (`goBack`). « New folder » closes the
  page as before.
- In « New folder » the list of chats sits in the same centred column of 680
  px as the fields, no longer across the whole width (D361 kept the list
  wide; this reverses that point).

## D408. Design fixes: link card opens its page, round button as tall as the field, folder chip cut, no chips of the picked people, a plain tick for « Select » (asked by Clément, 2026-10-27; updates D187, D237)

- The card of a link preview is the link: a click opens the page in a new
  tab, as the link in the message.
- The microphone and Send of the composer are as tall as one line of the
  field (48 px), top and bottom on its edges: the row inside the field has 3
  px above and below its 40 px icons, not 8.
- A folder chip is at most 240 px wide; a longer name ends in « … » and its
  colour dot keeps its 8 px.
- The people picker no longer repeats the picked people as chips under the
  search: the ticks of the list and « Selected users: n » say who is picked,
  « Deselect all » empties them (D187 had the chips).
- « Select » in the menu of a room and of a message shows a plain tick
  (`Check`), no longer a filled square or circle.

## D406. An expanded thread takes the middle column (asked by Clément, 2026-10-27; updates D3 and D309)

The header of a thread window has an « Expand the thread » button. Expanded,
the thread leaves its window and takes the middle column, in place of the
conversation of its room: no window over the page, the room list and the side
pane stay where they are. « Shrink the thread » puts it back in its window;
there it folds and closes as before. One thread is expanded at a time.

An expanded thread shows only in its own room: when the user opens another
room, opens Create, or leaves the rooms (Settings, Activity…), it goes back to its window.

## D409. A direct room's own name wins over the contact name; e2e green again (fix/e2e-green, 2026-10-27; updates D302, #745)

The e2e suite was red on main (56 tests in CI). Most were tests left behind by
later decisions or using what the e2e runner lacks; a few were app bugs:

- A direct room with its own `m.room.name` keeps it: the name the user gave
  the contact replaces only a name made of the members (`Room.hasName`,
  `RoomInfo.hasName`). Direct rooms the app creates carry no name, so the
  contact name of D302 still shows there.
- « Add to contacts » of a direct room saves the person's Matrix name, never
  the room's name; a person shows once in the pickers, whatever the address
  book holds; a stray room named after the person is left out of the chats in
  common whatever the case.
- A mention writes the Matrix name again (D302), dropped by #772.
- One line of the composer is 48 px again, as the send button (#745 had
  made it 56 px): 3 px above and below the 40 px buttons, and the 1 px edge
  (D408).
- A right click on a phone number keeps its own menu; the greeting card of an
  upgraded room sits under the link to the older one; the names of who
  reacted each take their capital (D209); the loading screen's `main` carries
  no `status` role (axe); a thread window closed reads the address as it is
  now, so the pinned banner opens the same thread again.
- The e2e runner has no `toHaveCSS`, `toBeInViewport`, `getByTitle`,
  `locator.evaluate` nor `browser.context()`: the tests use what it has.
- The time budgets of `perf.e2e.ts` and `perf-thread-send.e2e.ts` are not
  checked on the CI runner (`CI` set), which is 2 to 7 times slower than a
  developer machine (6.6 s for a 3 s reload budget): the measures are still
  logged there (approved by Clément, 2026-10-28).
- The inline code chip of the composer has a line height of 1, so that the
  monospace font of Linux no longer makes its line 2 px taller.

## D410. A bubble draws the same with or without the pointer (asked by Clément, 2026-10-28; updates D244)

The shadow of a bubble passes 2 px under the edge of its message. The
messages are drawn with `content-visibility: auto`, which clips what passes
their edge, except while the message has the pointer or the focus: the
shadow showed only on hover, as if the foot of the bubble grew. The clip
edge of a message lies 8 px further out (`overflow-clip-margin`), so the
bubble looks the same in both states. A test checks that no bubble shadow
passes that edge.

## D413. Poll answers fill with their votes; small fixes of the settings (asked by Clément, 2026-10-28; updates D54)

- A poll answer is its own bar: its share of the votes fills it from the
  start, in the primary colour for the answer of the user and a light tint
  of it for the others, whatever their counts; the count stays on the right.
  No bar under the answers any more. Results hidden, the answer of the user
  is filled whole. Ended, the text stays readable.
- An icon is never clipped by its box (the Copy icon touches its edges and
  lost them at a fractional position).
- The accounts of the settings line up with « Add an account » (a list of
  `ds/Stack` has no indent of the browser); « Sign out of this account » and
  « Sign out of all accounts » are red.
- « New folder » in the folder settings draws its icon as the folders above
  it: same size and colour, no tinted circle.
- A poll is never forwarded: no « Forward » on it, and the forward of the
  selection is disabled while a poll is ticked (a copy would start its own
  votes).
- Each deploy of Chat on the dev cluster gets its tag by the changes since
  the last one: a breaking change bumps the major, a `feat` the minor,
  anything else the patch (`tag-chat-deploy.sh` of the skill harbor-publish).

## D415. « Use another device » never waits for no one (reported by Clément, 2026-10-28)

The SDK sends a request to « every other device » only to the devices the
identity of the user signed; with none, it waits forever and nothing shows
anywhere. So:

- Before asking, the app checks that another device is signed. When none
  is, the request is refused (`no_other_device`) and the dialog of the
  recovery key stays open with the reason.
- While no device has answered, the dialog says what to do when none is at
  hand: close it and use the recovery key. A signed device may be long
  gone, so the request can still go unanswered.
- The dialog of a verification is mounted once, outside the routes: a
  request from another device, or one started from the banner, shows on
  every page (Create, Activity, Contacts, folders, embedded), not only on
  the rooms and the Settings.

## D414. A poll is edited by its author until someone votes; a right click on an image of an album opens its menu (asked by Clément, 2026-10-28; updates D54, D89)

D54 left editing a poll out. « Edit » in the menu of an own poll opens the
dialog of a new poll, filled with it, and sends an MSC3381 edit: a poll
start that replaces it (`m.replace`, `m.new_content`), as Element does. Only
while the poll is open and nobody voted (`Poll.canEdit`): an edit gives the
answers new ids, which a vote already cast would no longer match.

The images of an album (D89) have no toolbar on their bubble, each its own
« … »: a right click on an image opens the menu of that « … » under the
pointer, as on any message (D171), reactions included.

## D416. A planet at the right of the search of the room list browses the public groups (asked by Clément, 2026-10-28; reverses the removal of D206 by D232)

« À droite de la barre de recherche des messages tu vas me mettre une icône
de planète pour parcourir les groupes publics, au clic ça ouvre une dialog un
peu comme Spotchat ».

- The planet (`Planet` of twake-icons, `IconAction` « Browse public
  groups ») sits at the right of the search field of the room list
  (`SidebarHeader.searchAction`).
- It opens the directory of D206 (`fetchAllPublicRooms`) in the frame of
  Spotchat (`ds/Spotlight`, with 🪐 in place of the cat): a big search
  field, the groups not joined yet as options, ↑↓ and Enter, Esc closes.
- A press joins and opens; one on approval sends the request and says so; a
  failed join says so, as D206.

## D417. A Matrix id nobody holds freezes neither the Create page nor an invitation (reported 2026-10-28; updates D365)

D365 checked the profile before a new direct room from Contacts alone. The
same contact still froze the app elsewhere: Synapse holds an invitation to
a server that does not answer for more than two minutes (135 s measured on
the e2e stack, `createRoom` or `invite`). So:

- Every invitation (a new group's people, a member added) asks for the
  profile first, as a direct room does: 404 or 5xx says « no account
  answers », and nothing is sent.
- The Create page disables only the row being opened, never the whole
  list, and says « no account answers to … » under its header, above the
  search, where it is seen whatever the scroll.

## D419. Chat behaves as other Matrix clients expect (asked by Clément, 2026-10-28; follows D418)

Fixes from the audit of D418, so that Element, FluffyChat and the others
read Chat right:

- A mention is what the push rules highlight (`highlight` tweak), as every
  client reads it: `m.mentions`, `@room` only from whoever the power levels
  allow, keywords and mentions from clients and bridges without
  `m.mentions`. Before the rules come with the first sync, `m.mentions`
  alone. A room set to nothing tells none (D22).
- A reply mentions the author of the message it answers, never the sender:
  that author is told. An edit carries `m.mentions`, empty at the top
  (nobody newly named) and in `m.new_content`, so no server guesses
  mentions from the body; a `/me` stays an emote once edited. An
  attachment and the root of a call thread carry `m.mentions` too.
- The receipt of the main timeline moves the read marker of the room
  (`m.fully_read`), the « read up to here » of other clients.
- `via` is no longer read from a room id, opaque from room v12: the server
  of an alias or of an older id, then the server of the user.
- The Twake well-known is read on the server name (the part of the user id
  after « : »), as the spec serves it; when it names no Twake service there,
  on the homeserver host, as before.
- A forwarded message drops our own marks (`app.twake.*`) and the command
  of a bot: a copy never opens a call thread nor asks a question again.

Left for later then, done since: the encryption of a call follows the room
and a legacy `m.call.invite` shows a line (D430).


## D420. A reload never flashes the banner of the device (asked by Clément, 2026-10-28; updates D14)

A verified device unlocks within a moment of each reload. « Unlocking your
encrypted messages… » shows only once the unlock has run for 1.5 s, and
the state of the device is read again before the end of the unlock is
shown, so the banner « This device is not verified » never shows the state
read before it.


## D421. « Assign roles » lists and counts Owners, Admins and Moderators only (asked by Clément, 2026-10-28; updates D236)

« In this section, we do not display users with “member” or “read only”
permissions. Display and count only Owners, Admins, and Moderators. »

- The view of « Assign roles » and the count on its row in the settings of
  the room show the joined Owners, Admins and Moderators (`hasStaffRole`).
- A member or a read-only member gets a role through « Add » of that view.


## D422. A vote is encrypted where the user may post (asked by Clément, 2026-10-28; updates D54; follows D418)

In an encrypted room a vote went out in the clear, always (D54): the server
saw who voted, when, and the id of the answer. It is now encrypted, as any
event of the room and as Element sends it, whenever the user may send an
encrypted event. It stays in the clear only where the user may vote but not
post, in a broadcast channel: the server checks the type of the event
against the power levels, which an encrypted event hides.

## D423. The e2e stack runs the side service, as production does (asked by Clément, 2026-10-28; follows D418; updated by D551, 2026-11-02)

> Since D551 its assistants are configured wherever a clone of twake-harness is.

The stack of the end-to-end tests served the call tokens and the public
pages from ToM, a copy production no longer runs (D387, D388): the tests
checked another code than the one users meet, and the pages of ToM read the
rooms through the admin API of Synapse, past `history_visibility`.

- twake-chat-side-service runs in the stack (port 3003), built from a clone
  of its `main` (`SIDE_SRC`; the nightly checks it out, as the QA
  environment does), registered with Synapse as its application service,
  with `is_joined` of MSC4502. The well-known names it as the focus of the
  calls; the public pages are its own, ToM serves none.
- Its assistants are not configured: they answer 404 there, which Chat
  reads as no assistant, and the tests answer in its place.
- Synapse is pinned (`v1.162.0`); it creates rooms of version 12.

## D426. A new device of the account is announced on the others (decided by Clément, 2026-10-28; follows D14)

The recovery key is kept by ToM (D14): any new sign-in fetches it and
cross-signs itself, so every device of the user looks verified. A stolen
session would go unnoticed, and the verification status cannot tell a new
device from an old one.

- Each browser notes, per account, the devices it has seen (`localStorage`).
  The first run only notes what exists, so nothing is announced at the
  start. This device is never counted.
- When a device appears that was not noted, whether the tab was open or
  closed, a notice says « New device signed in: <name>. Was it you? ».
- « Yes » dismisses it and notes the device. « No, sign it out » opens the
  Security settings, where the device is removed as any other (D87). The
  notice stays until the device is noted or gone.
- The answer is one analytics event, `new_device_answered`.

## D427. A user verifies another one by comparing emojis (decided by Clément, 2026-10-28; follows D418)

Only the devices of the user could be verified; the identity of another person
was pinned on first sight and the user-signing key was never used. As Element
does, and as the Matrix spec has it (in-room `m.key.verification.request`,
`m.sas.v1`), the profile of a person offers « Verify »:

- The request goes in the direct room with that person (made if none). Both
  compare emojis, the same dialog as for a device, with its own texts;
  there is no QR code for a person. An incoming request from a person shows
  the dialog too, to accept or decline.
- « Verified » shows only when cross-signing says so
  (`getUserVerificationStatus(...).isCrossSigningVerified()`), never from
  the end of the dialog.
- Signing a person needs the user-signing key: the action is hidden while
  this device does not hold it, or while the person has no identity.
- Analytics: `verification_requested` has the target `person`.


## D428. A room shimmers until the first sync, never « unavailable » (asked by Clément, 2026-10-28)

A room opened while the first sync still runs showed « This conversation
does not exist, or you are not in it » and its offer to join, then its
messages: the wait of 4 s ran from the opening, not from the sync. The wait
now starts once the first sync is done, and until then the conversation
shows a shimmer of bubbles (`ds/MessagesSkeleton`) in place of the spinner:
the others on the left with an avatar, the user's on the right. A room
already known with no message yet shimmers too until the first sync, never
« empty conversation » meanwhile. After 30 s of loading, the conversation
says it takes too long and offers « Retry », which reloads the page.

## D429. A large image or a video goes with a thumbnail (asked by Clément, 2026-10-28; follows D418)

Other clients (Element, FluffyChat) previewed an image or a video of Chat
only by downloading the whole file: Chat sent no thumbnail.

- An image larger than 800×600 or than 100 KB, and a video, go with a JPEG
  thumbnail of at most 800×600, the ratio kept, drawn in the page
  (`info.thumbnail_info`, `thumbnail_url`; `thumbnail_file`, encrypted with
  a key of its own, in an encrypted room). A GIF goes without one.
- No blurhash: it would need a library.
- The presence keep-alive of D54 stays as it is: a PUT without `status_msg`
  clears it on Synapse (checked on the stack), and the user is active where
  the page is visible, whatever another client said.

## D431. A bare « @ » offers « @room » last (asked in #796, 2026-10-28; updates D401)

After a bare « @ », the list ends with « @room » for whoever may notify the
room, as Slack ends its list with its own: Enter still takes the first
person. It shows only under at least one person: a room with no other
member offers it once a word of it is typed. A word of it, « all » or
« everyone » still puts it first (D401).

## D432. A little more air between rooms in Compact (asked by Clément, 2026-10-28)

- In the Compact density a room row keeps the vertical padding of the
  comfortable one (4 px above and below, was 2 px); its avatar and height
  stay compact.

## D433. A soft tint, not a blue frame, on the message reached by Tab (asked by Clément, 2026-10-28)

- A message row focused by the keyboard no longer draws a 2 px blue outline
  over the whole width: its background takes a light tint of the text colour
  (6 %), and its toolbar shows as on hover. The focus stays visible (WCAG
  2.4.7); a ticked message keeps its selection tint.

## D434. Tighter gaps under the folder chips, in Accounts and under the devices (asked by Clément, 2026-10-28)

- **Under the folder chips** the first list of rooms has no top padding: the
  gap under the chips is their own padding, as above them.
- **Accounts.** A `Stack` drawn as a list keeps no indent of the browser even
  without `padding`: the pictures of the accounts line up with the title.
- **Devices.** « Sign out all other devices » sits right under the last
  device, closer to it than to the public key below.

## D435. The composer types in the font of the bubbles; « Select all » when none is picked (asked by Clément, 2026-10-28)

- **Composer.** The text typed is 15 px on 20 px, regular, as in a bubble
  (was the 17 px medium of the « Input typing bar » of Figma): what is
  typed looks as it will be sent.
- **People picker.** While nobody is picked, no « Selected users: 0 » and
  no greyed « Deselect all »: « Select all » takes the people shown, never
  a locked one. Once someone is picked, the count and « Deselect all ».

## D436. Icon buttons hover in 48 px (asked by Clément, 2026-10-28)

- An icon button with no size is `medium` (48 px), not the `large` (56 px)
  of twake-mui: its round hover touched the edges of a bar. Set in the
  theme of the app; a button that names its size keeps it.

## D437. A high-contrast mode, in Personalization or by the system (asked in #724, 2026-10-28)

- Settings › Personalization › Accessibility has a « High contrast » switch.
  Stored as `highContrast: true | false | null` in the display preferences;
  `null` (the default) follows the system (`prefers-contrast: more` or
  `forced-colors: active`), a stored choice wins (`useHighContrast`).
- The mode is `data-contrast="more"` on the root. Theme-level only: it
  redefines the `--twake-palette-*` variables (text, secondary text, divider,
  primary, error; light and dark, >= 7:1 for text, checked in
  `src/app/theme.spec.ts`), draws the edges of fields, chips, switches and
  bubbles, marks the current row / tab / section / pressed chip with a 2 px
  ring, and shows a 3 px focus ring. No twake-mui component is overridden or
  restyled in `ds/` (D245). The wallpaper is the plain paper in this mode.
- Forced colours keep the current states with `Highlight` outlines. Below
  400 px the pane title wraps instead of an ellipsis.
- Not done: the square-mark logo of the app bar below 400 px (needs an asset).

## D438. A pinned bar under an expanded thread (asked in #805, 2026-10-28)

- A thread opened in the middle column (expanded, D406) shows the pinned
  bar of rooms under its header, the same component (`PinnedBar`), for the
  pins of that thread only: its replies and its root. Same click, list and
  live update as in a room.
- It is hidden while the thread has no pin, and in the folded window.

## D439. Pick a status from four presets (decided by Clément, 2026-10-28)

- Issue #323: « My status » offers four presets above the free text:
  Available, Away, Do not disturb, Offline. The text stays optional
  (D54).
- Matrix presence: Available is `online`, Away and Do not disturb are
  `unavailable`, Offline is `offline`; every PUT sends `status_msg` again
  (Synapse clears it otherwise). `MatrixPresence` keeps the preset in
  memory and the 30 s keep-alive sends it, so Away is not turned back to
  online.
- Do not disturb is the same choice as the existing device setting
  (« Do not disturb: no window for incoming calls », `doNotDisturb` of the
  display preferences): choosing the preset turns the setting on, choosing
  another preset turns it off, and the switch sets the preset the same way.
- The preset is kept on the device (`statusPreset`), not in the account:
  after a reload the presence is back to online until the user picks again.
  Only the Matrix presence is shared; the other clients see Away and Do not
  disturb as the same `unavailable`.

## D444. Forward shows the « Forward2 » icon of the Figma library (decided by Clément, 2026-10-28)

The Forward item of the message menu draws two arrows to the right, the
« Forward2 » icon of the Library Twake (node 19036:5939), in place of `Share`
of twake-icons, which has no forward icon. It lives in `src/ds/icons.tsx`
until twake-icons has it. Asked in the feedback room.

## D448. The placeholder of the composer stays on its line (decided by Clément, 2026-10-28)

« Message » stays on the line of the « + » when the formatting toolbar or a
reply opens above it: the text field is the box its placeholder is centred
in, not the whole composer.

## D449. « Go to a date » back in the room info, its search full width (asked by Clément, 2026-10-28; reverses part of the 2026-10-20 cleanup)

- **« Go to a date »** is again in the « … » menu of the room info, as in
  the « … » menu of the header.
- **The search of the room info** takes the whole width of the panel beside
  its back arrow.

## D450. The planet of the public rooms sits inside the search field (asked by Swann, 2026-10-28; updates D206)

The planet that opens the public spaces and channels moves inside the
search field of the room list, at its right, opposite the magnifier, with
its size (16 px) and colour (`text.secondary`). Beside the field, it framed
the list with the buttons of the title.

## D451. The icon of the round Send button is 24 px (asked by Clément, 2026-10-28)

The microphone and the paper plane of the round blue button of the composer,
and Send of the voice recording bar, are drawn at 24 px, as the emoji icon
of the field, in place of the 16 px default of twake-icons, a dot in a
48 px circle.

## D452. Opening a muted room reads its grey count (reported by Clément, 2026-10-28)

A « mentions only » room counts nothing in the totals but its row shows its
messages in grey (D187). The conversation marked a room read only when its
counted unread was above zero, so a muted room kept its grey count once
opened. It now reads the count its row shows.

## D453. The header of a page of the side pane stays over what scrolls under it (reported by Clément, 2026-10-28)

The sticky header of `DetailPage` (room info, Edit, Permissions) was at the
z-index of the labels of the text fields and of the badges (1): coming later
in the page, they crossed it when scrolled. It is now at 2.

## D454. The menu of a folder chip edits that folder only (asked by Clément, 2026-10-28)

The « ⋮ » of a folder chip held « Edit » (this folder) and « Edit folders »
(Settings › Folders): two edit buttons. It keeps « Edit folder », the page
of that folder, and « Delete folder »; all the folders stay in Settings ›
Folders.

## D455. The answer of the user in a poll is white on blue (reported in the feedback room, asked by Clément, 2026-10-28; updates D413)

The answer of the user was black text on the primary colour: hard to read.
It is now white (`primary.contrastText`) on the primary colour, the whole
answer filled so that the white never sits on the bubble; the share of its
votes shows in `primary.dark`. The other answers keep the text of the page
on a light tint.

## D456. A poll shows who voted unless it is anonymous; only its author ends it (asked by Clément, 2026-10-28; updates D54, D413)

- **Who voted.** Each answer shows the faces of who voted for it (three at
  most, their names for screen readers) before its votes, as soon as the
  results show: at once, or at the end of a poll that hides its results.
- **Anonymous votes.** A switch of the poll form. The poll start then
  carries `app.twake.chat.anonymous: true` beside `kind`, and Twake Chat
  shows only the counts. Matrix hides nothing: the sender of a vote stays in
  the room for every member, and another client may show it; the help of
  the switch says so.
- **Ending.** Only the author of a poll gets « End the poll ». An end a
  moderator sends from another client still counts, as MSC3381 allows.

## D457. The « new device » notice names the device and forgets the former device of this browser (reported in the feedback room, 2026-10-28; updates D14)

- The notice showed « {name} »: its translations had `{name}` where the
  i18n reads `%{name}` (so did `scribe.outside` with `{host}`). Fixed in
  every language.
- A user who had signed in nowhere else got it. This browser notes the
  devices it has seen, never itself: once the app moved it to a new device
  (D218, D282), its former device was announced as a stranger. The device
  of this browser is now noted too.

## D458. The archive shows the picture of each room (reported in the feedback room, 2026-10-28; updates D76)

Settings › Archive shows each room left with its picture, as in the room
list. The entry of the account data keeps `avatarUrl` (the mxc of the room,
or of the person of a direct one) when the user leaves; the entries written
before show the initials of the name.

## D460. The answer of the user in a poll is white in the dark theme too (reported by Clément, 2026-10-28; updates D455)

D455 drew it in `primary.contrastText`, black in the dark theme of
twake-mui: black on blue again. It is now `common.white` in both themes.

## D461. With several pins, the pinned bar opens them all in the side pane (asked by Clément, 2026-10-28; updates D229)

A click on « Pinned message 1 of 3 » went to that message and showed the
next one. With several pins it now opens « All pinned messages » in the
side pane: each message in full (author, day and time, whole text), a click
going to it in the conversation, an arrow back to the room info. With one
pin, the click still goes to it; inside a thread, the bar keeps its former
behaviour.

## D462. The status presets show the colour of their presence (asked by Clément, 2026-10-28; updates D439)

Each preset of « My status » has a dot before its name: Available green
(`success`), Away orange (`warning`), Do not disturb red (`error`), Offline
grey (`text.disabled`), the colours of the theme. twake-mui has no presence
badge; `ProfileChoices` takes an optional `dot` per choice.

## D463. The Send icon is back to 16 px, the microphone stays at 24 px, both white (asked by Clément, 2026-10-28; updates D451)

At 24 px the paper plane of Send almost touched the edge of its circle: it
is back to the 16 px of the Library Twake (`send_16_noborder`), in the
composer and the voice recording bar. The microphone, the icon that looked
too small, stays at 24 px. The icons of the round button are white in both
themes (`common.white`): the contrast text of the dark theme of twake-mui is
black.

## D464. Compact: larger room-type glyph (asked by Clément, 2026-10-28; updates D191)

In Compact the kind badge at the corner of a room avatar (channel, broadcast,
space, voice) was 14 px with a 9 px glyph, hard to read. It is now 16 px with
a 12 px glyph (`RoomRow`). The comfortable density keeps 20 px / 14 px on the
avatar of 48 px and 14 px / 9 px on the smaller ones; the row height does not
change.

## D465. Loading rooms shows skeleton shimmer, not a spinner (asked by Clément, 2026-10-28)

A room that loads is drawn as grey placeholders with the wave of MUI
`Skeleton`, never as a `CircularProgress`. The conversation and the thread
use `ds/MessagesSkeleton` (bubbles, the others on the left, the user's on the
right); the info panel of a room draws an avatar and two lines. The wave stops
under `prefers-reduced-motion` (theme). Spinners of buttons, uploads and the
device verification stay.

## D467. « On holiday » status preset, shown by a beach (asked by Clément, 2026-10-29; updates D439, D462)

« My status » gets a fifth preset, « On holiday » (« En vacances »), between
Do not disturb and Offline, with the emoji 🏖️ in place of its dot
(`ChoiceDot` takes `{ emoji }`). Matrix presence has no holiday: it is sent
as `unavailable`, as Away and Do not disturb, so the others see the orange
dot and whatever status the user writes.

## D468. The avatar of a message in a group carries the presence dot (asked by Clément, 2026-10-29; updates D466)

In a group or a channel, the avatar beside a message shows the presence dot
of its author (green online, amber away, none offline), as in the members
tab. Never in a direct message: its header already says it.

## D469. The Scribe and Drive sign in to the Twake SSO in a popup (reported by Clément, 2026-10-29; updates D53, D36; reversed by D892)

A click on a Scribe option, before the Twake SSO is signed in on the page,
left for the SSO by redirection: the page reloaded, the text being written
was lost and the option did not run. The on-demand sign-in of the stack of
the workplace (Scribe, Drive) now opens the SSO in a popup everywhere
(`startLoginInPopup`), as inside Twake Space; the page and the text stay,
and the option runs once signed in. The sign-in at page load for the
platform bar still goes by redirection (no click: a popup would be blocked).

## D470. Who has read shows under the messages, in a style of the settings (asked by Khaled, 2026-10-29; completes D327)

Reaching the readers only through the « … » menu hid them. Each reader now
shows once, under the newest message they read, as Element and Messenger
do, and moves down as their receipts arrive (`lastReadersOf`, from the
`m.read` receipts the ticks already use: no new event). A receipt on an
event that is no message (a reaction, an edit) stops at the message before
it; the user and the sender of that message are left out. An album gathers
the readers of its images.

- Settings › Appearance, « Read receipts under messages », a choice of this
  device: Ticks only (the default: nothing under the messages, Clément,
  2026-10-29), Avatars (five at most then « +N », their names in a tip),
  Names (up to three, then « Seen by Alice, Bob and 25 more »).
- The « Seen » submenu of D327 stays in every style: it lists everyone who
  read that message, not only those who stopped there.

## D471. A category of the room list takes a fifth of the screen, folded it counts its unread (asked by Clément, 2026-10-29)

In the list by category (`sections`), a long category pushed the others out
of sight. Each category now holds at most 20 % of the height of the screen
(`ds/CappedList`); « Show more » under it shows the rest, « Show less » cuts
it again. A search is never cut.

Folded, Groups and Direct messages counted only the rooms left in them,
never the unread ones, which go to « New messages » (D261): their badge
stayed empty. The count of a folded category now takes all its rooms, so
that a folded category tells it holds something unread.

## D472. A press on who has read lists them all, with the time (asked by Khaled, 2026-10-29; completes D470)

The avatars under a message, or its line of names, are a button: it opens
the list of everyone who read that message, not only those who stopped
there, each with the time of their receipt, as the « Seen » submenu of D327
does, so that « +N » can be named; a row opens the profile. It opens for
one reader too. An album lists the readers of its first image.

## D473. On a phone, search and the assistant go in the « … » of the header (reported by Khaled, 2026-10-29; updates D315)

At 390 px the four buttons of the header (assistant, call, search, « … »)
left « perf te… » of a room named « perf test (Claude) ». Below 769 px the
header keeps the call and the « … » only: « Search » and the assistant
(« Invite my assistant », or its request waiting, greyed) open the menu,
first. From 769 px up nothing changes. Inside Twake Space the header has no
« … » and keeps what it shows.

## D474. Presence is read again only for the people on screen, slower without the focus (#890, 2026-10-29; updates D80)

D80 read the last 20 people shown every 15 s, long after they left the
screen: an account at rest sent 80 presence reads a minute. A person is now
read again only while an avatar, a status or a presence line of theirs is
mounted, in a visible tab (`Presence.subscribeShown`), at most the 20 shown
last.
The reads run every 15 s while a tab of the account has the focus
(`subscribeFocus`), every minute otherwise; the user is still kept online
every 30 s while a tab is visible. In the frame of Twake Space the focus is
often in the page of Space: the presence shown in Chat then changes within a
minute.

## D475. The status field asks « What are you up to? » (asked by Tatiana, 2026-10-29)

The label of the status field said « Status », under the title « My
status »: it read as an empty placeholder. It now asks « What are you up
to? » in every language, the examples « In a meeting, on holiday… » stay as
its placeholder (#869).

## D476. The consent bar is a strip along the bottom, the screen keeps only its height (reported by Tatiana, 2026-10-29; updates D383)

The consent bar was a floating card with a 16 px margin, and the screen reserved its height plus 32 px, so a blank strip showed around it. It is now a full-width strip flush with the bottom edge of the viewport (its content centred), and the screen reserves exactly its height. The composer and the last controls stay reachable, as D383 asks.

## D477. After a file is sent or cancelled, the focus goes back to the message field (asked by Quentin, 2026-10-29)

Picking a file mounts the attachment dialog and its unmount lost the focus
(MUI gave it back to the menu item that was gone, or to the page). The dialog
no longer restores the focus; when it closes, sent or not, the composer it was
opened from puts the caret back in its text (`focusRef` of `Composer`, filled
for `useAttachmentSender`), in the room and in a thread. On a touch screen the
keyboard stays down.

## D478. On a touch screen a room row opens at the first tap; a long press opens its menu (reported by Quentin, 2026-10-29; updates D231)

Through Sentry (#883): on iOS Safari a tap on a conversation only showed its
hover state (the « … » replaced the time and the count), and a second tap was
needed. The hover of a room row, of an album tile and of a row with a hover
action now applies only where the device can hover (`@media (hover: hover)`);
keyboard focus and an open menu still show the « … ». On a touch screen the
hidden « … » of a room row takes no tap, and a long press (500 ms, cancelled by
a move of more than 10 px or by the end of the touch) opens the menu of the
row at the finger, as the right click does with a mouse (`watchLongPress`,
pointer events, as iOS Safari sends no `contextmenu`). The click that follows
a long press opens nothing.

## D479. A new group opens as soon as it exists; its people are invited behind it (reported by Tatiana, 2026-10-29; updates D187)

After « Create » with people picked, the page stayed on the form although the room existed: it waited for the picture and one invitation per person, in series, each of which can take long. The room now opens as soon as it is created. Its picture and invitations run behind it, all at once (`finishNewRoom`), and the listener of the suggestions is invited without being waited for. The button shows a spinner while the room is made, a failure of the creation shows its message, and people who could not be added are told by a notice of the App, since the form is gone by then.

## D480. The people picked for a group show as a strip of avatars at the top (asked by Tatiana and Clément, 2026-10-29; reverses D408)

In « Add people » only the count of the people picked showed, so QA could not
see who was picked without scrolling the list. The picker now shows them under
the search, WhatsApp style: one line of avatars with the first name under each,
scrolling sideways (never wrapping, so it never eats a phone screen), a small
cross on each avatar to deselect (`Remove <name>`, a 24 px target, event
`picked_person_removed`). The newest picked is at the end and scrolled into
view. The count and « Select all » / « Deselect all » stay. The strip is in
`PeopleSelect`, so it shows wherever people are picked at once (new group, add
members, assign roles), not in a single pick.

## D481. The emoji picker offers only the emojis the device can draw (reported by Tatiana, 2026-10-29)

On Windows 10 the system emoji font stops around Emoji 12, so the picker showed
hundreds of recent emojis as boxes (#885). The app draws one sample emoji of
each Emoji version on a canvas once per page load, finds the newest version
drawn (with colour, or with a shape that differs from the box of an unassigned
code point), shows everything when it cannot tell, and
hides every newer emoji in the picker, its search, the `:` suggestions and the
recent list. A small generated table (`src/domain/emojiVersions.json`,
`scripts/gen-emoji-versions.mjs`) gives the version of the emojis newer than
Emoji 11. Emojis received in messages are drawn as they come.

## D482. A question of the assistant closed stays closed; a setting turns the pop-up off; its text reads in full (reported by Quentin through Sentry, 2026-10-29; updates D193)

The card of a yes/no question of the assistant cut its title and context to
one line and its text to four, with no way to read the rest; a card closed
with × came back after a reload; and nothing turned it off. Now the title
wraps to two lines and a « More » / « Less » button shows the whole text
when it was cut (the card scrolls inside, never taller than the screen). A
card closed with × or Escape is stored by its id in the account
data (`app.twake.chat.dismissed_questions`, id to expiry, expired ones
pruned, 50 at most), so it never floats again on any device (« Open » only
closes it for the session); the question
stays answerable under its message in the room (D96). A switch in
Settings › Assistant, « Questions in a pop-up » (account data
`app.twake.chat.question_popups`, on by default), turns the floating card
off: questions then show only in their room. The language of the text is
the assistant's, written by the harness: it must read the language from the
common settings (twake-harness, out of this repo).
Nothing shows before the first sync has brought the account data (the
switch is disabled meanwhile); once it did, an absent list means none closed
and an absent switch means on. Saves of closed ids wait for each other, and a
save that fails brings the card back with a notice. Account data has no
compare-and-set: two devices closing at the same moment can lose one id (the
card then shows again once; accepted).

## D483. A folded space counts the unread of its rooms (reported by Tatiana, 2026-10-29)

The Chat badge of the bottom bar showed 1, later 5, while every row looked
read (#865). A folded space unmounted its rooms and its row showed only its
own count, so the badge counted rooms with no badge on screen. The folded row
now sums its rooms and subspaces, as a folded category does (D471), with the
mention style when one of them has a mention; a favourite channel shows in
Favourites and is not counted again. A read receipt on a message the client
does not hold is left as matrix-js-sdk does it: everything held counts (#710).

## D484. A room search says when it read only part of the history, and can search older messages (reported by Tatiana, 2026-10-29; completes D21)

Searching « owner » in a room found nothing while the Flutter client, which asks the server, showed a message: our search reads only the local index (D21), fed by the messages this device has held, and with zero results it said a plain « No message matches », so nothing told that the history was only partly read. The search now says it also with no result, and offers « Search older »: it pages the room history back (30 messages a page), searches again after each page and stops at the first new match, at the start of the room, after 40 pages (1200 messages: a bound on the requests of one press, pressing again goes on) or on « Stop ». Messages before « Delete chat » and messages of ignored users stay out, in the first search too (which did not filter the ignored before); the reading also stops at the Delete chat boundary, as the conversation does. A page is read once its encrypted events are decrypted, and only its new messages are searched. Encrypted or not, the content of the index still goes nowhere. Left for later: for rooms in the clear, also ask the server (`POST /_matrix/client/v3/search`, as Element does), which needs its own Dnn, a port with a contract suite (D446), the merge of both lists and the Delete chat filter. Refs #881.

## D485. The card of a thread has no title (Clément, 2026-10-29; updates D3)

The card under a message that opens a thread showed the text of that message as its title, just below the same text in the bubble. It now shows only the number of messages, the unread dot and the last reply.

## D486. Who has read under a message is nothing to press (asked by Clément, 2026-10-29; reverses D472)

The avatars, or the line of names, under a message opened the list of its
readers (D472): a click on a message there opened a menu. They are a plain
display again, their names in a tip on hover and for screen readers; the
« Seen » submenu of the « … » of the message still lists everyone who read
it, with the time (D327).

## D487. A mention stays a mention after an edit or in a draft; « @room » shows as a pill (reported by Clément, 2026-10-29)

Mentions were lost in two places and one was hidden. An edit sent `m.mentions: {}` and re-linked nothing, so a corrected message showed its names as plain text; a name picked from the « @ » list lived only in the state of the composer, so leaving the room before sending dropped it. Now the correction keeps the mentions of the original (read from its matrix.to links and `m.mentions.room`) whose name the new text still holds, plus those picked while correcting. Per spec v1.7, `m.new_content['m.mentions']` holds all of them and the top-level `m.mentions` only the people (or the room) newly named. The picked suggestions are saved with the draft in the session storage (`#picked` next to the text; plain drafts still load) and restored into the composer. A message that names everyone (`m.mentions.room`, or « @room » in the text of a message without `m.mentions`) draws « @room » as a pill in the colour of the links, with nothing to open. The highlight and the Activity entry for « @room » already come from the push rules (`isMention`), unchanged.

## D489. The hover of a message shows the quick reactions again (asked by Clément, 2026-10-29; updates D234)

The six fixed reactions and the chevron of the whole picker sat only at the head of the menu of the « … » (D234). They are back on the hover of a message, as a small floating row over its top right; the chevron opens the picker beside it. While the menu of the « … » is open, that row is hidden: the menu holds the same reactions at its head.

## D490. The formatting bar of the composer is always shown (asked by Clément, 2026-10-29; updates D35)

The formats (and the Scribe) waited folded behind a small tab over the top left of the field, its arrow unfolding them. The tab is gone: the bar is always shown over the text. Its arrow at the right still unfolds the formats past the main ones, and the Scribe still takes their place when opened.


## D491. The address of a channel (#name:server) is a link that previews it and joins it (asked by Clément, 2026-10-29)

« # » is Matrix: a room alias (`#name:server`), linked as `https://matrix.to/#/#name:server`. The composer already offered the joined channels after « # » and sent the pick as that link. Now an address typed by hand (`#general:linagora.com`, `#dev:localhost:8008`) is a link too, in the text and the HTML of a message; a hashtag without a server (`#tag`) stays text. A link to an address opens in the app: the room of the list when the user is in it (`/rooms/#name:server` shows that room), else its preview from the public directory of the homeserver (name, topic, « Join · n members », or « Ask to join » on approval). An address the directory does not list says the conversation is unavailable and offers to try to join it.

## D492. The text of a message never moves on hover or focus (asked by Clément, 2026-10-29; updates D410)

A message is drawn with `content-visibility: auto`, whose containment places it on a whole pixel. On hover, keyboard focus or an open menu it switched to `visible`, so that the quick reactions over its top were not clipped: the message went back to its fractional place (sizes in rem) and its text moved by 1 px. The message now keeps its containment in every state; its clip margin grows from 8 to 24 px, room enough for the quick reactions and their shadow.

## D493. The quick reactions of the hover sit above the message (asked by Clément, 2026-10-29; updates D489)

The row of D489 floated over the top right of the bubble and hid half of a one-line message. It now sits above the message, on the top edge of its hover box: it covers the foot of the message before (its time and ticks), never the hovered one, and the pointer reaches it without leaving the hover. The clip margin of D492 grows from 24 to 48 px so that the row and its shadow are never clipped.

## D494. A message sent shows at once (asked by Clément, 2026-10-29)

Measured on the dev cluster, in a room in the clear: the bubble of a message sent took about 185 ms to show, 150 of them waiting for the refresh of the whole account (`LiveUpdates`, `REFETCH_DELAY_MS`); the server then answered about 230 ms later. Now the composer of a room reads that room again as soon as it sends: the client in the shared worker holds the local echo before that read reaches it. The bubble shows in 30 to 56 ms; the refresh of the account is unchanged.

## D495. A message on its way shows a clock, as on mobile (asked by Clément, 2026-10-29)

The words « Sending… » beside the time become a clock, in place of the ticks, while the message goes to the server (`EventStatus` other than sent), as the mobile app draws it (`Icons.schedule`). Then one tick: the server accepted it; two blue ticks: someone read it. No « delivered » state: Matrix has no delivery receipt, and the grey double tick of the mobile app only means sent. No delay before the clock: it shows for as long as the send really takes.

## D496. The time to send a message is measured in the page (asked by Clément, 2026-10-29)

Clément: a message often takes about a second to show or be sent, in a room in the clear. Before changing anything, the page measures it: `twake-chat:send-shown` (Enter to its bubble on screen) and `twake-chat:send-sent` (to the bubble marked sent), see `docs/performance.md`. The suspect is the path of the bubble to the screen: the SDK adds the local echo at once, but the screen refetches every query of the account 150 ms after (`LiveUpdates`), each through the shared worker.

## D497. The avatar close to its bubble (asked by Clément, 2026-10-29)

As in Messenger, 4 px between the avatar and the bubble of a message, in place of 8; the « … » keeps its 8 px from the bubble, and the reactions under it follow the avatar.

## D498. TypeScript 6, not 7 yet (asked by Clément, 2026-10-29; replaced by D973)

The app moves to TypeScript 6.0. TypeScript 7 (the compiler written in Go) waits: `ts-jest` (`<7`) and `typescript-eslint` (`<6.1.0`) do not accept it yet, and `npm ci` fails on it (Dependabot PR 832, closed). With 6.0: the types of Rsbuild declare the stylesheets imported for their side effect, the tests compile with `moduleResolution: bundler` (`node10` is deprecated) and an explicit `rootDir`. The `e2e/` package keeps its own TypeScript.

## D499. Only one emoji alone is drawn big; several keep their bubble (asked by Clément, 2026-10-29)

Updates D226. A text message made of one emoji and nothing else is drawn at 48 px without bubble colour, shadow or tail, as Twake Chat mobile does (`isJumboEmoji`). Two emoji or more, alone or not, are an ordinary message in its bubble, at the size of the text.

## D500. The avatar stands at the last message of a run (asked by Clément, 2026-10-29)

In a run of messages by the same author, the name stays above the first bubble and the avatar moves to the foot of the last one, as in Messenger and Twake Chat mobile (`MessageBubble.isLastOfGroup`). A run of one message keeps both.

## D501. No « Seen » row in the message menu of a direct room (asked by Clément, 2026-10-30)

Updates D-seen. In a direct room, the menu of a message never shows « N Seen »: on the message of the other person it could only name the user, and on the user's own the avatar under the bubble already says it was read. Groups keep it.

## D502. « # » offers channels, groups and spaces, never people (asked by Clément, 2026-10-30)

After « # », the composer offers only a room with a name or an address of its own. A direct room is left out, and so is a room with no name, named after its members: a conversation with people that some clients make without `m.direct`.

## D504. The search of the room list finds every room of the account (asked by Clément, 2026-10-30)

With thousands of rooms, the search of the list only found the rooms the sync had brought: the user could neither scroll to an old chat nor search it. The room index of D503 keeps the name of every room, or the names of its people for a direct chat (`name`, `heroes`). As the user stops typing, the rooms of the index whose name holds the search and that the sync has not brought, 20 at most and the most recent first, are subscribed to with the full state (`findIndexedRooms`, `saveRoomSearch`) and come to the list as any other; an empty search lets them go. Below the window, nothing is asked: every room is already there.

## D505. The language field shows its icon at the right, in blue (asked by Clément, 2026-10-30)

The chosen language showed the icon of its menu item before the name, out of the field. The field now shows the name alone; the globe (or the laptop for « Like the browser ») stands in the primary colour at its right, out of the field (Clément, 2026-10-30: first built inside the field by mistake); the menu keeps its icons.

## D506. Every format in the formatting bar, no arrow (asked by Clément, 2026-10-30; updates D35 and D331)

Feedback: the arrow « More formats » should not exist; the full bar at once.

- The formatting bar shows every format, without the arrow that unfolded
  the ones beyond the main formats. In a narrow column it wraps.
- Closing the Scribe brings the formats back at their full width, fading
  and sliding in: the composer no longer grows and shrinks for a moment.

## D507. The cross of a picked person sits on its avatar (decided by Clément, 2026-10-30)

The cross that takes a person out of the strip of « Add people » fell under their name, half cut by the strip (#935). Since the badge of the bell (#600, 2026-10-22), `IconAction` kept its button in a span always in `position: relative`, so a caller placing the button in absolute through `sx` placed it against that span, in the flow. The strip (#904, 2026-10-29) never worked; the close button of `IntentDialog`, shown while the Drive picker loads and on its error, regressed with #600. The span is positioned only when it holds a badge now: every caller places the button through `sx` again, as before #600.

## D508. A link preview is a few lines: a wide picture capped on top, any other a small square beside the text (reported through Sentry, issue #918, 2026-10-30; updates D362, to confirm with Bob)

- Feedback (Sentry, 0.6.2): « Is the link preview height to big? It takes a
  lot of space ». The card of D362 put the picture on top, up to 200 px,
  then the site, a title of any length and three lines of description:
  about 300 px for one link.
- The card now chooses by the shape the page gives (`og:image:width` /
  `height`), as Slack, WhatsApp and Telegram do. A wide picture (1.5:1 or
  wider, a GitHub or news card) stays whole on top, as D362 asked, cut to
  120 px. Any other, or one of unsaid size, is a 56 px square (cover,
  rounded 8 px) beside the text, as the Links tab.
- The title and the description are two lines at most each.
- A wide picture is the 640 px `scale` thumbnail; a square one the 112 px
  crop (56 px at 2x), the request the Links tab shares.
- Unchanged: the card is the link (D408), the picture is decorative
  (`alt=""`) with a wave skeleton while it loads, nothing is asked in an
  encrypted room (D211).

## D509. A room opened from Spotchat and a thread window take the typing (feedback TWAKE-CHAT-1C and 1A, issues #929 and #910, 2026-10-30)

Two Sentry reports (#929, #910). Opening a room moves the focus to its title,
and the message field takes it only when the room was opened with a mouse: a
keyboard user stays on the title (`:focus-visible`), from where they read the
conversation. After Enter in Spotchat (Ctrl+K, ⌘K) the title counted as
focused by the keyboard, so the field never took the focus. A room picked in
Spotchat is a room to write in: it opens with the caret at the end of its
message field, from the keyboard too (`navigate` state `compose`, `autoFocus`
of `Composer`). A message picked there still opens at its place. Going back
to that page in the history opens it the same way.

The window of a thread now does as a room: its reply field takes the caret
when the window opens with a mouse (`focusKey` of `ThreadConversation`, set by
`ThreadPanel` only: the thread beside a call never takes the focus). Opened
from the keyboard, the focus stays on its title.

- **Unread state is unchanged**: a room read with a private receipt is not
  unread. Receipts already sent stay public. (The own receipt was the newer
  of the public and the private one by time; replaced by D510: the furthest
  of them in the timeline, `ownReadEventIds`.)
  (their last own event) is ignored (`ownReadEventIds`), so the messages
  auto-accepted invitation (`ownReadEventIds`). In any other room the history

## D510. The furthest receipt of the user counts, whatever the SDK kept (decided by Clément, 2026-10-30)

After a reload, a room read to the end showed « 2 unread messages » (#710). The sliding sync brings the receipts after the timeline: by then the SDK is fetching each thread again and its timeline is empty, so it cannot order the receipt of the server against the one it made up on the last reply of the user, and keeps that older one. The unread count now looks at every receipt of the user, public, made up by the SDK (never in an auto-accepted room, D235, D248) and private, and reads up to the furthest the timeline holds (`ownReadEventIds`), in the main timeline as in a thread. It no longer picks between the public and the private receipt by their time: that is when they were sent, not what they read; this replaces that rule of D55. A receipt on an event the client does not hold still counts for nothing, as before.

## D512. The draft of a conversation is the same in every open tab (asked in #930, 2026-10-30)

With several Chat tabs open, the text started in a conversation shows in the same conversation of the other tabs, so the message can be finished and sent from any of them (#930). The drafts stay in the `sessionStorage` of each tab (D16), and this amends D396, which said no other tab sees them: every change of a draft or of its mentions goes to the other tabs through a BroadcastChannel (`twake-chat.drafts`), in memory, never through `localStorage`; a new tab asks the open ones for theirs, and only it takes their answers (never another open tab, which a tab restored after the browser discarded it could set back to an old text); a draft it held that no open tab knows, and that it did not change since, goes: a message sent from another tab is never offered again, at the price of a draft of a tab the browser discarded, which a tab opened meanwhile never knew. The last change wins, as in Slack: one person types, in one tab at a time, and the composer of the other tabs shows the new text at once. A send or a clear forgets the draft in every tab. A message of the channel is taken only when its key is a draft key. The composer shows a draft of another tab by mounting again; a « Mention » from a profile is inserted once, never again at such a mount.

## D513. A file going up waits for one upload, and hides the empty-chat card (decided by Clément, 2026-10-30)

Follows #880. The thumbnail of an image or a video and the file itself go up together (`sendAttachment`), in the clear or encrypted alike: the message waits for the longer upload, not for both in a row. A file going up, or one that failed (D322), is in the timeline: the card of an empty conversation (« Congratulations on your new chat! », or the empty Broadcast) no longer stays over it in a new room until its message arrives. Once sent, the bubble goes only after the room's view is read again with its message, so the card never comes back between them. When the thumbnail fails, the message goes without it (its fields are optional; Element does the same); when the file fails, the message fails once both have settled, never leaving the other going up unseen. A stopped upload is never sent, even when its file landed. A text sent in a new room already shows at once, marked as sending, since the room's view is read again right after the send (#925).

## D514. An old emoji keeps its version, and flags drawn as letters are not offered (decided by Clément, 2026-10-30)

The table of emoji versions (D481) gave an emoji the version of its newest skin tone, so a device stopping at Emoji 12 (Windows 10) lost 🤝, 💏, 💑, 👯, 🤼 and the couples, all from Emoji 2 to 12. `scripts/gen-emoji-versions.mjs` now keeps the oldest version of each emoji, skin tones aside. Windows has no flag glyphs: 🇫🇷 is drawn as the letters F and R, wider than a cell, which took the clicks of the next one. The canvas test now also measures a flag against one of its letters; twice as wide, flags are not offered (picker, its search, « : » suggestions). A cell still cuts any glyph wider than itself, as a last guard (#906).

## D515. Spotchat finds people by their name (asked by Clément, 2026-10-30; updates D42)

Feedback: « quentin » found nothing in Spotchat, « valmor » found the direct chats titled « Qvalmori »: Spotchat matched the titles of rooms only, and a direct room is titled by the Matrix name of the person.

- Spotchat also asks the address book and the directory of ToM, as the search of the room list does (D147, `useContactChoices`): by name, e-mail or Matrix id.
- The direct room of a person found is listed with the conversations, whatever its title.
- A person found with no direct room shows under « People »; Enter or a click opens the direct room with them, made if need be, the caret in its field (D509).
- « Create the channel » shows only when no room and no person matches.

## D516. Who can join a room, and the room directory, are set from Edit (asked by Clément, 2026-10-30; updates D42, D178, D388)

Until now the join rule was chosen at creation only. Clément: « Public: visible in the directory, anyone can join », and the settings of a group in its Edit mode, with a way to take it out of the directory.

- **Edit has « Who can join »** (`ui/RoomAccessSettings`): « Invite only » (`invite`), « On request » (`knock`), « Public » (`public`), then a switch « In directory » (`setRoomDirectoryVisibility`). The current state is read with `getRoomDirectoryVisibility`. Saved by « Done » with the rest (`saveRoomAccess`: the rule first, then the listing); event `room_settings_saved` with `field: 'access'`.
- **Public lists the room**: choosing « Public » turns « In directory » on, and it can still be turned off before « Done ». The two are otherwise independent: an invite-only or knock room may be listed (D206), and a public room may be left out.
- **Only with the power to send `m.room.join_rules`** (`RoomPermissions.canSetJoinRules`); never for a direct message. Synapse may still refuse to publish (403): the error shows in the Edit view.
- **Encrypted room**: never « Public », never listed (D187, D203): neither is offered, and the use case refuses them (`encrypted`). A room that already is both keeps the controls, so it can be taken out.
- **Restricted rooms** (`restricted` to a space, as the rooms made in a space, D42) are their own state: the screen says « Members of a space can join. This isn't changed here. » and offers no rule, so a change never drops it silently. The directory switch stays.
- **Public page (D178, D388)**: while the page is on, the room must stay public and listed. « Public » and « In directory » are shown locked on, the other rules are disabled, with a line saying so; turning the page off (which unlists the room, D388) frees them. Unlisting alone never turns the page off.

## D517. The share link of a room is a link (asked by Clément, 2026-10-30; updates D162)

Feedback: the « Share link » of the info of a public broadcast showed its bare address (`#twake-chat-release-notes:linagora.com`).

- The card shows and copies the link of the room in Chat by its address, `<origin of Chat>/rooms/%23<alias>`, which opens the room, or its preview with « Join » for someone not in it. The public web page keeps its own line (D350).

## D518. The room list is a skeleton until the first sync is read whole (asked by Clément, 2026-10-30; updates D503, D510)

On a large account, while the app loaded, every room showed as unread (blue counters, « @ »), names half drawn, and only later did the list settle. Cause: the SDK says `Complete` before it reads the receipts, which are in an extension of its last stage (`ExtensionReceipts`, post process), and the client counted every message after a receipt it did not hold yet; each event of the response also told the screens at once. Now `MatrixChatRepository.watchResponses` registers an extension that comes last: the sync is `ready` only when that extension ends, i.e. when the first response is read with its receipts, and the screens are told once per response, never in the middle of one (a room brought later, as by D503, does not flash either). Until then `fetchRoomList` answers no room, so the list shows a skeleton shimmer (`ListSkeleton`), and the unread total of the Chat tab and the badges of Twake Space hold at zero. The list of the last session no longer fills the rows while loading (it is still written, not read). A receipt on an event the client does not hold still counts for everything (D510). No timeout: a sync that never answers shows the skeleton, as it showed an empty list before.

## D519. The avatar and the tail on the last bubble of a run, one to one too (asked by Clément, 2026-10-30; updates D500 and the bubble tail of D194)

Feedback, comparing with Twake Chat mobile: in a run of messages by the same author without interruption, the tail of the bubble was on the first message, and a direct room showed no avatar at all.

- The tail is at the foot of the last bubble of a run, beside the avatar (D500), for the user too.
- A direct room shows the avatar of the other person on the last message of each run; the name stays hidden (nobody else to tell apart).

## D520. The « Seen » submenu opens on hover only after a rest of 300 ms (asked by Clément, 2026-10-30)

Feedback: in the « … » menu of a message, the pointer on its way up to the reactions crossed the « Seen » item, which opened its list of readers at once; that submenu took the next click, so a reaction needed several. Now hover opens a submenu only when the pointer stays 300 ms on its item, and leaving it earlier cancels it (`MessageToolbarMenu`). A press and arrow right still open it at once.
## D521. A flat video keeps a frame of 120 px at least (asked by Clément, 2026-10-30)

Feedback: on a video much wider than high, the bar of the player (corner player, larger, whole screen) overlapped the controls of the browser at its foot. Now the frame of a video in a message is 120 px high at least; the video stays centred in it on black (`VideoPreview`).
## D522. The clock of a message on its way takes the room of a tick (asked by Clément, 2026-10-30)

Feedback: when the clock of a message on its way became a tick, the bubble changed height. The clock was in an inline wrapper, which took the height of a line of text, the tick sat alone in the row of the time. The clock now carries its test id itself (`ReadTicks`), without a wrapper; the e2e checks the bubble keeps its height.
## D524. The reactions stand under the bubble (asked by Clément, 2026-10-30; updates D183)

Feedback: the first reaction to a message resized its bubble: the reactions sat inside it on the line of the time, which left the line of the text. Now they stand under the bubble, past the place of the avatar, as the viewers of the footer; the time stays where it was and the bubble keeps its size. An outlined chip takes the paper of a bubble, over the wallpaper.
## D523. A room opens where the user left it, else at its first unread (asked by Clément, 2026-10-30; updates D83)

Feedback: the scroll was never where expected when switching rooms (each room remounts its timeline, nothing kept a position).

- A room opens where the user left it: the first message in view and its distance from the top, or the bottom, kept in memory per tab (`ui/scrollMemory.ts`, never stored). The message keeps its place while images above it load, until the user scrolls.
- No saved place, or one left at the bottom (messages came since), with its first unread off screen: it opens with the « New messages » divider at the top; otherwise at the bottom. Order: `?event=`, saved anchor, first unread, bottom.
- The timeline ignores a zero-height list (the main pane is `display: none` while the info opens on a narrow screen): it no longer counts as « at the bottom ».
- Once a `?event=` jump is done the address drops `event` (replace), so Back does not jump again; a search keeps it (`q`). The message is highlighted for 2 s (D693).
- In a call of a channel, the call thread hides the timeline (`isHidden`) instead of unmounting it; the place is saved before and put back after.
## D527. The room list shows without waiting for contact names, completes itself and says so (asked by Clément, 2026-10-30; updates D302, D503)

Feedback on production: the list took ages after a reload, rooms came only when scrolling, and nothing said they were loading. Measured on 87 rooms: sync ready at 3.6 s, rows at 5.4 s; the gap was the first read of the address book (ToM, 1.7 s), awaited by the list.

- Contact names never hold a list back. They are read when the ChatApp is created, kept on the device per account (`twake-chat.contact-names:`, cleared at sign-out) and served at once on a reload, refreshed behind. Only without a kept copy (first sign-in) the list and the chat view wait 300 ms at most (`FIRST_NAMES_WAIT_MS`), then show Matrix names until the names land and `LiveUpdates` reads them again. This updates D302: a name may show as the Matrix name for a moment, on a first sign-in only.
- The names and the contacts screen share one address book request.
- The worker tells the progress of the list (`rooms.fetchRoomListProgress`: shown, total, isLoadingMore). After each sync response it widens the list by 100 rooms, one step at a time, 250 ms apart, up to 500 (`ROOM_LIST_AUTO_MAX`); never while a room is opening and its first response is not in. Past 500, scrolling 80 % of the list widens it, in every view (the All-only restriction of D503's follow-up is gone), and so does its footer coming into view, for views too short to scroll; no « Load more » button (Clément, 2026-10-30).
- The skeleton stays until the first rooms are in the window. A footer under the list (outside the `<ul>`, `role="status"`) says « Loading N more conversations… » while it widens.
- The list container does not set `overflow-anchor`: the browser's scroll anchoring keeps the rows in view when others are inserted above; no script.
- Not measured: the cost of decrypting each step of 100 rooms on an encrypted account.

## D528. The font is a woff2 and the build is pre-compressed (asked by Clément, 2026-10-31)

On chat-ng the Inter TTF (859 kB) went out uncompressed, the 7.8 MB crypto WASM was gzipped again at every request, and nothing preloaded the font.

- `public/fonts/InterVariable.woff2` (344 kB, full variable font, all scripts) replaces the TTF: every browser Chat supports reads woff2, so there is no TTF fallback. `index.html` preloads it; `font-display: swap` was already there.
- The font is not hashed, so it is cached 30 days (not `immutable`); a new font gets a new file name.
- `npm run build` ends with `scripts/precompress.mjs`, which writes a `.gz` next to every text file of `dist/`; nginx has `gzip_static on`, `gzip_comp_level 6`, `gzip_vary on` and the font types in `gzip_types`. The WASM goes from 7.4 MB to 2.0 MB without any CPU at request time.
- No brotli: the `nginx-unprivileged` image has no such module.

## D529. The Matrix SDK stays out of the page bundle (asked by Clément, 2026-10-31; updates D19)

The client runs in the shared worker, yet the first JavaScript of the page held `matrix-js-sdk` (906 kB gzip). Measured after the change: 628 kB; the budget goes from 920 to 650 kB.

- `accountTarget` lives in `app/rpc.ts`, `DEVICE_KEYS_DIVERGED` next to `REKEY_MESSAGE` in `adapters/matrix/storeKey.ts` (still re-exported by `startMatrixChat`): the page no longer imports the worker or the client to read a constant.
- `discoverHomeserver` and `matrixLogin` load the SDK with `import()` where a discovery or a login runs, so the sign-in screen fetches it on demand. `buildSsoLoginUrl` builds the URL by hand (same URL as the SDK) and stays synchronous.
- Without a shared worker the page still runs the client through `import('./matrixSession')`, as before.

## D531. A sync refetches neither the presence nor the link previews; no room list in the storage (asked by Clément, 2026-10-31; updates D54, D518)

Performance audit of 2026-10-30 (`docs/research/perf-audit-2026-10-30.md`, findings 4, 17, 20).

- The presence of a person is set by the poll that `LiveUpdates` listens to (D54); every sync also refetched every presence query on screen: a `GET /presence/{id}/status` per direct room row and per person shown, at each message, receipt or typing of any room. Now the sync leaves it (`FOLLOWS_SYNC.presence: false`), and a row mounted again within 15 s reads no one again (`staleTime`).
- A link preview does not change; the sync refetched it anyway, and the SDK keeps its own cache per minute only: one `/preview_url` per link and per minute. Now it is read once (`'link-preview': false`).
- The room list was still written to `localStorage` at every refresh (a `JSON.stringify` of the list on the main thread), but read by nothing since D518. It is no longer written; the copy an older version left is removed at start and at sign-out.

## D532. Opening a room asks the server nothing to know if older messages wait (asked by Clément, 2026-10-31)

Performance audit of 2026-10-30 (`docs/research/perf-audit-2026-10-30.md`, finding 14). The first opening of every room waited for a `/messages` of one event, a probe telling whether a message lies behind the sync window, so that « Load earlier messages » never led nowhere. Since the timeline loads older pages by itself at 80 % of the scroll (no button), a page that finds nothing costs the same request, and only when the user scrolls up. Now the backward token tells (with the creation of the room in the timeline meaning none): no round trip on the first paint. A page that reaches only setup events ends the history as before (the SDK drops the token at the creation).

A first attempt (the probe kept but no longer awaited, the empty window paged in the background) was measured slower on the local stack: the late answer refetched every query of the sync and the empty room painted empty first; it was dropped.

## D533. The room list skips rows far from the view and loads their avatars late (asked by Clément, 2026-10-31; updates D527)

With up to 500 rows mounted (D527), each row fetched its avatar (a blob, so `loading="lazy"` cannot apply) and, for a direct room, its presence, seen or not.

- `RoomRow` has `content-visibility: auto` and `contain-intrinsic-size`, as the bubbles: the browser skips the layout and paint of far rows; find-in-page, keyboard focus and the list semantics are kept. No virtualiser: it would take over focus, scroll to the active row and the 80 % load for little more.
- `DeferredAvatar` (`ui/DeferredAvatar.tsx`) draws the initials until its row is within one screen of the scroll container (`useNearViewport`, one shared `IntersectionObserver` per container), then mounts `PersonAvatar` (picture, presence) for good. The assistant's icon needs no fetch and shows at once; without `IntersectionObserver` everything starts at once.
- Next, if the benchmark of 500 rows still shows mounting: a virtualiser.

## D534. What is closed or unused is not built when a room opens (asked by Clément, 2026-10-31)

The first room opened after a load cost 0.5 – 2 s of main thread, 60 % in the MUI / emotion style engine; every later room took 60 – 100 ms.

- `useOpenedOnce` (`ds/`): menus and dialogs are built at their first opening and stay for the exit animation. `ConfirmDialog` (about fifteen closed on a screen), `MessageToolbarMenu` (one per message, the room row, the attach « + »), `JumpToDate` and the reaction picker of a message no longer mount while closed.
- `ui/lazyPanels.tsx`: call view, poll dialog, space landing, Create pages, PDF and image viewers and the emoji picker panel are `lazy()` chunks (no fallback, they are modals or follow a click), fetched on idle after the room list shows (`prefetchPanels`). Only this file may import them.
- A room without a call mounts no `CallView`.
- The format toolbar is always shown with the composer (Slack style, no hidden state): left as is.
- Initial JavaScript 628 → 622 kB gzip (after D529); budget 650 → 640 kB. Measured on the production image (300-room account, headless): JS heap after four rooms 68 → 57 MB; main-thread blocking on the first room opened 85 → 77 ms.

## D535. Speed is measured in the app: room open, Web Vitals; connections open early (asked by Clément, 2026-10-31)

Performance audit of 2026-10-30, « Practices of 2026 not in place ».

- `twake-chat:room-open` measures the route to the first message or the empty state; with the consent, `performance_measured` sends it (one in 10, `sampleRate`), the time to the room list and the Web Vitals (`web-vitals`, loaded after the first paint).
- The room list filter and the quick switcher read their field through `useDeferredValue`. The room switch needs no `startTransition` of ours: `BrowserRouter` sets the location in one.
- `public/preconnect.js` preconnects to the homeserver (`HOMESERVER_ORIGIN` written by `40-twake-env.sh`, the one of `config.json` by default) and to the SSO. No preload of `/config.json`: it is read with `cache: 'no-store'`, which a preload never serves; since D840, `preconnect.js` also starts that read itself, before the bundle. No `modulepreload`: rsbuild already writes the entry scripts in the HTML.
- The service worker routes navigations to the network (`addRoutes`); its handler answers media only, so a navigation preload would help nothing. Media routing is unchanged.
- React Compiler measured, not shipped: the entry chunk goes from 748 kB to 1 006 kB (+ 111 kB gzip), over the budget.

## D537. A change tells its room and its kind; the sync no longer reads the open room again for another room (asked by Clément, 2026-10-31; updates D518)

Performance audit of 2026-10-30 (`docs/research/perf-audit-2026-10-30.md`, findings 15, 16, 18, 19, 25, 26).

- `ChatRepository.subscribe` gives the listener the changes of a burst: `{ kind, roomId? }` (`timeline`, `decrypted`, `receipt`, `typing`, `state`, `account`, `crypto`, `sync`, `all`). One call per burst and one per sync response stay (D518): what changes during a response is kept and told when it closes. A caller that does not say what changed is `all`.
- `LiveUpdates` reads again (`refreshChanges`, `isAffectedBy` in `ui/queries.ts`) the queries of the changed room, the room list and its neighbours, and, for state, account and crypto changes, the others. A typing reads the typing queries of its room at once and the room list at most once a second; a receipt or a message in room B leaves the chat view of room A alone. Any change without a room, or of an unknown kind, still reads everything.
- Readers: `makeIsReadByOthers` asks the SDK once per member for the furthest event of the live timeline they read (a bisection: what is read is a prefix) and compares positions per message, in place of `hasUserReadEvent` per message and member. Thread roots and events outside the live timeline keep the old function. A receipt on an event the room does not hold counts as not read, as before.
- `readMessages` builds one `ReadLookup` (events by id, references by target) for the quotes and the polls; `readThreadStates` finds the position of a reply in a map.
- A bubble no longer subscribes to the whole room list: it selects `{ isDirect, isEncrypted }` of its room, so a message in another room redraws none.
- The search index saves the messages of 100 ms in one write; the common settings of ToM are asked every 5 minutes, not in a hidden tab.

## D538. A category of the room list never shrinks below its fifth of the screen (asked by Clément, 2026-10-31; fixes D471)

On a long list (many categories, a large account) the capped box of a category (`ds/CappedList`, `overflow: hidden`) was a flex item of the scrolling column and shrank to nothing: its rooms were gone from the screen, only « Show more » stayed, and a click on a room hit the button. The box now keeps its size (`flexShrink: 0`): a fifth of the screen at most, never less than its rooms up to that.

## D539. Only what the user writes reads a room, not a space link (asked by Clément, 2026-10-31)

A room with unread messages lost its count as soon as the user put it in a space. The SDK makes up a read receipt at every event the user sends, a state event as well (`m.space.parent`, a new name, topic or power levels), and `ownReadEventIds` took it as a real one. Now that made-up receipt counts only when it points at a message the user wrote (`isShownMessage`); the real receipts, public and private, are unchanged. A state event of the user reads nothing, in the main timeline and in the threads.

## D541. Oxlint runs the type-aware lint, ESLint the rest (asked by Clément, 2026-11-01; replaced by D973)

The lint took 4 min 15 of the 5 min 30 of a pull request check: the type-aware rules of typescript-eslint parse the whole project.

- `npm run lint` runs Oxlint (`.oxlintrc.json`, type-aware through `oxlint-tsgolint`), then ESLint. Oxlint takes every rule it implements, `no-unnecessary-condition` and `prefer-optional-chain` included; Prettier and the TanStack Query rules run in it as JS plugins.
- ESLint parses without the types and keeps what Oxlint lacks: `no-restricted-syntax`, `no-restricted-imports` by folder (Oxlint takes no `ignores` in an override), `react-hooks/exhaustive-deps` with its baseline `eslint-suppressions.json` (#742), and the import order. `eslint-plugin-oxlint` turns off in ESLint what Oxlint runs.
- Locally: about 6 s for Oxlint and 10 s for ESLint, in place of 4 minutes.
- Oxlint now sees one deprecated option, `e2ee` of livekit-client: kept, as `encryption` also encrypts the data channel of the call.

## D542. The card of a space lists its channels, and a new space comes with General (asked by Clément, 2026-11-02; completes D170; updated by D729: the channel is named like the space)

« Y'a rien, on peut pas parler dedans, ça sert pas à grand chose » : the card of a space led nowhere. A space stays no conversation, as D170 and the spec ask (`m.room.message` is discouraged in a space).

- The card shows the channels of the space under its actions, each row opening or joining its room (`SpaceChannels`, also in the info).
- A space created in Chat, a sub-space too, comes with a room « General »: restricted to its members, `suggested: true` in its `m.space.child`, and the same name for everyone, as the General of the bridge (D129). One creation event only, the space's. A failed General leaves the space and says nothing: its card offers « New group chat ».
- The children of a space are read in the order of the spec (« Ordering of children within a space »): valid `order`, then time of `m.space.child`, then room id. A `suggested` room is not moved: the spec fixes that order for a summary view, `suggested` being a rendering hint. The room list keeps its own order, as the spec allows.

## D545. A category of the room list shows its first rooms, then pages (asked by Clément, 2026-11-02; replaces the height of D471 and D538)

The category was held at 20 % of the height of the screen, a height that falls anywhere in a row: a piece of the next room showed above « Show more ». Rounding that height to whole rows was refused: it measures the page, and every row stays mounted.

Only in the list by category, outside a search, as before: `ds/CappedList` shows 5 rows, each click on « Show more » adds 10, and « Show less » goes back once all are shown. A space and its open channels count as one row, so that a page never parts them. The open room stays shown, its link past the first rows included, and the list keeps those rows when another room opens.

- **Limit**: a category no longer has a height cap: 5 spaces with their channels open can pass a fifth of the screen.
- **Limit**: the search of the browser no longer finds a room not shown yet; the search of the list is never cut.

## D546. The contact names read the contacts of the user alone (asked by Clément, 2026-11-02; updates D302)

`GET /_twake/addressbook` took 1.4 to 1.9 s on chat-ng, nearly all of it waiting for ToM, for 437 contacts. Of those, the names of D302 keep only the contacts of the user: 1 on the measured account. The names now ask for `?personal=true` (ToM #120). The contacts screen and the other lists still read the whole book, in a request of their own: the two no longer share one.

- A ToM without the option sends the whole book, and the names still keep only those contacts.
- When ToM fails, the names kept stay, instead of an empty list replacing them.
- **Limit**: the screens that need the whole book still wait for it; ToM #121 removes one of its two reads of the directory, its gain not measured yet.

## D547. The search of everything reads the address book only when opened (asked by Clément, 2026-11-02; completes D546)

`ui/QuickSwitcher` is always mounted and read the whole book closed, so every page load still sent `GET /_twake/addressbook`, right after the `?personal=true` of D546 (measured on the dev). It now reads it when opened.

- **Limit**: at its first opening the people of the book come a moment after the rooms, 1.7 s on a directory of 437.
- **Limit**: a direct message (`DirectBanners`), the info of a room and the profile panel still read the whole book.

## D550. The docs no longer describe the bots of ToM (asked by Clément, issue #676, 2026-11-02; updates D159)

ToM keeps no assistant since D386, and the docs still described its bots.

- **`docs/architecture.gif` goes** (reverses the animation of D159, validated by Clément): it showed the Hermes agent and ToM, and its build script is not in the repository. The diagram stays the reference, already up to date.
- **`docs/bots-tom-guide.md` goes**, with its link in the README; the bots entry of `TODO.md` describes the harness.

## D551. The e2e stack runs twake-harness, and the tests of a real assistant ask the side service (issue #676, 2026-11-02; updates D423)

The tests of a real assistant skipped on a constant, so nothing ran the side service against a harness (D386).

- **Presence, not a constant**: `e2e/scripts/start.sh` runs the harness (profile `harness`, `HARNESS_SRC`, branch `main`) wherever its clone is, and only then gives the side service its `ASSISTANTS_*`; the QA environment leaves it out. A harness that fails to start spares the rest of the suite: the side service keeps its address, and the tests of a real assistant fail on a 502. A 404 skips outside the CI only: in the CI it is an error, so that they cannot go quiet. `STACK_HAS_HARNESS` goes: a `PUT /assistants/me` that answers 404 says the side service has no harness, and the test skips. Built from a clone, as ToM, Meet and the side service: its registry is private, its repository public. The nightly pins a commit.
- **MSC2409 and MSC3202** (D418): the harness encrypts without a sync, through to-device messages pushed to the application service (MSC2409) and device masquerading with its transaction extensions (MSC3202), each read from its registration and turned on in `homeserver.yaml` under their unstable names, as Synapse has them. The registration keeps `de.sorunome.msc2409.push_ephemeral` and `org.matrix.msc3202`, what the harness prints.
- **Two roles and a stand-in**: `api` answers the side service, `matrix` makes the accounts and the devices. `e2e/docker/harness/gateway.mjs` stands in for APISIX on its one route the tests need, `/matrix/`. No model: `/help` needs none, a turn ends on a notice, and the tests read neither. The client of the side service is a static client of Dex; `PROVISIONER_CLIENT_IDS` holds the subject Dex encodes for it (read from a real token), not its id.
- **`@bot_twake_<user>`, not `@bot_<user>`**: the harness has any member of its namespace that is not the assistant of the inviter leave the room, and `assistant-privacy.e2e.ts` plays assistants with `@bot_…` accounts. The longer prefix leaves them outside and keeps the namespace exclusive, as in production. Risk: production uses `bot_`, so the stack does not check that exact id.
- **`dana` owns the real assistant**: an assistant stays once made, and would show in every later test of alice. She is a user of the stack, alone with it.
- **What nothing reads goes**: `e2e/scripts/hermes-identity.mjs`, the `bots:` of ToM's configuration and the profiles of `hermes-commands.mjs`. The Hermes demo bot stays: `bots.integration.spec.ts` uses it.

## D552. Meet stays on v1.25, without the LinTO transcription (decided by Clément, 2026-11-02; updates D30)

The tags v1.23 to v1.25 of linto-ai/meet no longer have the routes `linto/prepare`, `started` and `stopped` that Chat calls; v1.20 to v1.22 and `v1.26-live` have them. Dev and staging run v1.25, and Clément keeps that tag rather than moving to `v1.26-live`.

- Chat changes nothing: the transcription button shows only when `app.twake.chat.meet.features.transcription` is true in the well-known. Neither dev nor chat-ng names `meet` there today (read on 2026-11-02), so recording and captions do not show either.
- **Limit**: turning on `transcription` against a Meet of this line gives a button that answers 404: leave it off until Meet has the routes.

## D553. No invitation of the assistant in a room in the clear (decided by Clément, 2026-11-02; reverses D367, updates D203)

The listener reads a room in the clear on its own, and proposes to the two people who talk (D102): an assistant invited there brings nothing. The harness leaves such a room anyway (`src/matrix/role.ts` of twake-harness, verdict `not_encrypted`), after the warning promised it would read.

- « Invite the assistant » shows only in an encrypted room, direct or not, where nothing else reads, for its owner and with the agreement of every other member (D128, D132, D142). The direct invitation of a group goes, with its entry in the « … » of the info and its texts.
- A direct conversation in the clear offers it no more either: neither the listener nor the harness reads it, and « Ask my assistant » stays.
- **Risk**: nothing tells an owner why the button is gone. Reads in a room in the clear stay with the listener, whose switch stays in the info of the room.

## D557. A video the Flutter client typed `file/video` plays, and a file chip is spaced from its text (asked by Clément, 2026-11-03; updates D312)

A `.webm` of 650 kB, sent with a caption, showed as a chip to download. Its event: `msgtype: m.file`, `info.mimetype: file/video`.

- **Cause**: the Flutter client (`mime_type_uitls.dart`) types `file/video` or `file/image` a video or an image outside its own list. Neither is a real type. Chat kept it, so the file was no video.
- **Rule**: `inferMimeType` reads `file/video` as a video by its extension and `file/image` as an image by its extension (.jpg, .jpeg, .png, .gif, .webp, .avif, .bmp; never an SVG). Any other extension is an opaque file, a chip. An empty type or `application/octet-stream` only ever gives a video, as in D312.
- **Chip**: 8 px above it when the message has words (`ds/FileChip`), nothing more without them.
- **Still of the video**: the Flutter client sends neither a still nor the size of the video, so it shows as the dark box of D525 with a play button, at 16/9.
- **Unchanged**: a file other than an image, a video, an audio or a PDF has no viewer and downloads.

## D559. The first sync asks for 30 rooms and the open room (asked by Clément, 2026-11-03; updates D503)

Feedback: an LCP of 5.85 s on a reload, against a target of 2 s. The page paints in about 500 ms; the LCP is the first message, so the first response of the sliding sync, measured at 1 to 3.7 s on the server for 87 rooms (`docs/performance.md`). That request asked for 100 rooms with 20 messages each, and not for the room on screen: the page names it only once it is `ready`.

- The first window is 30 rooms, enough to fill a screen; the list widens by itself by steps of 100, as it did past 100 rooms. The rows and the unread count of the Chat tab now fill over these steps on every account of more than 30 rooms, not only above 100.
- The tab that starts the client names the room of its URL (`roomIdOfPath`), subscribed in the first request (`room_subscriptions` of MSC4186). A room the user is not in brings nothing and stops nothing.
- The catch-up of D503 waits for the list to reach 100 rooms: below that, it would ask the index for rooms the next step brings anyway.
- The other sessions of the browser are checked at once, not one round trip after the other.

Measured on `matrix.linagora.com` (94 rooms, without VPN, the request alone): 1.0 to 5.2 s and 1 613 KB for 100 rooms, 0.57 to 1.54 s and 615 KB for 30 and the open room.

Not changed: the wait for the Twake SSO frame before `ready` (D511), for want of a measure on a signed-in reload of production.

## D560. A search closed, or left by the arrow, no longer moves the conversation (reported by a user, 2026-11-04)

Decision: a link or a search result moves the reader once. A page of history
that arrives, a sync or the search kept in the address never brings them back
to it; only a new link does. Pressing the arrow to the latest message, or
sending, gives up a link still being read back, and a page that arrives then
leaves the reader at the bottom. Closing the bar of a search takes `event` and
`q` out of the address and ends the highlight.

Why: the user pressed the arrow, reached the bottom, then was sent back to the
result seconds later, with the bar already closed. The effect of the link ran
again on each change of its dependencies, as `event` stayed in the address.

## D561. The emoji picker opens inside the screen (reported to Clément, 2026-11-04)

Opened for the first time on a page, the emoji picker could appear past the bottom right of the screen, out of sight. Its chunk loads on demand (`ui/lazyPanels.tsx`) and showed nothing meanwhile: the popover measured an empty box, placed itself once on the button, and the picker then grew from there.

While its chunk loads, the panel now holds the box of the picker (`ds/EmojiPicker/PickerPlaceholder.tsx`, shared with the GIF picker), so the popover places the right size at once, in the composer, the reactions, the folders and the attachment dialog. Measured in Chromium on the real panel: past the screen before (bottom at 1210 px of 720), inside after, also in a window 400 px high.

## D562. A round of the info panel and of profiles (2026-11-04)

Asked by Clément, with screenshots.

- A press on any member opens their profile in the side pane (`?user=`),
  avatar and name alike. It replaces the twake-mui `ContactPopover`, which
  draws initials only (no prop for a picture) and needs an e-mail: members
  ToM has no e-mail for could not be pressed. The profile holds what the card
  offered, with the picture. To be reversed if the small card must come back:
  twake-mui would then need a picture and an optional e-mail.
- « Send an e-mail » stands at the right, under the address and its copy
  (`PanelSection.footer`), not under the address at the left (updates D370).
- « Remove » of a profile comes just before « Block », not first.
- The rows of « Pinned messages » fill their card on hover, cut by its corners
  (`PanelSurface isEdgeToEdge`).
- « All pinned messages » has the `PaneHeader` of the side pane: its bar, its
  line.
- The camera icons are framed tighter (`viewBox` 2 2 20 20): wide and low, they
  looked smaller than the icons beside them, in the tiles and elsewhere.
- A folder of the room list pressed again lets go of it: the list shows « All ».

## D563. A write that replaces the address is no new link (asked by Clément, 2026-11-04; completes D560)

Decision: a press or Back is a new link, even to the same message. A navigation
that replaces the address, such as `call=start` or `search=1` beside a search,
keeps the link, so it scrolls to nothing. The list and the thread window read
it from one place (`useLinkKey`).

Why: with the search bar still open, these writes sent a reader who had pressed
the arrow back to the result.

## D564. No formatting bar on a phone, the Scribe an icon (feedback relayed by Clément, 2026-11-04; narrows D490)

Feedback: on a phone the « Scribe » chip covered the formats, and the open bar over the text was noise.

- Below 769 px (the phone layout) the composer has no formatting bar. Formats stay reachable by Markdown and by the shortcuts of a hardware keyboard.
- The Scribe is an icon on the line of the text, beside the emoji. Pressed, its options show on one line over the text, in the place of the bar, and scroll sideways.
- From 769 px up the bar stays as in D490. In a narrow column (beside a call) the closed chip keeps its width and the formats wrap beside it: it shrank and overflowed over them, the cause of the overlap.

## D565. A row's button never covers its text (reported by a user, 2026-11-04)

On a phone, the « + » of a space sat on its date, and « Add » of the recommended
folders on its description. Two causes:

- The « … » of a row, hidden on a touch screen, kept its width and pushed the
  « + » out of the room the row keeps for it. It now leaves the flow.
- `secondaryAction` of a list item is absolute, with room for one icon only. A
  button with a label now sits in the flow of its row, as the devices of the
  security settings do: recommended folders, archived rooms, banned members,
  blocked people. The description of a recommended folder wraps, read in full.

## D566. The info waits under a profile opened from it (2026-11-04)

Asked by Clément, after the review of D562. A profile used to replace the info
of the room, which lost its tab and its place in the scroll: closing it brought
the list of members back to its top. The info now stays mounted, hidden
(`KeptPage`), for as long as it is open, and finds its place again.

A member is a `div` with the role of a button (`RowButton`): an avatar and a
name are no content of a `<button>`.

## D567. A panel that does not load leaves the app on screen (found by the review of #1014, asked by Clément, 2026-11-04)

The chunks of the panels change with every build. A tab opened before a deployment asks for one that is gone, and the network can fail too. Nothing caught the failure, so React dropped the whole tree: opening the emoji picker left an empty page. Measured in Chromium on the real panel, with its chunk answering 404: `#root` had no child left.

`orLoadFailed` (`ui/lazyPanels.tsx`) now gives the `lazy` of every panel and of the settings a notice in place of the panel that failed (`ui/PanelLoadFailed.tsx`), with « Retry », which loads the page again, since a failed `lazy` stays failed. A panel its host closes (poll, image and PDF viewers) stays a dialog, whose « Close » is that of the host, so it can be opened again. A screen, a call or a picker has no way back of its own: the notice takes its place, in the page, and the picker keeps its box. There is no error boundary: a panel that breaks once drawn is another matter, and still reaches the handlers of Sentry. The failure goes to Sentry through `reportError`, with the consent of the user as any other error.

The page reloads only when the user asks: offline, a reload replaces the app with the error page of the browser, and it throws away what the user is doing. « Retry » offline does that too. PR #876, closed on 2026-10-29, offered a Reload when the emoji data failed, a failure that left the recent emojis usable; this one used to end the whole app.

## D568. The Activity counts what the bell counts, and has a way back (reported through Sentry, #1004, 2026-11-04; updates D185, D224)

- The pill beside the title of the Activity showed the length of the list,
  already read mentions and reactions included (99+), beside a bell counting
  the unread mentions (4). It now shows the same number as the bell, the one
  « Mark all read » clears, and nothing at zero.
- The back arrow of the Activity shows on a wide screen too: nothing but the
  Chat tab left it. It goes back to the room list, the open room staying in
  the centre.

## D569. The bridge of Twake Space is no member on screen (asked by Clément, 2026-11-04)

- `@matrixadmin`, the account of the bridge on ng and dev, showed as the Owner
  of the spaces of Twake Space, and counted among their members.
- In a room the bridge holds (alias `#twake-space-*`, `isSpaceManaged`), its
  creator is the bridge, whatever the name of the account in this deployment
  (`spaceBridgeOf`). The list of members, the count of the info and the lines
  of the history leave it out.
- It stays in the room with its rights: the bridge manages the members with
  them. Other Matrix clients still show it: this hides nothing from anyone.
- `@twakespace`, when it has joined, stays listed: it is not the creator.
- Risk: the count takes one off without reading the membership of the bridge,
  which Sliding Sync may not have loaded. A bridge that left would read one
  too few.

## D570. The devices of a call are chosen during the call (asked by Clément, 2026-11-04)

- An arrow beside the microphone opens the microphones and the speakers; one
  beside the camera opens the cameras. The one in use is checked, a pick takes
  over at once, a refusal of the browser is said in the call.
- The list is read at each opening, before the menu opens: a device plugged in
  during the call shows, and the menu keeps its place above the arrow. A device
  still without a name asks the browser for the permission, the camera too.
- A device the browser cannot open: LiveKit has already stopped the track, so
  the call goes back to the device it was using, or turns the input off and
  shows it off, never a dead one shown as on.
- A browser that cannot choose its output (Safari) shows no speakers.
- The arrow sits beside the button, not over it: both stay targets of WCAG 2.2.
- The choice lasts for the call: the next call starts on the default devices
  (reversed by D573).
- The analytics say the kind of device, never which one.

## D572. The transcription of a call is the transcript mode of Meet (asked by Clément, 2026-11-04; reverses the conclusion of D552, updates D30)

Clément pointed out that meet.linagora.com offers the transcription. D552 had read the missing routes `linto/*` as no transcription at all. The tag v1.25 has it as a recording in its own mode: `start-recording` with `mode: transcript`, and `stop-recording`. It also takes the LiveKit token of the call on these routes.

- Chat asks for this mode, and no longer calls `linto/prepare`, `started` or `stopped`, which answer 404 on v1.25.
- Whether the transcription runs comes from the call server, as for the recording (D8): LiveKit says a recording runs, the metadata of its room says `recording_mode`. Anyone in the call sees it, and can stop it where Meet lets them.
- Meet runs one recording in a room (409 for a second), so the other button stays in place, inert, while one runs: hiding it could take away a button the keyboard is on.
- A stop of what Meet already stopped (404) and a start while one runs (409) count as done: LiveKit says a recording ended only when its egress ends, and the call server then shows what runs.
- The banner says « recording » during a transcription too: the voices are recorded to be transcribed.
- **Limits**: nothing shows in the seconds between the press and the start of the worker, and a stopped recording still shows until its egress ends, as for a recording. The result goes where Meet sends it (`transcription_destination`), to the owner of the recording. Chat shows nothing of it.
- **Risk**: on a Meet whose `transcript_permission` is `admin_owner`, the default, participants get a 403, as rooms belong to the service account. meet.linagora.com has `authenticated`. Side service #12 opens only the screen recording for new rooms.

## D574. A shared screen takes the whole width of the call (asked by Clément, 2026-11-05; corrects D133)

- D133 asked for the screen as large as the room above the row of the people. The screen spanned the columns of that row: 200 px per person, 408 px for two people, 200 px for one, in a call 1416 px wide.
- The row now sits between two free columns, and the screen spans them all: its width is the one of the call, whatever the number of people. Measured in Chromium, a 16:9 screen with two people, 1440 × 960: from 408 × 230 to 1343 × 756. The row is unchanged, 200 px per tile, centred, narrower when many.
- A vertical screen takes the same room, shown whole (`object-fit: contain`), its height the limit. The people stay under it: no column at its side.
- No button to enlarge the screen by hand: it already has all the room. The full screen of the browser stays for later (D133).
- The e2e checked the screen was wider than two tiles, which 408 px passed by 8 px; it now checks the width of the grid.

## D576. Coming back to a call is instant through its window; nothing added (asked by Clément, 2026-11-05)

Clément: going back to a call from another conversation takes far too long, it should be instant or nearly so.

- **Cause**: without the window of D571, leaving the room unmounts the view of the call and detaches its videos. LiveKit adaptive stream then reports the track as hidden and stops receiving it (seen in its logs: `visible=false`, dimensions 0x0, `enabled: false`). Coming back asks for it again and starts on the lowest layer.
- **Decision**: D571 already removes this on a large screen, since the videos stay attached in the window. No code here. Adaptive stream stays on, as turning it off would cost every user bandwidth for a path that main no longer has.
- **Measured** from the click to the video of the other person, on the local stack, production builds, headless Chromium, 2 people, 2 to 3 rounds per case:

| | v0.11.6, back by the room list | main, « Full screen » of the window |
| --- | --- | --- |
| First frame | 97–160 ms | 65–98 ms |
| Moving (5 frames in a row) | 346–459 ms | 314–365 ms |
| Better layer than the lowest | 1364–1465 ms | 381–448 ms |
| Better layer, CPU slowed 6× | 2341–2612 ms | 660–918 ms |

- Encrypted rooms took the same time. On main the window stays on screen during the visit, so coming back by the list reloads nothing.
- **Limits**: WebRTC ignores the network throttling of the browser and the call server is on the same machine, so these are floors. The wait Clément reports was not reproduced as such and was not measured on a real network. chat-ng.linagora.com has no window yet (no trace of it in the 41 chunks it serves, checked 2026-11-05), so it still takes the path of the first column.
- **Keeping the view mounted** (asked by Clément): a hidden view gains nothing, as LiveKit also stops a video that is `hidden`, in `display: none` or off screen (read in its code, not tried). One view moved between the window and the room would save the 65–98 ms of the new video element, not the change of layer. Not built: a test on a real call decides first.
- **Risk**: the band of a phone mounts no view of the call, so it stays on the slow path. So does any tile a large call hides.

## D577. A missed call shows in the Activity (asked by Clément, 2026-11-05; updates D106, D185)

Asked by Clément: a call he did not answer, in a room he is not in, must show somewhere.

- **No event.** Neither the spec nor MSC4075 has a missed call. The client infers it (`readMissedCalls`): a ring (`org.matrix.msc4075.rtc.notification`) of someone else, aimed at the user by `m.mentions`, in a room whose push rules notify, ended, and neither joined nor declined. A ring ends with its lifetime, or with the call if that comes first; a direct room too, since D579.
- **Three places, one rule.** A row of the Activity, a count on its bell until read, and a line of the conversation: the frame of Twake Space has neither bell nor Activity, only that line and the badge of its tab.
- **Read like a message.** The ring joins what `readMainState` counts: the receipt lands on it. Without that, a ring as last event could never be read (checked on Synapse: a receipt on the message before leaves it unread).
- **One line per call**: rings within a lifetime are one (MSC4075: coalesce).
- **Call back** opens the screen before the call (`?call=start`), in a direct room or a call still on; else the row only opens the room: a press never rings a whole channel by surprise.
- **Declined**: the decline of MSC4075 in the live timeline, from any device or the notification (D579). It is newer than its ring, so it is held whenever the ring is. `app.twake.chat.declined_calls`, written here first, is gone before any release: its reason (a group must not learn who declined, a worker cannot write it) fell with D579, so it stayed a deviation for nothing (D418).
- **Limits.** Only the rings the client holds count (20 events per room): one pushed out by later messages is lost on a reload. `GET /notifications?only=highlight` would find it, with `highlight` on `app.twake.chat.call_ring`, which MSC4075 does not set: a later decision if the need shows. Joining a later call of the room clears the earlier missed calls of that room. A client that sends no ring makes no missed call. A decline that does not reach the server shows as missed. A room at « mentions only » whose caller may not notify rings in the app and leaves no missed call: the ring of the app does not read the push rules.
- **The date a sender writes in a ring** counts up to the date of the server: one to come would ring for ever.


## D573. The devices of a call are remembered for the next one (asked by Clément, 2026-11-05; reverses a point of D570)

- A device picked in a call is the one of the next calls: microphone, speakers and camera, each on its own, after a reload too. The camera, off at the start, opens on it when turned on later.
- Kept in `localStorage` of the browser (`twake-chat.call-device.<kind>`), never in the account data: the id of a device holds for one browser and one site, another computer has other devices. Each account of a browser shares them: the devices are those of the machine. Inside Twake Space the browser partitions the storage, so a choice may be made once there and once in Chat alone.
- Kept with its id and its name: Chromium gave another id after a reload in a test profile, and a browser may change them, so the name finds it again. Two devices of the same name: the first one.
- Only a pick the browser accepted is kept.
- The room gets the id as `exact`, after checking the device is listed: a plain id is a wish, and Chromium under test ignored it. A device gone at the start of the call: the default one, the call goes on, and the choice stays for when it comes back.
- The list is read without asking a permission. **Limit**: a browser that hides its devices until the permission of the page starts on the default device; the menu still changes it.
- `CallChoice.audioInputId` and `videoInputId`, never filled, are gone.

## D580. The memory of a call: a speaker no longer redraws the room list (asked by Clément, 2026-11-05)

A tab was reported crashing in a call, and slow. Measured on the e2e stack (Chromium on Metal, 4 people with cameras, 300 rooms, 10 minutes), before the change: the tab jumps between 380 and 675 MB, median 555 MB, and the whole browser takes 962 MB (medians of the last two thirds of the run). After it: a flat 329 MB, and 743 MB. On an account of 16 rooms the gain is about 5 %: what grew was the list.

- **Redraw**: every change of speaker redrew the whole room list, even folded. `useCallUpdates` now follows the members of the calls; only the call itself follows its media (`useCallMediaUpdates`). The main thread goes from 3 % to 1 %.
- **Worker**: 15 encrypted calls left 15 workers alive before #1049, which stops the worker with the call.
- **Refused: unmounting the list a call folds.** It saves 19 MB more on 300 rooms, and loses the folder, the search, the paging and the scroll of the list at each call.
- **Not changed**: VP9 as in Meet saves nothing (447 against 445 MB on a bare LiveKit page). Without simulcast 48 MB and a 540p capture 21 MB are saved, against quality: left to a decision.
- **Limits**: inside Twake Space the frame has no room list, so none of this helps there (`/embed/` opened alone: no gain). The crash was not reproduced: 7 people with a screen share for 12 minutes stay flat at 760 MB, and an encrypted call of 4 for 5 minutes at 705 MB. A blank page with LiveKit already takes 445 MB in the whole browser, so half of the 962 MB before the change is out of reach for the browser as a whole. About 70 MB of GPU on the call screen remain unexplained, and a headless browser does not show every cost of real cameras and displays.

## D581. A link to a room of another server previews it, joins it and reads its history (asked by Clément, 2026-11-05; updates D491)

Clément joined `#docs-official:matrix.org` from a matrix.to link: the app first said « This conversation does not exist, or you are not in it », after about 10 s of « Loading… », and a room joined that way showed no history and the greeting of a new conversation. Reproduced on chat-ng (`#matrix-spec:matrix.org`, room version 12, 1 104 members) and between two federated Synapse 1.162.

- **Preview**: the room summary of MSC3266 (`GET /_matrix/client/v1/room_summary/{roomIdOrAlias}`, stable since Matrix 1.15), asked through the servers of the link, in place of the search of the directory of D491. It describes a room of another server, and a room that is in no directory, by its address or its id. It is not a search of other directories (D42): one room, named by the link. It shows as soon as it says the user is not in the room, without the wait for the sync; the header takes its name.
- **Servers of the link**: the `via` of a matrix.to link go into the route (`/rooms/:id?via=`) and into the join, before the server of the address and the own one. A room id has no server since room version 12: only the link can name one.
- **History**: right after the join of a room of another server, Synapse sends the join alone, not `limited`, with a `prev_batch`. matrix-js-sdk keeps the backward token of a limited room only (`sliding-sync-sdk.js`), so the history was never read. `catchUpRemoteJoin` gives the token to the room once the SDK stores it; the history then loads as for any room.
- **Members**: Synapse joins with a partial state (faster joins), sends `joined_count: 1`, and does not send the room again once it has all the members, even to a new subscription (two Synapse 1.162; on chat-ng the count was right 45 min later, at another event). Its `/sync` does it (`handlers/sync.py`, the rooms no longer partial), its sliding sync has no such step: a bug of Synapse, reported upstream (element-hq/synapse#20483, fix proposed in #20484). Until it is fixed, after such a join `catchUpRemoteJoin` asks `GET /rooms/{id}/joined_members`, which Synapse answers once it has all the members, again every 30 s for 30 min while a proxy cuts the wait; the count shows at the next sync response. One request per join, about 100 kB for a room of 1 000 members. Removed once Synapse sends the room again.
- **Not confirmed**: the idea that the join itself timed out: both joins took under 3 s.

## D583. The tooltip of a reaction: its emoji and three names (feedback relayed by Clément, 2026-11-06)

Feedback with a screenshot: hovering a reaction showed a raw list of every name (13 for 🎉), without the emoji, beside the bubble and over the room list; it read as everyone who reacted to the message, with any emoji. The names were already those of the hovered emoji alone (`readMessages.ts` groups them by key); the tooltip did not say so.

- The tooltip of a chip starts with its emoji, then names three people at most, then counts the others: « 🎉 Alice, Bob, Carol +2 ». No translation needed.
- It opens right above its chip (`placement="top"`).
- Every name stays in the label of the chip for the screen readers and in the « … » under the reactions.

## D584. Fences typed on one line make a code block, as in Slack (asked by Clément, 2026-11-06)

```` ```code``` ```` on one line, or ```` ```a ```` … ```` b``` ```` across lines, is sent as a code block (`<pre><code>`), as Slack and Discord do: people type it that way, and the toolbar button already makes one. A line that opens and closes a fence is a block of its own; otherwise a later fence line closes it, as before (```` ```js ```` keeps dropping its language); a block closed by text glued to the fence needs text after the opening fence too, so a bare ```` ``` ```` never swallows the lines below it. Risk: CommonMark makes an inline code span of ```` ```code``` ````; another client shows the body as typed, the HTML as a block. `src/domain/markdown.ts`, `findFence`.

## D585. The forward list names the space of a channel beside it (asked by Clément, 2026-11-06; adds to D234; updated by D729: a channel named like its space reads once)

Every space created in Chat comes with its « General », so the list of the Forward dialog showed several « General » nobody could tell apart.

- **Label**: a channel inside a space reads « General (Projet Alpha) ». The space is the first parent of the room that the room list holds as a space (`parentSpaceOf`, the rule of the room list). A direct room, a room outside any space, or one whose space is not in the list reads its name alone.
- **Same label everywhere in the dialog**: the row, the notice once forwarded (« Forwarded to General (Projet Alpha) ») and the search: typing the name of the space lists its channels.
- **Cost**: `parentSpaceOf`, which the room list also asks for every room, searched the whole list for each parent: 16 ms a pass for 2 000 rooms, 1.4 s for 30 000. It now builds the rooms of a list by id once per list (a `WeakMap` keyed by the array, which is never changed in place): 0.2 ms and 5 ms (Node 24, medians of 7, spaces at the end of the list).

## D586. The card of an empty conversation goes under its room lines; on a phone « Add to contacts » is an item of the « … » (bugs relayed by Clément, 2026-11-06)

Two bugs of the same screen. A conversation with no message yet drew its card (`ds/EmptyConversation`, centred over the whole timeline) over the lines of the room (« X created the conversation », « Y joined »). And on a phone a direct message with someone outside the address book stacked the « Add X to contacts » banner on the other bars under the header.

- **One decision for every empty card** (`isCardInline` of `ChatPane`): when the timeline already shows something, its room lines or the link to the older room, the card is in the flow, after them, near the composer (the timeline is bottom-anchored); with nothing in it, it stays centred over it. It applies to every variant: new chat, Broadcast, blocked, read-only, inside Twake Space (`ds/EmptyState` gets `isInline` too) and the assistant's empty room. The assistant's card keeps its place above its messages once it has some (D153).
- **On a phone** (`isInMenu`, below `md`, D473), no « Add X to contacts » banner: the « … » of a direct message holds « Add X to contacts » (`menu-add-contact`, icon `PersonAdd`) right after the person's info, under the same conditions as the banner. `useAddContactBanner` keeps one state and one mutation and gives either the banner or the menu action, never both. The same toast says the contact was added; a failure shows in a toast that stays until closed (WCAG 2.2.1). Desktop keeps the banner.

## D587. A video opens in the viewer, where it plays; it never becomes a file (asked by Clément, 2026-11-06; updates D300, D312, D341, D394, D366)

Clément pressed the tile of an mp4: « y'a eu la preview, j'ai cliqué dessus, ça s'est transformé en ligne, j'ai cliqué dessus ça a téléchargé la vidéo ». A playback error of the inline `<video>` (the stream, then the downloaded file) turned the message into a file chip, and the chip downloads.

- **The tile**: a video message shows its still (or the dark box), a play button and its duration (D525), nothing else: no inline `<video>`, no resize bar, no frame left behind (D300, D341 retired). A press on the tile or on play opens the viewer of Chat (`attachment_viewed`); the tile is never replaced by a chip.
- **The viewer** (`ds/ImageViewer`, `ui/RoomImageViewer`) plays it: `<video controls autoPlay playsInline>`, started by the press of the user (D366 holds: nothing plays on its own in the timeline). Its arrows step through the images and videos of the room, oldest first. An unencrypted video streams; a failed stream plays the downloaded file; a failed file, or one that does not download, says « This video cannot be played here. Download it to watch it. » with the Download button of the viewer. No Fullscreen API: the viewer already fills the screen.
- **The corner player** (D394) now starts from the viewer: its button hands the video, at its second and play state, to `MiniPlayer`, and closes the viewer.
- **The Media tab** of the info opens a video in the viewer too, instead of jumping to its message.
- **Over 100 MB** (`MAX_VIDEO_PREVIEW_BYTES`, D312): the file is never downloaded for playback, so such a video shows its tile and the viewer says it cannot be played here, with Download (it was a file chip). Streaming a large unencrypted video in the viewer is left to decide.
- **A failed video** logs its `MediaError` code (`[video] playback failed`: 1 aborted, 2 network, 3 decode, 4 source not supported), so the next report tells a codec from the network.
- **Risk, inside Twake Space**: the viewer is drawn on the overlay of Space (D111), not in the frame of Chat. Not tried there: the media worker may not serve the overlay (the stream fails, the file plays after it), and the frame may refuse `autoPlay` with sound (the video waits for its play button).
## D588. Translate a message with the Scribe, for the reader alone (asked by Clément, 2026-11-06; completes D53, D73, D215)

Asked by Clément: a Russian reader of a French message picks « Translate » in the menu of the message, then the language, and reads the translation in the bubble, as a browser shows a page it translated.

- « Translate » sits in the menu of the « … » and of the right click, beside the assistant, with a submenu of the languages of the Scribe catalogue (French, English, Russian, Vietnamese, `TRANSLATE_PROMPTS`). Another language would leave the catalogue shared with Mail and Assistant (linagora/ai-prompts).
- Offered on a message of someone else with text, not undecryptable, not a notice (`isTranslatable`), where the room offers the Scribe (`offersScribe`: never in an encrypted direct room, an encrypted room only if its owner turned the Scribe on).
- The text goes through the Scribe of the composer (`Scribe.rewrite`, `makeGuardedScribe`); the first use of the page signs in to the Twake SSO.
- The translation replaces the text in italics, « Translated by Scribe » and « Show original » under it; « Translating… » while the AI works. A failure keeps the original and says so.
- For the reader alone, held in the state of the bubble: nothing goes to the room, no Matrix event, gone with the bubble (another room, a reload). A message edited since shows its new original.
- Analytics: `message_translated` (`roomId`, `prompt`, `input`).

## D589. The unread count takes the corner of the avatar, in place of the kind badge (asked by Clément, 2026-11-06; updates D191 and the kind badge)

The blue count at the right end of a row of the room list moves to the bottom-right corner of the avatar, where the badge of the kind (« # », people, megaphone…) sits: while something is unread the count replaces that badge, and the right end of the row stays empty. Once read, the kind badge and the read ticks of the user's last message come back as before. The count keeps its name for screen readers (`unread-badge`), its grey in a muted room and its « @ » on a mention; a row without a kind (the assistant) gets it on the avatar too. `ds/RoomRow`.

## D590. The compact list: the last message 2 px smaller than in the comfortable one (asked by Clément, 2026-11-06)

In the compact view of the room list, the line under the name (« author : start of the last message ») is 10 px instead of the 12 px of the theme's caption, so that the name (14 px) stands out. A first step, to be tuned once seen. The comfortable view, the italic detail line (draft, typing) and the participants keep their size; the size goes through `rem()`, so the text size of the settings (D261) still scales it. `src/ds/RoomRow/RoomRow.tsx`.

## D592. Every new call folds the room list again (decided by Clément, 2026-11-06; completes D8)

A call folds the room list by itself (D8). The list the user brings back during a call now stays only for that call: the next call folds it again, in another room or in the same room after the first one ended. Before, the choice held for « in a call » as a whole, so a list reopened once stayed open for every later call. Coming back to the room of the same call keeps the user's choice.

## D593. « Member » gives the room's default level, never 0 (bug relayed by Clément, 2026-11-06; fixes D236, D421)

In « Twake Chat Dream Team » (`!YwRERjQBlcBNiuWhSv:linagora.com`, made by another client, `users_default` 10, `events_default` 10), members given « Member » from Chat could no longer post: Chat wrote their level as 0, below `events_default`. Rooms made by Chat have both at 0, which hid it.

- **Member = no entry**: as the Matrix spec reads power levels, a user absent from `users` has `users_default`. Giving « Member » removes the user from `users` (`saveMemberLevel` with `null`, `setPowerLevel` of matrix-js-sdk deletes the entry); Moderator and Admin stay 50 and 100.
- « Read only » stays the level below `events_default`, and letting a read-only member post again gives `users_default`, as before.
- Risk: none for rooms made by Chat (0 either way). A room whose `users_default` is 50 or more makes its plain members moderators; Chat follows the room.

## D596. A message shows its author as they are now (bug relayed by Clément, 2026-11-06)

A person who set a picture after writing kept their initials on their messages, while the room list, the header and the profile showed the picture. The bubbles read `event.sender`, the member as they were when the message was sent; the others read the member of the room now.

- A message, its quote and the preview of the room list take the name and picture of the member now in the room (`authorOf`, `src/adapters/matrix/members.ts`), else those the event carries.
- Risk: an old message shows the current name, not the one its author had then; a renamed person stays recognisable, as in WhatsApp or Slack.

## D597. A screen reader hears the first message of an empty chat; a press clears a linked highlight (asked by Clément, 2026-11-06)

Two gaps found while pinning ChatPane before its split (#1080 and the slice after it), both older than the split; Clément asked to fix them.

- **First message of an empty chat**: a conversation that opened empty, its view read, announces the first message someone else sends, as it announces every later one, when it was sent after the conversation showed empty (30 s of margin for the gap between the clocks of the server and the browser). Unchanged: nothing is announced as a room opens (its history arrives, even after it showed empty while loading), nor for a page of older messages, nor for the user's own messages; a deleted last message is no longer exposed (`useAnnouncement`).
- **Linked highlight**: the message a link led to is highlighted for 2 s from when it shows, or until the next press (D693); the match a search bar points at stays until the next match or the close; also once the link has left the address (`useLinkedHighlight`). Before, the press only cleared a highlight while `?event=` was still in the address.

## D598. A mention shows « @ » alone, and the count on the avatar is red (asked by Clément, 2026-11-06; updates D589)

« Quand on est tag on a @ ET 1, si on est tag je veux juste @, et passe le badge en rouge. »

- **« @ » alone**: someone named the user, the badge shows « @ » and no count, wherever it shows (the corner of the avatar of a row, a folded section of the list). Without a mention, the count as before.
- **Red**: the badge on the corner of the avatar of a row is red (`error.main`), count or « @ ». A muted room keeps its grey badge (D187). The badge of a folded section stays blue; the bottom bar was already red.
- Risk: a room with a mention no longer says how many messages are unread on its row; opening it shows them.

## D599. The last message of the room list at 13 px (asked by Clément, 2026-11-06; updates D589)

The line under the name of a room (« author : start of the last message ») is 13 px in the comfortable view instead of the 12 px of the theme's caption, easier to read while the name (14 px) still stands above it. The compact view keeps the gap of D589, 2 px smaller: 11 px instead of 10. The italic detail line (draft, typing), the participants and the time keep their size; the size goes through `rem()`, so the text size of the settings (D261) still scales it. `src/ds/RoomRow/RoomRow.tsx`.

## D600. The « new device » notice never shows on the device that just signed in (Clément, 2026-11-06; updates D457)

> « Je pense que la bannière "Nouvel appareil connecté : Twake Chat (Chrome on macOS). Est-ce vous ?" ne devrait pas apparaitre sur le nouvel appareil en question mais seulement les autres »

- The list of the devices this browser has seen outlives a sign-out. Signed in again, the browser is a new device with an old list: every device signed in meanwhile was announced on it.
- A browser whose current device is not in its list (a new sign-in, or a move to a new device, D218, D282) starts its list again with every device of the account and announces nothing. The older devices announce the new one.
- Risk: a device that signs in while this browser moves to a new device is not announced here; the other devices still announce it.

## D601. The kind badge has the colour of its row and no ring (asked by Clément, 2026-11-06; updates D402)

> « sur le design le fond du badge est de la même couleur que le background et il n'y a pas de border »

- The badge of the kind on the avatar of a room row loses its 1 px ring.
- Its fill is the colour of the row around it in every state: the colour of the list (`background.paper`) at rest, with the translucent tint of the row laid over it on hover, focus, selection and selected hover. It stays opaque over the corner of the avatar.
- The unread count keeps its ring of the page colour (D589). `src/ds/RoomRow/RoomRow.tsx`.

## D602. « ``` » typed opens the code card at once, as in Slack (bug relayed by Clément, 2026-11-06; updates D35, D584)

> « quand je mets le triple back tick ça ne met pas de block code mais les inline »

The code card of D35 opened only on « ``` » alone on its line, then Enter: ```` ```code``` ```` typed on one line stayed raw text in the field, its backtick pairs drawn as inline code chips (D332) while it was typed, though D584 sends it as a block.

- **Opening**: the third backtick of « ``` », typed (a key, or the end of a dead-key composition of US International), opens the card at once with the caret at its start; the text before stays text, the rest of the line after the caret goes into the card. A fourth backtick opens nothing; a pasted closed block stays as it is. « ``` » then Enter still opens a card from a fence that came in another way (a draft, a paste).
- **Closing**: « ``` » typed at the end of the code of a card ends it: the backticks are dropped and the caret goes to the text after the card. « ``` » inside the code stays code. So ```` ```code``` ```` typed gives a card holding « code ».
- Only with the formatting of the composer, as the Enter path. `src/ds/Composer/typedFence.ts`, `Composer.tsx`.

### US International: the backtick committed with the next letter (2026-11-08)

On macOS « U.S. International – PC » (Clément's keyboard), the backtick is a dead key: the third backtick of « ``` » stays marked until the next key, which commits it alone (a space, Enter, a backtick) or together with it when they do not combine (« `t »). ```` ```test``` ```` typed that way kept « ```t » as text, and the card closed on the input of the still marked closing backtick, the letter that committed it then landing in the card.

- A typed fence is backticks plus at most that one committing character (`typedFence`): on opening it goes into the card, the caret after it; on closing it goes to the start of the text after the card.
- Nothing is decided while a composition is in progress: the text field reads its text at compositionend (as before), the card compares the code from compositionstart to compositionend; Chrome sends no input after compositionend.
- Unchanged: a pasted block opens nothing, a fourth backtick opens nothing, « ``` » inside the code stays code. A paste of exactly « `x » after « `` » would open a card, as a typed « `x » does.

## D603. The selected row of the room list reaches the edges of the column (asked by Clément, 2026-11-06; updates D230)

> « la couleur de la tile est bloquée par les padding dans la colonne […] pas un padding global, mais un padding par item pour que la couleur de selected aille jusqu'à la bordure »

- A row of a room no longer has 8 px of margin on each side: the 8 px are padding inside the row. Its grey of selection and of hover goes from one edge of the list to the other.
- The avatar, the name, the time, the menu and the chevron stay where they were. `src/ds/RoomRow/RoomRow.tsx`, so every list of rooms (room list, quick switcher, public rooms, preview of the settings).
- Risk: none seen; a list that drew the row on a card now draws it to the card's edges.

## D604. The release-note scripts send only to rooms in the clear, and a video with its thumbnail (asked by Clément, 2026-11-06)

> « pas de soucis de secu avec ça ? » … « alors fais le fix et la pr »

A feature video posted to the release-notes rooms showed a black box: the script sent the `m.video` without `info.thumbnail_url`, which only the sender provides (spec, `m.video`); OpenGraph previews links, not files.

- `scripts/post-release-note.mjs` and `scripts/post-release-video.mjs` post to the two release-notes rooms (`scripts/release-rooms.mjs`), from the accounts of `~/.config/matrix-room/`, preview first, `--send` to send.
- The video goes with its first frame as `info.thumbnail_url` (ffmpeg).
- These scripts cannot encrypt: before anything, they read `m.room.encryption` of each room and stop on an encrypted room, or on a state they cannot read (fail closed). The two rooms are public, `world_readable` and in the clear.
- Risk kept: a thumbnail is the sender's word and may differ from the video, as for every Matrix client.

## D606. Editing a caption keeps its mentions (bug relayed by Clément, 2026-11-06; completes D54)

> « j'ai envoyé une photo en identifiant un user ça a marché pendant la rédaction et pendant l'envoi ce n'est pas cliquable »

The edit of the caption of a file dropped `format`, `formatted_body` and `m.mentions`: once edited, a person named in the caption was plain text, no longer a pill.

- An edited caption keeps, as a new caption does, a matrix.to link for every person it still names: those of the message and those picked while editing (spec v1.7, « Mentions of an edit », as the text path). The top-level `m.mentions` tells only who the message did not name yet.
- Emptied, the caption gives back the file name, without mentions. `src/adapters/matrix/matrixAttachments.ts` (`buildCaptionEdit`), `MatrixMessageSender.saveEdit`.

## D607. The arrows keep the highlighted suggestion in view (bug relayed by Clément, 2026-11-06; completes D27)

> « quand on fait @ on a le menu qui s'ouvre avec les gens, et quand on fait fleche vers le haut, ca navigue mais ca scroll pas »

The list over the composer (people after « @ », rooms, commands, emojis) had no height limit and clipped what ran past it: the arrows moved the highlight to a row out of view.

- The list holds about seven rows at most (`min(360px, 50vh)`) and scrolls inside its rounded corners.
- Each move of the arrows brings the highlighted row into view, scrolling the list no further than needed (`block: 'nearest'`), never the page. `src/ds/Composer/SuggestionList.tsx`.

## D608. The unread count goes back to the right end of the row, centred on it (asked by Clément, 2026-11-06; reverses the placement of D589, updates D601)

> « remet le badge rouge de notif à droite des tiles, on les voit mal à la place des icons de type de room […] quand le badge est présent l'heure pas affichée, et le badge est centré verticalement »

- The unread count leaves the corner of the avatar: it sits at the right end of the row, in a column of its own, centred on the height of the row.
- While it shows, the time is not shown; the read ticks stay hidden as before. Once read, the time and the ticks come back.
- The kind badge stays on the corner of the avatar, read or unread. Away from the picture, the count loses the ring of the page colour of D589/D601.
- Unchanged: red (D598), « @ » alone on a mention (D598), grey in a muted room (D187), « 99+ » at most, its name for screen readers (`unread-badge`). The menu of the row takes its place on hover and focus, as it does for the time. `src/ds/RoomRow/RoomRow.tsx`.

## D609. A call that nobody is left in ends on screen when its last membership expires (reported through Sentry, #1043, 2026-11-06)

- Cause: `liveMemberEvents` drops a membership once `created_ts + expires` has passed, but `MatrixCalls` only told the screens on a membership event, the first sync or an RTC session start/end; nothing fired at the expiry, so the room kept showing a participant.
- `MatrixCalls` keeps one timer, for the nearest expiry of all rooms (`nextMemberExpiry`, `callRing.ts`); it is armed at every notification and after the first sync, notifies at that moment and re-arms. No timer when nothing expires; a membership without `expires` arms nothing.
- Limit: the membership of a crashed page still lives until its `expires` when the homeserver sends no delayed leave (MSC4140); the timer only makes the screens follow the expiry.

## D610. A failed pick from Twake Drive reaches Sentry with its cause (reported through Sentry, #1073, 2026-11-06)

- When « Add from Twake Drive » fails, the rejection of the picker goes whole to `reportError`, the path of the ui to Sentry with the consent of the user (as `orLoadFailed`), so that a Drive that did not load can be told from a file that did not download. The user still reads « Try again »; closing the picker without a file reports nothing. `src/ui/useDrivePicker.tsx`.
- A failure that comes once the dialog is closed is reported too, without touching the screen.
- Limit: no timeout. A Drive that never answers leaves the dialog empty and reports nothing.

## D611. The search of a room in the clear asks the server too (reported by Taisiya, #881, 2026-11-06; completes D21, D484; replaced by D966)

The search of a room found only what this device had read, so messages the server holds were missing, while the Flutter client finds them (it uses `POST /_matrix/client/v3/search`, Server Side Search).

- For a room in the room list that is not encrypted, `searchMessages` also asks the server (`ServerSearch`, `MatrixServerSearch`), in parallel with the local index. The results go through the same filters (author, date, file, ignored people, Delete chat), once per message, newest first. They are not written into the local index.
- An encrypted or unknown room never leaves the device (D21). A search with no words (author only) stays local. A failing server leaves the local results.
- Limits: one page of server results (`next_batch` is not followed); `isComplete` and « Search older » (D484) are unchanged.

## D612. The empty card has no border (asked by Taisiya, #1044, 2026-11-06; updates D294)

The shared empty card (`emptyCardSx`: new chat, empty channel, nothing selected) loses its border, which made it look clickable; its translucent surface, radius, blur and spacing stay.

## D613. The viewer says it loads, and shows the still of a video meanwhile (asked by Clément, 2026-11-07; completes D587)

A webm opened in the viewer showed an empty dark screen for seconds, then played: it looked broken.

- While the file of an image, a PDF or a video downloads (`src` undefined), the viewer shows a loader (« Loading… »). A video shows its still (`useVideoPoster`, the query of its bubble, when the sender gave one) under the loader, then as the `poster` of the `<video>`, the loader staying until its first frame (`loadeddata`).
- A file that failed (`src` null) shows no endless loader: nothing for an image or a PDF, as before, « cannot be played » for a video (D587).

## D614. A code card opens at the closing « ``` », not at the opening one (bug relayed by Clément, 2026-11-08; reverses the opening of D602)

> « maintenant quand je mets ```test ça créer direct un bloc code sans attendre de fermer le triple backtick »

D602 opened the card at the third backtick of « ``` », as in Slack: « ```test » became a card while the block was still being typed.

- **Opening**: « ``` » typed in the text opens nothing. The closing « ``` » typed on the line of an open fence turns « ```code``` » into a card holding « code », the caret in the text after it; the text before the fence stays text, the rest of the line after the caret goes after the card. On US International the letter that commits the dead closing backtick goes after the card too (D602, 2026-11-08 section).
- **Pairs**: the fences of the line pair from its start; only an odd one is open, so « ```a``` » before the typed fence opens nothing, and « ```a``` ```b``` » gives a card « b ».
- **Typed only**: an insertion of more than two characters is never a typed fence (a key writes one, a dead-key composition two): a paste of « ``` » alone neither opens a card nor ends one; a paste of two characters still counts, as nothing tells it from a composition (review of #1107, 2026-11-09).
- Unchanged: « ``` » then Enter opens a card (D35); a pasted block and a fourth backtick open nothing; « ``` » typed at the end of the code of a card ends it; « ```code``` » sent is a block (D584).
- `src/ds/Composer/typedFence.ts`, `Composer.tsx`.

## D615. Unread badges blue again, a dot for « Mark as unread », a filled icon for the current tab (asked by Clément, 2026-11-09; reverses the red of D598 and D608)

> « actuellement ils sont rouges, on les veut de nouveau bleu […] quand c'est selected passe l'icon en pas outlined mais filled, et le meme gris que unselected pour que le badge de notification bleu ressorte bien » ; « quand on fait clique droit et qu'on met mark as unread ca devrait pas mettre un badge avec un numero mais plutot un point bleu »

- **Blue**: the unread badge of the bell, of the bottom bar and of the room list (« @ » of a mention too) is the primary blue of the theme; red is gone (`isAlert` removed from `UnreadBadge`). A muted room stays grey (D187).
- **Bottom bar**: the current tab shows the filled form of its icon, in the grey of the other tabs, on its grey pill (`aria-current="page"`): the blue badge is the only colour of the bar. Its label is grey too. twake-icons has no filled forms: `DiscussFilled`, `PeoplesFilled`, `SettingFilled` in `src/ds/icons.tsx` (the Material forms the outlined twake icons come from).
- **Marked unread** (`m.marked_unread`, MSC2867): a room marked unread with nothing unread shows a dot, no number, named « Marked as unread ». It no longer counts as one message: `UnreadCount.isMarkedUnread`, the count stays 0, `isUnread` says yes; no total counts it (Chat tab, spaces). Opening the room removes the mark, as before. A room with messages unread shows its count, mark or not. Muted: a grey dot.
- **Around it**: a folded space whose rooms are only marked shows the dot (`foldedSpaceUnread.ts`); the Activity says « Marked as unread » for such a room, not « 0 unread messages »; the landing of a space still reads a marked room as it opens, which drops the mark (`useConversationRoom.ts`). The quick switcher shows no number for it, and no dot.
- `src/ds/RoomRow/RoomRow.tsx`, `src/ds/BottomNav/BottomNav.tsx`, `src/ds/IconAction/IconAction.tsx`, `src/domain/readState.ts`, `src/ui/AppFrame.tsx`, `src/ui/RoomListRow.tsx`.

## D619. « Pop out of the tab » in the menu of the call window (asked by Clément, 2026-11-09; completes D618)

> « Firefox et Safari ne changent pas > On peut rien faire pour eux ? »

Firefox has the window of D618 (151) but not the action that opens it at a tab switch; a user of Chrome may turn that action off in the settings of the site.

- **Where**: the menu of the window of D571 gets « Pop out of the tab », which opens the window of D618 from the click: the gesture that the window asks for without the action. Same window, same way back.
- **Shown** only when the browser has the window (Chromium, Firefox 151 as far as we know). Not on the band of a phone.
- **Safari**: neither the window nor the action; only one video could leave the page there (Picture-in-Picture of a video), without the grid or the buttons. Not done until it is checked.

## D621. The suggestions of the composer float in a layer of their own; Escape closes them only (asked by Clément, 2026-11-09, Bob's feedback)

> Bob: in the dialog of a photo, the people after « @ » are cut and cannot scroll. Clément: no menu or popup may be cut by the layout that shows it.

- **A layer of its own**: the list of people, rooms, commands or emojis of the composer (`ds/Composer/SuggestionList`) is a Popper over the field, in the body of the document of the field (the overlay of Twake Space for a dialog there, D111), above the dialogs. No box around the composer, a dialog either, cuts it; it scrolls inside its own box, flips under the field when there is no room above and stays in the window.
- **Escape** closes the list alone: the dialog around the composer stays open, its photo and caption with it. A second Escape closes the dialog.
- **A click** on a suggestion writes it in, the focus stays in the field, the dialog stays open.

## D622. The hover row of an album tile holds the inner edge of its tile (asked by Clément, 2026-11-09, Bob's feedback; completes D89, D493)

> Bob: the quick reactions of a picture of a gallery go off the screen.

The row of quick reactions shown on the hover of a tile (D493) was placed against the small box of its Reply / « … » pill, at the top right of the tile, and held its right edge: wider than the box, it grew to the left, out of the bubble and off the timeline from a tile of the left column.

- **Placed against the tile**: the image and the pill share the one cell of the tile (`display: grid`), the pill not positioned, so the tile is the box the row is placed against.
- **Its inner edge**: a tile of the left column holds its left edge and the row grows to the right, over the album; a tile of the right column holds its right edge and the row grows to the left. The wide last tile of an odd count, as wide as the album, keeps the left edge: the row stays inside the album either way, and the side of the bubble is not decided twice (`MessageBubble` decides it).
- **A message** keeps its row on its right (`MessageHoverReactions` `align`, right by default).
- **The pill** of Reply and « … » has round ends (`20px`, as the hover row): a radius of `50%` drew an ellipse.
- `src/ds/AlbumGrid/AlbumGrid.tsx`, `src/ds/MessageToolbar/MessageToolbar.tsx`, `src/ui/ImageAlbum.tsx`, `src/ui/MessageItem.tsx`; e2e `e2e/tests/album-tile-hover.e2e.ts`.

## D623. A submenu of the message menu follows the pointer (asked by Clément, 2026-11-09, Bob's feedback)

> Bob: the readers of « Seen » stay open when the pointer leaves them.

The submenus of the menu of a message (« N Seen » and its readers, « Translate » and its languages) were a modal menu: its backdrop took the pointer, hid the rest of the menu from screen readers, and the submenu stayed open until a click.

- **No backdrop**: the submenu is drawn beside its item, inside the menu (a Popper, not a Menu); the other items stay within reach of the pointer and of screen readers.
- **Follows the pointer**: resting 300 ms on another item closes it, and opens the submenu of that item if it has one; leaving the item and the submenu closes it after 300 ms; going from the item into the submenu keeps it.
- **Keyboard** as before: arrow right or a press opens it on its first row, arrow left or Escape closes it alone and puts the focus back on its item.
- **A menu opened again** starts without a submenu: its state lives under the menu, which unmounts it on close.
- **Inside Twake Space** it opens in the document of the menu, on the overlay (D111).
- `src/ds/MessageToolbar/MessageToolbar.tsx`; e2e `e2e/tests/message-submenu-pointer.e2e.ts`.

## D624. A status stops at 60 characters (asked by Clément, 2026-11-09; updates D54)

> Bob, 2026-11-09: a status of 100 characters, « MMMMHHHH… » with no space in it, ran out of « Contact info ».

A status lives on one line beside a name (the header of a direct message, `ds/StatusLine`). The app cut it at 100 characters, in silence. Clément set 60: 25 was too short.

- **60 at most** (`MAX_STATUS_LENGTH`, `src/domain/text.ts`, the one place): the field of the status dialog takes no more (`maxLength`) and shows the counter of the poll fields close to the cap (« 45/60 », `lengthHint`, D344). A longer status pasted in is still cut by `normalizeStatus` when saved.
- **Another client** may set a longer one: the profile pane shows it whole, a word with no space broken anywhere (`PanelHero`: every text of the head of a side pane breaks so, never past the pane). It is never cut on display.
- `src/domain/text.ts`, `src/ui/StatusDialog.tsx`, `src/ds/PanelHero/PanelHero.tsx`.

## D625. The count of a folded space beside its chevron (asked by Bob, 2026-11-09; completes D615)

> Bob, 2026-11-09, a screenshot: the count of a folded space as a pill right before its chevron, « [25] ⌄ ».

A folded space showed the count of its rooms (`foldedSpaceUnread.ts`) at the end of its row button, 48 px from the chevron, which reads as a count of the space itself.

- **One group**: folded, the badge (D615: count, « @ », or the dot of a room marked unread) stands right before the chevron, vertically centred with it, in the box of the chevron (`SpaceChevron`). It is outside the row button, as the chevron is a button of its own. The name and the last message end before the group (72 px, room for « 99+ »).
- **Open**: nothing beside the chevron; the rooms under it show their own counts. In selection mode the chevron hides and the badge goes back to the end of the row.
- **Hover**: the row menu takes the place of the count, which hides, as the count at the end of any other row. On a touch screen the « + » of a subspace, always shown, stands left of the group.
- `src/ds/RoomRow/RoomRow.tsx`.

## D626. The Scribe chip writes as the chips of the app (asked by Clément, 2026-11-09; updates D53)

> Clément, 2026-11-09, a screenshot of the chip: « Est-ce que le mot Scribe et l'icon peuvent avoir une taille homogène avec le reste de l'app ? »

The « Scribe » chip of the formatting toolbar wrote in `body2` (14 px) with an icon of 18 px, larger than the other chips of the app.

- **Text** of the chip and of its options: that of the « chip » of Library Twake (`ds/FilterChips`), 12 px medium, letter spacing 0.5 px.
- **Icon** 16 px; the spinner 14 px with its margin, so the chip keeps its width while the AI works. Height unchanged (28 px, the toolbar row stays 32 px). The phone icon (D564) is untouched.
- `src/ds/Composer/ScribeBar.tsx`.

## D627. A hidden album menu takes no pointer, its tooltip opens below, the grid shrinks with its bubble (found by the real-browser check of D622, 2026-11-09; completes D89, D622)

A real browser, after D622, found three faults in an album that jsdom could not see: a click on 😮 of the left tile sent 👎 to the right image; the name of the image covered the hover row; at 390 px the album of someone else ran 14 px out of its bubble.

- **A hidden menu takes no pointer**: the pill and the hover row of a tile were hidden by `opacity: 0` alone, so the invisible row of the right tile, spread over the left one, caught its clicks. Hidden, the menu has `pointer-events: none`; shown (hover, keyboard focus inside the tile, and always on a touch screen, `hover: none`) it takes the pointer again. It stays in the order of Tab, which shows it: keyboard focus only (`:focus-visible`), as a reaction clicked keeps the focus and left its row shown over the next tile. The hovered tile stacks above the others, over the row of a neighbour with keyboard focus.
- **The tooltip opens below**: the « Open photo.png » tip of an album tile opens under the image and never flips on top, where the hover row is (`ImagePreview` `isTipBelow`, set by the album alone). The other images keep the tip of the theme, on top.
- **The grid shrinks with its bubble**: two columns of `minmax(0, 158px)`, and one track of `minmax(0, 1fr)` inside each tile, so that the image (max width 100%, its aspect ratio kept) follows its column: square tiles, the wide last tile as high as one tile.
- `src/ds/AlbumGrid/AlbumGrid.tsx`, `src/ds/ImagePreview/ImagePreview.tsx`, `src/ui/ImageAlbum.tsx`; e2e `e2e/tests/album-tile-hover.e2e.ts`.

## D628. An open room mounts its latest 50 messages, then widens as the reader goes up (bug relayed by Clément, 2026-11-09; updates D575, D605)

> « Quand on lançait la visio dans un canal et qu'on changeait de canal, quand on voulait revenir dans le canal, c'était très très lent. […] l'objectif, c'est que quand on change de canal avec une visio lancée dans un autre, qu'il n'y ait pas de bug, pas de ralentissement et que ce soit à peu près instantané. »

Users of ng found the room of a call slow to open again; a reload cured it. Not the call: the client keeps every message it received since the page loaded, and a room opened again mounted them all. The room of a meeting is the one written in during it, so it grew the most. On a bench (production build, 8 messages written per visit, 12 visits), the room went from 37 to 213 bubbles and from 106 ms to 413–624 ms to show; the call itself costs about 30 % of CPU, not a bug.

Clément: « la fenêtre de messages est importante parce qu'on veut que les chats soient les plus rapides possibles tout en préservant la recherche par message dans des messages non chargés » — the very first message of the room, a message far back, a search result and « load more » must still work.

- **Window**: an open room mounts its latest 50 messages (`TIMELINE_PAGE`, `timelineWindowOf` in `src/domain/timelineWindow.ts`), reaching back to what it must show: the first unread (D575), where the reader left the room, a linked message (D605) and the first message of a day gone to (`?date=`). Its start lives in the conversation pane, keyed by room: each open starts again from the latest page. It never shrinks while the room stays open.
- **Going up**: « load more » shows the next 50 messages held in memory first, then pages the server as before; a room shows from its creation once every page came.
- **Reader's moves only**: a wheel, a touch or a key aimed at the list counts as the reader scrolling; one over the room list does not, so opening a room no longer widens its window. A list without height (behind the column of a call) asks for no page.
- **Go to date**: only pages from the server count in its 20 (`MAX_DATE_PAGES`), and the 20th is used.
- **A new view** (a jump far back, then « Jump to latest ») starts from its latest page, not from where the room was left.
- Bench after: 37, 53, then 58 to 59 bubbles on every visit; 131 to 184 ms with a call, with no climb over the visits.
- Risk: the messages stay held in memory (the SDK keeps them, D605); only what is mounted is bounded. A reader who comes back without ever scrolling the list keeps the place they left, and the window covers everything that came below it.

## D629. The call window follows the pointer without redrawing; 24 px edges on touch (Emil skills audit, asked by Clément, 2026-11-09)

The audit of the motion of the app (Emil Kowalski's skills) found the window of D571 redrawn by React at each move of the pointer, over a live video, and its edges too thin for a finger.

- **Drag**: while the pointer drags, `ds/CallWindow` shows the window where its parent computes it (`onDrag` answers the rect), by writing its style: a move is a `transform` (no layout), a resize writes its box. The rect becomes state once, when the pointer lets go or the system takes it; it is kept and tracked then, as before. 60 moves of the pointer made 60 React commits, now 0. The `transform` is cleared before that commit: kept, it would hold every `position: fixed` inside the window.
- **Edges on a coarse pointer** (`@media (pointer: coarse)`, a tablet: the window shows from `md` up): 28 px each, 16 px past the window and 12 inside, so that every side and corner is a target of 24 px at least (WCAG 2.5.8) while the bar keeps most of its height. The button of the menu sits over them: its press never resizes. A fine pointer keeps the edges of D571 (6 px, corners 14 px). The menu stays the way without dragging (WCAG 2.5.7).
- **Chips** (`ds/FilterChips`): a move with no button pressed ends the drag of the row with the mouse, for a release outside the row that it never heard of; it no longer scrolls under a free pointer.
- `src/ds/CallWindow/CallWindow.tsx`, `src/ds/CallWindow/windowDrag.ts`, `src/ui/calls/FloatingCall.tsx`, `src/ds/FilterChips/FilterChips.tsx`.

## D630. The purple heart first in the quick reactions (asked by Clément, 2026-11-09)

> Clément, 2026-11-09, a screenshot of the quick reactions: « remplaces le coeur rouge par défaut par le coeur violet ».

- The fixed row of quick reactions (hover over a message, and the « … » menu) starts with 💜 instead of ❤️; the others keep their order: 💜 👍 👎 😂 😮 😢. ❤️ stays in the emoji picker.
- `src/ui/MessageItem.tsx` (`QUICK_REACTIONS`).

## D631. A right click in the viewer keeps the menu of the browser (asked by Clément, 2026-11-09; completes D171)

> « quand j'ouvre une image en plein écran […] quand je fais clic droit je veux avoir copier l'image »

The full-screen viewer is a dialog rendered inside the React tree of its message (and of its album tile). React passes the events of a portal up that tree, so the right click of D171 caught the one on the viewer's image: the browser menu was blocked and the « … » menu of the message opened behind the viewer.

- The bubble and the album tile open their menu only for a right click on their own DOM (`currentTarget.contains(target)`). A right click inside a portal (the viewer, a menu, a dialog) keeps the menu of the browser: « Copy image », « Save image as »…
- No « Copy image » of our own: the browser offers it on any image.
- `src/ds/MessageBubble/MessageBubble.tsx`, `src/ds/AlbumGrid/AlbumGrid.tsx`; spec `src/ui/MessageItem.viewer.spec.tsx`, e2e `e2e/tests/image-viewer-context-menu.e2e.ts`.

## D632. Worst-case text: ids keep their case, RTL isolated, long names cut, counts formatted (Emil skills audit, asked by Clément, 2026-11-09; completes D209, D383)

The break-ui pass of the Emil skills audit (report E) fed the screens their worst data: a Matrix id with no break, a name of 200 characters, Arabic and Hebrew, 150 poll answers, 500 reactions, 1284 members.

- **Ids keep their case** (D383): the room list (name and author of the preview) and the author of a bubble and of an activity take the capital of D209 only through `ds/capitalisedName`, which now leaves `!room` and `#alias` as they are, as `@person`. No inline `::first-letter` is left.
- **User text is isolated**: what a user wrote (message, author, quote, reply bar of the composer, room name, title of a pane, status) sits in a box of its own with `dir="auto"`, the author of a preview in `<bdi>`. Arabic reads right to left, its start kept by the ellipsis, and the « : », « ! » and numbers stay on their side; English is unchanged. The composer field is `dir="auto"`: the caret follows the words.
- **Long names are cut, never overflow**: a Matrix id wraps in a line of the room (`RoomLine`); the author of a bubble shrinks under an ellipsis, the Bot badge in view; the quoted author and the reply bar are one line each; the name of an incoming call and of a space card take two lines at most (the whole name in a tip), as `PanelHero` takes three; the question of a poll wraps; the name on a call tile is one line, cut by an ellipsis inside the tile, its status after it in view.
- **Cut in the middle where the end tells things apart** (`ds/MiddleCut`, one rule for all): a file name keeps its last 8 characters and its size; a Matrix id in the members keeps its `:server`, so `@alice:linagora.com` and `@alice:linagora.com.evil.example` never read the same. The whole text stays in the page.
- **The unread badge follows the text size of the settings** (D261): its count, height and width are in `rem`, no longer a fixed 10 px count in a 16 px pill.
- **Polls read 20 answers at most** (MSC3381, D418): a poll of another client with more shows its first 20.
- **Reactions**: 12 chips at most under a message, then « +N », which opens the list of every reaction and who gave it, as « … » does. Each chip keeps every name for the screen readers.
- **Numbers that change in place keep their width**: tabular figures (`ds/text` `tabularNums`) on the timers of a recording and of the players, the time and the unread badge of the room list, the count of a reaction.
- **Counts read as their language writes them**: `ui/useI18n` writes every `smart_count` with the separators of the language (« 1,284 members », « 1 284 membres »), as the count of a reaction (`ds/text` `formatCount`). « result(s) » became a real plural in every language; Russian has its three forms where a count changes the words; the roles of a group are translated into Russian.
- Not done: the message of a toast (E #22, twake-mui).

## D635. The composer types in 16 px on a touch screen (Emil skills audit, approved by Clément, 2026-11-09; updates D435)

D435 (Clément, 2026-10-28) set the text typed in the composer at 15 px, as
in a bubble. iOS zooms the page into a field under 16 px and does not zoom
back out (mobile-native §4).

- **With a mouse**: 15 px, as D435.
- **On a touch screen** (`pointer: coarse`): 16 px at least, the code block
  of the composer too (13 px with a mouse); a larger text size of the
  settings still grows it (`max(16px, …rem)`, `typedTextSize` of
  `src/ds/rem.ts`). What is typed there is 1 px larger than the bubble it
  sends.

## D637. A verification outcome, once closed, never shows again (reported by Bob, 2026-11-09; completes D427)

« Person verified » came back at every reload: the Matrix client lives in the shared worker (D19), which kept the finished request, and the dialog remembered its closing only in the page.

- Closing a finished outcome (verified or stopped) forgets it in the worker (`verification.dismiss`): no reload, no other tab shows it again. Closing a running verification still cancels it.
- An outcome not closed yet still shows after a reload.
- This holds while the worker lives (another tab of Chat or the frame of Twake Space). If the dialog comes back after every tab of Chat and Space was closed, the cause is another one.
- The dialog is split by phase (`VerificationActions`, `useDeviceVerification`) to stay under CRAP 10; the body of a phase mounts again when the phase changes, so a focused button never turns into another action under the cursor.

## D638. A saved message says so, its « View » opens Activity › Saved, `?filter=` of the address (asked by Clément, 2026-11-09, from Bob's feedback; completes D59, D318)

Bob could not find his saved messages: they live in the Activity under the « Saved » chip (D59), behind the bell of the room list (D318), and nothing led there.

- **Toast**: a successful « Save » from the « … » menu of a message says « Message saved », with « View » (`data-testid="message-notice-view"`, counted by the click capture, no new event) on the one toast host (D636), which keeps it until closed.
- **Where « View » leads**: the Activity beside the open room, `/rooms/:id/activity?filter=saved` (D285, D318), or `/activity?filter=saved` without a room open (`savedMessagesPath` of `ui/createPath.ts`).
- **`?filter=`**: the chip of the Activity lives in the address, as `?event=` and `?thread=` do, read on every render: a link opens « Saved », even with the Activity already open beside the room, and a reload keeps the chip. A chip writes it in place of the current history entry (Back does not walk the chips), « All » removes it, the other parameters stay. A value it does not know means « All ».
- **No toast** when the message is removed from saved; a failure keeps its failure report (`reportFailure`). Inside Twake Space (`/embed/`), which has no Activity, the toast comes without « View ».
- `src/ui/useMessageActions.tsx`, `src/ui/ActivityScreen.tsx`; e2e `e2e/tests/saved-messages.e2e.ts`.

## D640. A picked GIF is sent in its small size (asked by Clément, 2026-11-09; updates D63)

> Clément, 2026-11-09: « sur NG les GIFS sont EXTREMEMENT longs à s'envoyer c'est inutilisable » (10 to 30 s, no VPN).

Measured on chat-ng: the message carried the `md` GIF of Klipy, 2.5 MB median, 4.5 MB p90, 5 MB max (24 results of a search), downloaded through the proxy then uploaded again: 3.3 s from the click to the bubble for 2 MB on a fast line, proportional to the bytes on a slower one.

- **Small size first**: the GIF of the message is the `sm` GIF (about 220 px wide, 612 KB median: 4 times lighter), then `md`, `hd`, `xs`; the webp of the same sizes only when no GIF exists. The bubble shows an image at 320 px at most, so a GIF of 220 px loses little.
- **Format kept**: an animated webp of the `md` size weighs 5 times less, but the Flutter client animates `image/gif` alone (`isGifImage`) and shows a still of a webp, and the GIFs-off of D146 reads the mime type. MSC4230 (`is_animated`, Matrix 1.18) would allow it once both read the flag.
- `src/adapters/proxy/TwakeProxyGifs.ts` (`parseGifPage`).

## D641. The count of the bell beside its icon, as on the Chat tab (asked by Clément, 2026-11-09)

> « le badge avec le compteur sur la bell doit etre positioné comme sur l'icon en bas un peu à côté » ; « j'ai l'impression que les badge sont pas a la meme distance »

- The count of the bell (`IconAction`, its only caller with a badge) started 10 px inside the drawing of the bell; the count of the Chat tab starts on the right edge of its bubble. Both now start on the drawn right edge of their icon, at the same height.
- Measured on the drawing, not on the 20 px box: the bell has a 14x16 viewBox, so it is 16 px wide, centred, with 2 px blank on each side; the bubble fills its box. Hence `left: 8 + 20 - 2` (padding of a small IconButton, icon box, blank side).
- Measured in the page (1280 px): gap between the count and the drawing 0 px for both, top offset 10.56 px for both.
- Risk: the offset holds for the bell only; an IconAction with a badge on an icon that fills its box would need 28. At « 99+ » the count may touch the pen beside it by about 1 px (estimated); it takes no pointer event.
- `src/ds/IconAction/IconAction.tsx`, `e2e/tests/bell-badge-position.e2e.ts`.

## D643. The Scribe signs in without a window while the SSO session lasts (reported by Clément, 2026-11-09; completes D588, D53, D36)

« Translate » of the menu of a message opened a window that closed at once: the sign-in to the Twake SSO always went through a popup (`WorkplaceStack.signIn`), which, with the session of the identity provider still alive, came back on its callback and closed by itself.

- The sign-in tries a hidden frame first (`startLoginSilently`, `prompt=none`, as the platform bar, D511); the popup opens only when the identity provider refuses it (no session). Translate, the Scribe of the composer and Drive share it.
- Once the identity provider refused the hidden frame, the next click of the page goes straight to the popup.
- **Risk**: the popup of the fallback opens after that wait (the discovery of the SSO, then 3 s at most for the frame); a browser that no longer counts it as from the click blocks it, and the action says it failed; the next click opens it.

## D644. Initial JavaScript budget at 650 kB for now (decided by Clément, 2026-11-09; updates D459)

The dispatch of `main` before the deploy of 2026-11-09 failed on the budget: 644 kB gzip > 640 kB. No single culprit: nine PRs of the day add 0.1 to 0.7 kB each (measured commit by commit, 638 kB at #1132, 642.4 kB locally at #1141).

- `scripts/check-budgets.mjs` allows 650 kB, so that the day's work deploys.
- The code the first page does not need moves to lazy chunks, then the budget goes back to 640 kB.

## D645. The call window menu has no sizes (asked by Clément, 2026-11-09; updates D571)

« Small », « Medium » and « Large » of the menu of the call window did nothing in Clément's browser, while « Full screen », « Pop out of the tab » and the four corners worked. He asked to remove them.

- The menu keeps « Full screen », « Pop out of the tab » and the four corners. The window is resized by its edges only.
- **Risk**: no way to resize the window without dragging (WCAG 2.5.7, which D571 met with the sizes); the corners still move it without dragging.

## D646. A call out of the tab is never lost (asked by Clément, 2026-11-09; updates D618)

> « En pip, ma fenetre a disparu et je ne peux plus lancer d'appel l'icon a disparu dans le salon d'origin »

In Arc the window of D618 vanished without `pagehide`: the call went on, microphone open, with no view and no hang-up in the page.

- **Band**: while the call is out of the tab, the page shows a band where the window of D571 draws (any room, a phone too): « The call goes on out of the tab », « Bring back » (closes the window, the call shows in the page again) and hang up. This updates « Once » of D618: the call view still mounts once, the band is not the call.
- **Lost window**: a window found closed when the page shows again or gets the focus brings the call back, as its `pagehide` does. One way back in, whatever ends the window.
- **Back on the tab** (asked by Clément: « les users vont perdre les appels et pas les retrouver »): when the page is shown again after a tab switch, the call comes back into it and the window closes, even still open. Chrome does so by itself for its automatic window; it is now the rule for that window, as Arc may hide it without closing it. The focus alone (a click from the window into the page) leaves an open window out.
- **Window opened by hand** (updated 2026-11-12, after Clément's report in Arc: « la fenêtre détachée a encore disparu alors que j'étais toujours dans l'appel »; his log showed Arc hiding then showing the tab, and the window closing 128 ms after): the rule above covers the automatic window only. A window popped out from the menu stays open when the page is shown again, until the user closes it, brings it back with the band, or the call ends; a window that vanished without a word still brings the call back (above).
- **Risk**: a window popped out by hand and then hidden behind the others stays out; the band of the page and « Bring back » are the way in.

## D647. A pinned message reads as a bubble (asked by Clément, 2026-11-09)

> « le padding doit pas etre global car du coup l'effet de hover s'arrete au padding et ça devrait aller jusqu'à la border »

- **Hover**: the rows of « All pinned messages » have no padding around them; the hover reaches the edges of the pane, the button's own padding keeps the content inset.
- **Avatar**: as far from the text as from the edge (2 units of the theme).
- **Order**: the author, then the message, then its date and time below, as on a bubble; no more « Name · date » line above the text.

## D648. A mention is a pill, in the bubble and in the composer (asked by Clément, 2026-11-09; updates D487)

A name picked after « @ » was plain text in the field and an underlined link once sent: Clément found the difference confusing, and asked for the mentions of the bubbles as Discord draws them.

- A mention of a person or a room in a bubble is a pill: the name in bold, in blue, on a pale block of the blue of the theme (`primary.main` at 12 %, 18 % on hover), never underlined, still opening the person or the room; « @room » takes the same pill. A pasted matrix.to address, a link to a message and a web link stay links.
- The composer draws a picked name with the same pill as soon as it is picked, by the rule of the send (`namePattern` of `domain/mention`): whole, not glued to a word, never in inline code. A name changed by hand loses the pill, and is not linked.
- Backspace right after a pill erases the whole name, as Slack and Discord do; the person is no longer mentioned unless the name is still elsewhere in the text.
- Drawn by spans in the field, as the inline code chips, rather than the CSS Custom Highlight API: one way of drawing the field, testable in jsdom.
- The pill meets WCAG AA (4.5:1) on every bubble, at Clément's request (2026-11-10): the name takes Primary 800 in light and Primary 100 in dark, from the scale of twake-css, since `primary.dark` and `primary.light` stay under 4.5:1 on own bubbles (light own 3.6, dark own 2.2 with `primary.dark`). Measured, received / own: light 6.1 / 5.4, dark 5.9 / 4.9; hover light 5.7 / 5.0, dark 5.3 / 4.6. The palette of twake-mui stays untouched (D245): two steps of its own scale, no override.
- **Risk**: the name of a mention is no longer the exact blue of the links around it. Writing the field again when a name gains or loses its pill empties the undo of the browser, as the chips already do.
## D649. The bundler reads twake-mui as free of side effects (2026-11-09; follows D534)

The initial JavaScript reached 642 kB gzip, over its 640 kB budget, after nine small changes. The weight was not in the app: twake-mui 19.3.0 has no `sideEffects` field, so the bundler kept every module its index names, used or not.

- A rule of `rsbuild.config.ts` declares the modules of `@linagora/twake-mui` free of side effects. Out of the first page, and of the build: the bottom sheet (react-spring, use-gesture), the virtualized table (react-virtuoso), its markdown parser (micromark, mdast), cozy-intent, post-me and 79 modules of twake-mui. Initial JavaScript: 642 → 556 kB gzip.
- Checked on 19.3.0: its modules define components and constants, with no top-level call into another module and no bare import.
- Risk: a later twake-mui that adds a top-level effect (a registration, a default locale) would see it dropped silently. The fix belongs in twake-mui: `"sideEffects": false` in its package.json, after which the rule goes.
- `rsbuild.config.ts`, `docs/performance.md`.

## D650. Settings, Do not disturb, room header, profile and Activity polish (asked by Clément, 2026-11-09; updates D439, D188, D505)

- **Auto-translate**: while the switch is off, the language field and its help text are hidden, not greyed.
- **Settings order**: the Language section comes first, before the Theme; « Autoplay animated images » sits right under the auto-translate switch, out of the Density section.
- **Do not disturb** (D439): no longer a switch of the settings. A moon left of the bell of the room list toggles it, filled when on, outlined when off, as on iOS. It still hides the incoming call window on this device and sets the status preset (presence `unavailable`).
- **Room header**: the hover of the title covers the avatar, the name and the subtitle only, not the whole row, and stays clear of the bottom border; no element changes size.
- **Profile of a member**: no « More » tile. « Add to contacts » is a row of the contact card, above « Share contact ». « Mention » and « Send an e-mail » go with the tile; the e-mail stays in the card with its copy.
- **Activity**: « Mark all as read » is an icon alone, its name in a tooltip, so the title is no longer cut.
- **Risk**: Do not disturb is found from the room list only; mentioning a person from their profile is gone.

## D653. Right click on a message opens its menu, on text and on album captions (asked by Clément, 2026-11-10; updates D171, D234)

Clément: a right click anywhere on a message opens the message menu at the pointer; on macOS it worked only on images, the text showed the browser menu.

- **Text**: on macOS the browser selects the word under the pointer when the right button goes down, before the `contextmenu` event. The selection is read when the right button (or Ctrl with a click) goes down: one that was there before keeps the browser menu (Copy); one made by the click itself is cleared and the menu of the « … » opens at the pointer (`ds/menuAtPointer`, shared by the bubble and the album tiles).
- **Album**: a right click on the caption, the name or the time of an album opens the menu of its last image, which the caption goes with (D89).
- **Kept**: the viewer keeps the browser menu (Copy image, D631), a phone number its own menu, a long press on touch the message menu (D634).
- **Risk**: on macOS a right click inside a text selected beforehand shows the browser menu, not the message menu.

## D654. Activity is a tab of the bottom bar, left of Chat (asked by Clément, 2026-11-10; updates D318, D650)

Clément: the bell of Activity belongs in the bottom bar, at the left of Chat; it was the first action of the room list header since D318.

- **Bottom bar**: Contacts, Activity, Chat, Settings. The bell carries the mentions count of every account of the browser, red as before (a red pill with the count, not « @ »; `AccountUnread` gains `mentionCount`, as the Chat badge sums `unreadCount`, D373); its tab is the current one on `/activity` and `/rooms/:id/activity`, shows the filled bell then (D615, `BellFilled` of `ds/icons`), and on a wide screen it keeps the open room in the centre (`tabBase`), as Contacts and Chat do.
- **Room list header**: the moon of Do not disturb (D650) and the create pen stay; the moon is now the first action.
- **Twake Space**: the frame of `/embed/` draws no bottom bar, hence still no bell there, as D318 had it.
- **Risk**: the habits of the bell in the header (one click less from the list) are gone; the badge of the bell now shares the geometry of the Chat badge, which `bell-badge-position.e2e.ts` already requires.
- `src/ds/BottomNav/BottomNav.tsx` (badge `alert`), `src/ui/AppFrame.tsx`, `src/ui/RoomList.tsx`.

## D655. A file waits as a tile above the composer, no caption dialog (asked by Clément, 2026-11-11; reverses D136, D264, D342, D390; updates D89)

Clément: no dialog when a file is added in Chat; the file shows above the text field as a square of fixed size with a cross, and a click opens it in the viewer.

- **Waiting**: a file picked, dropped, pasted or taken from Drive stays in the composer as a 72 px tile (`ds/Composer/AttachmentStrip`): the picture, the first frame of a video, or an icon and the name of any other file. The cross takes it out (nothing was sent) and the focus goes back to the field; a picture or video opens alone in the viewer (`ImageViewer`).
- **Sending**: the composer sends them with its text, which is the caption of the last file, so that images sent together stay one album (D89); the people picked after « @ » stay mentions of the caption (`confirm(caption, picked)`). Send is on while a file waits, even with an empty field. A reply in progress is answered by the first file and ends when they go. Room and thread alike.
- **Gone**: `ds/AttachmentDialog` and its keys (`sendFileTitle`, `sendFilesTitle`, `caption`); the caption no longer has a field of its own, it is the field of the composer (the growth of D136 is the composer's).
- **Risk**: a file is no longer sent by one gesture from the picker; a draft and a file now go out together, so a text typed for another purpose becomes the caption.
- `src/ui/useAttachmentSender.tsx`, `src/ui/ConversationComposer.tsx`, `src/ds/Composer/`.

## D656. A code block of a message expands into a windowed full screen (asked by Clément, 2026-11-11)

Clément: a button on code blocks to open the message in a "windowed full screen".

- **Button**: an expand icon (four diagonal arrows, `OpenInFull`) at the top right of a code block, shown while the pointer is over the block (`ds/RichText/CodeExpand`, prop `expandCode` of `RichText`; messages and album captions). Without the prop the DOM is unchanged.
- **Window**: a `Dialog size="full"` of twake-mui holding the code in a scrollable area, titled « Code block », closed by its button, Esc or a click outside. It lives with the message, not with the hover, so moving the pointer does not close it.
- **Risk**: hover only, so the button is out of reach of the keyboard and of a finger; the code stays selectable in the message itself.
- `src/ds/RichText/CodeExpand.tsx`, `e2e/tests/formatting.e2e.ts`.

## D658. A hidden Development section holds trial switches, shown after ten taps on the version line (asked by Clément, 2026-11-11; completes D657)

Clément: the feature flag of the Meet iframe (D657) is turned on from a Development section of the Settings, which users see only after tapping ten times on « Version x.y.z » in the About page (first asked as ten clicks on the About entry of the list; changed the same day, because on a phone that entry hides the list and ten clicks meant ten returns).

- **Reveal**: ten taps on the version line of the About page, less than 3 s apart, show the section; a longer pause, or another section chosen in the list, starts the count again. Choosing « About » in the list counts for nothing. The state is kept on the device (`twake-chat.dev.revealed`). The line stays plain text (no role, no focus): a hidden pointer gesture, like Android's build number.
- **Switch**: « Meet call in a frame (trial) », off by default, kept on the device (`twake-chat.dev.meetIframe`), read through `useDevFlag('meetIframe')` so every screen follows it without a reload. With a blocked storage it lasts for the session only. Nothing reads it yet.
- **Events**: `settings_opened` with `what: 'development'`, and `dev_flag_changed` at each switch.
- **Risk**: the choice is per device and per origin: inside the frame of Twake Space the storage is partitioned, so a switch set in standalone Chat is not seen there; test standalone first. The translations de, es, it, ru, vi are not reviewed.
- `src/ui/devFlags.ts`, `src/ui/DevelopmentSettings.tsx`, `src/ui/SettingsScreen.tsx`.

## D659. The composer of Twake Mail inside Twake Space too, signing in as Drive (asked by Clément, 2026-11-11; updates D65)

Clément: inside Twake Space, « Send an e-mail » opens the composer of Twake Mail as « Schedule a meeting » opens Calendar (linagora/twake-space-chat#1050), not a tab.

- **What changes**: inside Twake Space (`/embed/`) the composer intent of Twake Mail shows in the dialog of Chat, on the overlay of Twake Space (D111), its messages relayed (D158), as the picker of Drive. Reverses « Inside Twake Space, the button keeps opening a new tab » of D65. `MailComposeHost` is mounted under `/embed/` too.
- **Sign-in**: not signed in to the stack of the workplace (usual inside Twake Space before Drive or the Scribe), the button signs in as the Drive picker does (`MailComposer.signIn`, the hidden frame, then a popup), then shows the dialog. Already signed in, the dialog opens at once. On its own and inside Twake Space alike.
- **Fallback**: sign-in refused, or still signed out after it → a toast with the link to Twake Mail (`offerMailLink`), never a tab opened out of the click, which the browser would block. Without a composer, Twake Mail in a tab inside the click; without Twake Mail, `mailto:` (unchanged). One `profile_email_opened` once the outcome is known, `isInWindow` true for the dialog.
- `src/ui/MailCompose.tsx`, `src/adapters/mail/TwakeMailComposer.ts`, `src/ui/RoomsScreen.tsx`, `e2e/tests/mail-compose.e2e.ts`.

## D661. The frame of Meet has a host above the routes, laid over a slot (asked by Clément, 2026-11-11; completes D660; updates D571, D594, D618)

The part of the frame that the user sees. No adapter yet and nothing passes `inFrame`: nothing visible changes.

- **Port**: `CallFrame.attach(container)` gives the adapter the element in which to draw. `open` without an element waits for `attach` up to 5 s, then answers `frame_unavailable`. `attach(null)` while a frame is open takes it away as if the user left from inside (`onLeft` once, then silence); `attach(other)` while open is ignored.
- **Host** (`ui/calls/CallFrameHost`): mounted once beside `MailComposeHost`, shown while `frameState()` is not `none`. The iframe never changes parent in the DOM (a move reloads it, which leaves the call): the host is `position: fixed`, laid by an animation-frame loop over the empty `CallFrameSlot` that the room, the window of the call or Twake Space draws, writing a style only when it changed. With no slot (the band on a phone) it is hidden and stays mounted. Two slots at once: the window wins.
- **Layers**: the slot says its layer. In the room the host is at `appBar + 1`, over the frame of Twake Space and under the thread windows (`drawer`); in the detached window it is at `drawer + 1`, under `CallWindow` (`drawer + 2`), whose body is clear and lets the pointer through (`clearBody`) while its bar, edges and menu keep theirs.
- **Hooks**: `useCallRoomId` and `useIsInCall` count `frameRoomId()` while the frame opens; `useFrameState`, `useFrameRoomId`.
- **No picture-in-picture in a frame** (D618): moving the iframe into another document reloads it; the pop-out action and the tab-switch handler are off while a frame lives. No frame in Twake Space (`/embed/`) for the first version (D594).
- **Risk**: the floating info pane (D220, `zIndex: 2`) is under the room frame: to check in a browser. Layout, pointer pass-through, rounded corners and no flash of the frame cannot be seen by the unit tests; they come with the e2e written with the adapter.
- `src/ui/calls/CallFrameHost.tsx`, `src/ds/CallFrame/CallFrame.tsx`, `src/ds/CallWindow/CallWindow.tsx`.

## D663. Chat shows Meet in an iframe that Meet's address, given by the platform, opens (asked by Clément, 2026-11-11; completes D657, D660, D661; departs from « use cozy-interapp », Quentin)

The adapter that fills the host of D661. The platform decides where the call goes: Chat takes the address of Meet from the well-known of the deployment (`app.twake.chat.meet`, D30), the same one Meet's actions use, so a customer with their own Meet changes only its well-known and its token service. No variable of Chat names Meet.

- **Page**: `<origin of Meet>/embed/<room UUID>`; the UUID is the `video.room` claim of the LiveKit token (`meetRoomOf`). The address is cut to its origin and must pass the rule of D210 (https, or http on localhost / 127.0.0.1); an address with credentials, another scheme or none: no frame, the call of today.
- **Channel**: protocol `twake-meet-embed` v1, `postMessage` between the two pages. Chat waits for `ready`, sends `join { token, audio, video }` to the exact origin of Meet (never `*`); Meet answers `joined`, `left { reason }`, `error { code }`. Chat checks origin, source window, tag and version of each message; the token never goes in a URL, a log or a storage. A second `ready` before `joined` sends `join` once more; after `joined` it ends the call. No `ready` in 15 s: `unreachable`.
- **Token**: the LiveKit token of `/sfu/get` (D387), identity `@user:server:device`, room still restricted: no Meet session, no transit code. Encrypted rooms keep today's call (D430).
- **The iframe**: `allow` camera, microphone, screen sharing, full screen (no picture-in-picture: D618); the Permissions-Policy of D657 already lets it through; the origin of Meet goes in `frame-src` through `CSP_FRAME_SRC`.
- **Fills its host, blocked at once**: the iframe fills its element (100% by 100%, no border, a block); a `securitypolicyviolation` of `frame-src` or `child-src` on the origin of Meet before `ready` takes the frame out and says `unreachable` at once, without waiting 15 s.
- **One instance** of the adapter is shared by the host and the call controls (`wireChatApp`), only where the well-known names Meet.
- **Departure**: Quentin asked for cozy-interapp as the channel between Chat and Meet (2026-11-11). This path needs no stack, works for accounts of another homeserver and for a customer's own Meet; the intent path comes behind the same port when the platform side exists (option `allow` of cozy-interapp, Meet as an app). The page of Meet speaks both then.
- **Risk**: it assumes the origin of the well-known also serves Meet's interface (to confirm on dev and ng); a Meet that serves its API elsewhere has no `/embed`. Nothing passes `inFrame` yet: the join sites come with the flag of D658.
- `src/adapters/meet/MeetCallFrame.ts`, `src/app/wireChatApp.ts`, `src/app/createChatApp.ts`.

## D664. Join sites under the flag; Chat draws Leave and Detach beside the frame of Meet; the host hides at an empty slot (asked by Clément, 2026-11-12; completes D657, D661, D663; number to choose again at merge)

While the call is drawn by the page of Meet in a frame, the join sites pass `inFrame` under the flag of D658, and the surface of the call changes in two ways.

- **Bar of Chat**: `CallSurface` in frame mode (`opening` included) is a column: `FrameCallBar` then the slot, siblings. Leave (`call.leave`, `leave-call`, `callControls.leave('pointer')`) and Detach (`call.detach`, `call-detach`, only where the screen has a window: the room, not the window nor Twake Space), the same names as the native view. Meet does not guarantee its own buttons in a small frame, and the room had none. The bar is outside the host and the slot: the host lies over the slot alone, never covers the bar, and never changes parent, so the bar showing does not reload the page of Meet. The phone band of the window (`CallBand`) gets Leave beside Expand in frame mode only; its click does not expand. The bar takes the clicks even in a detached window whose body lets them through to the frame (`pointer-events: auto` on the row, the slot stays `none`), and the screen « Before the call » closes as soon as the frame starts opening.
- **Hidden host**: `CallFrameHost` sets `visibility: hidden` when the slot rectangle has no width or no height (a column of 0 px below 769 px), visible otherwise; the loop still writes only what changed. The frame stays mounted, so the call goes on.
- **Risk**: a Leave that Meet's page also draws is a second way out, same effect. The e2e `call-frame.e2e.ts` is written, not run (nightly).
- **Failure**: the failure of a frame that cannot open is told by one error toast, one per failed try, through `subscribeFrameFailures` of the call controls (nothing for a try that was ended, nor for the native call); `CallFailedNotice` is mounted in `RoomsScreen`.
- `src/ui/calls/FrameCallBar.tsx`, `src/ui/calls/CallSurface.tsx`, `src/ui/calls/FloatingCall.tsx`, `src/ui/calls/CallFrameHost.tsx`, `src/ds/CallWindow/CallWindow.tsx`, `src/ui/calls/CallFailedNotice.tsx`, `src/application/useCases/callFrameFailures.ts`.

## D666. Unread chip no longer keeps the open room (asked by Clément, 2026-11-12; reverses part of D286)

- The « Unread » chip lists unread rooms only: the open room leaves it once read. `isInView` (`src/domain/roomListView.ts`) lost its `selectedId` parameter.
- Why: a read room under « Unread » looks like a wrong unread state.
- Risk: the list can shorten under the cursor when a room is read.
- The info panel shows no « Video » tile in a channel where the user cannot post and no call goes on (as the header button, D105): it did nothing there.

## D667. Jump to the beginning asks the server for the first event (asked by Clément, 2026-11-12; updates D319, D605)

« Jump to the beginning » (`?date=1970-01-01`, `BEGINNING_DATE`) used to page the whole room back, 30 events a page, one request after the other, until the history ended.

- **Measured** on chat-ng, a real room: about 35 s, the view staying at the bottom the whole time (the user thought nothing happened), about 97 000 px of DOM and 1.5 GB of heap. A page that failed (`paginate` answers `{ ok: false }`) was ignored, and the loop asked it again for ever.
- **Now**: when the beginning is not in memory, one request, `GET /_matrix/client/v3/rooms/{roomId}/messages?dir=f` without `from` (Matrix spec v1.3+: the server starts at the first event the user can see), filtered on the message types, like `fetchLastMessage`. The first displayable main-timeline event is taken (thread replies, edits and references skipped by `isListedMessage`), and the address becomes `?event=<id>`: the anchor jump of D605 does the rest (one `/context`, `loadNewerMessages` paging down), so the window stays bounded (D628). Port `Timelines.fetchFirstMessageId`, use case `app.messages.fetchFirstMessageId`, contract case in `Timelines.contract.ts` (D446).
- **In memory already** (the view holds the start of the room): the instant path of today is kept.
- **A failed older page** stops the jump of a date, « Go to a date » too: one error toast, `date` leaves the address. `useReadOlderPage` now throws when the page is refused; the scroll and the « Load earlier messages » button ignore it as before.
- **Risk**: a member who joined late: `dir=f` from the start crosses history that is invisible to them on Synapse, so the request may be slower than one page, and the first event it returns is the first visible one, not the creation of the room. The first displayable event may also be hidden in the timeline (a state event the list does not show, nothing among the first 10 message events): the answer is null and the oldest message held is shown instead.
- **Doc**: `AGENTS.md`, « 30 messages a page » was really 30 events a page; the sentence says so.
- `src/ui/useTimelineJumps.ts`, `src/ui/useOlderPages.ts`, `src/ui/useTimelineHistory.ts`, `src/adapters/matrix/readMessages.ts`, `src/adapters/matrix/MatrixTimelines.ts`, `src/application/useCases/fetchFirstMessageId.ts`.

## D668. Ownership dialog without dividers, and a message when nobody can take the room (asked by Clément, 2026-11-12)

- « Transfer ownership » / « Add an owner » (`RoomOwnershipDialog`) no longer draws divider lines: with `ClosableDialogTitle` they cut the title.
- A room with only its creator shows « No other members to choose from » (`permissions.noOtherMembers`) instead of an empty area; a search that finds nobody keeps « No match ».
- Risk: none.
- `src/ui/RoomOwnershipDialog.tsx`, `src/locales/*.json`.

## D670. A matrix.to link whose alias has no server is no link (asked by Clément, 2026-11-13)

- A client sent `#2038](https://github.com` as a `matrix.to` room alias, which cut the GitHub address of the message in two: only its host was a link. A `matrix.to/#/#…` link whose alias, decoded, is not `#local:server[:port]` goes back to its text before addresses are linked (`unwrapFalseAliases`), so the address is linked whole.
- Display only: the wrong `formatted_body` stays on the server; its sender is not identified (risk: other clients still show it as a link).
- `src/ds/RichText/sanitizeMessageHtml.ts`.

## D671. Larger unread badges in the airy room list (asked by Clément, 2026-11-13; updates D608, D615, D625)

> Clément, 2026-11-13: « en mode airy, augmente un peu la taille des badges de notifications (messages non lus, mention @, identifiants etc.) dans la chat list ».

- **Airy** (not compact) list: the count pill and the « @ » are 20 px high (min width 20 px), text 12 px; the dot of a room marked unread is 10 px. Before: 16 px, 10 px text, dot 8 px. The count beside the chevron of a folded space (D625) follows; its 72 px of room is unchanged; « 99+ » at 12 px is not measured in a browser.
- **Compact** list and the other places of `UnreadBadge` (bottom bar, section titles, icon buttons, activity) are unchanged: `RoomRow` passes `isLarge={!isDense}`.
- The kind badge on the avatar (20 px on 48 px, D601) is unchanged.
- `src/ds/RoomRow/RoomRow.tsx`.

## D673. Deactivated users shown as a ghost (asked by Clément, 2026-11-13; refines D186)

> Colleagues, 2026-11-13 (LNG offboarding): deactivated users « cause a lot of problems »; the layouts replace their avatar with a ghost icon; in chat they should read « Discussion with (XXX) »; they must not stay in the Contacts list.

- A direct room whose other person is gone (`Room.isPeerGone`) shows a **ghost avatar** (`NameAvatar ghost`, `PersonAvatar isGone`: no picture, no initials, no presence dot) and the title **« Discussion with {name} »** (`rooms.discussionWith`), in the room list row and in the conversation header. The notice in place of the composer (D186) is unchanged.
- Matrix has no « deactivated » flag a client can read (D186): a person who left by choice reads the same, so gets the ghost too. Risk: a voluntary leaver is shown as deactivated.
- Contacts come from ToM: `useRecentPeople` already skips a gone peer (spec added); a deactivated account is dropped from the address book by the offboarding, not by the client.
- **Opening and pickers** (Clément, same day: « on doit pouvoir ouvrir la discussion et retrouver les messages ... ils ne doivent pas être dans les listes de membres »): `createDirectRoom` (`directRooms.ts`) returns the existing room of a gone peer when the re-invite fails and the profile is unknown (404), instead of `unknown_user`: the history opens. A D357 case (profile answers) still makes a new room. `useContactChoices` and the people shown under the rooms of the room list (`useGonePeers`) never offer the peer of a room flagged `isPeerGone` unless she also has a live direct room (D357 makes that pair when the re-invite fails), from the book or the directory. Risk: someone who left a direct room by choice and has no live one is hidden from the pickers too, and their composer stays replaced (D186); a deactivated account with no direct room with the user stays visible until ToM drops it from the address book. The in-memory fake of `RoomManagement` does not follow the adapter on this case (no way to deactivate against a real Synapse without the admin API).
- Not done: Spotchat row (`QuickSwitcher`), and a gone person's messages in group rooms (not detectable the same way).
- `src/ds/NameAvatar`, `src/ui/PersonAvatar.tsx`, `DeferredAvatar.tsx`, `RoomListRow.tsx`, `useConversationRoom.ts`, `ChatPaneHeader.tsx`.

## D674. A Matrix user id in a message is a link (asked by Clément, 2026-11-13)

- `@work:twake.app` written in a message (plain or formatted text) is drawn as a link to `https://matrix.to/#/@work:twake.app`, as a room alias `#room:server` already is; the click opens the person in the app (`parseLink`). `splitLinks` of `ds/RichText/linkify.ts`.
- Not a link: an e-mail (`bob@linagora.com`), a word glued before the `@`. The trailing dot of a sentence stays out.
- Like room aliases, user ids are not listed in the Links tab (`domain/webLinks.ts` unchanged).

## D675. A compact composer: one row of small tools under the field (asked by Clément from a Slack mockup, with a remark of the designer Swann, 2026-11-13; updates D53, D167, D181, D204, D251, D34, D490, D506, D564)

- The field is a rounded rectangle (14 px): reply banner and file tiles, then the text, then one row of small tools (32 px buttons, 20 px icons, as the classic toolbar; the text sits 8 px above them: 10 px over the first line, 6 px under the last, 2 px above the row) that scrolls sideways on a narrow screen. Left to right: « + » (menu), Scribe (blue icon), « Aa », emoji (and GIFs), then on the right the microphone while there is nothing to send, Send once there is text or a file. The big round blue button is gone while empty (reverses D181 for the microphone, narrows D34 to the glyph).
- No toolbar above the text: « Aa » unfolds the formats (bold, italic, underline, strike, link, quote, code, code block) and Scribe its actions to the right, in the same row; one at a time, so the composer keeps its height (the designer asked for a compact composer). No bulleted or numbered list button (the Markdown and the shortcuts stay). Scribe leaves the formatting bar (updates D53); « Aa » and Scribe are on a phone too (narrows D564): my default, to confirm with Clément, who asked for no bar on a phone (D564) before this row existed. The microphone and Send stay in view while the tools scroll.
- Motion of the tools (Emil Kowalski's rules): width and opacity, never scale(0); in 220 ms and out in 140 ms, both on `EASE_OUT` (leaving is quicker than arriving); one tool opening while the other is open: the old one folds as the new one enters, the row never changes height; the folding tool stays mounted (`data-closing`, `aria-hidden`, `inert`, no pointer) and unmounts on `animationend`, or after 190 ms; opening it again during the fold cancels it; under reduced motion it leaves at once, without animation. A press sinks the row buttons and Send to `scale(0.97)` in 140 ms (`transform` only).
- Updated 2026-11-14 on a remark of Clément: the icons of the row and of the unfolded formats were too small (were 26 px buttons, 16 px icons; « Aa » 13 px), and the gap between the text and the row a little too big (was 12 px).
- Updated 2026-11-14, second remark of Clément: 24 was too big, one size of 20 px for every icon of the row (« + », Scribe and its spinner, emoji, microphone, Send) and of the unfolded formats; the buttons stay 32 px, « Aa » 16 px, the divider 20 px, the Scribe options 24 px.
- Updated 2026-11-14, third remark: the Scribe sparkle is 19 px, it looked bigger than the others; its spinner follows it.
- `src/ds/Composer/ComposerBar.tsx`; specs `Composer.layout.spec.tsx`; e2e `composer-slack.e2e.ts` (written, not run, D616).
- The padding of the text field is the compact one only (10 px above, 6 below, 36 px minimum); the classic composer keeps its 10 px on both sides and 40 px minimum (`isCompact` of `MarkdownField`).

## D681. The user chooses the composer: the compact row (default) or the classic one (asked by Clément, 2026-11-13; updates D675; keeps D564, D53, D181, D34, D167, D506 for the classic one)

- Settings › Appearance, « Message field »: « Modern » (the compact row of D675, selected by default and unchanged) or « Classic » (FR « Moderne » / « Classique »). The choice is in the account data `app.twake.chat.composer_style` (`{ "style": "new" | "classic" }`, a custom name under `app.twake.*`, D418), so it follows the user to every device; absent or malformed: `new`. Read with TanStack Query (`composerStyleQuery`, `useComposerStyle`), written by `app.notifications.saveComposerStyle`; a refusal shows in a toast. Analytics: `composer_style_changed` (`style`, `input`), `composer_style_failed` (`errorCode`).
- The classic composer is the one before D675, with every current feature: the pill (22 px), the formats bar over the text (all formats with the lists, D506) with the Scribe chip at its left whose options fold the formats away (D53), on a phone the Scribe as an icon beside the text and its options over it (D564), « + » (Drive, poll, meeting), the field, the smiley (emojis and GIFs), and the big round button outside the field: the microphone while empty, Send otherwise, disabled while there is nothing to send (D181, D34, D167). The reply banner, the file tiles, Compact density and the code cards are the same in both.
- One decision in one place: `Composer` takes `layout` (`new` | `classic`, `ComposerLayout`, `ds/Composer/types.ts`); `ConversationComposer` and the disabled composer of `ChatPaneFooter` pass `useComposerStyle()`. The logic is shared: `useFormatting` (the lists show for `classic` only), `FormatToolbar` (`layout` sets the sizes), `ScribeOptions`, `AttachMenu`, and `ComposerTools` (the smiley, the microphone and Send). The classic chrome is `ClassicBar.tsx`; the row of the new one stays `ComposerBar.tsx`.
- The last choice is remembered on the device (`localStorage`, per account, `twake-chat.composer-style:<account>`) and shown until the account data answers, so the right composer shows at once on load; the account data stays the source of truth and the stored value follows it (`useComposerStyle`).
- Specs `Composer.classic.spec.tsx`, `AppearanceSettings.composerStyle.spec.tsx`, `MatrixAccountPrefs.composerStyle.spec.ts`, `roomActions.composerStyle.spec.ts`.

## D676. A shared worker that lost its network no longer leaves the splash on for ever (asked by Clément, 2026-11-13; issue #1210; updates D19)

> Issue #1210: chat-ng stayed on the splash in a normal Chrome profile; the long-lived `twake-chat` SharedWorker had lost all network access but still listed a running session, so every new tab reused it.

- **Causes**: (1) a rejected `bootstrap` left the state `loading` for ever; (2) nothing bounded the wait on the worker; (3) a worker that lost its network still answers `running()` and `start()`.
- **Design**: a rejected boot ends on the sign-in screen with `chat_start_failed` (« The chat could not start. Reload the page. »). `control.start` is bounded at 60 s (cold starts; `withTimeout`, `src/app/deadWorker.ts`), and so is `control.running()` at boot (10 s: a worker stuck mid-start never answers it; `validOthers` then takes no running session, `reloadIfWorkerDead` takes the worker as dead). When a worker already runs a session of the page, `reloadIfWorkerDead` asks the worker to `probe` `/_matrix/client/versions` (5 s in the worker, 10 s for the answer): if the worker fails or is silent while the page's own fetch succeeds (run together with the probe, same 10 s bound; a page fetch that times out counts as « the page does not reach the server »: no recovery), it calls `stopAll` (local, no network, no broadcast), bumps the worker generation (`twake-chat-worker-generation` in localStorage, `src/app/workerGeneration.ts`) and reloads. One recovery per tab session (`twake-chat-worker-recovered` in sessionStorage, set just before the reload): the mark is cleared on a healthy boot (probe answered), a second dead worker lets the boot go on, and a refusing storage does not reload, so no reload loop. The SharedWorker name is `twake-chat` for generation 0 and `twake-chat-<n>` after, so the browser starts a fresh worker; the other tabs reload on the `storage` event. If the page cannot reach the server either, nothing special happens. The same recovery (`recoverDeadWorker`, one function) runs when the start of the only account fails or times out (`reloadIfStartFailed`, from `startOwnedAccount`): a worker born dead lists nothing, so the check above finds nothing; the worker is probed, and a healthy one, a page that cannot reach the server or a recovery already done keep the sign-in screen with `chat_start_failed`.
- **Silence is inconclusive (D676 update)**: a `running()` that is silent after 10 s proves nothing (a start in flight takes up to 60 s). `reloadIfWorkerDead` then still probes the worker (the probe does not wait on starts) and recovers only if the probe fails or is silent while the page reaches the server; a probe that answers lets the boot go on to `control.start`, which joins the start in flight (60 s, then `chat_start_failed`). Adding an account waits for `running()` up to 60 s (a start in flight in another tab, then it joins as before); only after 60 s of silence does it fail with `chat_start_failed`: the new device is signed out, nothing is stored or started. The recovery mark is written BEFORE `stopAll` (a refused storage means no stop, no bump, no reload) and stays set after a successful recovery (the reload lands on a fresh worker: limit). With two tabs each recovers once (two generation bumps are possible). The check is awaited before the start on every tab joining a running session: one round trip of the homeserver, concurrent with the page check.
- **Risk**: the old worker lingers until its tabs close; two clients on one store are avoided by `stopAll` and by the store lock, which the new worker steals. A tab with storage refused (private mode) reloads into the same worker. The worker errors are still invisible where a content blocker drops Sentry (third suggestion of the issue, not done).

## D677. The quick reactions of the hover hold the edge of the bubble (asked by Clément, 2026-11-13; updates D493; keeps #1197)

The row of D493 was placed against the hover box of the whole message, so it ended past the right edge of the bubble, beyond its Reply / « … » pill (about 75 px on a message of someone else). It is now drawn inside the bubble (`HoverReactionsHost`, a portal of `MessageHoverReactions`): its right edge is the right edge of the bubble, the row growing to the left for an own message on the right. For a bubble on the left, narrower than the row, it holds the left edge instead (`safe-bubble`, the rule of #1197), so that it never sticks out of the message row or the thread window. Still above the bubble, touching it: no overlap (D493) and no gap for the pointer. Album tiles keep D622. Proof: `e2e/tests/hover-reactions-align.e2e.ts` (nightly).

Updated 2026-11-14 on a remark of Clément: the row of the bubble of someone else is offset by 8 px, it starts 8 px to the right of the left edge of the bubble instead of flush with it (the right edge of an own bubble is unchanged).

## D678. Spotchat offers « Join » for a room of another server typed whole (asked by Clément, 2026-11-13; completes D581, keeps D42 and D543)

A colleague had to send himself a matrix.to link to join a room of another server: the search finds none, since the directory is the one of the own server (D42, D543).

- Typing one whole address in Spotchat (`#alias:server`, `!id:server`, or a matrix.to room link) shows a « Join » row first (`parseRoomAddress`), under the title « Room of another server », with no « Create » beside it. A room version 12 id (`!opaque`, no server) is offered only as a matrix.to link with a `?via=` naming at least one other server than ours; bare, or with no such via, it shows nothing. Enter or a click opens `/rooms/<id>?via=<servers>`: the preview of D581 (MSC3266) with its Join button. Never an automatic join.
- Still no search of other servers' directories (D42): one room, named by the person. Nothing changes for others joining us: the `m.room.server_acl` of D543 and the closed directory stay.
- No request from Spotchat; the preview asks the server of the address once the route opens. A room of the own server, a message link, a user link and plain words show no row.
- Known limit: a room of another server already joined still shows « Join … » (it opens correctly; only the label is off).
- Risk: a room of another server may be hostile (spam, phishing); the preview shows its name and members before the click.
- `src/domain/permalink.ts`, `src/ui/QuickSwitcher.tsx`, event `quick_switcher_address_chosen`.

## D679. Old groups of two become direct messages (asked by Clément, 2026-11-13; refines D418)

- Problem: old clients made rooms of two people without marking them direct, or lost `m.direct`. The React client creates real direct messages, so for such a pair the user now has an old group with the history and an empty direct message beside it.
- Decision: migrate by adding the room to the `m.direct` account data of each local member (Matrix client-server spec, "Direct Messaging"). No event of the room is touched. Matrix cannot merge two rooms, so the canonical room of a pair is the one with the most messages (tie: the most recent); the others stay as an archive, out of `m.direct`, never deleted. `--forget-empty` leaves and forgets the truly empty ones only (no event but state). It is needed for the main case: the React client reads a room as direct from its `is_direct` invitation as well as from `m.direct` (`directRooms.ts`, `readDirectFromInvites`) and writes it back to `m.direct` (`#repairDirect`), so the empty direct message it made stays visible beside the old room unless it is left. Where `forgotten_room_retention_period` is set, Synapse purges a room every local member forgot: harmless for a room with no message, but check it first.
- Two classes: A, the invitation carried `is_direct: true` (safe); B, a heuristic (exactly two people, no name, topic, avatar, space link, `app.twake.chat.*` marker, bot or listener, invite-only). `--only-a` keeps class A alone.
- `synapse-module/migrate-direct.mjs`: dry run by default; `--apply` saves every `m.direct` to `--backup-dir` before writing, merges (union) and reads it back; idempotent; a user of another server is reported and left alone.
- Risks: an archived room that has messages stays visible as a group of two. A write on one side can be overwritten by a client holding a stale `m.direct`: run the script again. On a big server it is slow: narrow it with `--users REGEX`.
- Proof: `e2e/scripts/prove-migrate-direct-no-loss.mjs` (no message lost); unit test `synapse-module/migrate-direct.test.mjs`.

## D681. The Chat badge counts the account on screen alone; the avatar shows the others (reported by Bpodvalnyi, 2026-11-13; updates D373, D182)

A user with two accounts open (Settings › Accounts listed both, the other one with « 1 unread message ») switched to the account whose rooms were all read and saw « 2 unread messages I can't read » on the Chat badge of the bottom bar: the badge added the unread of every other account (D373), which nothing on screen showed. Now the badge counts the account on screen only. What waits in the other accounts stays reachable: a dot on the avatar button of the app bar (`ds/AppBar`, `hasUnreadElsewhere`, blue as every unread, D642), whose name says so (`frame.otherAccountsUnread`); the account menu and Settings › Accounts list each account's count as before. The tab title, the favicon and the system notifications still add every account (`NotificationsWatcher`), and so does the bell of Activity for mentions (the same confusion may exist there: left as it was, to decide). Inside the bar of the Twake platform (`TwakeBar`) the dot cannot show: the badge alone then says nothing of the other accounts.

## D683. The notification services of the phone are folded in their own group of the devices (asked by Clément 2026-11-14)

In Settings › Security, « NSE », the session of the iOS Notification Service Extension of the Twake phone app, sat among the devices with a « Verify » button that did nothing: a background process can neither show nor answer a verification. A device is a notification service when its name has the whole word `nse` or reads « Notification Service Extension » (`isNotificationService`, `domain/encryption.ts`; « Defense », « Licensed » are not).

- It leaves the list of the devices for a folded group « Notification services » (`ui/NotificationServices`, closed until asked, with a line saying they cannot be verified). Rename, Block and Sign out stay there; Verify never shows.
- « Sign out all other devices » does not include them: signing one out may cut the notifications of the phone. They stay removable one by one.
- `NewDeviceNotice` still announces a new device named like that: a stolen session can pick any name, so the name never hides a login.
- **Risk**: the name is the device's own word, so a session can call itself « NSE » to avoid « Verify » and the sign-out of all; it stays listed, blockable and removable, and announced when new. `askVerification(null)` (this device asks another one) is unchanged.
- 2026-11-15: the real name is « Twake Chat notifications », D683's rule missed it; the name is chosen by the app, which Clément can rename: a device renamed by hand is no longer recognised.
- `src/ui/DeviceRow.tsx`, `src/ui/NotificationServices.tsx`; specs `encryption.spec.ts`, `SecuritySettings.notificationServices.spec.tsx`, `e2e/tests/nse-device.e2e.ts`.

## D684. The new version dialog comes from twake-libs (asked by Quentin, 2026-11-13; updates D595)

The dialog of D595 moved to `@linagora/twake-react-new-version`, shared with Twake Mail and Twake Space. Detection is the same (`/version.json`, the same moments, a lazy chunk that fails asks at once through `requestVersionCheck`), the window event is now `twake:check-version`. One change: « Later » becomes « Not now », and it declines the build offered for the life of the tab instead of hiding the dialog for 30 min. The dialog comes back only for a build not declined yet. Checks are at most one in flight and one every 30 s (focus, visibility, online), so that a frame which gets the focus at each click of Twake Space does not ask each time.

## D686. Personalization: previews for every choice, and the new choices asked once after an update (asked by Clément, 2026-11-14)

« Read receipts under messages », « Message field » and « Messages » get cards with a preview, as « Layout » and « Room list » have: the real bubble, `ReadTicks`, `SeenBy` and `Composer` of the app on made-up data, inert (`ui/SeenStylePreview`, `ComposerStylePreview`, `BubbleAlignPreview`, `OptionCards`). The Settings and the first-run dialog share the cards (`ui/PreferenceCards`). The dialog is versioned: each step has an id (`density`, `order`, `theme`, `seen-style`, `composer`, `align`), the ids seen are kept in `localStorage['twake-chat.personalized']` (the old `'1'` means the first three, otherwise a JSON list) and in the account data `app.twake.chat.personalized` (`{ seen: string[] }`), and the dialog shows the steps not seen yet, counted from 1, once; closing it, however it is closed, marks the steps shown as seen. It waits for the account data (a failure counts as none), so it never flashes for who has seen everything. Ids it does not know are kept.

- **Reason**: ToM has no write endpoint, so a preference store there is not possible; the Matrix account data, under an `app.twake.*` name (D418), follows the user to a new browser, so the new steps are not asked twice.
- **Risk**: the display preferences themselves (read receipts, alignment, density…) stay local to the browser, not synced: only the answer « seen » travels. Syncing them is a follow-up. The translations of the three new help lines are not reviewed by a native speaker. The e2e of the steps are written, not run (nightly, D616).
- `src/domain/personalizedSteps.ts`, `src/ui/PersonalizeDialog.tsx`, `src/ui/PersonalizeStepBody.tsx`, `src/ui/PreferenceCards.tsx`, `src/adapters/matrix/MatrixAccountPrefs.ts`.

## D687. A file picked and not sent stays with its room when you switch conversation (asked by Clément, 2026-11-15)

The files waiting above the text field are kept per conversation, in the same way as the text draft (`draftKey(roomId, threadId)`, with the account in front): a file picked in a thread window never shows in the room composer, nor the reverse. They are read again when the pane of the room mounts, and are dropped when sent or removed. Their previews are freed on remove and send, not on unmount.

- **Reason**: the pane is keyed by room, so the state of the files was lost on every switch, and a file picked with no text vanished.
- **Risk**: memory only, for the life of the page (a `File` cannot go to the storage of the text drafts): a reload or a new tab drops them, and a file kept in a room never visited again holds its preview until the page closes. The e2e is written, not run (nightly, D616).
- `src/ui/stagedFilesStore.ts`, `src/ui/useStagedFiles.ts`.

## D688. A Broadcast can be made in, and moved to, a Space (asked by Clément, 2026-11-15 and 2026-11-16; reverses « Never in a space » of D90, and « hidden for a Broadcast » of D669)
- **Why**: Clément could not move the Broadcast « Twake Chat - Release notes » into the Space « Twake Chat ». D90 said « Never in a space » with no reason written, when Broadcasts were a rail of their own; they are now listed with the discussions (D109) and belong to a team like any channel.
- **Matrix**: nothing new. The links are the same `m.space.child` / `m.space.parent` as for a channel (D669). Being in a Space gives no right to enter the room: the join rule stays the room's own (an open Broadcast stays `public`; only a rule `restricted` to the old space follows the move, D669). The public page `/b/<slug>` does not depend on the Space.
- **UI**: the row « Move to a Space » of « Edit » shows for a Broadcast the user may edit (`canMoveToSpace`: not a direct chat, a space, a room managed by Twake Space, or without the right to edit).
- **Creation**: the form of a Broadcast offers « In the space » as a channel does; the new room gets `m.space.parent` and the Space gets `m.space.child`. Unlike a channel, the join rule is never made `restricted` for the Space: an open Broadcast stays public, one on invitation stays `invite`, one on approval stays `knock` (`buildCreateRoomOptions`, `parentState`).
- **Risk**: low. A Broadcast shows in the tree of its Space; people of the Space get no extra right to join it.
- **Tests**: `spaceChoices.spec.ts`, `RoomEditPanel.moveToSpace.spec.tsx`, `MatrixRoomManagement.spec.ts`, `pages.spec.ts`, `CreateRoomScreen.broadcastSpace.spec.tsx`.
- `src/domain/spaceChoices.ts`, `src/adapters/matrix/roomCreation.ts`, `src/application/useCases/roomManagement.ts`, `src/ui/CreateRoomScreen.tsx`.

## D689. Composer: the placeholder on the caret line, and the Send arrow drawn by its ink (asked by Clément, 2026-11-16; updates D675 for the Send icon)

- **Placeholder**: « Message » takes the padding of the field (`padding: inherit`), so it sits on the line of the caret in both layouts. In the compact row the field has 10 px above and 6 px below, and the placeholder was centred on the whole box, 2 px too high.
- **Send arrow**: its glyph fills its whole 16 px box while the other icons keep a margin, so at a same nominal size it looked bigger and off. It is now sized by its ink, measured on the pixels: 18 px in the compact row (ink 17.5 px, as the « + » and the smiley at 17 px), 20 px in the classic composer and in the voice bar (ink 19.5 px, as the smiley, the microphone stays 24 px). This is an optical exception to « one 20 px size for every icon of the row » of D675, as the Scribe sparkle (19 px) already is. Its centre is within 0.25 px of the centre of the button: no shift.
- **Risk**: none for the data; a different glyph would need its ink measured again.
- **Tests**: `Composer.layout.spec.tsx`, `Composer.classic.spec.tsx`, `RecordingBar.spec.tsx`, `MarkdownField.placeholder.spec.tsx`.
- `src/ds/Composer/MarkdownField.tsx`, `ComposerTools.tsx`, `RecordingBar.tsx`.

## D690. The « In the space » field of the Create form looks like « Move to a Space » (asked by Clément, 2026-11-16; updates D669, D688)
- **UI**: each space in the field shows its logo, or its initials, as in the move dialog (`ds/SpaceTree/SpaceLabel`, shared by both); the empty choice reads « No space » (`info.noSpace`) with the same 28 px reserve so names stay aligned; the closed field shows the space name or « No space » (`displayEmpty`). The old key `create.noSpace` (« None ») and the generic cube icon are gone. The accessible name of an option stays the space name alone.
- **Matrix / behaviour**: none; the space picked still goes to `saveRoom` as `parentSpaceId`.
- **Risk**: none.
- **Tests**: `CreateRoomScreen.spacePicker.spec.tsx`, `SpaceTree.spec.tsx`.
- `src/ds/SpaceTree/SpaceLabel.tsx`, `src/ds/SpaceTree/SpaceTree.tsx`, `src/ui/CreateRoomScreen.tsx`, `src/locales/*.json`.

## D691. The Create form is split into small pieces, behaviour unchanged (asked by Clément, 2026-11-16; D582)
- **Why**: `CreateRoomView` had a complexity of 63 (CRAP 521 before the pinning specs, 63 after) and its file 599 lines, frozen in `eslint-suppressions.json`.
- **What**: `ui/CreateRoomScreen.tsx` (132 lines) keeps `CreateRoomScreen` and `CreateRoomView`; `ui/create/` holds the pure room form (`roomForm.ts`: `buildNewRoom`, `newRoomKind`, `startsWithPeople`, `createErrorKey`), four hooks (form state, submit, navigation, writable spaces) and the view blocks. Every function is under complexity 10 (CRAP 9 at most), every file under 145 lines; the frozen entries of the file are gone.
- **Proof**: 116 specs written before the split and left untouched (100 % of the lines); `crapper`, `dryer` clean; `mutator` on `roomForm.ts` and `useCreateSubmit.ts`: 2 survivors, both equivalent (`??` on a table of non-empty keys, `?.` on a nullable React ref).
- **Matrix, behaviour, risk**: none.

## D692. A reply in a thread the user takes part in folds its window at the bottom right, on every screen (asked by Clément, 2026-11-16; updates D575, D309, D3; reverses the banner « New replies in a thread » of D575)

- **Why**: the user wrote in a thread of room 1 and is in room 2. A reply arrives and nothing says so, apart from the count of room 1 in the list. The banner of D575 showed only in the room on screen.
- **Behaviour**: for each thread the user takes part in (wrote in, or follows), not muted (D60), in a room that counts unread messages (not « mentions only », not muted: the rule of `computeRoomUnread`), with an unread reply, the window of the thread opens **folded** at the bottom right with the count of its unread replies in its title. A click unfolds it. The count goes when the thread is read (D575: only its window reads it). A window already open is left as it is and only gets its count updated. D309, « opening a thread already open leaves its window as it is », now reads « … except a folded window, which unfolds »: the user opens its thread (`?thread=`, « Open the thread »). At most three windows at once (D309); only an automatic window the user has not touched can go, the oldest first, never one opened by hand or unfolded: with three touched windows a fourth thread is ignored. A thread whose window the user closed comes back only when its unread count grew since the last result (the last count of each thread is kept and starts again from 0 when the thread leaves the list), folded. The folded state lives in the window list of `RoomsScreen` (`OpenThread.isFolded`), so it survives the middle column and back. Inside `/embed/` it is the same.
- **Mechanism**: `app.threads.fetchUnreadThreads` (`application/useCases/fetchUnreadThreads.ts`) reads the local read state of every room, no network. `RoomsScreen` reads it (`unreadThreadsQuery`) above the routes and opens the windows with `ThreadPanel isFolded unreadCount`. The query follows every change but `sync` and `typing` (`refreshChanges`): a message or a receipt in any room reads it again.
- **Removed**: `UnreadThreadBanner` and its texts (`chat.unreadThread`, `chat.unreadThreadOpen`).
- **Choices made without Clément**: (1) `/embed/` behaves as the rest of the app; (2) a muted room or one on « mentions only » opens no window; (3) the ceiling of three windows (D309) is kept; (4) a window opened by hand or unfolded is never evicted; (5) a closed thread returns only when its count grows. To confirm with him.
- **Risk**: the room list (`fetchRoomList` use case, `readRoomUnread`) already reads the state and the flags of each room at every change. `fetchRoomReadStates` makes the same read in one RPC round trip (the loop runs in the worker, D19) instead of two calls per room. List entries do not carry the state of the threads, so nothing can be derived from them. The port cannot filter before reading. Not measured in real time on a large account.
- **Not signalled any more** (the banner of D575 is gone): a fourth unread thread beyond the ceiling of three; a thread whose window the user closed and that is still unread (it says nothing until a new reply); a thread of a muted or « mentions only » room; a thread the user does not take part in, shown only by the count of its room.
- `src/application/useCases/fetchUnreadThreads.ts`, `src/ui/RoomsScreen.tsx`, `src/ui/ThreadPanel.tsx`, `src/ui/queries.ts`; e2e `e2e/tests/thread-unread-window.e2e.ts`, `e2e/tests/read-on-screen.e2e.ts`.

## D693. The highlight of a message a link led to fades after 2 s (reported by the product owner in issue #1203, taken up by Clément, 2026-11-16; updates the highlight « until the next press »)
- **Why**: a message jumped to (a link, a pin, a search result) stayed highlighted until the next press in the conversation, however long.
- **Behaviour**: the highlight goes by itself 2 s after the message is on screen, or at the next press, whichever comes first. A message far back that arrives late (the view around it takes time) starts its 2 s when it shows, not when the link is followed. A new link restarts the 2 s. The link leaving the address does not stop the delay. Exception: while the room search bar is open, the match it points at stays highlighted (no fade, a press does not clear it) until the next match or the close of the bar.
- **Mechanism**: `useLinkedHighlight` (`src/ui/useLinkedHighlight.ts`) takes the shown messages of `ChatPane` and, once the linked id is among them and no search is open, starts a timer that notes it as pressed, as a press does; the effect cleanup clears it on a new link, a search and unmount. Thread windows show no such highlight.
- `src/ui/useLinkedHighlight.ts`, `src/ui/ChatPane.spec.tsx`.

## D694. An expand button gives the message field about 60% of the window (asked by Clément, 2026-11-16; #1155; updates the 8-row cap of the composer)

- **Why**: the field stops growing at 8 rows; writing a long message means scrolling in a small box.
- **Behaviour**: a button beside the field (`ds/IconAction`, `data-testid="composer-expand"`, `aria-pressed`, named « Expand the message field », `chat.expandComposer`) lifts the cap from 8 rows to 60% of the window height (`60dvh`); a second click, or Send, puts the 8 rows back. Always visible, in both composer styles, in the room and in the thread. The state is local to the composer: not kept across rooms.
- **Mechanism**: `Composer` props `expandLabel` and `onExpandChange`; `MarkdownField` `isExpanded`. Event `composer_expanded` (`roomId`, `expanded`, `input`; `input` is always `pointer`, the ds callback gives no event).
- **Choices made without Clément**: the button is shown even when the text is short; not remembered per room; the code card keeps its own cap. To confirm with him.
- `src/ds/Composer/Composer.tsx`, `src/ds/Composer/MarkdownField.tsx`, `src/ui/ConversationComposer.tsx`; specs `src/ds/Composer/Composer.expand.spec.tsx`, `e2e/tests/composer-expand.e2e.ts`.

## D696. A refused invitation says why, in a toast (QA, 2026-11-13; issue #1204)

- Adding someone whom the server refuses used to show nothing useful (a bare « forbidden », in an alert inside the dialog). `toError` (`roomManagementSupport.ts`) now reads the errcode and the message of the `MatrixError`: 403 `M_FORBIDDEN` whose message starts with `Federation denied` (Synapse `FederationDeniedError`, `synapse/api/errors.py`) is `federation_restricted`; 403 `M_INVITE_BLOCKED` is `invite_rejected`; any other 403 stays `forbidden`.
- Sentences (all seven languages): « Unable to invite this user. Communication between your servers is restricted. » and « Unable to add this user. The server rejected the invitation ».
- `AddMembersDialog` tells it in an error toast (`showActionFailed`), never in an alert in the dialog; the dialog stays open, the person still checked, to try again.
- `src/adapters/matrix/roomManagementSupport.ts`, `src/application/ports/RoomManagement.ts`, `src/ui/AddMembersDialog.tsx`, `src/locales/*.json`.

## D697. A refused upload names the limit of the server (reported 2026-11-16, #1252; updates the « too large » toast)

- **Why**: on lng a file under the limit shown in the media config failed with « Failed to send » (a 413 from the proxy or from Synapse, no `errcode`). The app only knew `M_TOO_LARGE` in the messages and turned every upload error into `request_failed`.
- **Behaviour**: `MatrixMessageSender.saveAttachment` maps `M_TOO_LARGE` and a bare HTTP 413 to `too_large` (a 502 stays `request_failed`, which may work again). The `too_large` result of `sendAttachment` carries `maxSize` (limit of the media config, null when unknown), also when the server itself refused. The toast says « … (2 MB) » (`chat.tooLarge`, `%{limit}`) or, with no limit known, `chat.tooLargeNoLimit`. The voice message uses the same words.
- **Risk**: the real cause on lng (a limit lower than the one advertised, in the proxy or Synapse) is infra-side and unconfirmed; this only makes the failure readable.
- `src/adapters/matrix/MatrixMessageSender.ts`, `src/application/useCases/attachments.ts`, `src/ui/outgoingFiles.ts`.

## D698. The new version dialog is redesigned in twake-libs and Chat gives it the panda (asked by Clément, 2026-11-16; updates D684)

`@linagora/twake-react-new-version` 1.1.1 (twake-libs #65, #66) centres the title and the text and accepts two optional props, `image` and `imageBackground`, which draw a banner on top of the dialog. Chat passes `/images/mascot-new-version.png` (the pink panda, 480 px, in `public/images/`, served by Chat like `empty-chat.svg`) and `color-mix(in srgb, #ff6ec7 18%, transparent)`: a translucent pink, so the band stays light on the light theme and dark on the dark one (`NEW_VERSION_IMAGE` in `src/ui/RoomsScreen.tsx`). The `img-src 'self'` of the CSP covers the file. Twake Mail and Twake Space get the new copy at their next bump of the package; they pass no image unless they choose one.

## D699. The bubble of an album shows the hover actions of a message (reported 2026-11-16, #1246; updates D89, D414, D489, D622)

Hovering an album (D89) showed nothing unless the pointer sat on an image: D414
left the bubble without a toolbar. The bubble now has the toolbar of any
message: the quick reactions at its top right, Reply and « … », acting on the
last image, which carries the caption (D89).

- The tiles keep their own menu (D622). The pointer on an image shows that
  tile's menu alone and the bubble's rows wait (`MessageBubble`, never two
  toolbars at once); the pointer elsewhere on the bubble shows the bubble's.
- A right click on the bubble (off an image) opens the « … » of the bubble
  (`findMore`); on an image, that of the image (D414).
- Tab reaches the tile menus first, in the album, then the bubble's « … ».
- `src/ui/ImageAlbum.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`; spec
  `src/ui/ImageAlbum.hoverActions.spec.tsx`, e2e `e2e/tests/album-bubble-hover.e2e.ts`.

## D700. A status change closes the dialog at once; a rate-limited one is sent in the background (issue #1255, 2026-11-16; updates D54, D439)

- The second status change in a row hung for several seconds: Synapse rate-limits `PUT /presence` (`rc_presence`, 429 with `retry_after_ms`), `MatrixPresence` waited it (up to 10 s) and the dialog waited the answer and the re-read of the status.
- `StatusDialog` shows the new status at once (`setQueryData` on the status query), keeps the preset and closes; the save goes on without it. A refusal shows an error toast and the previous status comes back (a toast, never an alert in a dialog that is gone).
- `MatrixPresence` takes a 429 as saved and sends again in the background, up to 3 times, after the `retry_after` of the server (10 s at most). Only the last status is sent: a newer one replaces the one waiting, and the keep-online `PUT` sends the waiting status, never the old one read from the server. The `status_msg` goes with every `PUT` (a `PUT` without it clears it). When the retries fail, the listeners are told the status the server holds, which rolls the screen back (no toast from the adapter).
- `src/adapters/matrix/MatrixPresence.ts`, `src/ui/StatusDialog.tsx`; no e2e: the only verification e2e (`bob-verifies.mjs`) is a Rust client that picks the emojis, and forcing the decimal needs another client (unit specs cover it).

## D701. The contacts-visibility choices stay in place while one is saved (issue #1256, 2026-11-16; updates D78)

- The list jumped when a choice was saved: the radio was checked only once ToM had answered, and the re-read after the save could answer nothing, which hid the whole section for a moment.
- `ContactsVisibilitySetting` checks the picked choice at once and keeps the last known value when a re-read answers nothing. A refusal or an error shows an error toast (not an alert in the section) and the previous choice is shown again.
- Not verified visually: whether the checked and the empty radio icon differ in size and change the height of a row.
- `src/ui/ContactsVisibilitySetting.tsx`; no e2e: the only verification e2e (`bob-verifies.mjs`) is a Rust client that picks the emojis, and forcing the decimal needs another client (unit specs cover it).

## D702. A caption keeps its formatting when sent or edited (issue #1160, 2026-11-16)

- Formatting added while editing a caption showed raw markup (`**text**`): `buildCaptionEdit` kept `format` and `formatted_body` out of the edit and rebuilt them only when the caption mentioned someone.
- `buildCaptionEdit` and the first caption of `buildContent` (`matrixAttachments.ts`) now build the caption as a text message does (`buildTextContent`, `markdownToHtml`), with or without mentions. The initial caption has no spec of its own.
- A message without attachment is not shown wrong by the specs (`editFormat.spec.ts`): unproven. « blur » of the issue is read as bold.
- `src/adapters/matrix/matrixAttachments.ts`; No-e2e: adapter content only, no screen change.

## D703. A call that cannot start says which cause it is (issue #1245, 2026-11-16; updates D30)

- `token_failed` hid three different failures of `POST {focus}/sfu/get`. The toast now says which: `token_refused` (the call server answered with an HTTP error, the status kept in `CallServerResult.status`), `token_bad_response` (it answered 200 with something that is no call server) and `connection_failed` (network, CORS or timeout: the server could not be reached).
- Each failure is reported once to the diagnostics (`area: calls`), with the HTTP status or the name of the error only: never the token, a Matrix id, the room, the device or the address of the server. `MatrixCalls` takes the diagnostics as an optional third parameter, which the shared worker passes.
- Seven locales, `call.error.token_refused` and `call.error.token_bad_response`. `src/adapters/matrix/MatrixCalls.ts`; no e2e: the only verification e2e (`bob-verifies.mjs`) is a Rust client that picks the emojis, and forcing the decimal needs another client (unit specs cover it).

## D704. The pen of the edit panel stays under the sticky header; « Assign roles » has even margins (feedback 2026-11-16)

- The pen of the room edit panel (`CornerBadge`, a Fab at z-index 1050) crossed the sticky header (z-index 2) when the panel scrolled. `CornerBadge` now makes its own stacking context (`isolation: 'isolate'`): a badge over a picture never rises above what is outside it.
- `AssignRolesDialog`: content margin of 32 px on four sides (a `Stack` inside the dialog, twake-mui untouched), a line between the roles only (none after the last, which doubled the bottom line of the content), role rows indented 16 px as the « Choose a role » label.
- Open: the right-hand members list showed an icon over the header too (capture too small); not found in the code, not changed.
- `src/ds/CornerBadge/CornerBadge.tsx`, `src/ui/RoomPermissions.tsx`; e2e in `room-edit.e2e.ts` and `room-moderation.e2e.ts` (written, nightly).

## D705. Verification compares the decimal SAS when the other device negotiates only it (reported 2026-11-16; Matrix spec `m.sas.v1`, D418)

- The Flutter client offers the numbers on every platform and the emojis only on web, mobile and Linux (`lib/utils/client_manager.dart` of twake-on-matrix), so a macOS or Windows device negotiates the decimal SAS only; Chat read the emojis alone and stayed on « Waiting for the other device ». `MatrixVerification` now takes the three numbers of `sas.decimal` as the thing to compare when there are no emojis (`DeviceVerification.decimals`); the emojis win when both exist.
- The numbers are shown as `XXXX-XXXX-XXXX` (`ds/DecimalComparison`), with « They match » / « They differ » and their own texts (`verification.*.comparing_digits`, seven locales). The SDK gives them as the spec has them, 1000 to 9191 (vodozemac `bytes_to_decimal`): no offset added.
- `src/adapters/matrix/MatrixVerification.ts`, `src/ui/DeviceVerificationDialog.tsx`; no e2e: the only verification e2e (`bob-verifies.mjs`) is a Rust client that picks the emojis, and forcing the decimal needs another client (unit specs cover it).

## D707. On a phone, the title, search and filters of the room list slide away when the list scrolls down and return when it scrolls up (asked by Clément, 2026-11-16)
- **UI**: below 769 px, the block of `SidebarHeader` and `FilterChips` (`ds/CollapsingHeader`) is the first child of the scrolling `room-list`, `position: sticky; top: 0`, opaque (`background.paper`, the token of the list pane in `ChatShell`), and slides away by `transform: translateY(-100%)` (200 ms, none under reduced motion); slid away, it is `inert` and `aria-hidden`. It slides away when the list scrolls down by 5 px or more **and** `scrollTop` has reached the height of the block (before that its own slot is still on screen and hiding it would leave an empty band); it returns on a scroll up of 5 px or more, or at the top (`scrollTop` of 5 or less). A move under 5 px changes nothing. The selection bar, the error alerts and the « asked » notice of the list sit under the chips, in the same block. It never slides away while a search is typed, a selection or one of those alerts is shown, or the search field has the focus (phone keyboard open); a chip or the bell that keeps the focus after a touch does not hold it. From 769 px up the block stays where it was, before the list and outside its scroll box, and never slides away. Its `z-index` is `theme.zIndex.mobileStepper` (1000): MUI `Badge` (unread, presence) and a sticky `ListSubheader` use 1, `AlbumGrid` 2; it stays under the app bar, drawers, dialogs, snackbars and tooltips.
- **Matrix / behaviour**: none; `Stack` gains `onScroll(scrollTop)`, `onNearEnd` is unchanged. The phone test reads the screen at the first render (`noSsr`), so the block is never mounted outside the list and moved after, which would remount the search field.
- **Why not a layout fold**: a first version folded the block outside the scroller with `grid-template-rows`; folding made the scroller taller, the browser lowered `scrollTop`, and the hook read it as a move up and unfolded: 23 flips in 600 ms on a list of 12 or 13 rooms (Chromium headless, 390 x 844, real wheel events). The sticky block with a transform leaves the height of the scroller alone: 0 flips on a long list, a short list and the last 150 px. The first sticky version still left a blank band of `150 − scrollTop` px (110 px at `scrollTop` 40; 116 px for good on a list of 13 rooms): fixed by the height rule above (0 band, one flip at the threshold, none on a short list).
- **Choices made without Clément**: (1) phone only, because his capture is a phone; (2) 5 px of jitter; (3) a chip or the bell does not hold the block, only the search field does; (4) the block does not slide away on a list too short to scroll past its height; (5) an error alert holds the block, so that a `role="alert"` is never added inside a block that is `inert` and `aria-hidden`; the cost: an alert stays until its action is tried again (`joinPublic`, `joinSubspace`, `openContact`, the voice toggle), and until then the block does not slide away.
- **Risk**: measured on a page that copies the structure and the hook, not on the app with a Matrix session; the nightly e2e is the check on the app. Not seen in a real browser: the `z-index` over the unread badges, the desktop layout, the bottom bounce of iOS (where `scrollTop` can go back by itself and show the block). One fold or unfold re-renders no room row (counted on 20 rows with the mocked `RoomRow`).
- **Tests**: `RoomList.collapsingHeader.spec.tsx`, `Stack.scroll.spec.tsx`, `e2e/tests/room-list-collapsing-header.e2e.ts` (written, loaded with `e2e list`, run by the nightly).
- `src/ds/CollapsingHeader/CollapsingHeader.tsx`, `src/ui/useCollapsingHeader.ts`, `src/ui/RoomList.tsx`, `src/ds/Stack/Stack.tsx`, `src/ds/figma-map.json`.

## D708. The bridge of Twake Space is hidden in the channels of its spaces too (asked by Clément, 2026-11-16; extends D569; #1105)

- A channel of a space the bridge holds has no `#twake-space-*` alias, yet the bridge created it and invites people in it: its lines showed in the history.
- `spaceBridgeOf` now also answers in a channel with no such alias: it looks for the space linked to it (`m.space.parent` of the channel, or `m.space.child` of a joined space, `spaceLinksOf`) whose alias is `#twake-space-*`, and returns the creator of that space. The creator of the channel is not read: a channel a person created hides the bridge's invitations all the same.
- Same effect as D569 wherever `spaceBridgeOf` is read: lines of the history (`readRoomEvents`), list of members (`roomMembers`), count of the info (`readMessages`, one off). `isSpaceManaged`, the share alias and the permissions are unchanged: they still read the alias of the room alone.
- **Matrix, behaviour**: none beyond hiding lines; other clients still show them.
- **Risk**: as D569 (count minus one without reading the membership of the bridge); a space not known to the client, or not joined, leaves the channel as before.
- `src/adapters/matrix/roomPermissions.ts`, `src/adapters/matrix/spaceLinks.ts`.

## D709. Every browser key comes from the registry `STORAGE_KEYS` (issue #743, 2026-11-16; updates D447)

- Most of #743 was already on `main`: `src/domain/extensions.ts` declares the Matrix types and `STORAGE_KEYS`, `sdkTypes.d.ts` augments the SDK maps. What remained was 30 `twake-chat.*` literals kept as local constants beside the registry. They now read `STORAGE_KEYS.<name>`; no string value changes (the strings are on disk), `extensions.spec.ts` already fails on an undeclared key.
- Left on purpose: the literal `twake-chat.dev.meetIntent` in `wireChatApp.ts`, which `pickCallFrame.spec.ts` reads as source text; the 10 `as never` of `src/adapters/matrix` (SDK message content unions and a null pusher kind the SDK does not type, so no cast-free form exists without a wider typing of the SDK); a `version` on `folders`, `deleted_chats`, `thread_prefs` (changes what is written: expand the readers first); the `storage.ts` module with an envelope and the ESLint rule on `localStorage`; the generated `docs/extensions.md`.
- 17 files; No-e2e: no visible change, constants only.

## D710. On a phone the side panel covers the whole viewport (issue #1033, 2026-11-16; updates D192, D220)

- Below 769 px the side pane (room info, its media tabs, the profile of `?user=`) sat in the frame under the app bar. It is now a modal dialog over everything: `role="dialog"` with `aria-modal` (not `role="main"`), `position: fixed` out to the four edges, over the app bar, its content kept clear of the notch and the home bar with `env(safe-area-inset-*)`, scrolling alone (`overscroll-behavior: contain`). Its header stays at the top while it scrolls (`DetailPage`, `isInScroller`).
- The app bar, the list and the conversation are `inert` behind it, and Escape closes it. From 769 px nothing changes: a column beside the conversation, floating below that (D220).
- Standalone first. Inside Twake Space the overlay page is a second step: the frame is not the viewport, the case remains open (`Refs #1033`).
- `src/ds/ChatShell/ChatShell.tsx`.

## D711. The move to a new device and the key backup report their failures (issue #738, slice A1, 2026-11-16; updates D445)

- `rekeyDevice` (crypto start, backup, logout), the `/keys/query` of `hasDivergedKeys` and the two key-backup calls of `startMatrixChat` (`checkKeyBackupAndEnable`, `restoreKeyBackup`) now send their error to the diagnostics (`area: sdk`, an `operation` name, no id, token or key); what the callers get does not change.
- Two catches stay silent and say why: `clearStores` after the sign-out of `rekeyDevice` (the device is gone, the caller sweeps what stays) and the `logout` of `abandonDevice` (the token may be dead already).
- `rekeyDevice(credentials, waitMs?, diagnostics?)` and `startMatrixChat(…, { diagnostics? })` take the port; `startMatrixServices` passes the one of the worker. Six sites left the suppressions of `eslint-suppressions.json`.

## D712. A change reads only the queries it can move (issue #739, slice C, 2026-11-16; updates D443)

- A typing in a room reads the typing of that room alone (the list follows a second later), not the typing of the others.
- A change of the state of a room reads that room and the list, no longer the settings of the account (archive, folders, notifications, profile): they come from the account data, whose own change (`account`) still reads them.
- A change of the account data of no room reads no room query.
- Risk: leaving or being removed from a room is a `state` change. The archive reads the account data, which the sync reports as `account`; if a case shows it stale after leaving, the adapter must emit `account` with it, not widen `state` again.
- `src/ui/queries.ts` (`isAffectedBy`), specs in `src/ui/LiveUpdates.spec.tsx`. No visible change: no e2e.

## D713. Three findings of the UI bench: label of « In the space », one row per person, one-line panel tiles (Clément, 2026-11-16; reports from the bench; updates the hyphens of the audit of 2026-11-09)

- **« In the space »** (`ParentSelect`): the label is always shrunk onto the border of the field, so « No space » (the empty value, shown by `displayEmpty`) never sits under it. `info.noSpace` keeps the capital of the product in French, Spanish and Italian (« Aucun Space », « Sin Space », « Nessuno Space », as `info.moveToSpace`); English stays « No space ».
- **One row per person** (`ContactSections`, D376): while « People you talk to » is shown (no search), its people leave the A to Z, so a contact who is also the person of a direct room shows once. With a search, the section is hidden and the A to Z lists everyone. Used by Create, « Add people » and « Add members ».
- **Panel tiles** (`PanelTile`): a label is one line, never hyphenated nor broken inside a word (the one-line rule of button labels wins over the `hyphens: auto` of the audit of 2026-11-09). The tiles take less side padding and gap so « Rechercher » fits at 360 px; a label that still cannot fit gets a shorter locale, not a cut.
- Specs: `ContactSections.once.spec.tsx`, `ParentSelect.label.spec.tsx`, `PanelTile.spec.tsx`, `noSpaceWord.spec.ts`; e2e `ui-bench-findings.e2e.ts` (nightly).

## D715. The camera of a call can blur its background, as Meet does (issue #1115, 2026-11-16; updates D30, D570, D573; updated by D778, 2026-11-21)

- The arrow of the camera and the screen before the call offer « No background effect », « Light blur » and « Strong blur » (radios on the screen, `menuitemradio` in the menu), only where the browser can process the camera. No camera preview and no virtual background in this first version (picture backgrounds and a preview come later).
- **Reuse of Meet** (clone `meet/src/frontend/src/features/rooms/livekit/`, MIT, Copyright (c) 2024-2025 DINUM/Etalab): `blur/index.ts`, `UnifiedBackgroundTrackProcessor.ts`, `BackgroundCustomProcessor.ts`, `TimerWorker.ts` (from Jitsi) and the `toggleEffect` of `EffectsConfiguration.tsx` are ported into `src/adapters/livekit/background/` and `LiveKitCallMedia`, each file with an attribution header. Same library (`@livekit/track-processors` 0.7.2, `@mediapipe/tasks-vision` 0.10.14, both pinned, no npm override), same strengths (light 10, strong 20), same stored shape (`{"type":"blur","blurRadius":10|20}` under `twake-chat.call-background`, in the browser only, like the devices of D573). Dropped: virtual backgrounds, face landmarks, Meet's analytics event.
- **Firefox** has no `MediaStreamTrackProcessor`: as in Meet, `BackgroundCustomProcessor` blurs there on the CPU (MediaPipe on a 256x144 copy, a canvas, a timer worker). It loads on Firefox only.
- **Lazy**: the library, MediaPipe and the processors are chunks loaded by the first blur (or by the opening of the screen before a call, which asks if the browser can); a call without blur never loads them and the initial JavaScript does not move (582 kB gzip, budget 650).
- **Self-hosted**: the wasm of MediaPipe is copied by the build (`output.copy` of `rsbuild.config.ts`) under `/assets/mediapipe/wasm/<version>/`, the model `selfie_segmenter_landscape.tflite` (244 KB, taken from Meet) is in `public/assets/mediapipe/models/`: nothing loads from another origin. The CSP already has `'wasm-unsafe-eval'` and `worker-src blob:`; nginx caches `/assets/mediapipe/` for 30 days. Licence: the model is a Google MediaPipe file (its model card names Apache 2.0, not re-checked here), the same file Meet ships; the `@mediapipe/tasks-vision` and `@livekit/track-processors` packages are Apache 2.0.
- A blur that cannot start leaves the camera clear and the call goes on; the choice is not kept if the browser refuses it. Analytics: `call_background_changed` (`effect`, `input`).
- `src/adapters/livekit/`, `src/application/useCases/calls.ts`, `src/ui/calls/CallDeviceMenu.tsx`, `src/ui/calls/PreCallBackground.tsx`; e2e `call-background` written, not run (D616).

## D717. The message field grows with the message up to 60% of the window, no expand button (asked by Clément, 2026-11-16; reverses D694)

- **Why**: an expand button to lift the cap is one more control; the field should simply grow with what is written.
- **Behaviour**: the field grows with the message up to 60% of the window height (`60dvh`), then scrolls inside. Same cap in both composer styles, in the room and in the thread. The expand button, its state and its reset on Send are gone. The code card keeps its own cap (12 rows).
- **Mechanism**: `Composer` loses `expandLabel` and `onExpandChange`; `MarkdownField` has a fixed `60dvh` cap. Event `composer_expanded` and key `chat.expandComposer` removed.
- **Cap bounded by its container**: 60% was chosen without Clément; the cap is bounded by the container. The thread window is lower than the window (`min(640px, 100dvh - 180px - clearance)`), so it sets `--composer-field-max` to `min(60dvh, its height - 280px)` and the timeline keeps about 160 px; full screen on a phone and the room keep 60dvh. The column beside a call is the full-height pane of the room (band above), so it keeps 60dvh too.
- `src/ds/Composer/Composer.tsx`, `src/ds/Composer/MarkdownField.tsx`, `src/ds/Composer/fieldMax.ts`, `src/ds/FloatingWindow/FloatingWindow.tsx`, `src/ui/ConversationComposer.tsx`, `src/ui/ComposerStylePreview.tsx`.

## D718. The Scribe translates into German, Spanish, Italian and Mongolian too (asked by Théo, 2026-11-16; updates D53, D617)

The catalogue of linagora/ai-prompts (https://files.twake.app/prompts/scribe/latest.json, generated 2026-11-12) adds `translate-german`, `translate-spanish`, `translate-italian` and `translate-mongolian`, with the same system message and the same instruction as the four languages before (« Translate the text to German. »). Twake Mail offers them already.

- **Where**: the four follow the four languages of before in `TRANSLATE_PROMPTS`, so in the composer, in « Translate » of a message (D588) and in the language of the automatic translation (D617). The prompts stay copied in `src/adapters/assistant/scribePrompts.ts`, as before: the rest of the catalogue is unchanged.
- **Automatic translation**: turning it on picks German, Spanish or Italian on a screen in that language. Mongolian is never picked by itself: the app has no Mongolian screen.
- **Telling the language** (`isLikelyIn`): German, Spanish and Italian by their common words, as French and English; the language with the most of them wins, a tie or fewer than two tells nothing. Mongolian is Cyrillic: a text with ө or ү, the two letters Russian does not write, is Mongolian; without them it reads as Russian.
- **Risk**: a Mongolian text without ө nor ү (« Сайн байна уу ») reads as Russian: with Mongolian chosen, it is translated into Mongolian for nothing, one request; with Russian chosen, it is left alone. Kazakh or Kyrgyz, which write ө and ү too, read as Mongolian. A language outside the eight, Portuguese say, may win on the common words it shares with Spanish or Italian. The translations of the four labels are not reviewed by native speakers. The e2e is written, not run (nightly, D616).
- `src/domain/scribe.ts`, `src/domain/languageGuess.ts`, `src/adapters/assistant/scribePrompts.ts`, `src/ui/AutoTranslateSetting.tsx`, `src/ui/useScribe.tsx`.

## D719. A read-only member is not offered « Add members » (reported 2026-11-17; updates D82)

A tester reported that a member with view permissions only still saw « Add members » in the right panel. In Matrix the `invite` level is 0 by default, so `room.canInvite` is true for a follower of a broadcast channel (`events_default` 50, the follower at 0): the spec lets them invite, the product does not. The report did not name the room: this is the case the code explains, not one reproduced.

`readPermissions` sets `canInvite` to false for a member at or below `readOnlyLevel` (`events_default` - 1): « Add members » (`RoomMembers`), the empty-channel « Invite followers » of D82 (`BroadcastActions`, which then shows nothing without a public link) and the other invitation entries are hidden. A member who can post keeps `room.canInvite`; a room with no posting limit has `readOnlyLevel` -1, so nothing changes there. A Space is exempt (`mayOfferInvite`): nobody posts in it (`events_default` 100), its members are not read-only and keep the card of D170.

- **Reason**: the right panel must offer only what the role does.
- **Risk**: hiding only. The server still lets that member invite through another client, as the levels of the room say; raising the `invite` level of the room would close it, and no decision asks for that yet.
- `src/adapters/matrix/roomPermissions.ts`, `e2e/tests/broadcasts.e2e.ts`.

## D720. Every member sees who may join the room, under the member count (asked by Clément, 2026-11-17; updates D516)

A moderator or a read-only member could not tell whether a room was private: « Who can join » (D516) is offered to who may change it only. The header of the info of a room (`InfoPanel`, both heroes) now shows one line under « N members », read by every member (`AccessLine`, over `roomAccessQuery`): invitation only → « Private · Invite only », on request → « Private · On request », anyone → « Public », a rule of a Space (`restricted`, `knock_restricted`) → « Space members ». The labels are provisional (Clément has not confirmed them). Nothing is drawn in a direct message, in a Space (its card says « Public space » / « Private space », D170: one wording per fact), while the read is pending, or when it fails. A public room that is not listed reads « Public ». Changing the rule stays with who may (D516).

- `readRoomAccess` reads the join rule from the state of the room and also asks the directory for `isListed`: one request each time the info opens, which the member did not pay before. The value is read again at each opening, not live while the info stays open.
- `private` (« reserved ») and a known room with no rule read as invitation only, as the Matrix spec has it; a room the client does not know reads `other`, nothing is claimed.
- **Reason**: a member should know what the room is without being able to edit it.
- **Risk**: the join rule is a state event every member can read, so nothing new is exposed; the texts of ru, vi and de are to be read by a native speaker; a rule changed while the info is open shows at the next opening.
- `src/ui/AccessLine.tsx`, `src/ui/InfoPanel.tsx`, `src/adapters/matrix/roomAccess.ts`, `info.accessLine.*` of the locales.

## D721. The list of « Move to a Space » scrolls inside its dialog and shows the picture of each Space (reported by Clément, 2026-11-17; updates D170)

The dialog scrolled as a whole (the paper and the content were two scroll zones, the list had no height cap), the rows showed initials where a Space has a picture (the `mxc://` URL went to the avatar unresolved), and the last row touched the bottom edge.

`ds/ListDialog` is a dialog whose paper does not scroll: its content is capped at `min(60vh, 480px)` and is the only scroll zone, so the title and the cross stay in place. `SpaceTree` takes an optional `avatar` node per row, which `MoveToSpaceDialog` fills with `PersonAvatar` (`mxcUrl`, resolved like everywhere else); a Space with no picture keeps its initials, « No space » no avatar. The tree has 24 px under it, as the content has above.

- **Not done**: the « In the space » picker of the creation screen (`ParentSelect`) passes the raw `mxc://` the same way; its spec uses an `https://` URL and needs a decision before it changes.
- **Not checked** in a browser: the cap on a small screen or a phone, and a horizontal overflow of the paper (`overflow-y: hidden` computes `overflow-x` to `auto`).
- **Deviation from the rule of twake-mui** (no restyle of a twake-mui component in `ds/`): `ListDialog` sets `overflow-y: hidden` on the paper and a `max-height` on the content of the twake-mui `Dialog`. No prop of that `Dialog` (`scroll="paper"`, `scroll="body"`) gives a content that alone scrolls under a fixed title with a height cap: both were tried and the layout spec still finds two scroll zones (paper and content). Needed upstream in twake-ui: a list dialog with a capped content (a `maxContentHeight`); then `ListDialog` goes. The jsdom spec reads computed styles: in a real browser the flex layout may already scroll the content alone, which no one has seen yet.
- `src/ds/ListDialog/ListDialog.tsx`, `src/ds/SpaceTree/SpaceLabel.tsx`, `src/ds/SpaceTree/SpaceTree.tsx`, `src/ui/MoveToSpaceDialog.tsx`.

## D723. An error of the SDK reaches Sentry with its code, its status and its class (reported through Sentry, 2026-11-17; updates D40, D610)

« Error sending event » was reported 150 times (the count is Clément's, not checked in Sentry) with nothing to tell the causes apart: the shared worker passed only the first text of a log of the SDK, and every SDK error shared one fingerprint (`sdk`, `error`, `Error`).

- `quietLogger` also reads, among the other arguments, a `MatrixError` or `HTTPError` (by `instanceof`, never by name: the build minifies) and passes its Matrix `errcode` (only when it has the shape `M_…` and at most 64 characters, since the server writes it), its HTTP status and its class to the diagnostics (`DiagnosticCause`). `SentryReporting.report` adds them as tags (`errcode`, `http_status`, `error_class`) and to the fingerprint, so two causes are two issues. The message is not in the fingerprint: two different SDK messages with the same cause still share an issue, and an error with no cause stays in the former lump (`sdk`, `error`, `Error`).
- **Not sent**: the message of that error, its URL, ids and data: the rest of the arguments still carries them (D40: no user is set).
- **Reason**: a failed send, a rate limit or a permission error must be told apart to be fixed.
- **Risk**: a `ConnectionError` (network, CORS, timeout) has its class alone as its cause; any other error (a `TypeError`...) still has none; the errcode of a server shows on Sentry once its shape is valid. The Matrix spec lists the `M_*` codes; nothing is added to it.
- `src/adapters/matrix/quietLogger.ts`, `src/adapters/sentry/SentryReporting.ts`, `src/app/errorReporting.ts`, `src/app/matrixWorker.ts`, `src/application/ports/Diagnostics.ts`.

## D724. The dialog of a service gives its box to its owner once, not at every render (reported through Sentry, 2026-11-17; updates D158)

Sentry showed « Maximum update depth exceeded » thrown from a `ref` right under `IntentDialog`. It could not be reproduced; what is proven is that its `ref` was an inline arrow, which React detaches and attaches again at every render, so `onContainer` (a state setter in `useDrivePicker`, `MailCompose` and `MeetingDialog`) got `null` and then the box each time.

- The `ref` is stable (`useCallback`) and calls the latest `onContainer`, kept in a ref refreshed by a layout effect: a new prop never moves the box.
- **Not proven**: that this was the loop of Sentry, only that the useless detach is gone. If the error comes back, the component stack of the event or the bundle of its release is what is missing.
- **Reason**: a ref that calls a setter must not change identity.
- **Risk**: a dialog that opens in the same commit as a new `onContainer` calls the previous one (the ref reads the `onContainer` of the last committed render); harmless for the state setters the three callers hand over, which never change.
- `src/ds/IntentDialog/IntentDialog.tsx`.

## D725. The app and matrix-js-sdk share one copy of matrix-sdk-crypto-wasm, so an attachment of an encrypted room goes (reported by Clément, 2026-11-17; updates D19, D218)

In an encrypted room no file could be sent, and a received one could be neither read nor downloaded. The cause is read in the error the bare `catch` of `saveAttachment` hid: « @matrix-org/matrix-sdk-crypto-wasm was used before it was initialized. Call `initAsync` first. » (`Attachment.encrypt`). Dependabot #1184 (`ab72e580`, 2026-11-13, in v0.13.1) put the direct dependency at 19.0.1; `matrix-js-sdk` 43.0.0 (range `^18.7.0`) kept its own nested 18.9.0 and initialises that one only. `matrixAttachments.ts` imports `Attachment` and `EncryptedAttachment` from the direct one, which nobody initialises. The build of ng (`f461a265`, 2026-11-16) has the commit.

- The direct dependency is pinned to 18.9.0, exact, so `npm ls` shows one copy, deduped; Dependabot ignores the package: it follows the version `matrix-js-sdk` uses and is bumped by hand with it. No npm `overrides`.
- **Proof**: `cryptoWasmSingleCopy.spec.ts` (red with two copies, green with one); `e2e/tests/encrypted-attachments.e2e.ts` is red 4 of 5 with two copies and green 5 of 5 (twice) with one: Alice sends a photo, a file and a PDF in an encrypted room, the server keeps `m.room.encrypted`, Bob on his own device previews, opens and downloads them (`bob-media.mjs`, same bytes).
- **Reading and downloading**: never seen red in the app (sending failed first, so Bob had nothing to read); `downloadAttachment` uses the same module, so the cause is the same. Proved green, not red.
- **Risk**: a bump of `matrix-js-sdk` to a version that wants another major of the module needs both changed together; the spec fails if they diverge again. Not fixed here: the viewer of a PDF closing when the room list finishes widening (seen once in `pdf-viewer.e2e.ts`, which also failed on this stack, not investigated), and four perf tests red on this stack (`perf-large`, `perf-pin-jump`, `perf-thread-send`, `room-list-window`), not compared with main.
- `package.json`, `package-lock.json`, `.github/dependabot.yml`, `src/adapters/matrix/cryptoWasmSingleCopy.spec.ts`, `e2e/tests/encrypted-attachments.e2e.ts`, `e2e/tests/bob-media.mjs`.

## D727. The Role row of a profile is a menu for who may change it; the Add button is opaque; the header holds its place while the room loads; the hover reactions leave after a mouse-opened picker (asked by Clément, 2026-11-18; reverses D353 on the role select in a profile, updates D236)

Four reports in one batch.

- **Role in a profile**: in a group, the « Role » row of « Contact info » is the same menu as in « Permissions » (`RoleMenu`, `MemberRole`) when `canChangeRole` allows it; for the owner, the user, a higher level or an invited one it stays text. The « admin » role asks the same confirmation. This reverses the « read only » of D353; « Permissions » stays the place that lists roles.
- **« Add Admins/moderators »**: `variant="contained"`, no longer the translucent ghost over the list.
- **Header of a conversation**: an avatar and a title skeleton (`PaneHeader titlePlaceholder`) stand where the avatar and name of the room come, so the header does not jump; no avatar skeleton inside Twake Space.
- **Hover reactions**: a menu or picker opened with the mouse no longer gives the focus back to the bar on closing (a restored focus is `:focus-visible` and kept the bar on screen); the keyboard keeps its restoration.
- **Risk**: the cause of the reactions bar is read in the code and proved in jsdom, never seen in a browser. The title skeleton is chosen by comparing the title to `common.loading`.
- `src/ui/MemberRole.tsx`, `src/ui/ProfilePanel.tsx`, `src/ui/RoomPermissions.tsx`, `src/ui/ChatPaneHeader.tsx`, `src/ds/PaneHeader/PaneHeader.tsx`, `src/ds/MessageToolbar/MessageToolbar.tsx`, `src/ui/MessageItem.tsx`.

## D729. The first channel of a new space is named like the space (asked by Clément, 2026-11-18; updates D542; D129 stands)

A space created in Chat comes with its first channel (`makeCreateRoom`), now
named as the space, not « General »: with several spaces, the search, the
notifications and the mentions showed the same « General » N times with no
context. No field is added to the creation: a new one is a second step for a
rare need.

- Whoever may send `m.room.name` in that channel (an admin, or a moderator
  where the power levels say so: `permissions.canEditSettings`) renames it
  afterwards in its info, as any channel. Nothing special-cases it.
- `findSpaceGeneral` reads the alias `#twake-space-<id>-general`, never the
  name, so a rename breaks nothing (D129).
- The name is copied at creation: renaming the space does not rename the
  channel.
- The Forward dialog (D585) reads a channel as « name (space) »: where both
  names are the same, it reads the name once, never « Alpha (Alpha) »
  (`roomLabelWithSpace`).
- The General made by ToM-Bridge for Twake Space keeps its name: that code is
  not in this repository.
## D730. « Forward » on a tile of an album forwards the whole album (reported by Clément, 2026-11-18; completes D89, D234)

Each image of an album is a message of its own, so « Forward » on a tile sent that image only. Every tile (and the bubble) now opens the forward dialog with all the images of its album, in order (`onForwardMany`, `forwardingAlbum` of `ImageAlbum`). The copies lose their `app.twake.*` batch mark, as any forward, and join again as one album by the same sender, a minute apart at most. Proof: `ImageAlbumForward.spec.tsx`, `e2e/tests/image-album.e2e.ts` (nightly).

## D731 — A pinned channel comes first in its space (reported by Clément, 2026-11-18)

A channel pinned (`favourite`) stays in the tree of its space (D2b) and now
comes first among the channels of that space, as it does at the top of the
list. The others keep the order of the list (`arrangeRooms`, stable sort);
a search ignores pins (D238). The pinned rows at the top of the list do not
name their space under the channel.

## D732. A read-only member is offered « Add members » again (asked by Clément, 2026-11-18; cancels D719)

D719 hid « Add members » from a member at or below `readOnlyLevel` (`mayOfferInvite`). It was wrong: anyone can join a public room, and a read-only member may invite people to a private one too. `readPermissions` is back to `canInvite = !isManagedBySpace && room.canInvite(userId)`: the levels of the room decide, as the Matrix spec says. `mayOfferInvite` is removed.

- **Reason**: the right panel offers what the room's levels allow; hiding it removed a legitimate action.
- **Risk**: a follower of a broadcast sees « Add members » while the `invite` level is 0 (D719's report); raising that level on the room hides it.
- `src/adapters/matrix/roomPermissions.ts`, `e2e/tests/broadcasts.e2e.ts`.

## D733. In a feed, « Add members » becomes « Invite readers », with a role per person (reported and asked by Clément, 2026-11-18; updates D82, D90; D593 stands)

A tester said that people added to a feed became members who write. Cause open, not reproduced: a feed (`broadcast`, `events_default` 50) invites at level 0, Synapse answers 403 `user_level (0) < send_level (50)` to such an invitee, and the Members tab reads « Read-only » for them (`RoomMembers`). Clément confirmed it was a feed; the room was not named, so its levels were not read. What was true: nothing said the invitee is a reader, and no role could be chosen at the invitation.

In a Broadcast the dialog and the row of the Members tab say « Invite readers » (`members.inviteReaders`). Who may change levels (`permissions.canSetLevels`) gets a Read-only / Moderator / Admin choice per person checked (`InviteRoles`, the words of `members.readOnly`), only the roles at or below the user's own level (as `Assign roles`): Read-only writes no level (the room's default), the others are saved with `setMemberRole` once the invitation is done (Admin is level 80, D706). A failed level leaves the invitation done and shows a toast. Elsewhere nothing changes: « Add members », no role. Mismatch left open: the empty broadcast channel of D82 still says « Invite followers » on its button, and the dialog it opens now says « Invite readers »; Clément to choose one word.

- **Reason**: a feed is a stage, most invitees only listen; the role is chosen where the person is added, not later in « Assign roles ».
- **Risk**: the role is a second request after the invitation; if it fails the person stays read-only until changed from the Members tab. Translations of de, es, it, ru, vi are mine and unreviewed.
- `src/ui/AddMembersDialog.tsx`, `src/ui/InviteRoles.tsx`, `src/ui/invitePeople.ts`, `src/ui/RoomMembers.tsx`, `e2e/tests/broadcasts.e2e.ts`.

## D734 — Quieter reaction chips (reported by Clément, 2026-11-18; refines D632)

The « … » chip under a message ("who reacted") shows only when at least one
emoji has several people: a one-person chip already shows its face and names
them in its tooltip, so two emojis of one person each need no « … ». The
« +N » of D632 stays. The user's own reactions are no longer a solid primary
fill: they are outlined, with a primary border and a translucent primary tint
(16 %, from `theme.vars`, so dark follows). Proof: `ReactionChips.spec.tsx`.

## D735. ⌘Z works after a paste in the composer (reported by a colleague, 2026-11-18; completes D332)

The field of the composer writes its page again after a paste, a new line or a change of the text by the parent, which empties the undo of the browser: ⌘Z did nothing after a pasted link. The field now keeps its own history of texts and selections (`fieldHistory`): ⌘Z, Ctrl+Z, ⇧⌘Z, Ctrl+Y move in it; a native `beforeinput` listener also answers `historyUndo` / `historyRedo` of the Undo menu of the browser (sent by hand in the specs, not seen from a real browser). Typing less than 1 s apart is one step; a paste, a new line or a text set by the parent is a step of its own and gives back the selection it replaced. When the parent empties the field (a send) the history starts again, so ⌘Z never brings a sent message back. 200 steps at most. Proof: `fieldHistory.spec.ts`, `Composer.spec.tsx`, `e2e/tests/composer-undo.e2e.ts` (nightly).

## D736. A frame of Chat that reloads empties the overlay of Twake Space it finds (reported by a colleague on NG, 2026-11-18; completes D111, D684)

« Reload » of the new version dialog reloaded the frame, but the dialog stayed on screen in the overlay of Twake Space, its two buttons dead. The overlay is a frame of its own that Twake Space keeps when the frame of Chat reloads: what the previous page drew there stays, wired to a page that is gone, and the new frame sees its modal and asks Twake Space to show it again. Reproduced on space.linagora.com (build 0.13.7) by forcing the check from the console of the frame; `inFrame` was false and the dialog survived the reload.

`offTheCall` (`src/app/twakeSpace.ts`) now empties the body of the overlay once, at once: when `main.tsx` connects (the overlay is already loaded after a reload), or when it turns connected. That is before Twake Space reads the region, which it would otherwise show as a full-page dialog, and before this frame renders anything there. It never empties it again, so the portals of this frame are kept. `main.tsx` calls it once per page.

- **Reason**: a reload must start from a clean overlay; one decision, one place.
- **Risk**: two frames of Chat sharing one overlay would lose each other's dialogs at the second connection; Twake Space gives each frame its own overlay (`<name>:overlay`). Drive, Mail and Calendar overlays likely have the same defect in `connectSpaceOverlay` of twake-mui, left to a ticket there.
- Proof: `src/app/twakeSpace.spec.ts`, `e2e/tests/embed.e2e.ts` (nightly, not run).

## D737. A message being edited takes no file (reported by Clément, 2026-11-19; completes D93)

Editing a message and adding a screenshot sent a new message: the files waiting took the corrected text as their caption (`ConversationComposer` sent through `uploads.attachments.confirm`), and the old message stayed as it was. The user expected the screenshot on the edited message.

While a message is being edited the composer offers no file: no « From my computer », no Drive, no paste, and its drop zone (`DropZone`, `disabled`) shows no veil and takes nothing. It hides the files picked before and sends the edit as an edit; they come back when the edit ends. The « + » stays where it also holds a poll, which is a message of its own. A GIF of the emoji picker likewise goes out at once as its own message.

- **Reason**: a product choice, the default until decided otherwise. The spec lets a replacement change `msgtype` (Matrix client-server API, « Validity of replacement events »: only room, sender and `type` must match), so an `m.text` could become an `m.image` by edit; it says nothing of media in an edit, and the clients render that case unevenly (not checked). An edit changes the text, a file goes out as its own message, one rule for every client.
- **Risk**: someone who wants to add a picture to a sent message must finish the edit, then send the picture. Reversible: adding one file to an edit would be a new decision.

## D738. The reactions are one Messenger-style pill over the foot of the bubble (asked by Clément, 2026-11-19; reverses D118; updates D168, D524, D583, D632, D734; completes D486)

Feedback: the reactions were too invasive (a chip per emoji, faces of who gave it, a « … » popover).

One pill (`ds/ReactionChips`) straddles the bottom edge of the bubble, 12 px up over it and 12 px below, 12 px in from its corner (the left one, the right one for an own message on the right, `MessageBubble`); 4 px stay free under it so that it never touches the next message. It shows the emojis side by side, then the total of the people, each counted once by Matrix id, so one person with two emojis is 1 (« 😲 ❤️ 2 »; the sum of the counts when the people are not known): no avatar, no count per emoji. At most 12 emojis are drawn, then « +N » counts the others (D632); the total stays that of everyone. Each emoji stays a button that toggles the user's own, tinted by the primary colour. Hovering the pill names the people, each once (an emoji pair from one person names them once): all up to 6, else the first 5 and « +N » (after half a second, not the second of the theme: the names are the point of the pill). The « … » popover (`chat.whoReacted`) is gone.

Who gave what moved to the menu of the message (« … » and right click): a « Reactions » row (`chat.reactions`, `message-reactions`) right under « Seen », absent without reactions. Unlike « Seen » (absent in a direct room, D501), it exists in a direct room too: the faces that said who reacted are gone. Its rows carry `message-reaction-row`. Its submenu opens on hover and lists one row per person, their emojis at the end (`MessageToolbarSubmenuRow.trailing`). `MessageToolbarFor` takes `reactions`, passed by `MessageItem` and `ImageAlbum`.

- **Reason**: Messenger draws reactions this way; the footprint under the bubble drops to a few pixels.
- **Risk**: the overlap clips nothing (the clip margin of D410 is 48 px) but the pill can cover the last pixels of a short bubble or its tail.
- `src/ds/ReactionChips/ReactionChips.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`, `src/ds/MessageToolbar/MessageToolbar.tsx`, `src/ui/MessageItem.tsx`, `src/ui/ImageAlbum.tsx`; e2e `e2e/tests/message-extras.e2e.ts`.

## D739. Room list: inset selected row, inset divider, filled kind badges (asked by Clément, 2026-11-19; reverses D603; updates D230)

Feedback: the divider ran edge to edge, the selected row touched both edges with square corners, and the kind badges (group, space, public) were outlines.

- The divider starts where the name starts and ends where the time ends (`RoomRow`, 16 px padding + avatar + 8 px gap, 16 px on the right), plus the 8 px inset of the row. None in the compact view, as before (Figma).
- The row keeps 8 px on each side and its selected and hover fill has 12 px corners (a pill, as WhatsApp). The scroller of the list reserves the gutter on both edges (`scrollbar-gutter: stable both-edges`, `Stack scrollbarGutter`, the room list only) so that the left gap equals the one the scrollbar makes on the right. This reverses D603 (« the selected row reaches the edges of the column »).
- The `space`, `channel` and `public` badges are solid (`ds/icons.tsx`: `WorkspacesFilled` is the Space cube of the Library Twake, node 18050:10651; `GroupsFilled` is the « group fill on 16px » of the Library Twake, node 11175:15192; `PublicFilled` is a Material solid): `twake-icons` has outlines only for these.

- **Reason**: the product feedback above; the inset keeps the pill off the scrollbar.
- **Risk**: the divider and the absolute boxes of the row (menu, chevron) carry the 8 px inset as numbers; a change of the button padding must follow (`RoomRow.divider.spec.tsx`, `RoomRow.selected.spec.tsx`).
- `src/ds/RoomRow/RoomRow.tsx`, `src/ds/icons.tsx`, `src/ds/Stack/Stack.tsx`, `src/ui/RoomList.tsx`; e2e `e2e/tests/room-list-figma.e2e.ts`.

## D740. Settings: the profile block opens Profile; blocked people look like contacts (asked by Clément, 2026-11-19)

- The block at the top of Settings (avatar, name, id) is a button with a chevron that opens « Profile » (`SettingsList`, `onOpenProfile`).
- « Blocked people » (Security and devices) shows a row as the contacts do: avatar, name and Matrix id, with « Unblock user ». A person the directory does not know shows the id once, wrapped, never cut.

- **Reason**: feedback on the Settings screens.
- **Risk**: the name and avatar come from the ToM directory; without it the row shows the id alone.
- `src/ds/SettingsList/SettingsList.tsx`, `src/ui/SettingsScreen.tsx`, `src/ui/SecuritySettings.tsx`; e2e `e2e/tests/settings.e2e.ts`.

## D741. Thread window: the title is the root message; a folded one opens from its whole bar (asked by Clément, 2026-11-19; updates D173)

The title of a thread window is the text of its root message, large, with « Thread » small under it (as the chats: title, then details). A folded window opens from a click anywhere on its bar (`PaneHeader isBarClickable`, set by `ThreadPanel` only while folded; buttons keep their own action), not from the arrow alone. The main header of a room does not take the click.

- **Reason**: feedback; the arrow was the only target.
- **Risk**: a root without text (an image alone) keeps « Thread » as its title.
- `src/ui/ThreadPanel.tsx`, `src/ds/PaneHeader/PaneHeader.tsx`; e2e `e2e/tests/thread-window.e2e.ts`, `e2e/tests/message-deleted.e2e.ts`.

## D742. Contact details: small fixes (asked by Clément, 2026-11-19)

- The « Role » of a member and its value are on one line, as the list of admins (`PanelSection isInline`).
- The banner and the menu entry to add a person to the contacts say « Add to contacts », without the name (`header.addContact`; `header.addToContacts` is gone).
- The avatar of « Group info » and « Contact info » share one size, `HERO_AVATAR_SIZE` (112 px); both were already 112 px, nothing was seen to differ.

- **Reason**: feedback on the info screens.
- **Risk**: none. The oversized selection when dragging a folder (Settings › Folders) was reported as minor and is left for later: the drag works.
- `src/ui/ProfilePanel.tsx`, `src/ds/PanelCard/PanelCard.tsx`, `src/ui/DirectBanners.tsx`, `src/ds/heroAvatar.ts`.

## D743. A recovery key opens any key holding the master secret, not only the default one (reported by a user, 2026-11-19; completes D14, D281)

A user's account holds five secret storage keys (`m.secret_storage.key.*`), the default one holding no secret. The recovery key his mobile and the former client give is refused by Twake Chat (« not the recovery key of your account », `invalid_key`). `saveDeviceVerification` compared the key typed to the default key alone, while a secret can be encrypted under other keys of the account.

The key typed is accepted when it opens one of the keys that encrypt `m.cross_signing.master` (`isStored`), one function for that check (`#findOpenedStorageKey`, also used to put a set-aside storage back). Where nothing lists the master secret, it is still compared with the default key, as before. The SDK reads a secret with the entry of the key id the callback names (`ServerSideSecretStorageImpl.get`): `RecoveryKeyHolder` keeps the id found and names it when the secret is encrypted under it (it named the first entry, whoever it fit). The recovery key kept by ToM (D14) is read as no key when its `words` are blank, so that the row « Recovery key » of the settings never offers to copy nothing.

- **Reason**: the check compared the key typed to the default key alone. On the reporting account the secrets (master, self-signing, user-signing, backup) are all encrypted under one key that is not the default, and the default key encrypts none: the right key was refused.
- **After the key is accepted**: the identity and the backup key are read from the secret storage under the key id of each secret (`get`), whatever the default key is, so the import does not need the default key. A new backup is made only when the key opens the default key (`#mayMakeBackup`): `resetKeyBackup` creates it on the server before storing its key. The banner rests on the signature of the device by the identity (`crossSigningVerified`), not on the default key. The default key is not repointed (it would edit the account data; to decide).
- **Risk**: not tested on the real account; whether the key typed opens that key is unknown. The SDK writes a secret under the default key and replaces its whole `encrypted` map (`store()` with no key list), so a key that opens another key must never be given for the default one: `RecoveryKeyHolder` answers nothing when the key id it holds is not among those asked, and a write that needs the default key fails. The other secrets are not checked beyond the master one. Left open: after a verification by a device that sends no secrets, this device holds no private key (`no private device signing key`); `onDone` waits for them and never asks.
- `src/adapters/matrix/MatrixEncryption.ts`, `src/adapters/matrix/RecoveryKeyHolder.ts`, `src/adapters/tom/TomRecoveryVault.ts`; specs `MatrixEncryption.recoveryKey.spec.ts`, `RecoveryKeyHolder.spec.ts`, `TomRecoveryVault.spec.ts`, `SecuritySettings.recoveryKey.spec.tsx`.

## D744. The new version dialog shows the release notes (asked by Clément, 2026-11-19; updates D698)

Clément asked for the release notes in the dialog that offers a reload. `@linagora/twake-react-new-version` 1.2.0 (twake-libs #68) shows them when `/version.json` carries `notes: { "<lang>": "<text>" }`: the notes of the app language, else `en`, in place of the generic sentence; lines starting with `- ` are a list, the zone scrolls past 60vh. « Not now » becomes a text button.

- The notes live in `release-notes.json` at the root of the repo, one text per language (`en`, `fr`); `{}` means no notes. The build copies its non-empty entries into `/version.json` (`versionFileContent` of `src/app/versionFile.ts`, called by the plugin of `rsbuild.config.ts`); without any, the file stays `{ "build": "<id>" }` and the dialog shows its usual sentence.
- The file is written with the release note posted in the rooms, by a pull request merged before the image is built: same words, shortened to a list.
- **Who sees them**: the dialog is drawn by the tab's own bundle, the old one. A tab still on 1.1.1 ignores the notes: they show from the first deployment made over a build that has 1.2.0. The file starts as `{}`.
- **Risk**: a build made without updating the file shows the notes of the release before (`{}` shows none). The file holds one release: an instance that skips several (ng) reads the last one only. The other languages of the app read the English notes.
- `release-notes.json`, `src/app/versionFile.ts`, `rsbuild.config.ts`; e2e `new-version.e2e.ts`.

## D746. The reaction pill: room for the time, tinted whole, no « 1 », one emoji clickable everywhere (asked by Clément, 2026-11-19; updates D738)

Clément, on the pill of D738: it covered the time and the read ticks; only the emoji was light blue, not the pill; « 💜 1 » says nothing more than « 💜 »; only the emoji took the click.

- **Room**: a bubble with reactions gets 12 px more at its foot, the height the pill takes over it, so the time and the ticks stay clear. This reverses « adding a reaction never resizes the bubble » of D738: the bubble keeps its width and grows 12 px when the first reaction comes.
- **Tint**: the whole pill is light blue (16 % of the primary colour mixed with the paper, opaque since it sits over the bubble) and has a blue border (the primary colour; on an own bubble, itself 12 % primary, the tint alone barely shows) when one of its emojis is the user's own, one folded behind « +N » too (confirmed by Clément). The emoji has no tint of its own; it stays a button with `aria-pressed`.
- **Count**: none when one person reacted (« 💜 », also for one person with two emojis); from two people, as before. « +N » is unchanged.
- **Click**: a pill of one emoji toggles it from anywhere on it (emoji, count, padding), once per click. With several emojis each emoji stays its own target and the count toggles nothing: it would not say which.
- **Risk**: the list moves by 12 px when the first reaction comes on a message on screen.
- `src/ds/ReactionChips/ReactionChips.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`; their specs; e2e `chat.e2e.ts`, `message-extras.e2e.ts`, `message-stable.e2e.ts`.

## D747. A right click keeps the browser menu only on the selected text (reported by Clément, 2026-11-19; updates D653)

Clément: a right click on a message opened the browser menu, not the menu of the message. Any text selected anywhere in the page, in another message or elsewhere in the same bubble, kept the browser menu (D653 read « is there a selection », not « is the click on it »).

- **Rule**: the browser menu (Copy) is kept only when the right press lands on the selected text: the pointer in one of the rectangles of the selection (`Range.getClientRects`, one per line, never the box around them) or in the gap between two consecutive lines (the rectangles of two lines do not touch, 4 px apart at 14px/1.5 in Chrome 157, while the highlight is painted whole: a gap smaller than the line above it, within the width the two lines share), tested when the button goes down, before macOS moves the selection to the word under the pointer. A selection anywhere else is cleared and the menu of the message opens at the pointer (`ds/menuAtPointer`, messages and album tiles).
- **Kept**: the menu key of the keyboard, which has no pointer, keeps the browser menu while a text is selected; the viewer, a phone number and a long press as in D653.
- **Risk**: not confirmed on Clément's screen that a selection was the cause of his report; the rule is right either way. A selection of the whole page compares its rectangles two by two on each right click.
- `src/ds/menuAtPointer.ts`; spec `src/ui/MessageItem.contextMenu.spec.tsx`; e2e `message-extras.e2e.ts`.

## D748. Scroll bars of the panes: hidden at rest, shown while scrolling (asked by Clément, 2026-11-19; reverses the scroll bar of D255; updates D244)

Clément: the conversation showed no scroll bar at all, not even while scrolling (hidden by D255), and the room list showed its own all the time; both should show theirs when a scroll starts.

- **Rule**: the conversation (main and thread timelines), the room list and the side pane keep the place of their scroll bar (`scrollbar-gutter: stable`, thin) and paint it only from the first scroll until 1.5 s after the last one. Only the colour of the bar changes, never its width, so the messages do not move: measured in Chrome 157 on a static page, the content is as wide at rest, while scrolling and after (D244 and D255 hid the bar because showing it on hover moved the messages).
- **How**: a passive scroll listener sets `data-scrolling` on the scroller itself, no React state and no render (`ds/scrollbarOnScroll`; 1.4 µs per call of the marker, measured on a copy of it in Chrome); the styles read the attribute. A scroll made by the app (a room opening, a message coming in at the bottom) shows the bar too. Hover alone shows nothing.
- **Kept**: every other scroller (dialogs, menus, code blocks, fields, the Create pages) keeps its bar as before.
- **Cost**: with classic scroll bars (a mouse plugged in) the messages lose the width of the bar, 11 px, for good; with the overlay bars of macOS nothing changes in width.
- **Risk**: checked in the running app only by injecting the same rules into another build (Chrome 157, classic bars): the bubbles keep the same left and right edges at rest, while scrolling and after; the branch itself was not seen running. The « messages moving on hover » of D255 came from `content-visibility`, found later (PR #780, #922), not from the gutter. Older Safari, which ignores `scrollbar-color`, gets the same rule on its webkit thumb, untested.
- `src/ds/scrollbarOnScroll.ts`, `src/ds/Timeline/Timeline.tsx`, `src/ds/Stack/Stack.tsx` (`barOnScroll`), `src/ds/ChatShell/ChatShell.tsx`, `src/ui/RoomList.tsx`; their specs and `src/test/barShownOnScroll.ts`; e2e `message-stable.e2e.ts`.

## D749. Every room but a direct one shows its share link; the screen of a link says private or missing (asked by Clément, 2026-11-19; updates D517, D162, D581)

Feedback: « every right panel of every channel except the DMs must show the URL of the group, to join it or at least have it ». The share link showed only for a room with an address (D517), never the alias of the bridge of Twake Space (D162): a private group and every channel of a space had none.

- **The link**: by the address when there is one (D517), else `<origin of Chat>/rooms/<room id>?via=<server of the user>`. A room id names no server since room version 12: the `via` lets the homeserver of whoever opens it reach the room (MSC3266 preview, then join, D581). The « Share link » of the « … » menu copies the same link. The card of a direct room shows none; its menu keeps the item it had (D172 put it in the menu of the info, direct rooms included), to be decided.
- **Invite only**: under the link of a room whose join rule is `invite`, « Only people invited can open it »: whoever shares it knows that the link alone lets nobody in.
- **The screen of a link** to a room the user is not in: public, « Join · N members »; on request, « Ask to join », and « Request sent » while the request waits, read from the membership `knock` of the summary, which Synapse gives for a room on request (it was lost on reload); no summary, « This conversation is private or does not exist. Ask a member to invite you. » Synapse answers the same 404 « Room not found or is not accessible » for both (`handlers/room_summary.py`, `_is_local_room_accessible`), so the screen cannot say which. A room for the members of a space (`restricted`) is described only to them (or when its history is `world_readable`): the others get the same screen.
- **Not done**: reading a room without joining it. Only possible for a history `world_readable`, and sliding sync does not peek: it needs a read-only view through `/messages`, with no live update nor receipt. The public page of a Broadcast (D398) already serves part of it.
- **Risk**: the `via` names the server of the user alone; the link stops resolving for another server if every member of that server leaves. The routing appendix of the spec suggests up to three servers.

## D750. After a gap of the sync, the client asks the server for the threads the user takes part in (bug reported by Clément on ng, 2026-11-19; completes D692)

On ng, threads with new replies did not open their window (D692). Two causes, both reproduced on a real Synapse (`unreadThreadWindow.integration.spec.ts`); a reply that arrives live was never the problem.

- **A thread never received**: sliding sync brings 20 events per room (`TIMELINE_LIMIT`). A reply older than that, received while no client ran, never reaches the client, which knows a thread only by the events it holds: no thread, no window, and nothing in the badge of the room or the activity either.
- **A thread emptied**: on a gap (`limited`), matrix-js-sdk resets the live timeline of every thread the room holds (`room.resetLiveTimeline`), and nobody loads them again. A client left open through a sleep or a network cut then reads 0 unread for a thread it knew.
- **Behaviour**: at the very end of a sync response (after its receipts), for each room whose data had a gap and whose main timeline has unread messages, the client asks once `GET /_matrix/client/v1/rooms/{roomId}/threads?include=participated` (Matrix v1.4, 10 threads, the newest first). Only a thread that may be unread is loaded: the latest reply its root bundles exists, is not held, is not the user's, and is not the event of the user's own receipt of the thread (`mayHaveUnreadReply`; the receipt is read on the thread when the room holds it, else in `room.cachedThreadReadReceipts`). The SDK makes the new ones and loads them itself; one the room already held is loaded again (its newest page, as the first fetch of the SDK does). The others are left alone, with no request. Then the screens are told (`timeline` change). Synapse delivers the user's threaded receipt for an event outside the timeline window, so a thread read elsewhere stays read.
- **Where**: in the sync path of the adapter (`watchParticipatedThreads`, flushed by `onResponseComplete` of `watchResponses`, the real end of a response: the SDK reads the receipts after `SlidingSyncState.Complete`), never in a read: `fetchRoomReadStates` stays without network (D692).
- **Cost**: no request for a room without a gap or with nothing unread; one request per room otherwise, one at a time per room, plus the requests of the threads that may be unread only (for a new one its root, which the SDK asks twice, and a page; a page for a stale one), never those of a thread already read. A failure is not tried again: the next gap asks again.
- **The unread is the client's**: Synapse sends `notification_count` 0 with sliding sync whatever is unread, so the guard reads `readMainState`, with the read marks of the device and the ignored people as the room list does.
- **Not covered**: (1) after a reload, a room whose main timeline is read to its end but with an unread reply in a buried thread asks nothing, the server giving no count to tell it from a read room; covering it costs one request per room with a gap at every start. (2) Beyond the 10 newest threads of a room, a buried thread stays unknown; so does one already read: after a start the client does not know it, as before the fix. (3) The count of a thread loaded again stops at one page of replies. (4) All the rooms of a response ask at once, without a queue.
- **Risk**: a start after a long absence sends one request per unread room, and three per unread thread it makes (its root twice, its replies). A thread the SDK is loading for the first time is left to it, since a second page beside the SDK's own left its timeline empty about one time in three (seen in the tests): its first fetch is waited for, 10 s at most, and the thread is loaded by us only if it still misses its latest reply then. The SDK never tries a failed first fetch again and says nothing of the failure: such a thread waits the whole 10 s, once (our page marks it fetched, without replaying the edits and reactions the SDK had set aside for it). A first fetch of the SDK still running after 10 s gets our page beside its own, the race above. A thread on screen whose latest reply is gone gets its timeline reset; it was stale already.
- `src/adapters/matrix/participatedThreads.ts`, `src/adapters/matrix/MatrixChatRepository.ts`; specs `participatedThreads.spec.ts`, `integration/unreadThreadWindow.integration.spec.ts`.


## D751. The screen before a call is a pre-join screen, as Meet's (asked by Clément, 2026-11-16; updates D91, D430, D570, D573, D715; updated by D778, 2026-11-21)

- **Why**: « Avant l'appel » was a title and one button: it prepared nothing.
- **Screen**: title = the room name; the number of people already in the call; a line when the call is end-to-end encrypted (D430, the room decides); a camera preview; switches « Microphone » (on by default, as the call turned it on once joined) and « Camera » (off); native pickers for the microphone, the camera and the speaker; the blur of D715; « Cancel » and « Start a call » / « Join the call (N people) ». Avatars of who is in the call wait for a participants list on `callControls` (`useCall` has the count only).
- **The choice is what `join` gets** (`withMicrophone`, `withCamera`); the devices picked are applied with `switchDevice` once the call is joined, only those that differ from the active ones (D570, D573). `joinChoice()` is now microphone on, camera off, and `CallView` no longer asks for the microphone when it shows: the call opens it, or does not, as chosen.
- **Camera**: `getUserMedia` only while the switch is on; the tracks stop on switch off, Cancel, X, Escape and before `join` (the call opens its own). A refused camera disables its switch with a message; the call can still be joined. A join error is a toast, the screen stays and the preview resumes. The preview does not show the blur of D715 (it is applied to the camera of the call, as before).
- **A refused input never fails the join, nor holds it** (review findings): `connectMedia` (`callJoin.ts`) connects with the microphone and the camera off; `joinNative` announces the user in the call, then opens only the inputs the choice asks (`setMicrophone`, `setCamera`: they answer false and never throw), the microphone first. The announcement never waits for a browser permission prompt; `join` resolves once the inputs are tried. A denied or missing microphone, or a busy camera, leaves the user in the call without it, and `useJoinCall` (the one place of the dialog, the rings and the voice rooms) says it by a toast `call.error.media_failed`. Before, `LiveKitCallMedia.connect` opened the inputs itself and any refusal ended in `media_failed` with no call. Rings and voice rooms change the same way (microphone opened by `join`, no longer by `CallView`).
- **Known limits**: with the `meetIframe` switch on (D657) the screen still shows and its switches reach the frame as `withMicrophone` / `withCamera`, but the devices picked are dropped (`switchDevice` answers false outside a native call). `isVideo` of the membership is announced from the choice, even when the camera is then refused.
- **Meet in a frame later**: `PreCallDialog({ roomId, isDirect, isOngoing, onClose })` is the one entry of `usePreCall`; replacing the whole screen by a frame of Meet touches that file only. The pieces are `ui/calls/PreCall*.tsx`, `usePreCall{Preview,Devices,Join}.ts` and `ds/CameraPreview`.
- e2e `precall-dialog` written, not run (D616).

## D752. A thread reply rings only as its unread counts (bug reported by Clément, 2026-11-20; completes D60)

Report: « threads that I don't follow: I don't have any unread badges for them, but I still get the browser notification sound when a reply to them arrives ». The tab told every live message of the room (`subscribeToIncoming`), thread replies included, by the level of the room alone: the follow of a thread (D60) counted for the badge, not for the notification.

- **Behaviour**: a reply in a thread notifies (notification of the tab and its sound) only when its thread counts in the unread: a followed thread by the level of the room, as before; an unfollowed one only its mentions of the user; a muted one nothing, mention included (D60). A message of the main timeline is unchanged.
- **Followed**, one decision for the badge and the notification (`isTakingPart` of `readThreadStates.ts`, then `resolveThreadFollow`): the user started the thread or replied in it, unless they chose otherwise in `app.twake.chat.thread_prefs`. The first reply of a thread is read against its root in the room, before the SDK holds the thread.
- **A thread the client does not hold yet** (after a reload, the root and the user's reply out of the 20 events of the room, D750): matrix-js-sdk tells its first reply before it fetches the root, whose `current_user_participated` says whether the user took part. The notice waits for the root (`ThreadEvent.Update`), 5 s at most (`whenThreadKnown`); past that, or when `/event` fails, what is known decides: unfollowed, so only a mention notifies. The notification of a new thread may come up to that late.
- **Not covered**: with no visible tab, the push worker (`public/push-sw.js`) still shows the notification of an unfollowed thread: Synapse pushes every message of the room (`.m.rule.message`), and the worker knows neither the threads the user takes part in nor their prefs. Only a muted thread has a push rule (D60). The standard way is the thread subscriptions of MSC4306 (a push rule condition on the subscription, experimental in Synapse): to decide. Also not covered, as for the badge which reads the same rule: a thread whose live timeline is reset after the user replied, while its root, fetched again, still says `current_user_participated: false`, reads as unfollowed (reproduced with the SDK only; sliding sync does not reset the threads on a gap, the reset of `sliding-sync-sdk.js` being commented out).
- `src/domain/notifications.ts` (`IncomingMessage.thread`, `shouldNotify`), `src/adapters/matrix/subscribeToIncoming.ts`, `src/adapters/matrix/readThreadStates.ts`; specs `notifications.spec.ts` (domain and use case), `subscribeToIncoming.thread.spec.ts`.

## D753. The window of a code block wraps its lines, selects its code on Cmd+A and copies it (asked by Clément, 2026-11-20; updates D656)

Clément: in the full screen of a code block, force the line breaks instead of a sideways scroll; Cmd+A should select the code only, not the whole page, or a button should copy it, to read it in an IDE.

- **Wrap**: the code of the window wraps its long lines, even a line with no space (`white-space: pre-wrap`, `overflow-wrap: anywhere`): no horizontal scroll. The code in the message itself is unchanged.
- **Cmd+A / Ctrl+A**: anywhere in the window, the shortcut selects the code alone (the handler is on the dialog, so it works wherever the focus is; Caps Lock too); the other keys, Cmd+C included, are the browser's.
- **Copy**: a « Copy the code » button beside Close puts the exact text on the clipboard, then reads « Code copied » for 2 s, also to a screen reader (`LiveStatus`). When the browser refuses, the button keeps its name and the toast « The browser refused to copy. » shows (`onCopyRefused`, as the copy of a message).
- **Twake Space**: there the dialog is drawn on the overlay page (D111), another document: the selection and the clipboard are those of the document of the dialog (`ownerDocument`), never those of the frame of Chat.
- **Keyboard**: the scroll area of the code is focusable (tabIndex 0), so the keyboard scrolls it.
- **Risk**: a keyboard layout whose key is not a Latin « a » (Russian) keeps the browser's select all. Inside Twake Space the refusal toast is drawn in the frame of Chat, under the dialog of the overlay; and the clipboard of the overlay may need Twake Space to grant `clipboard-write` to its frame (not checked).
- `src/ds/RichText/CodeExpand.tsx`, `e2e/tests/formatting.e2e.ts`.

## D754. The verification banner says why: signed in is not enough to read encrypted messages (reported through Sentry by a user, 2026-11-18, issue #1324)

- **Why**: a user already signed in saw « This device is not verified » and did not see why it concerned them. Signing in gives a Matrix session; reading encrypted messages needs the device signed by the identity of the account (`crossSigningVerified`).
- **What**: the banner (`security.banner`) says it in user words: signed in, but this device cannot read the encrypted messages yet, verify it. The dialog (`security.explain`) says that verifying proves the device is the user's, then asks for the recovery key. Same meaning in the seven languages. `security.noBackup` is unchanged: it already says what is missing and what to do.
- **Where**: `src/locales/*.json` only; `SecurityBanner` and `VerifyDeviceDialog` are unchanged, the banner still shows only while `!isDeviceVerified`.
- **Not covered**: `fetchDeviceSecurity` also answers « not verified » while the crypto is not ready, so the banner can show on a verified device for a moment at start; the unlock delay hides most of it.

## D755. A member's Matrix id takes two lines rather than losing its local part (issue #1205, 2026-11-20; completes D632)

- **Why**: D632 drew the id of a member with `ds/MiddleCut`: the local part gives way under an ellipsis, the server never shrinks. When the server alone is wider than the row (a long server name, a narrow info pane, a role label beside it), the local part shrank to nothing, a stump of « @ », and the server was clipped by the line with no ellipsis: `@tprudentova:space.twake-dev.lin-saas.com` read as `:space.twake-dev.lin-sa`.
- **What**: an id that fits its row stays on one line, as before. Too long, it takes two lines: the local part, then `:server` under it. Each part is one line and, as a last resort, is cut at its end by its own ellipsis. Nothing goes under the role label (« Owner », « Invited », « Read only »), in the member rows and in the banned rows alike. The whole id stays in the page, read and found whole.
- **Limit**: a server wider than the row alone is cut at its end with an ellipsis: `:linagora.com.ev…` still differs from `:linagora.com`, but it is no longer whole; the row keeps a native `title` with the whole id. A two-line row is taller than its neighbours (13 px at the default text size).
- **Where**: `src/ds/TwoLineCut/TwoLineCut.tsx` (a flex line that wraps, each part capped at the width of the box), used by `MemberIdentity` of `src/ui/RoomMembers.tsx`. `ds/MiddleCut` is unchanged for `FileChip` and `CallStage`, where a second line has no room. Specs `src/ui/RoomMembers.spec.tsx`, `src/ds/MiddleCut/MiddleCut.spec.tsx`; e2e `e2e/tests/member-id-truncation.e2e.ts`.

## D756. After a verification by another device, the history is restored when the backup key arrives (Sentry TWAKE-CHAT-29, issue #1333, 2026-11-20; completes D743)

- **Why**: once the other device had verified this one, `onDone` restored the key backup at once and reported its failure. The backup key comes a little later, by to-device message; without it the SDK throws « No decryption key found in crypto store » (`restoreKeyBackup`), and that was reported as `restore-key-backup`. Reproduced on a real Synapse (`backupRestoreAfterVerification.integration.spec.ts`).
- **What**: `historyRestorer` (`adapters/matrix/restoreHistoryWhenKeyArrives.ts`) restores at once when `getSessionBackupPrivateKey()` answers a key; else it waits for `KeyBackupDecryptionKeyCached` and restores once. Several verifications before the key arrives make one wait. « No key yet » is never reported; a restore that fails with the key present is still reported as `restore-key-backup`. `stop()` of the chat ends the wait (no listener, no timer).
- **Bound**: 10 min. The key follows the verification by seconds, so a minute would do; a slow phone, or a device that comes back online, can take longer, and an open listener and one timer cost nothing. Beyond that the other device is taken to send no key.
- **Not covered**: a device that never sends the key: nothing is restored and nothing is reported. `saveHistoryRestore` with a backup but no key still answers `request_failed` (no `no_key_backup` fits « backup there, key missing here »; no screen calls it). A failed restore after a recovery key (`MatrixEncryption`) only warns in the console.
- **D743**: its sentence « `onDone` waits for them and never asks » is about the private keys of the device, which the other device sends; it is still true and left as it is. The backup key is a separate secret, waited for here.
- `src/adapters/matrix/restoreHistoryWhenKeyArrives.ts`, `src/adapters/matrix/startMatrixChat.ts`; specs `startMatrixChat.diagnostics.spec.ts`, `integration/backupRestoreAfterVerification.integration.spec.ts`.

## D757. A failed call says which answer of the call server failed it: status, errcode, timeout, one retry (issue #1245, 2026-11-20; completes D703)

- **Why**: the report of #1245 (« The call server refused the call », dev) predates D703 and said nothing of the cause. After D703 a timeout was still shown as an unreachable server, the status and the Matrix errcode of a refusal stayed in the adapter, and a busy server (429, 503) failed the call at the first try.
- **What**: `token_timeout` is a code of its own (`TimeoutError` of the request), apart from `connection_failed`. `CallServerResult` of a refusal carries the HTTP `status` and the Matrix `errcode` of the body (kept only when it has the shape `M_…`, 64 characters at most: `isMatrixErrcode`, the rule of `quietLogger`, D723). `join` answers the `status` with `token_refused`, native and in the frame of Meet (`CallJoinResult`); the analytics event keeps the code alone. The diagnostics get `area: calls`, `operation: fetch-call-server:refused | unreachable | timeout | bad_answer` and a `cause` (`httpStatus` and `errcode`, `errorClass`, or `httpStatus: 200`): never the token, an id, the address or the body. Sentences in the seven locales: « refused (error %{status}) », « can't be reached. Check your connection » (also the failed LiveKit connection, accepted), « did not answer in time », « answer the app can't use ». A refusal whose status is unknown reads « The call server refused the call. Try again in a moment. », the sentence of `token_failed`, never one with a hole: `describeCallError` (`src/ui/calls/useCall.ts`) decides, for the screen before a call and the ring banner (status shown), the toast of a failure in the frame and the row of a voice room (no status).
- **Retry bound**: a 429 or 503 with a numeric `Retry-After` of 5 s or less is asked again once after that delay (`retryAfterMs`, `wait` of `adapters/http.ts`); a longer one is not waited at all (the call fails at once), nor is another status, nor a 429 or 503 without the header. At most two requests, one report.
- **Not covered**: the status is not shown in the toast of a failure in the frame (the frame gives the code only) nor under a voice room of the list (its hook keeps the code only); page-alone mode reports nothing, as in D703; the dev failure of the issue itself was not reproduced: the side service of dev shows no error and the report predates D703.
- `src/adapters/matrix/MatrixCalls.ts`, `quietLogger.ts`, `src/application/useCases/callJoin.ts`, `callFrameJoin.ts`, `calls.ts`, `src/locales/*.json`, `docs/analytics.md`, `src/ui/calls/useCall.ts`, `usePreCallJoin.ts`, `useIncomingRing.ts`, `useJoinCall.ts`, `CallFailedNotice.tsx`, `src/ui/RoomList.tsx`.

## D759. An image is never handed to the browser's « Save image as » with a bare media URL; Download gives a safe, complete file name (issue #1254, 2026-11-20; completes D536, D631, D747)

- **Why**: an unencrypted image streams from the media URL of the homeserver, and only the service worker adds the token (D536). « Save image as » of the browser fetches that address again, outside the worker: the homeserver answers the JSON error `M_MISSING_TOKEN`, and the browser saves it as a `.json` file with a generated name. The viewer became a blob in #1264; two places still left the browser menu on a bare URL, and « Download » of the app gave the name of the sender as it came.
- **Media tab of the room info**: a right click on a tile (picture or video) opens a menu of the app at the pointer, « Open <name> » (the viewer, as a click) and « Download ». The menu of a message does not fit there (reply, react, pin: none applies in the info), so it is a plain menu with the same entries of the tile. No blob for the tiles (D525, D536: memory).
- **A message being ticked** (selection mode, D183) has no « … »: a right click on it does nothing, and never shows the menu of the browser. It does not tick the message: a right click that changes a selection would surprise, and a click already does it.
- **Download**: `downloadAttachment`, the one path of every « Download » (viewers, menu of a message, selection bar, room info), saves under `downloadName` (`src/domain/downloadName.ts`): path separators and control characters removed; the extension of the type added to an image sent without one (`image` + `image/png` → `image.png`, `image/jpeg` → `.jpg`), from the table that already types a file by its extension (`imageExtension`); a name that ends with an extension is kept as it is, whatever the type says.
- **Limits**: the name the browser proposes for the blob of the viewer in its own « Save image as » is the browser's (D631 keeps its menu there); the named path is « Download » of the app. Firefox Shift + right click, dragging an image out of the page, avatars and the thumbnails of link previews still reach the bare URL. A message not sent yet or deleted has no « … » either and keeps the browser menu: not changed here. An extension is added to the image types of the table only (jpg, png, gif, webp, avif, bmp): any other file keeps its name, and a name ending with a dot and digits (« Photo 10.32 ») counts as having an extension.
- `src/domain/downloadName.ts`, `src/ui/downloadAttachment.ts`, `src/ui/SharedContent.tsx`, `src/ds/MediaGrid/MediaGrid.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`; specs `src/ui/imageSaveAs.browserMenu.spec.tsx`, `src/ui/imageDownloadName.spec.tsx`; e2e `image-save-as` written, not run (D616).

## D760. A failed Drive picker never blanks the page: staged errors, a 30 s limit, a toast, a boundary around the dialog (issue #1257, 2026-11-20; completes D724, D728)

- **Why**: « Add from Twake Drive » gave a white page on a dev stack (issue #1257). Not reproduced. The most likely cause (about 70 %) is a render error of the dialog with no error boundary around it on that build; D724 (the `ref` of `IntentDialog`) is the best candidate. Meanwhile a failure of the picker said nothing about where it failed, and a picker that never showed waited for ever.
- **What, adapter**: `TwakeDrivePicker.pick` rejects with a `DrivePickError` (`src/application/ports/DrivePicker.ts`, readable by the UI without the adapter) whose `stage` is `sdk` (no client of the stack: unknown workplace, not signed in), `token` (the exchange of the ID token failed), `intent-create` (the stack gives no picker) or `intent-timeout` (not ready 30 s after the click). Its message is fixed (`drive_<stage>`), never the ID token nor the text of the SDK; only `sdk` keeps its own reason. A failure after Drive showed (`readyToUse`) has no stage and is rethrown as it came; there is no time limit from then on. The picker now runs on `ShownIntent` (as Mail and Calendar) with `READY_TIMEOUT_MS`; the 30 s count from the click, so a stack that never answers the exchange is given up too (this also holds for Mail and Calendar), and the frame is removed.
- **What, UI**: whatever fails, `useDrivePicker` closes the dialog and shows the error toast « Twake Drive could not be opened, or gave no file. Try again. » (`drive.failed`, an error toast: it stays until closed), never an alert inside the dialog; the conversation and its draft are not touched, and the next click on « Add from Twake Drive » starts a new pick. A local error boundary (`DialogBoundary`, in `src/ui/useDrivePicker.tsx`) wraps `IntentDialog` inside the `dialog` the hook returns: a render error of the dialog stops there, never at the conversation nor at the crash screen of D728. It draws nothing once it caught an error and starts again at the next opening (its `key` counts the openings), never by itself, so a dialog that breaks every time cannot loop.
- **What, Sentry**: the stage goes out through `reportDiagnostic` (`src/app/errorReporting.ts`) as area `drive`, operation `sdk`, `token`, `intent-create`, `intent-timeout`, or `render` for the boundary; the message is scrubbed of ids and tokens and cut at 200 characters as for the worker. A failure with a stage makes **two** events: the global `reportError(cause)` of #1073, kept (its specs still require it), and the staged one. A render error makes two as well: `onCaughtError` of `createRoot` (D728) and `drive` / `render`. A failure with no stage (after Drive showed: a download, an error sent by its frame) gets the same toast and closing, and the event of #1073 alone: no stage name is invented for it. A `stage` that is not one of the list (`DRIVE_PICK_STAGES` of the port, checked by `isDrivePickStage`) is such a failure too: whatever an error happens to carry never becomes the name of an operation.
- **Not covered**: Mail and Calendar share `IntentDialog` and the same risk of a blank page. The cause on the dev stack itself is not confirmed. An error of `createSdk` before the exchange (an invalid URL) is told `token`.
- `src/adapters/drive/TwakeDrivePicker.ts`, `src/adapters/drive/WorkplaceStack.ts`, `src/application/ports/DrivePicker.ts`, `src/ui/useDrivePicker.tsx`, `src/app/errorReporting.ts`.

## D761. Presence polls less: 8 people, once a minute, 15 s for the person in focus (issue #1297, twake-hotspot run of 2026-11-16; updates D474)

- **Why**: the twake-hotspot run showed a focused tab reading up to 20 people every 15 s (80 GET a minute) although a screen had just read most of them.
- **What**: (1) at most 8 people are watched, the last shown; a person with a priority watch (`subscribeShown(userId, { priority: true })`, for the person the user looks at: header, profile) is never evicted by the others and takes its place first. (2) A person is read once a minute at most, a priority one every 15 s while a tab has the focus; without the focus everyone is read once a minute. (3) A person a screen read (`fetchStatus`, `fetchPresence`) less than one period ago is skipped at the tick. (4) Three reads at a time. (5) The user is no « person shown »: the read before each keep-online PUT (every 30 s of a visible tab) is the only read of their presence, and the status read is the one sent. A status saved here while that read is on its way is sent instead of the stale answer.
- **Tried and withdrawn (#1298, no GET before the PUT)**: the class kept the own status and sent it with no read. Two browsers of one account each kept their own copy and overwrote each other's `status_msg` every 30 s, as Synapse rewrites it on every PUT, so the status the user saved was lost for good (sequence seen: `New New Old New Old … Old Old Old`).
- **Cost before and after**, requests a minute of a focused tab with 20 people shown and the user online: before 80 GET (people) + 2 GET (own) + 2 PUT = 84; after at most 11 GET (people: 7 plain × 1 + 1 priority × 4; often less, a screen's read resets the period) + 2 GET (own) + 2 PUT = 15. Without the focus: 8 GET + 2 GET + 2 PUT.
- **Where**: `src/adapters/matrix/MatrixPresence.ts`, `src/adapters/matrix/presencePolling.ts` (caps, periods, pool), `Presence.subscribeShown` and `watchPresence` (`createChatApp.ts`), `pausedWhileHidden.ts`; specs `MatrixPresence.spec.ts`, `pausedWhileHidden.spec.ts`.

## D762. Escape leaves a thread: the expanded one goes back to its window, folded; an open window folds (issue #1351, 2026-11-20; completes D173, D406)

- **What**: Escape pressed with the keyboard focus inside a thread leaves it, never closes it. Expanded in the middle column (D406), the conversation of the room comes back and the thread goes to its window, folded; in an open window, the window folds. The reply being written stays in its field. A folded window ignores Escape, and so does a thread the focus is not in.
- **Order of Escape**: one press closes one thing, the innermost first. A list of suggestions (@, #, :, /), a message being corrected, the emoji picker, a menu, a dialog and the selection of messages take the first Escape; the side pane floating over the conversation (D220) closes before an expanded thread under it; only the next Escape leaves the thread. The key of an IME composition does nothing (`isComposing`, or `keyCode` 229 on Safari). A thread window is a dialog that is not modal (`aria-modal="false"`), so it is no layer: the side pane closes from inside it too. A text selection is left as it is and a tooltip is not a layer: Escape leaves the thread at once.
- **Focus**: from the expanded thread, the caret goes to the message field of the room (the `compose` state of D509, the address unchanged). From a window, the focus stays on its folded bar, on « Restore the thread ». A folded window no longer takes the focus when it is drawn (its title did), so it cannot take the caret back from the room; opened again, it takes the focus as a window just opened does (its title, then its reply field for a mouse, D509).
- **Analytics**: `thread_window_minimized` (window) or `thread_window_expanded` with `isExpanded: false` (expanded), both with `input: 'keyboard'`.
- **How**: one `onKeyDown` at the root of `ThreadPanel`; the rule is `isFreeEscape` of `src/ds/escapeKey.ts`, shared with the side pane of `ChatShell`. What closes on Escape through a listener on the page, which runs after the React handlers (the selection bar, the floating side pane), carries `claimsEscape` so that the thread waits for the next press.
- **Not covered**: on a phone the window is the whole screen and Escape, where a keyboard is plugged in, folds it to its band above the composer like any window; nothing brings the focus back to the room there. The room list selection bar also takes the first Escape, wherever the focus is. The side pane beside the conversation (not floating) does not close on Escape, so there the thread leaves at once.
- `src/ui/ThreadPanel.tsx`, `src/ui/RoomsScreen.tsx`, `src/ds/escapeKey.ts`, `src/ds/FloatingWindow/FloatingWindow.tsx`, `src/ds/SelectionBar/SelectionBar.tsx`, `src/ds/ChatShell/ChatShell.tsx`; spec `src/ui/RoomsScreen.threadEscape.spec.tsx`, e2e `e2e/tests/thread-escape.e2e.ts`.

## D763. A text message can be scheduled, on delayed events (MSC4140) (issue #1185, 2026-11-20; adds to D714, D418)

- **What**: the menu of the Send button (D714) gets « Schedule message » beside « Send without sound ». It opens a picker (date and time field, « Schedule »); once scheduled a toast says when. The composer shows an icon that opens « Scheduled messages », the view of the room's scheduled messages (the next to go first), each with Edit, Change time, Send now and Cancel. The use cases are `app.scheduled` (`makeScheduledMessages`): `canSchedule`, `scheduleMessage`, `fetchScheduledMessages(roomId)`, `cancelScheduledMessage`, `sendScheduledMessageNow`, `editScheduledMessage`, `rescheduleMessage`; the port is `ScheduledMessages`, adapter `MatrixScheduledMessages` (`MatrixChatRepository.scheduledMessages`). The content is the one of a message sent now (`buildOutgoingContent`, shared with `saveMessage`): formatting, mentions, reply, `/me`, bot command.
- **How**: the homeserver keeps the message and sends it at its time (delayed events, MSC4140): `_unstable_sendDelayedEvent` (`org.matrix.msc4140.delay`), `GET …/unstable/org.matrix.msc4140/delayed_events` for the list (all rooms of the account, read again each time, nothing kept on the device), `…/delayed_events/:id/cancel` and `/send`. The list is read under both shapes: Synapse's `{ delayed_events }` with `delay_ms` / `delayed_since_ts`, and the SDK's `{ scheduled }` with `delay` / `running_since`. Only `m.room.message` events of `m.text` / `m.emote` without a state key are scheduled messages (MatrixRTC uses delayed state events). Unstable names, moved to the stable ones (`M_DELAY_TOO_LARGE`, stable paths) once the MSC is merged (D418). Errors: `M_DELAY_TOO_LARGE`, `ORG.MATRIX.MSC4140_DELAY_TOO_LARGE` or the former `org.matrix.msc4140.errcode: M_MAX_DELAY_EXCEEDED` with `org.matrix.msc4140.max_delay` are `delay_too_long` (`maxDelayMs` only when the server gives it, never parsed from the sentence); 429 `M_LIMIT_EXCEEDED` is `too_many`; an action on a message already sent is `not_found`.
- **No edit in place**: a new text or time is scheduled first, then the old one cancelled; if that cancel fails the new one is cancelled back and the failure answered; if that fails too both stay listed and the user cancels one.
- **Limits**: not in an encrypted room (the SDK does not encrypt a delayed event: refused before any request, the entry disabled with its reason); a message scheduled before the room was encrypted is still delivered in the clear by the server unless cancelled: in such a room « Scheduled messages » says so in a line at the top (`chat.scheduledInEncryptedRoom`), leaves only Cancel on, and disables Edit, Change time and Send now with the reason (Edit and Change time are also refused by the adapter, `encrypted_room`; Send now is guarded by the screen alone, the port taking only the id); the longest delay is the server's `max_event_delay_duration` (24 h in `docs/deploy-calls.md`); 100 scheduled events per user in Synapse; no edit in place; a failure at delivery is not visible to the client, so there is no « failed » status with a retry; not in threads; no files; a `/me` stays an action but a bot command rescheduled loses its `m.bot.command` marker; a homeserver without `org.matrix.msc4140` hides the entry.
- **Risk**: the content of a delayed event is readable by the homeserver as any clear text of a clear room; a client without MSC4140 support on the server side gets nothing; the unstable names may change before the MSC merges.
- **Screen**: « Scheduled messages » takes the place of the conversation in the main pane, as Create does (D326), while the address says `?scheduled` (`ui/scheduledRoute`, `ui/ScheduledMessagesView`): the Back of the browser and the arrow of the view return to the conversation; messages grouped by day on the device, the wording of the day separators. The picker is the browser's own `datetime-local` field (no picker library), the IANA time zone of the device under it; it also serves « Change time ».
- **List on screen**: one TanStack query per room (`chatKeys.scheduled`), read again after each action and when a message reaches the room while some are scheduled; no polling. A press on the disabled entry of an encrypted room only closes the menu.
- Analytics (ids only, never the text): `message_scheduled`, `message_schedule_failed`, `scheduled_message_cancelled`, `scheduled_message_sent_now`, `scheduled_message_edited`, `scheduled_message_rescheduled`. Seven locales, `chat.schedule*` and `chat.scheduled*`.

## D766. « Start a thread » on the hover of a message (asked by Clément, 2026-11-20; updates D234)

Feedback: « I replied to the message, but having a thread there would have been a better choice ». The hover offered Reply and « … » alone (D234), so a thread took one more click than a reply, through the menu.

- **Behaviour**: the hover of a message shows « Start a thread » between Reply and « … », the icon of the menu item (the thread logo, D858), its name in a tooltip (`ds/IconAction`). It is offered exactly when the menu offers « Start a thread » (a message of the main timeline with no thread yet, where the user may answer, not undecryptable), the last image of an album too, and opens the thread window of that message, as the menu item does. Not inside a thread window, nor on a message that has a thread: its card opens it.
- **Touch**: hidden under a finger, as Reply and « … » (the long press opens the menu, which keeps the item).
- **Not covered**: a reply already sent stays where it is; moving it to a thread is a later step.
- `src/ui/MessageItem.tsx` (`MessageToolbarFor`), specs `MessageItem.hoverStartThread.spec.tsx`, `ImageAlbum.hoverActions.spec.tsx`, `e2e/tests/hover-start-thread.e2e.ts` (nightly).

## D767. Advanced settings of a room: follow every thread, badge every new message (asked by Clément, 2026-11-20; completes D60, D222, D752)

Clément, after Slack's « Advanced settings » of a channel: « a setting 'Follow every thread' here somewhere would be really cool » (in the notification menu of the room info).

- **Where**: « Advanced settings » in the « … » menu of the room info, under the three levels (Every message, Mentions only, Nothing), direct messages included. It opens a dialog of this room with two switches.
- **Follow every thread**: every thread of the room counts as followed, even one the user never wrote in: unread badge of the room, Activity › Replies, the unread thread windows (D692), the notification of a reply in the tab (D752). A choice made on a thread (`unfollow`, `mute` in `app.twake.chat.thread_prefs`, D60) still wins.
- **Badge every new message**: a room at « Mentions only » or « Nothing » counts its unread messages on its row and in the totals as a room at « Every message » does, and opening it reads them (D452). Its notifications, push rules and thread windows do not change: a count, not a notification. At « Nothing » no mention is marked. At « Every message » the switch changes nothing.
- **Storage**: global account data `app.twake.chat.room_notification_prefs` = `{ rooms: { "<roomId>": { follow_all_threads?: true, badge_every_message?: true } } }`; the other keys of a room's entry (a later version, another client) are kept, and a room left with no key leaves the map; a change made by another tab or device shows live. Not in the spec: no Matrix spec or MSC covers per-room client settings; the thread subscriptions of MSC4306 are per thread and experimental.
- **Accessibility**: each switch is named by its label and described by its help (`ToggleRow`); the toasts render in a portal, so a toast raised over a dialog is not hidden from screen readers; the title of the dialog takes the focus.
- **Limits**: the push of a closed browser and of the Flutter client is unchanged (Synapse already pushes every message of the room, D752). After a gap, the threads fetched again (`participatedThreads.ts`, `/threads` filter `My`) are those the user took part in: an unread reply of another thread of a followed room may count only once the room is opened. The cards of the thread list do not read the switch (no screen shows their follow state). The menu of a thread already open does not update when the switch changes until it is opened again. Desktop and mobile switches per room come in a later change.
- Analytics: `room_notification_prefs_changed`, `room_notification_prefs_failed`.
- `src/domain/roomNotificationPrefs.ts`, `src/application/useCases/roomNotificationPrefs.ts`, `src/ui/RoomNotificationPrefsDialog.tsx`, `src/domain/readState.ts`, `src/domain/threadFollow.ts`, `src/adapters/matrix/MatrixRoomListReader.ts`; e2e `room-notification-prefs` written, not run (D616).

## D768. Notification schedule in the settings (asked by Clément, 2026-11-20; completes D764)

Clément: « une plage horaire de notifications », on every device. D764 made the server stop pushes outside the window; this is where the user sets it.

- **Where**: Settings › Notifications, section « Notification schedule »: a switch, the days (Monday to Sunday), a start and an end (native time inputs), and « Save ». Turning it on for the first time proposes Monday to Friday, 09:00–18:00; nothing is written before « Save ». « Save » is off while nothing changed and the saved zone is the browser's, and while no day is ticked (its help says to pick one): a schedule without a day is no schedule (D764).
- **Only with the module**: the section shows only when the well-known of the homeserver says `"app.twake.chat": { "quiet_hours": true }` (exactly `true`, as `enable_bans`; `quietHoursEnabled` of `parseTwakeServices`). Elsewhere nothing would apply the schedule, so the app offers none.
- **Storage**: global account data `app.twake.chat.notification_schedule` (format of D764); read as the module reads it: a day it does not know is dropped (`[1, 8]` is Monday), no day left is no schedule. Each « Save » writes the browser's current time zone; when the saved zone is not the browser's, the help says so and « Save » is on, to write the new zone. Turned off, the days and hours are kept for next time. A change from another device shows live, unless the form holds unsaved edits.
- **Status line**: under the switch, in the schedule's zone, it describes the schedule, never a state of the account (the module or a moon set by hand may differ): « The schedule pauses notifications at 18:00 » inside the window, « The schedule resumes notifications at 09:00 » outside, with the day when it is not today (« … Monday at 09:00 »); nothing when the hours never change (every day for 24 h). Computed when the page opens.
- **What the app does not do**: it never silences anything by the schedule and never writes `.m.rule.master`. Silence comes from the server module (D764), which turns Do not disturb on (D652): a user who turns the moon off during quiet time is told again, everywhere. Without the module (no `quiet_hours` in the well-known), the section is hidden.
- Analytics: `notification_schedule_changed` (`enabled`, number of days, `start`, `end`; no time zone), `notification_schedule_failed`.
- `src/domain/notificationSchedule.ts` (`readNotificationSchedule`, `isWithinSchedule`), `src/ui/NotificationScheduleSection.tsx`, `src/adapters/matrix/MatrixAccountPrefs.ts`; e2e in `do-not-disturb` written, not run (D616).

## D771. « Move to thread » moves an own reply into the thread of the message it quotes (asked by Clément, 2026-11-20; completes D766, updates D274)

Feedback: « I replied to the message, but having a thread there would have been a better choice: having the ability to attach / move a message to a thread afterwards might be useful ». D766 makes the thread one click away before writing; this is for the reply already sent.

- **Matrix**: a sent event keeps its relation (an edit may not change `m.relates_to`), so moving is a copy then a deletion: the copy is a reply in the thread (`m.thread`, spec v1.4), the original is redacted as « Delete » does. No custom event type.
- **Offered** in the « … » menu, right after « Start a thread » (the order of D274 becomes Start a thread, Move to thread, Edit), on a message of the user only, of the main timeline, that answers a message (`m.in_reply_to`) not deleted, sent, readable, not a notice nor a poll, with no thread of its own, where the user may write and delete (`canMoveToThread`). Never on the message of someone else: a moderator copying it would speak in its author's name.
- **Thread**: the thread of the quoted message; when that message is itself in a thread, the root of that thread. A quoted event that carries another relation cannot root a thread: refused, nothing sent. A quoted event out of the loaded history is fetched once.
- **Copy**: the text as last corrected, files, voice and places as they are, without the quote; not marked « Forwarded » (the author moves their own words). **Mentions dropped** (`m.mentions: {}`): the people it named were notified when it was first sent and are not notified twice; the copy no longer highlights them. Then the thread window opens on it.
- **Failure**: a copy that fails deletes nothing and leaves no failed message to retry (its echo is cancelled); toast. A copy sent whose original cannot be deleted opens the thread and says so (toast): the message then shows in both places until deleted by hand.
- **Lost with the original**: its reactions, read receipts, pin and saved mark; the moved copy lands at the end of the thread with the time of the move. The room keeps a « deleted message » notice where it was.
- Analytics: `message_moved_to_thread`, `message_move_to_thread_failed`.
- `src/domain/moveToThread.ts`, `src/application/useCases/moveToThread.ts`, `MatrixMessageSender.saveCopyToThread`, `src/ui/MessageItem.tsx`; specs beside them, contract `MessageSender.contract.ts`, `e2e/tests/move-to-thread.e2e.ts` (nightly).

## D773. The room opened to write to a person is written to m.direct (asked by Clément, 2026-11-20; updates D758)

- **Why**: Clément: « au fur et à mesure ça enverra les gens dans les DM ». D758 opened a room of two found by its members without writing it, so the list kept showing it as a group and the empty direct room as the conversation.
- **Rule**: `saveDirectRoom` (Message and every button of D758) writes the room it opens into `m.direct` under the person when `m.direct` does not list it there, whichever way it was found (`m.direct`, `is_direct` invitation, room of two of class B). The server copy is merged first (`addDirectRoom`); a failed write never fails the open. `fetchDirectRoomId` still writes nothing.
- **Reverses** the bullet « Nothing written for a guess » of D758. Risk: a plain group of two left unnamed becomes a direct message in every client of the user, after one click on Message.
- The empty direct rooms already made stay in `m.direct` beside it; the list hides them while known empty (D774).

## D775. Meeting card v2: attendees and answers (asked by Clément, 2026-11-20; updates D769)

Clément, after the preview of an event in Twake Calendar (« 3 participants », avatars, « Participer ? Oui / Non / Peut-être »): the card of D769 names nobody and offers no answer. He chose design « B modified » among three (artboard VariantB): no calendar icon, the date tile on the left of a band tinted with the yellow-orange of Calendar.

- **Attendees, without address**: Calendar now gives back the attendees of the event it created (`attendees: { email, name }[]`, the organizer too, read as untrusted, at most 100). Every member reads the key of the message, so the key carries no address: `attendees: { user_id, name }[]` in `app.twake.chat.meeting`. At sending, each address is looked up in the address book of ToM the app already reads (any address of a contact, whatever its case): found, its Matrix id; else `null`, the name alone. A name that is an address goes out as `null`. No ToM, or ToM down: every id is `null` and the room is told all the same. Read back, an id that is no valid Matrix user id becomes `null`, a name holding an address becomes `null`; a key of D769 (without `attendees`) reads as nobody listed. The text of the message is unchanged (other clients read no attendee).
- **The card** (`ds/MeetingCard`, design B): the band holds the tile (month, day), the title, then one short day line (« Samedi 21 nov. · 10:00 – 11:00 »: weekday, day, short month, no year, the hours in the zone of the reader; `meetingCardWhen`) and the zone on a line of its own (« Heure de Paris (UTC+1) »: its name from `Intl` if any, with its offset on the day of the meeting; the offset alone for UTC; none for an all-day meeting, which gives its days). « When » is no longer visible, screen readers only; the text of the message keeps `meetingWhen` of D769. Under the band the avatars (five at most) and « N participants », « Join » the width of the card beside its copy (Meet only, else the plain host link of D769), « Yes | No » as one joined control of two halves (one border, a divider between, neutral colours, composed in `ds/` as twake-mui has no button group), « See in your Calendar »; the avatars start on the left edge of « Join » (`AvatarStack isFlush`). An attendee with a Matrix id is drawn as the room knows that member (name and picture), else by the name of the key, else a generic avatar. Labels on one line at 320 px in the seven languages (measured in Chromium at the 196 px a received bubble leaves; « Tham gia » needed `nowrap`).
- **Who answers**: a reader whose own Matrix id is among the attendees, who did not send the message, when the event has a uid and the stack of the workplace is there. Never by name (any member writes the key), never by a lookup of the reader in ToM.
- **The answer** opens the event in Calendar: the cozy-stack intent `OPEN io.cozy.calendar.events`, data `{ uid, partstat, expected: { title, start } }` (`ACCEPTED` or `DECLINED`; `expected` is what the card shows), in the intent dialog of Chat as « Schedule a meeting » (`MeetingScheduler.openEvent`, `ui/MeetingEventDialog`), signed in to the Twake SSO first when needed. « Check, then send » (decided by Clément, 2026-11-21): the uid comes from a message any member writes, so Calendar sends the answer at once only when the event it finds matches `expected`, else shows it to confirm. Calendar shows every reply and gives back `{ partstat }` or null when it closes. The pages of the intents of Calendar ask for 570 px of width. Tracked as `meeting_answer_opened` (`roomId`, `answer`).
- **Fallback**: no OPEN intent (an old stack or Calendar), a failure, or a refused sign-in: the page of the event (`url` of the key) opens in a tab, only when it is on the origin of `TWAKE_CALENDAR_URL`; a refused tab gives an error toast with its link; without such a page, the toast « could not open » alone.
- **Limits**: the card keeps no answer (it would live in this page only, gone at the next load): the replies live in Calendar. A forward keeps the card, re-written as read (`readMeetingContent` then `toMeetingContent`: no address another client put in the key, nothing if it is no meeting), so its buttons show to the invited readers of the other room, the organizer included when another member forwarded it. The attendees are those of the creation: a change in Calendar does not reach the card. Needs Calendar with the attendees in the result of CREATE and the OPEN intent: PR linagora/twake-calendar-frontend `feat/chat-intents-v2`, manifest cozy/cozy-twakecalendar `feat/open-event-intent`.
- `src/domain/meeting.ts` (`announceMeeting`, `readMeetingContent`), `src/application/ports/MeetingScheduler.ts`, `src/adapters/calendar/TwakeCalendarScheduler.ts`, `src/ds/MeetingCard`, `src/ui/MeetingMessage.tsx`, `src/ui/useMeetingAnswer.tsx`, `src/ui/MeetingEventDialog.tsx`, `src/ui/useScheduleMeeting.tsx`; e2e `meeting-card`, `schedule-meeting` written, not run (D616).

## D776. A failed send says where it failed (chat-ng, 2026-11-21)

A message stayed « Not sent » under « The server did not accept the request », a sentence that was the same for a refusal, a lost connection and a failure inside the browser. What happened: the storage of the app was wiped in the browser under the running shared worker (0 IndexedDB database, 0 service worker; a healthy browser on the same build had 4 and 1), so the Rust crypto threw before every send and nothing left the browser; the server took the same message from another device. Why it was wiped is not known: the app has no code that unregisters its service worker, the disk was 99 % full and the app asks for no persistent storage, so an eviction by the browser is suspected, not proven. The app now asks the browser to keep its storage (`navigator.storage.persist()`), once per page load when an account is signed in (`SessionProvider`); Firefox shows a permission prompt for it, Chromium and Safari decide alone: accepted for every browser (Clément, 2026-11-21).

- **Three codes**: a send, a retry or an upload that fails with a matrix-js-sdk `ConnectionError`, or with the SDK's own `AbortError` timeout, is `connection_failed` (instanceof, never the class name: the build minifies names). An error that is neither an answer of the server (`HTTPError`, which `MatrixError` extends) nor a `ConnectionError` never left the browser: `local_failure` (« This browser could not send the message. Reload the page. », in the seven languages, never the word server). An answer of the server, a refusal with a status or a bare 502, stays `request_failed`; `M_TOO_LARGE` / 413 stays `too_large`, a cancelled upload `cancelled`. One function decides it (`sendFailureReason`), used by `#send`, `saveResend` and `saveAttachment`. Deleting a message and reporting one (`saveRedaction`, `saveReport`) keep `request_failed` alone: neither goes through the encryption check that failed here.
- A message left « Not sent » does not survive a reload; the sentence still does not say to copy it first (Clément, 2026-11-21).
- **Error reporting**: a text send is reported once by the SDK log (`quietLogger`, D723), nothing added. The cause of a plain error is now its class name (`errorClass`, when it has the shape of an identifier), never its message; this holds for every error the SDK logs, not sends alone, and `errorClass` is part of the Sentry fingerprint, so issues that had no cause regroup by class. An attachment failure reported nothing; its upload step now goes through the same sink (`Error sending attachment`, in `sendAttachment`), by codes alone, nothing when the user cancelled; its event step is the SDK's own report, never doubled. Since 2026-12-14 an upload lost to the network (`connection_failed`) is a warning, a breadcrumb in Sentry, no issue: there is nothing to fix in the app (TWAKE-CHAT-33).
- `src/adapters/matrix/sendFailureReason.ts`, `quietLogger.ts`, `MatrixMessageSender.ts`, `matrixAttachments.ts`, `ports/ChatRepository.ts`, `src/app/session.tsx`, `src/locales/*.json`; specs `sendFailureReason.spec.ts`, `locales/sendLocalFailure.spec.ts`, `locales/sendConnectionFailed.spec.ts`, `app/session.spec.tsx`.

## D777. A space row tells the time of its most recent room (asked by Clément, 2026-11-21; updates D190)

Clément: « j'ai l'impression que les space sont statiques dans la liste ». A space already sat where its most recent room would (D190), but its row showed its own last activity (« dim. » over a channel of 23:24), so it read as a row that had not moved.

- The row of a space, top or sub-space, pinned or not, folded or not, shows the time of the most recent message among itself and all it holds, sub-spaces included. Its own time stays when nothing under it is more recent. A row with unread still shows its badge, no time.
- The order is unchanged, and now pinned by specs: a space sinks under more recent rooms and rises as a block with its channels when a message arrives in one.
- `src/ui/roomRowText.ts` (`describeSpaceTime`), `src/ui/RoomList.tsx`; specs `ui/RoomList.spec.tsx`; e2e `space-row-latest-time.e2e.ts`.

## D778. The screen before a call is laid out as Meet's pre-join, the camera on and blurred in the preview (asked by Clément, 2026-11-21; updates D751, D715; updated by D779, 2026-11-22)

Clément, with a capture of Meet's pre-join: « I should have about this view: my camera, the selectors placed the same way, the blur choice on the webcam (no name field) ».

- **Screen**: a 16:9 tile plays the camera, mirrored; the switches of the microphone and the camera are round buttons over its bottom centre; a button over its bottom right opens the background menu (« No background effect », « Light blur », « Strong blur », `menuitemradio`, the same items as the arrow of the camera in a call); the three pickers (microphone, speaker, camera) sit in one row under the tile, equal widths, stacked where the row is under 600 px. No name field. The dialog is the `large` of twake-mui (800 px), so full screen on a phone, where it was a card.
- **Camera on at opening** (reverses « Camera (off) » of D751; read from « with my camera », not confirmed word for word): the screen asks the browser for the camera as it opens, and the call starts with video unless the user turns it off. Since D779 the switch opens as the last call left it. With the camera off or refused the tile stays, dark, and says « Camera off »; it says nothing while the camera opens.
- **The blur shows in the preview** (reverses « the preview does not show the blur » of D751 and « no camera preview » of D715): the screen no longer calls `getUserMedia`; it asks the media port, `CallMedia.openCameraPreview(deviceId)`, which answers `{ attach, close }` or null when the browser refuses. The LiveKit adapter opens a local video track outside any room and puts the kept effect on it with the function the call uses (`applyBackgroundEffect`, `adapters/livekit/cameraPreview.ts`); `setBackgroundEffect` reaches the open preview too. `close` stops the processor with the track. One preview at a time; a camera that answers after a later one was asked goes out.
- **A refused blur** is a toast (`call.error.media_failed`), no longer a red label; the menu goes back to the effect kept.
- **Unchanged**: the camera goes out on switch off, Cancel, X, Escape and before `join`; a refused camera disables its switch with the message; the choice is what `join` gets; the picked devices are applied once joined.
- **Risk**: opening the screen shows the camera permission prompt, where it came only on turning the camera on (« camera on demand » until now, D751): to flip back, the constant. Inside Twake Space the frame of Chat already allows the camera (`embeddedApps.ts` of Twake Space, `allow: 'camera; microphone; display-capture; autoplay'`). The pickers and the background button come once the devices and the capability are read, so the dialog grows a little after it opens. A camera unplugged after it was picked reads as refused (opened with `exact`). The height the tile leaves to the rest of the dialog (`AROUND` of `ds/CameraPreview`, 360 px) is an estimate. Not seen in a browser: the review was read from the code, a worktree on a new port needing a sign-in. e2e `precall-dialog`, `call-background` and `calls` rewritten, not run (D616): a test that joins through the screen now joins with the camera on.
- `src/application/ports/CallMedia.ts`, `src/adapters/livekit/cameraPreview.ts`, `src/adapters/livekit/LiveKitCallMedia.ts`, `src/ui/calls/PreCall*.tsx`, `src/ui/calls/usePreCallPreview.ts`, `src/ui/calls/CallDeviceMenu.tsx`, `src/ds/CameraPreview`, `src/ds/EqualColumns`.

## D779. The screen before a call opens with the camera as the previous meeting left it (asked by Clément, 2026-11-22; updates D778)

Clément, on « camera on at opening » of D778: « Caméra activée ou pas, je pense il faut sauvegarder le choix de la précédente réunion en local ».

- The camera switch of the screen opens as it was when the last call was joined from this browser, any room, any account; on while nothing is kept (D778).
- Kept by the press on « Join », even when the join then fails; Cancel, X and Escape keep nothing.
- What is kept is the wish of the switch, never a refusal: a camera the browser refused is asked for again next time.
- `localStorage`, key `twake-chat:pre-call-camera`, `"on"` / `"off"`; any other value, or no storage (a private window), reads as on.
- **Not kept**: the microphone (not asked), and a camera switched during the call (ponytail: the choice of the screen only; to add if asked).
- A room named `''` is titled « Call », as a room not known yet (Clément: « comme tu veux »).
- `src/ui/calls/preCallCameraChoice.ts`, `PreCallDialog.tsx`, `usePreCallJoin.ts`; specs `CallEntry.preCall.spec.tsx`, `preCallCameraChoice.spec.ts`; e2e `precall-dialog.e2e.ts`.

## D780. A thin line parts the groups of a settings page (asked by Clément, 2026-11-21)

The settings pages read as a jumble: their groups sat 16 px apart, the heading 8 px over its controls, and Appearance stacks a dozen of them with nothing between. A group (`ds/SettingsSection`) that is not the first thing of its container now draws a 1 px line above itself, in the `divider` colour of the theme, with the same space on each side: 16 px, 8 px in Compact. No line between the controls of a group.

- **Deviation from the Figma**: the « Notifications » page of Twake [Matrix] (44121:16495) has no line. Risk: the next design pass removes or redraws it; the rule lives in `SettingsSection` alone.
- **One place**: the line and the space under it are the section's; the space above is the gap of its container, which takes it from `useSettingsGap` (`SettingsScreen`, `SecuritySettings`, `FolderPage`). So Compact brings every settings page to 8 px between its blocks, those without a group too.
- **Not the first thing**: a group after something that is no group gets its line too (Security under the devices, Folders under its intro line). `FolderPage` keeps its groups in a container of their own: no line above its first.
- **Limit**: Account keeps its 24 px rhythm, so the line above « contacts visibility » has 24 px over it and 16 px under.
- `src/ds/SettingsSection/SettingsSection.tsx`, `src/ui/SettingsScreen.tsx`, `src/ui/SecuritySettings.tsx`, `src/ui/FolderPage.tsx`, `src/ds/figma-map.json`; e2e `settings` (« a thin line parts the groups of a settings page ») written, not run (D616). No unit spec: jsdom sees neither the line colour nor the spaces.

## D783. A suggestion list dismissed by Escape comes back once its trigger is gone (perf bench, 2026-11-22)

After one Escape on a list of « @ », « # », « : » or « / », no list was offered again for a trigger at the same position until a reload (found by the perf bench, 10 times out of 10).

- **Rule**: the dismissal lasts while the trigger character of the dismissed word stays in place (`useDismissal` of `useSuggestions`); once it is erased or replaced, or the message is sent, a new trigger gets its list. Typing on in the same word keeps the list closed.
- **Risk**: none known; proven in jsdom only until the nightly e2e.
- `src/ds/Composer/useSuggestions.ts`; specs `Composer.suggestionsEscape.spec.tsx`, e2e `suggestions-escape.e2e.ts`.

## D784. Start-up: the open room is not opened twice, read states in one call, the first sync shown at once (perf bench, 2026-11-22)

With a saturated Synapse the room list on reload took 5.8 s and a room link 7 s: the start repeated work.

- **Open room**: `saveOpenRoom` does nothing for the room already open (the second open made the SDK abort the sync request in flight and send it again).
- **Read states**: `fetchRoomList` reads those of every room in one batched call, matched by room id, instead of two calls per room.
- **First sync**: the first answer after the mount of `LiveUpdates` refreshes at once, without the 150 ms merge delay, and cancels a first read of the room list still in flight (it would answer the list of before the sync); later changes keep the delay.
- **Measured** (bench, before → after): room list on reload 1.7 s → 708 ms idle, 4.1 s → 2.6 s held; room link 1.1 s → 820 ms idle, 6.0 s → 865 ms held; sign in 3.7 s → 1.5 s idle.
- **Risk**: an `all` change told before the first sync answer takes the immediate pass.
- `src/adapters/matrix/MatrixChatRepository.ts`, `src/application/useCases/fetchRoomList.ts`, `readRoomUnread.ts`, `src/ui/LiveUpdates.tsx`, `src/ui/queries.ts`; e2e `startup-requests.e2e.ts`.

## D785. What scrolls under the thread windows ends above their tabs (asked by Clément, 2026-11-23; updates D692)

- **Why**: the folded thread windows (D692) sit over the bottom of every screen. In a room they hid the reactions and the « seen by » of the last message. A fixed margin at the bottom of the conversation would leave an empty band when no thread is open; moving the bubbles left of the windows would squeeze them (three tabs take about 976 px). Clément chose, from mockups, a room at the end of the scroll that exists only while a window is there.
- **Behaviour**: while at least one thread window, folded or open, floats at the bottom right, whatever scrolls under it, on every screen (the conversation, an expanded thread, the room info, Activity, Contacts, Settings, Create, folders, the room list on a phone), ends with the room between its bottom and the top of the tabs; an open window counts as a tab at its foot. A reader at the bottom of the conversation stays there: the last message rises above the tabs. The « jump to latest » button of the conversation rises with it. With no window, nothing changes. Nothing is added inside a thread window, in what opens over the windows (dialogs, menus, the side pane on a phone), nor in a list beside them (the room list of a wide screen).
- **Mechanism**: `FloatingWindowsGap` (`src/ds/FloatingWindow/FloatingWindowsGap.tsx`), hidden by default, ends each scroller of `Timeline`, `Stack scroll`, the side pane of `ChatShell` and `DetailPage`. `FloatingWindowStack` sizes them in the update that already places it above the composer (page changes, resize, composer resize, a window folded or unfolded), and sets `--floating-windows-gap` on the parent of the scroller for what floats over it.
- **Accepted limits**: in a `Stack` with a `gap`, a shown room adds that gap too. Two scrollers with one parent share the variable; only the Timeline reads it.
- e2e: `e2e/tests/thread-tabs-clearance.e2e.ts` (nightly, D616); spec `src/ds/FloatingWindow/FloatingWindowsGap.spec.tsx`.

## D786. A change during the first read of a view is read again; a room just created is not previewed (perf bench, 2026-11-22)

After « Create » the conversation of a new group could stay blank until the next change: `invalidateQueries` joins a read in flight of a query without data, so a sync that brought the room during that read was lost.

- **First reads**: a local first read that a change met in flight is read once more when it ends (`repeatFirstReads` of `src/ui/queries.ts`); nothing is cancelled.
- **Room just created**: the Create flows name it in the navigation state (`createdRoomId`); the conversation skips the MSC3266 preview and the archive polling while it comes, 4 s at most.
- **Risk**: the same lost change still exists for `refreshAccount` and the refresh of contact names; the navigation state is proven by the nightly e2e only.
- `src/ui/queries.ts`, `src/ui/create/useCreateNavigation.ts`, `src/ui/useConversationRoom.ts`.

## D787. A deletion and a notification level show before the server answers (perf bench, 2026-11-22)

With a saturated Synapse a deleted message showed as deleted after 2.8 s, and a refused notification level looked accepted.

- **Deletion**: the local echo of the redaction of the SDK shows the message deleted at once; a refusal puts it back, and only the own echo is undone (a message really deleted meanwhile stays deleted). The local search index gets it back after a refusal (`RedactionCancelled`).
- **Notification level** (room info › More): shown at once, held until the push rules come back; a refusal puts the old one back with the error toast. The two DELETEs of push rules run in parallel and their errors are reported, except `M_NOT_FOUND`.
- **Push rules**: `m.push_rules` refreshes the views (`all`) only when a previous event exists and its content changed, never at the first sync.
- Standard Matrix endpoints only (redaction, push rules).
- **Measured** (bench, delete confirmed, before → after): 210 → 191 ms idle, 805 → 180 ms held, 5.0 s → 209 ms saturated.
- **Risk**: while a chosen level is held, a change made elsewhere shows only when the panel is mounted again; after a refused deletion the reply count of a thread may lag until its next update.
- `src/adapters/matrix/MatrixMessageSender.ts`, `MatrixNotificationSettings.ts`, `feedSearchIndex.ts`, `MatrixChatRepository.ts`, `src/ui/useRoomNotificationLevel.ts`, `src/ui/InfoPanel.tsx`; e2e `optimistic-actions.e2e.ts`.

## D788. The call media and the emoji data load before the user waits; nothing ahead with Data Saver (perf bench, 2026-11-22; updates D534)

- **Call**: the LiveKit chunk starts loading when a join starts, beside the token request (`CallMedia.preload`); nobody is announced before the media is connected (D25). A failed chunk still ends in `connection_failed` and is asked again at the next join.
- **Emoji data**: the idle prefetch of D534 also warms the emoji names of the language of the app; a failed load is tried again the next time.
- **Data Saver**: no prefetch at all when `navigator.connection.saveData` is true.
- **Measured** (bench idle): emoji picker first opening 286 → 215 ms.
- **Risk**: a few hundred kB fetched in the idle time of a page that never opens the picker (as D534 already does for the panels).
- `src/adapters/livekit/lazyCallMedia.ts`, `src/application/ports/CallMedia.ts`, `src/application/useCases/callJoin.ts`, `src/ui/lazyPanels.tsx`, `src/ui/emojis.ts`, `src/ui/RoomsScreen.tsx`.

## D789. The /threads requests of D750 wait their turn, two at a time, the open room first (perf bench, 2026-11-22; updates D750)

At a start-up every room with a gap asked `/threads?include=participated` at once while the room list was still widening (318 rooms: they competed with the sync). D750 listed it as not covered.

- **Queue**: at most 2 requests in flight (`MAX_IN_FLIGHT`), first in first out, a room queued once; the next leaves when one comes back, success or failure.
- **Start-up**: nothing leaves while the room list widens; the room the user has open is never held and goes first.
- Same endpoint, same result; a failure is asked again at the next gap of its room only.
- **Risk**: a slot is held for the whole load of a room, up to the 10 s waited for a first fetch of a thread that never ends; two such rooms delay the thread unread counts of the rooms behind.
- `src/adapters/matrix/participatedThreads.ts`, `MatrixChatRepository.ts`.

## D790. Timeline images show from the thumbnail of their event (perf bench, 2026-11-22; uses D429)

The timeline downloaded the full file of every image for a box about 320 px wide, while Chat sends a JPEG thumbnail of at most 800×600 with large images (D429).

- **Rule**: in a message, an album tile and the Media tab, an image shows from `info.thumbnail_url` (or `thumbnail_file`, decrypted, in an encrypted room) when `thumbnail_info` says its longer side is 600 px or more; a GIF, an SVG, a PNG (the thumbnail is a JPEG without transparency) and an image without a thumbnail keep the full file. The viewer and the download keep the full file. A thumbnail that fails falls back to the file.
- Standard Matrix fields only.
- **Measured** (bench idle, before → after): send an album of 4 images, tiles decoded 541 → 408 ms; « Perf media » cold, first image 451 → 366 ms.
- **Risk**: a thumbnail served by `/media/download` is not kept by the thumbnail cache of the service worker.
- `src/adapters/matrix/matrixAttachments.ts`, `MatrixChatRepository.ts`, `src/application/ports/ChatRepository.ts`, `src/application/useCases/attachments.ts`, `src/domain/attachment.ts`, `src/ds/ImagePreview/ImagePreview.tsx`, `src/ui/MessageItem.tsx`, `ImageAlbum.tsx`, `SharedContent.tsx`, `useAttachmentPreview.ts`; e2e `image-thumbnail-timeline.e2e.ts`.

## D792. Do not disturb is a bell, struck through when on (proposed by Swann, asked by Clément, 2026-11-23; updates D650)

- **Icon**: the « Do not disturb » button of the room list header (`ui/DoNotDisturbToggle`) shows a bell instead of the moon of D650: an outlined bell while off, a solid bell struck through while on (Material Symbols « notifications » outlined and « notifications_off » filled, `ds/icons`). Its name, its test id `nav-dnd`, `aria-pressed` and what it does stay as D650.
- **Muted level**: `NotificationsOff` of `ds/icons` (the « none » level of the room info) takes the same Material Symbols drawing, so the two states of the button are of one set; it was the classic Material « NotificationsOff ».
- **Reason**: Swann's design; a bell says « notifications », a moon read as the dark theme.
- **Risk**: the bell of Activity sits in the bottom bar (D654): two bells on screen, one for the mentions, one for the notifications switch.
- `src/ds/icons.tsx`, `src/ui/DoNotDisturbToggle.tsx`; wording of `RoomList.doNotDisturb.spec.tsx`, `do-not-disturb.e2e.ts`, `display.e2e.ts` (nightly).
## D793. The screen before a call shows the devices the call will open (Clément, 2026-11-23; completes D573, D751)

A call was unusable: the others did not hear the user, who heard them, and the camera took very long to show. The screen before a call listed the devices before any room existed and showed the first of each list, the camera preview included, while the call then opened the devices remembered by D573, in `exact`. A remembered microphone that is listed but silent (a headset, a virtual device) or a slow camera (a phone used as a camera) was never shown, and could not be seen to change.

- Before a call, `fetchDevices` answers as the device in use the one `rememberedDevice` finds (its id, else its name), for the microphone, the camera and the speakers; the first device when none is remembered or the one remembered is gone. In a call, the device of the room wins.
- So the preview opens the camera the call will open, and a pick of the screen differs from the device in use only when the user changed it.
- Not proven to be the cause of that call: the browser of the meeting was not inspected. The other leads (the media key of an encrypted call, a machine saturated by the blur, the network) stay open.
- `src/adapters/livekit/LiveKitCallMedia.ts`; spec `LiveKitCallMedia.spec.ts` (« before a call: … »).

## D794. The first-run dialog reads the steps seen from the server before the first sync (Clément, 2026-11-25; fixes D686)

On a reload the personalization dialog opened during the loading for an account that had seen every step. The steps seen were read from the account data held by the client, empty until the first sliding sync brings it: « nothing seen » was cached for the session, against D686 (« it waits for the account data »).

- `fetchPersonalizedSteps` reads `app.twake.chat.personalized` with `getAccountDataFromServer` of matrix-js-sdk: the synced copy once the initial sync is complete, `GET /_matrix/client/v3/user/{userId}/account_data/{type}` of the spec before (404: never seen).
- The dialog still opens for steps never seen, or added by a release, and a failed read still counts as none (the browser's memory decides).
- `src/adapters/matrix/MatrixAccountPrefs.ts`; spec `MatrixAccountPrefs.personalized.spec.ts` (« read before the first sync after a reload »).

## D795. E-mail addresses in messages open the Mail composer (Clément, 2026-11-25)

- **What**: an e-mail address written in a message, plain text or formatted, and a `mailto:` link the sender wrote, is a link (`mailto:`, test id `message-email`). Its domain is no web link, and it is not in the Links tab.
- **Click** (no modifier): writes to the address in the mail composer of a profile (`useComposeMail`, D65, with its fallbacks: Twake Mail in a tab, the mail app of the device). The query of a sender's `mailto:` (`?subject=`) is dropped. A click with a modifier is the browser's.
- **Menu** (right click, Shift+F10): « Compose an e-mail », as the click; « Open in Mail », a new message in Twake Mail in a new tab, `mailto:` without Twake Mail. Both tracked as `email_address_used`.
- **Why**: Clément, 2026-11-25. An address needs an `@` and a domain ending in 2 letters or more; a Matrix id (`@bob:linagora.com`, a « : » before its server) is never an e-mail.
- `src/ds/RichText/linkify.ts`, `EmailLinks.tsx`, `sanitizeMessageHtml.ts`, `RichText.tsx`, `src/ui/MailCompose.tsx` (`useMessageEmails`), `MessageItem.tsx`; e2e `email-links.e2e.ts` (nightly).

## D796. A sync that stops is reported and replaced (chat-ng, 2026-11-25)

Back to a tab after a while (Dia, v0.17.2), Clément saw no new message while his phone had notified them; a message he sent showed and vanished; a reload showed it all. Measured in the code: the sliding sync loop of matrix-js-sdk can end for good without a word. Whatever throws while it reads a response (extensions, room data, the Complete listeners) is outside its `try` (`node_modules/matrix-js-sdk/lib/sliding-sync.js`, `start`, lines 465 to 560); the rejection reaches `client.js:637`, which logs it with `logger.info`, and `quietLogger` dropped every info. The screens then stop updating while the sends still work. A loop can also hang on an await. Besides, a shared worker frozen with the tab was probed at boot only (`reloadIfWorkerDead`, session.tsx).

- **Report**: `quietLogger` sends « Sync startup aborted with an error: » to the sink of the SDK errors as an error, with the class (and errcode, status of a server error) of what ended it, never its message; every other info stays silent.
- **Detection** (`watchSync`, `src/adapters/matrix/syncWatch.ts`, set by `startMatrixChat` before the sync starts): the rejection of the loop of `start()` is `loop-ended` (a loop that resolves is a stop asked by the client, never told); `no-response` when for `SYNC_STALL_MS` (120 s: the long poll of 30 s, the 10 s buffer of the SDK and a margin) no Lifecycle event came (`RequestFinished`, with or without an error, and `Complete`) and the loop sent no new request. Told once. A network failure is no stall (chosen for this fix, not asked): the SDK fires `RequestFinished` only for an error with an HTTP status; a connection error fires nothing and is retried every 5 s, so each new request counts (`pendingReq`, a private field of the SDK; renamed, offline would fire it). A check that comes more than 10 s late (the tab or the worker was frozen) starts a new period.
- **Recovery**: the session tells it (`session.subscribeSyncStopped`); the worker reports once `area: 'worker'`, `operation: 'sync-stopped'`, `cause.errorClass` `SyncLoopEnded` or `SyncNoResponse` (no id), marks the client to be replaced (`isBroken`, the path of D781) and sends `'sync-stopped'` to the tabs of that account only. The page reloads as for `'store-closed'`: the report flushed first, after the call of the tab, one window of 10 minutes for both (`reloadForClosedStore`). The next `control.start` of the account replaces the client by a fresh one, once; a late sign of the replaced client is ignored.
- **Frozen worker**: each time the tab shows again (`visibilitychange` to visible), the page asks the worker what it runs (`runningWithin`, 5 s); no answer is the recovery of the boot (`probeWorkerOnShow` of `deadWorker.ts`: the page must reach the server, once per tab session by its recovered mark, a new worker generation and one reload).
- **Limits**: a page that runs the client itself (no shared worker) does not watch its sync. The cause of Clément's case is not proven (a stopped loop, a frozen worker, or neither): the report will tell, and leaves only with the consent to error reporting. A stopped sync inside 10 minutes of a reload for a closed store or a stopped sync does not reload. A response the client takes more than 120 s to read (a large catch-up after a long sleep) counts as a stall: the client is replaced, at most once in 10 minutes.
- No e2e: the runner cannot make the SDK loop throw nor freeze the shared worker.
- `src/adapters/matrix/syncWatch.ts`, `quietLogger.ts`, `startMatrixChat.ts`, `src/app/matrixSession.ts`, `matrixWorker.ts`, `trackJoins.ts` (moved out of the worker for its 300 lines), `deadWorker.ts`, `session.tsx`; specs `syncWatch.spec.ts`, `quietLogger.spec.ts`, `matrixWorkerStoreClosed.spec.ts`, `sessionStoreClosed.spec.tsx`.

## D797. An Activity row of a message in a thread opens its thread (Clément, 2026-11-25; completes D3)

On chat-ng, a row « mentioned you » whose message was a reply in a thread opened the room at `?event=<reply>`: the main timeline does not hold a reply of a thread, so nothing opened, nothing was highlighted.

- A mention, or a reaction on a message of the user, read from a reply in a thread carries the root of its thread (`threadId`, `threadOfReply` of `src/adapters/matrix/threadRoot.ts`, the rule the pins already used); its row opens `/rooms/:roomId?thread=<root>&event=<id>`: the window of the thread, scrolled to the message and highlighted, as a pin does (D3, `messageTarget` of `src/domain/message.ts`, shared with `pinnedLink`). Any other row is unchanged (`?event=` alone in the main timeline).
- Also seen: the room showed no message newer than 09:57 until a reload. Ruled out as a cause: the jump to a reply of a thread; `/context` returns no main timeline for it and the view stays on the latest messages, held or not, in the clear or encrypted (`threadReplyJump.integration.spec.ts`). Most likely the stopped sync of D796, not proven.
- `src/adapters/matrix/readActivity.ts`, `MatrixPins.ts`, `threadRoot.ts`, `src/domain/activity.ts`, `activityFeed.ts`, `message.ts`, `src/ui/ActivityScreen.tsx`, `pinnedLink.ts`; specs `readActivity.threadLink.spec.ts`, `activityFeed.spec.ts`, `ActivityScreen.spec.tsx`; e2e `activity-thread-link.e2e.ts` (nightly).

## D798. No pinned band during a call (Clément, 2026-11-25)

- **What**: while the user is in the call of the room on screen (`useIsCallInRoom`), the band of its pinned messages above the conversation is not drawn; it comes back when they leave the call. The pins of a thread window keep their band.
- **Why**: Clément, 2026-11-25: in a meeting the band takes room above the call and the conversation for nothing.
- A call detached to its floating window (D571) or popped out of the tab (D618) no longer shows beside the conversation: the band of the room is drawn again.
- `src/ui/ChatPaneTop.tsx` (`isInCall`), `ChatPane.tsx`; spec `ChatPane.spec.tsx`; e2e `pinned-bar-in-call.e2e.ts` (nightly).

## D799. « Move to thread » on any message of the user, into a thread chosen (asked by Clément, 2026-11-25; updates D771)

Asked whether to widen it « to any of your messages, choosing the thread », Clément: « Oui je pense ». D771 offered it on a reply alone; a message that quotes nothing had no thread to go to.

- **Offered** on any message of the user of the main timeline, a reply or not, sent, readable, not a notice nor a poll, with no thread of its own, where the user may write and delete (`canMoveToThread`, which no longer asks for `m.in_reply_to`). Same place in the « … » menu as D771. Still never on the message of someone else.
- **Two paths**: a reply whose quoted message still stands moves at once into the thread of that message, as D771 does (`movesWithItsQuote`). Any other message, a reply to a deleted message too, opens the dialog « Move to thread ».
- **Dialog**: the threads of the room, most recently active first (`app.threads.fetchChannelThreads`, the query the room already reads), each with its first line, the author of its root and its number of messages; a thread rooted on the message itself is left out. Choosing one copies the message at the end of that thread with the copy rules of D771 (text as last corrected, files as they are, no quote, mentions dropped), deletes the original, then opens the thread. A loading state, « No threads in this conversation » when there is none, an error with « Retry » when the threads cannot be read; The close cross of the title, Escape or a click outside move nothing, and the focus goes back to the « … » of the message; the empty state is the shared `EmptyState`. A twake-mui dialog, so on the overlay of Twake Space inside the frame (D111).
- **Failure**: as D771: a failed copy deletes nothing (toast); an original that cannot be deleted still opens the thread chosen and says so.
- **Limits**: the author of a root older than the loaded history of the room is not shown (only the count). The list is the threads the client knows for the room, as the threads of the room info.
- Analytics unchanged: `message_moved_to_thread`, `message_move_to_thread_failed`, with neither the thread nor the text.
- `MessageSender.saveCopyToThread(roomId, messageId, threadId?)` (port, `MatrixMessageSender`, fake), `app.messages.moveToThread(roomId, messageId, input, threadId?)`, `src/domain/moveToThread.ts`, `src/ui/moveToThreadItem.tsx`, `src/ui/MoveToThreadDialog.tsx`; specs beside them, contract `MessageSender.contract.ts`, `e2e/tests/move-to-thread.e2e.ts` (nightly).

## D800. The thread of a message is a « comments » row at the foot of its bubble (asked by Clément, 2026-11-25; updates D3 and D485)

Clément gave the Figma mockup of the thread under a root message (Twake [Matrix], node 40528:50848, row 40528:51342): the card under the bubble becomes one row at the very foot of the bubble, under the time, edge to edge, a line above it. It shows the faces of the people who replied (three at most, 24 px, the most recent first, each once), the thread icon `lin_thread` of the mockup and « N comments » (« N commentaires ») in the primary colour. The last reply, its author and its age are no longer shown (D485 kept them). Unread stays said and drawn (a dot and the hidden « N unread messages »), as does « resolved » where it is passed.

- The faces are the senders of the replies the client holds (`ThreadSummary.repliers`, read in `readThreadSummaries`): the summary of an `m.thread` relation gives the count, the latest event and whether the user took part, not the list of who replied. Risk: an old thread whose replies are not loaded shows fewer faces than it has people; the count stays the server one.
- `ds/ThreadCard` (the row), the `thread` slot of `ds/MessageBubble` (after the time, out to the edges; with reactions the bubble keeps its 12 px under the row, the pill never covers the faces), `AvatarStack` gains `overlap` and `ringColor`, the `Thread` icon in `ds/icons.tsx`, key `chat.commentCount` (replaces `chat.messageCount`).
- Specs: `ThreadCard.spec.tsx`, `readThreadSummaries.repliers.spec.ts`, `MessageItem.threadRow.spec.tsx`; e2e `threads`, `others-edits`, `thread-window` (nightly).

## D801. A thread answers a message with its quote, and shows who has seen its replies (Clément, 2026-11-25; reverses the thread rule of D88; completes D470, D3)

In a thread window, the menu of a message (right click, « … ») and its hover had no « Reply »: replies of a thread had no quote (D88). And the avatars of « Seen » (D470) showed under the messages of the room only, never in a thread.

- **Reply**: in a thread, where the user may post (the rule of the room, `mayPostIn`: unknown level = allowed), « Reply » is in the menu and on the hover, as in the room. The composer of the thread shows the same reply bar; the reply goes into the thread with `m.in_reply_to` and `is_falling_back: false` (Matrix spec, « Replies within threads »; the SDK sets them), the quoted author mentioned as in the room. Its bubble shows the quote. A file or a Drive link sent during that reply answers it too (D88, now in threads). Without a quote, the reply keeps the fallback of the spec (`is_falling_back: true`, the last reply). Tracked: `thread_reply_sent.isReply`.
- **Seen**: each joined member other than the user (not ignored) shows under the newest reply of the thread they have read (thread receipts, `hasUserReadEvent`), left out when that reply is their own, as in the room. Never on the root: that is the room's. Same style setting as the room (avatars or ticks, D470). A receipt redraws the open thread.
- `src/ui/ThreadConversation.tsx`, `useConversationUploads.tsx`, `src/application/useCases/threads.ts`, `src/adapters/matrix/MatrixMessageSender.ts`, `messageReaders.ts` (`lastThreadReadersOf`), `readMessages.ts`; specs `RoomsScreen.threadReply.spec.tsx`, `MatrixMessageSender.threadReply.spec.ts`, `readMessages.threadSeen.spec.ts`, contract `MessageSender.contract.ts`; e2e `thread-reply.e2e.ts` (nightly).

## D802. Feedback of 2026-11-25: no Profile row, every list on the margins of the chat list, album menus by long press on touch (asked by Clément, 2026-11-25; completes D634, D191)

- **Settings**: the « Profile » row is gone: the block of the user at the top (picture, name, id, chevron) opens Profile, and shows it is the page on screen (`aria-current`, the selected grey) as a row does. `/settings/account` stays, and the first section of a wide screen. The block takes the inset of the rows, its chevron in line with theirs.
- **Lists of the other tabs** (Contacts, Activity, the chats of the Create flow): the content of a row 24 px from the edges of the list, as a conversation of the room list (8 px in, 16 px padding); the line between two rows with an avatar is the one of the room list, from the start of the name to 24 px from the right (`ROW_LINE`, shared by `RoomRow` and `ListRows`); a row without avatar draws it across its content. Contacts and Activity keep the scrollbar gutter of the room list. A tester saw the margins differ and the content jump between tabs on a phone.
- **Album on a touch screen**: the menu of a tile no longer shows on every tile at once (it stayed on screen); a long press on an image opens the menu of that image at the finger, as on a message (D634). One press opens one menu: of nested watched elements, the innermost takes it (`watchLongPress`).
- **Submenus of the message menu** (« Seen », « Reactions »): where neither side of the menu has room (a phone), the submenu slides over the menu, 8 px inside the screen, instead of leaving it.
- **Reactions on a tile**: no plate under the pills, already opaque; the « +N » alone gets the paper.
- `src/ui/SettingsScreen.tsx`, `src/ds/SettingsList`, `src/ds/ListRow`, `src/ds/RoomRow`, `src/ds/HoverActionItem`, `src/ui/ContactsScreen.tsx`, `ActivityScreen.tsx`, `ContactSections.tsx`, `ChatRows.tsx`, `src/ds/AlbumGrid`, `src/ui/watchLongPress.ts`, `MessageItem.tsx`, `src/ds/MessageToolbar`; specs `SettingsScreen.profileEntry.spec.tsx`, `ImageAlbum.longPress.spec.tsx`; e2e `settings-profile-album-touch.e2e.ts` (nightly).

## D803. A preview of the Markdown in the composer, and the block formats after « / » (asked by Clément and Quentin, 2026-11-25; updates D35, D675)

Clément was asked for a preview of the Markdown from the field itself: an eye button that renders « Salut **ça va** ? » in place. Quentin asked for a menu of blocks after « / », as in BlockNote or Notion. Both keep the Markdown as the model of the composer (D35): the eye changes what the field shows, « / » writes Markdown.

- **Eye**: an icon button « Preview » (FR « Aperçu »), after « Aa » in the compact row and last in the classic formats bar, pressed (primary) while on, disabled while the text is empty. On, the field shows the message read-only as its bubble will (`RichText` of `markdownToHtml`); the eye again, or a click on the preview, goes back to the text, unchanged, the caret at its end. Send works from the preview; a send turns it off. Its state is not kept.
- **Raw mode unchanged**: code blocks stay cards and inline code a chip (D35, D332); only the other marks show their Markdown.
- **« / »** at the start of a line, outside a code block, offers Code block, Quote, Bulleted list and Numbered list, filtered by what follows the « / ». At the start of the message, the commands of the bots (D27) follow them in the same list. A pick removes « /… » and applies the format as its button does: the code block opens its card. Nothing is sent. The lists, out of the compact row since D675, come back here only.
- **Not taken**: BlockNote, a block editor on ProseMirror whose Markdown export loses information, would replace `MarkdownField` and break D332 (no editor library). An editable preview that hides the marks except under the caret is left for later.
- `markdownToHtml` moves to `src/domain/markdown.ts` (pure): the screens may read it, never an adapter.
- Analytics: the eye is a click captured by its test id; a format picked after « / » sends `text_formatted` as its button does.
- `src/ds/Composer/` (`Composer`, `ComposerBar`, `ClassicBar`, new preview and « / » hooks), `src/domain/markdown.ts`, `src/ui/ConversationComposer.tsx`; specs `Composer.preview.spec.tsx`, `Composer.slashFormats.spec.tsx`, `markdown.spec.ts`; e2e `composer-preview.e2e.ts` (nightly).

## D804. The reactions share the band of the time: no empty line at the foot of the bubble (asked by Clément, 2026-11-25; updates D746, D782)

Clément: the time took a whole line and the reactions another one under it, with a void between them.

- **Rule**: the bubble keeps the same bottom padding with or without reactions (8 px, 6 px compact); the 12 px D746 added are gone. The pills are in the last row of the bubble (`MessageFoot`), on its left, 12 px in from its corner, still straddling its foot (12 px over it, 12 px under it); the time and the ticks stay on the right of that row, inside the bubble. Own messages too: their pills move from the right to the left.
- **With a thread row** (D800): the time row keeps the time alone; the pills come under the thread row, on its left, still straddling the foot of the bubble, which keeps 12 px under the row so that they never cover its faces.
- **Room**: the pills are in the flow of the row, so the bubble widens to hold them beside the time and never covers it; too narrow for both, the row wraps in reverse (`wrap-reverse`): the time goes above the pills. The row of the bubble keeps 16 px under it for the 12 px that hang and the 4 px after them.
- **Reason**: the request above; the band under the time looked empty.
- **Risk**: on a short message the bubble now widens when a reaction comes (D746 kept its width and grew its height). The first reaction still moves the list down by 16 px, the place of the pills under the bubble, 12 px less than before.
- `src/ds/MessageBubble/MessageBubble.tsx`; spec `MessageBubble.spec.tsx`; e2e `message-stable.e2e.ts` (nightly).

## D806. The call card is the root of the call thread, with Join; a slow caller clock still rings (asked by Clément, 2026-11-25; updates D105, D577, D682; deviation from MSC4075, D418)

Asked by Clément: in a channel the call left two items, the root of its thread (« Meeting started at … ») and, apart, a call bubble « Missed » that turned into « Incoming » with a duration once he joined. He wants one card, the root message of the thread, with « Join » while the call goes on, then « Missed » if he never joined, or « Incoming » with the duration if he did. And he got no ring for that call: no banner, no notification in the browser, nothing on the phone.

- **One card.** The root of D105 carries its call (`Message.call`), with the summary of its thread under it: `withCallCards` (`adapters/matrix/callCard.ts`), the one place of the rule, called by `readCallCover`, so `readMessages`, `readMainState` and `readActivity` read the same. The line of D682 or the ring of D577 of that call is no longer listed apart; its unread, its mention and its Activity row move to the root.
- **Root and call.** A root belongs to the ring its sender sent within 30 s of it, in either order (the root goes out about a second before the ring). A root with no such ring, a redacted root, a direct room or a voice room draw as before.
- **While the call goes on** (anyone is in the call of the room, and no later call started): the card says « Ongoing », incoming for the others, outgoing for the caller, and has « Join » for a reader not in the call. « Join » opens the screen before the call, as the call button of the header does (`usePreCall`). The line the caller writes when leaving does not end it: the others may stay.
- **Once it is over**: missed for one who never joined, incoming with the duration of D682 for one who did, outgoing answered or canceled for the caller. A call with neither line nor missed ring leaves the plain root.
- **Missed, in a channel, once the call is over** (or a later call started), no longer at the end of the ring: no « Missed » beside a « Join ». A long meeting tells its missed call at its end. Direct rooms keep D579: the end of the ring.
- **A slow caller clock.** The real case (matrix.linagora.com, 2026-11-25): the ring had `sender_ts` 09:29:46.4 and reached the server at 09:30:59.1, the clock of the caller being 72 s slow (her `answered_ts` and `ended_ts` lag the server by the same 72 s). Its lifetime of 60 s counted from `sender_ts`, as MSC4075 says, so it was over on arrival: every client dropped it, and the inference showed « Missed » at once while the call went on. `readRing` now counts the lifetime from `origin_server_ts` when `sender_ts` lies more than 20 s before it; a `sender_ts` ahead keeps `min(sender_ts, origin_server_ts)`; the cap of 120 s stays.
- **Deviation (D418).** MSC4075 measures the lifetime from `sender_ts` and falls back to `origin_server_ts` only when `sender_ts` is later (as matrix-js-sdk, `getCallNotificationExpiry`, 20 s). Its own rationale is clock drift between clients and servers (« falling back to origin_server_ts only on larger deviations »). Risk: a ring held back by its sender more than 20 s rings from its arrival, for at most its lifetime; the banner still needs the call on.
- **Limits.** The push worker (`public/push-display.js`) keeps the rule of MSC4075: the push carries no `origin_server_ts`, so a closed tab still drops such a ring. Other clients (Element, the mobile app) drop it too: the fix there is the clock of the caller. The phone rings as a call only with CallKit/PushKit in the mobile app (twake-on-matrix), which has neither. A call started by another client without a root within 12 h of an earlier one shows that root « Ongoing » (D105's known limit).
- Analytics: no new event; « Join » is a control captured by its test id (`call-line-join`).

## D807. The eye of the preview in the top right corner of the field (asked by Clément, 2026-11-25; updates D803)

Clément: « L'oeil doit être dans le coin en haut à droite au-dessus du bouton bleu d'envoi ».

- The eye of D803 leaves the row of tools (after « Aa ») and the classic formats bar: it sits at the top right of the row of the text, inside the field: above the blue Send button in the compact layout; under the formats bar in the classic one, whose Send is outside the field. It takes its own room beside the text, which never runs under it.
- It stays in that place while the preview shows, so the field does not move when it is turned on or off.
- Nothing else of D803 changes.
- `src/ds/Composer/Composer.tsx`, `Preview.tsx`, `ComposerBar.tsx`, `ClassicBar.tsx`, `FormatToolbar.tsx`; spec `Composer.preview.spec.tsx`; e2e `composer-preview.e2e.ts` (nightly).

## D809. Smaller faces and label on the row of a thread (asked by Clément, 2026-11-25; updates D800)

Clément: « les avatars sur la ligne des threads […] doivent être plus petits », on the web and in the mobile app (twake-on-matrix).

- The faces of the people who replied, on the « N comments » row at the foot of a thread root, are 20 px instead of 24 px. The rest of D800 holds: three at most, the most recent first, the 2 px overlap and ring, the 24 px thread icon, the label.
- The label « N comments » follows the text size of the settings (D261) and sits 2 px under the message body: `rem(13)` on a `rem(18)` line (body `rem(15)`), the size of the reaction chips. It was a fixed 14 px. Clément: « faut que ça soit de la même taille que tout le texte de l'app et paramétrable depuis les settings, voire 1 ou 2 plus petit ».
- `src/ui/MessageThreadCard.tsx`, `src/ds/ThreadCard/ThreadCard.tsx`; specs `MessageItem.threadRow.spec.tsx`, `ThreadCard.spec.tsx`, `src/app/textScaleThreadCard.spec.tsx`. The e2e `threads` keeps checking the row; the size is checked by the unit spec.

## D810. The meetings of a room: a section of its info, kept as state (asked by Clément, 2026-11-20 and 2026-11-25; lot 3 of « Meetings in Chat », completes D769)

The plan of « Meetings in Chat » (`docs/meetings-in-chat-plan.md`, lot 3, « Encrypted rooms » decided by Clément on 2026-11-25): a channel or a direct room keeps the meetings it is about, under its tiles.

- **Where**: the info pane of a room (not a space), a section « Meetings » under the pinned messages: the next three meetings not yet ended, the soonest first (date tile of the card, title, when, in the zone of the reader), « See all » when the room has more than it shows (every meeting, ended ones too, a view of the pane closed by « Back »), and « Associate a meeting » for who may change them, only where the form of Twake Calendar shows in Chat (`meetingScheduler`). No section when there is nothing to show nor to do.
- **Associate**: « Associate a meeting » is the flow of « Schedule a meeting » (D672, `useScheduleMeeting`): the event created goes to the room as its card (D769) and is associated. « Associate with the room » in the « … » of a card already in the room associates it without a new message; not offered when a meeting of the same Calendar uid is already associated.
- **The « … » of a meeting**: « See in your Calendar » (a link on the origin of Calendar only, as the card), « Share in the room » (the card sent again, as written by who shares it) and « Remove », both for who may change the meetings: in an encrypted room a share moves the pointer, a state write (Clément, 2026-11-25: « a moderator sends the meeting again »).
- **Storage**: one state event per meeting, `app.twake.chat.meeting` (the name of the key of the card: one meeting, one shape), its state key a random opaque id (`crypto.randomUUID`), never the uid of Calendar nor an event id. In a room in the clear its content is the meeting as the card carries it (`toMeetingContent`, no e-mail): the uid of Calendar is in it, as in the card of D769 already, so nothing new is exposed. In an encrypted room it is `{ "event_id": "$…" }`, the encrypted card that holds the meeting, as `m.room.pinned_events` points to messages. Removed: an empty content. Sliding sync asks for every key (`REQUIRED_STATE`).
- **Client rules**: only the event the state points to counts, read as first sent (`getOriginalContent()`: matrix-js-sdk applies an edit to `getContent()`). A target redacted, missing or not decrypted shows « Details unavailable », still removable, as the spec allows for pins. A target not decrypted is read again when the SDK decrypts it once its keys arrive (unlike the pins).
- **Who may**: who may send that state event (`maySendStateEvent`): `state_default` unless the room names the type, enforced by the server; in a direct room both people (its preset `trusted_private_chat` gives the invitee the level of the creator). A public room may have them too: they are its state, readable as its other state.
- **Share again**: a member who joined after the card was sent may hold no key for it (a `restricted` join has no inviter, `invited`/`joined` history never shares it): a moderator sends it again, a new card and a new pointer. No automatic resend on each join, which would fill the timeline.
- **Matrix spec (D418)**: no deviation: a custom state type under `app.twake.*`. MSC4496 and MSC4569 set aside as in D769; MSC4362 (encrypted state) set aside: open, and it encrypts the whole state of a room (name, topic, pins), which breaks the readers of state in the clear (bots, the harness, other clients).
- **Not in v1**: « Pick from my calendar » and recurrence (both done since: D901), reading the meeting again in Calendar for its changes (endpoint and CORS unknown: the section shows the meeting as associated), the reminders at the time of a meeting (lot 4).
- Analytics: `meeting_associated` (`source`: `new` or `card`), `meeting_associate_failed`, `meeting_shared_again`, `meeting_share_failed`, `meeting_removed`, `meeting_remove_failed`, `room_meetings_opened`.
- `src/domain/roomMeetings.ts`, `src/adapters/matrix/MatrixRoomMeetings.ts` (with `roomEventFinder.ts`, shared with `MatrixPins`), `ChatRepository` (`fetchRoomMeetings`, `saveNewRoomMeeting`, `saveRoomMeeting`, `saveMeetingShared`, `saveMeetingRemoved`; contract `ChatRepository.contract.ts`), `app.meetings` (`src/application/useCases/roomMeetings.ts`), `src/ui/RoomMeetings.tsx`, `src/ui/RoomMeetingRow.tsx`, `src/ui/useMessageActions.tsx`; specs beside them, `e2e/tests/room-meetings.e2e.ts` (nightly).

## D812. Every emoji of the picker has its name after « : » (asked by Clément, 2026-11-25)

Clément: « tous les emoji disponible dans l'app doivent etre accessible via :: par exemple :clown: n'est pas dans la commande :clown: mais il est dans le selecteur ».

- The names after « : » were a table of about 70 written by hand. Every emoji of the picker (the English data of emojibase, groups of the picker, drawn by the device) now has its names: those of GitHub (gemoji, `emojibase-data/en/shortcodes/github.json`) then those of emojibase (`shortcodes/emojibase.json`), which together cover the 1 923 emojis; a name is taken once.
- The hand table stays first: `:smi` still offers 😃 then 😄, and it is the only list until the full one arrives.
- Each emoji shows once in the list, under its best name (👍 has `thumbsup`, `+1`, `thumbs_up`).
- The names are a chunk of their own (with the English data of the picker), loaded at the first « : » typed; the list counts them from the next keystroke. A load that fails is tried again at the next « : ».
- `src/domain/emojiShortcode.ts` (`buildShortcodeTable`, `matchEmojis`), `src/ui/emojis.ts` (`loadShortcodes`); specs `emojiShortcode.spec.ts`, `emojis.spec.ts`; e2e `chat.e2e.ts` (nightly).

## D814. The Drive picker shows the skeleton of Drive while it loads (Crash--, CTO, 2026-11-25; completes D36)

While the picker loads, the dialog of Drive (D36) shows `DrivePickerSkeleton` of `@linagora/twake-app-skeleton/drive`, the one Twake Calendar shows: the Drive logotype, the toolbar and rows of files, until `onReady`. The close button of the dialog stays over it; the box of the picker is `aria-busy` meanwhile.

- `IntentDialog` takes a `placeholder`, drawn over the service as a sibling of the box cozy-interapp fills; `useDrivePicker` passes the skeleton until the picker is ready. Mail compose and the meeting form pass none.
- Spec `useDrivePicker.spec.tsx`; e2e `drive.e2e.ts` (nightly).

## D817. The eye of the preview is a setting, beside the other tools (asked by Clément, 2026-11-25; reverses D807, updates D803)

Clément: « L'œil de preview du markdown […] désactivé par défaut, le mettre dans les options de personnalisation », then « je le veux à côté des autres boutons » and, after #1444 was merged, « on maintient la décision de le mettre avec le reste ».

- The eye is hidden by default. A switch « Markdown preview » (« Aperçu Markdown ») in Settings › Appearance, under the composer style, shows it. It is a choice of the device (`markdownPreview` of the display preferences, only `true` turns it on), not of the account. Turning it off during a preview gives back the text as typed. Not in the Personalize dialog of the first visit: a new step would show it again to everyone.
- Place: in the row of the tools of the composer, right after « Aa », before the emoji (as D803). In the classic layout, after the formats bar; on a phone, where that bar is absent, the classic layout has no eye (as D803). The top right of D807 goes.
- Tracked by `display_setting_changed` with `setting: 'markdown_preview'`.
- `src/ui/displayPreferences.ts`, `AppearanceSettings.tsx`, `ComposerStyleSetting.tsx`, `ConversationComposer.tsx`, `src/ds/Composer/Composer.tsx`, `ComposerBar.tsx`, `ClassicBar.tsx`, `Preview.tsx`; specs `displayPreferences.spec.ts`, `AppearanceSettings.markdownPreview.spec.tsx`, `Composer.preview.spec.tsx`, `markdownPreviewDocs.spec.ts`; e2e `composer-preview.e2e.ts` (nightly).

## D820. « Reload » of the new version dialog opens the Release notes room (asked by Clément, 2026-11-25; updates D744)

> « Cette dialog peut être plus large, au moins x1.5, cette dialog doit afficher 4 points importants, faut retirer le Pas maintenant, et après rechargement ils doivent arriver sur la page de Notes de release. Et si ils sont pas dedans, ils doivent avoir la preview du salon avec le bouton pour rejoindre »

- **Dialog** (`@linagora/twake-react-new-version`, twake-libs #93): 720 px wide instead of 480, still a small dialog on a phone; « Reload » alone, « Not now » removed. Escape and a click outside still decline the build for the tab.
- **Notes**: `release-notes.json` holds the 4 points that matter most; the whole note stays in the Release notes rooms.
- **Landing**: `RELEASE_NOTES_ROOM` (run time, `!id:server` or `#alias:server`) names the room of the deployment. « Reload » loads `/rooms/<room>?via=<server of the room>` (`releaseNotesTarget`); a user not in it gets its preview and « Join » (D581). Without it, and inside Twake Space (`/embed/`, whose frame keeps its one room), the page reloads in place.
- **Matrix spec** (D418): no deviation, a room link with `via`.
- **Risk**: a deployment without `RELEASE_NOTES_ROOM` keeps the plain reload; a private room previews as « private or missing ».
- `src/app/config.ts`, `src/domain/releaseNotes.ts`, `src/ui/RoomsScreen.tsx`, `docker/40-twake-env.sh`, `docs/deploy.md`, `docs/release.md`; e2e `new-version.e2e.ts`.

## D821. A setting pops a call out into its window as soon as it starts (asked by Clément, 2026-11-25; completes D618, D619)

> « Dans les options de personnalisation faut aussi ajouter le décrochage auto des visio dans une fenêtre séparée, si c'est activé (pas par défaut) dès qu'on lance un appel ça décroche la fenêtre »

- **Setting**: Settings › Personalization › « Calls » › « Pop calls out into a window » (`popOutCalls` of `twake-chat.display`), off by default; hidden where the browser has no Document Picture-in-Picture (`canPopOutCall`) and inside Twake Space. Counted as `display_setting_changed` / `pop_out_calls`.
- **When on**: the click that starts or joins a call (pre-call screen, voice room row, « Answer » of a ring) asks for the window of D618 within that click, since the browser requires a user gesture; `PipCall` fills that same window once the call is up. One pending window at a time (`popOut.ts`); it closes when the join fails or the ring ended.
- **Not popped out**: an answer from the system notification (no gesture: the call stays in the page, D618's tab switch still applies), inside Twake Space, the `meetIframe` frame (D657). A refused window leaves the call in the page.
- **Matrix spec** (D418): not concerned, a preference of the device.
- **Risk**: a slow first click may lose the gesture on some browsers; the call then stays in the page.
- `src/ui/calls/popOut.ts`, `src/ui/calls/useJoinCall.ts`, `src/ui/calls/PipCall.tsx`, `src/ui/AppearanceSettings.tsx`, `src/ui/displayPreferences.ts`; e2e `calls.e2e.ts`.

## D822. The « + » of a space opens Create for that space (asked by Clément, 2026-11-25; updates D2b, D187)

> « Quand on hover un Space, on clic sur le + ca fait créer un space mais au clic ça devrait ouvrir le process de création »

- The « + » shown on hover of a space row of the room list (top-level spaces, as before) is « Add to <space> » / « Ajouter dans <space> ». It opens the Create page (`createHubPath(pathname, spaceId)`, `?parent=`), titled « Create in <space> », instead of the « New space » form (D2b's « Add subspace »).
- The four kinds (group, feed, space, broadcast) open their form with that space chosen. No contacts and no search there: a direct room is never in a space. A space not known yet keeps the plain « Create » title. Inside Twake Space, the same under `/embed/`.
- **Matrix spec** (D418): unchanged, the new room still goes in with `m.space.child` / `m.space.parent`.
- **Risk**: none beyond D187.
- `src/ui/createPath.ts`, `src/ui/CreatePage.tsx`, `src/ui/RoomList.tsx`, `src/ui/RoomListRow.tsx`; e2e `space-tree.e2e.ts`.

## D823. Feedback of 2026-11-25: link pills, orange own mention, Markdown preview cards and alignments (asked by Clément, 2026-11-25; updates D803, D817)

- **Links, e-mails, phone numbers** of a bubble are pills with an icon (link, envelope, phone), the shape and blue of the mention pill, stronger on hover, never underlined (choice « B » of the mockups). The icon is a `::before`, so the HTML of formatted messages gets it too; the accessible name stays the text. `src/ds/RichText/linkPill.ts`.
- **Own mention**: a pill naming the reader is orange (`warning` palette, darkened in light to reach AA: 5.6 / 4.9 on received / own bubbles light, 6.1 / 5.2 dark), the others stay blue, as Discord does. `RichText` takes `ownUserId`.
- **Author**: the round avatar is never underlined on hover; the name is no longer underlined either and takes a stronger blue (`primary.dark` light, `primary.light` dark; choice « A »).
- **Markdown preview** (D803, D817): its switch becomes two cards « Off » / « On », each with an inert composer showing what it does.
- **Room list**: the time has the size of the line under the name (13 px, 11 px dense).
- **Members**: the role badges line up at the right edge; the ban / remove actions float over the end of the row on hover or focus instead of keeping their place (on touch screens they stay in the row).
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: the link icons are copies of `@linagora/twake-icons` 3.0.0 paths; a redraw there needs a copy here.

## D825. Contacts and Activity rows have the pill of the room list (asked by Clément, 2026-11-26; completes D205)

Clément: « Les hover dans activity et contact doivent avoir le même hover et border radius que dans chat list. » The hover and selected fill of these rows was a square block, 8 px in, while a row of the room list is a pill of 12 px.

- **Rows**: `ListRowButton` takes the corners of the room row, one constant for both (`ROW_PILL` of `ds/RoomRow`). Every list drawn with it follows: Contacts, Activity, the chats of a folder, « Move to thread ».
- **Colours**: unchanged, they were already those of the room list (D230).
- `src/ds/RoomRow/RoomRow.tsx`, `src/ds/ListRow/ListRow.tsx`, `src/ds/ListRow/ListRow.spec.tsx`.

## D826. A translated message is upright, its way back beside the time (asked by Clément, 2026-11-26; updates D588, D617)

Clément, on a mock: the translation in italics with a row « Translated by Scribe · Show original » under it weighed on every translated bubble, more so with the automatic translation, where a whole room carried it.

- **Text**: the translation is upright, as any message.
- **Mark**: in the row of the time, before it (pin, « edited », mark, time, ticks): the icon of the Scribe (the one of the composer, in the same primary blue, as the word; Clément, on the mock) and « Original », one button named « Translated by Scribe · Show original », its tooltip too. It brings the original back, as before (D617: that message is not translated again by itself).
- **Scribe**: « Translated by Scribe » leaves the bubble: the product is never a line in it. It is named (Clément, 2026-11-26) in the menu entry (« Translate with Scribe »), the tooltip of the mark, also its accessible name (« Translated by Scribe · Show original »), the working status (« Scribe is translating… »), the icon of the mark and the title of the setting (« Automatic translation by Scribe », whose help quotes the menu entry).
- `MessageBubble` takes a `beforeTime`; `src/ds/MessageBubble/TimeMark.tsx`, `src/ui/MessageTranslation.tsx` (`OriginalMark`), `src/ui/MessageItem.tsx`, `scribe.original`, `scribe.originalTooltip` and `scribe.translateWith` in the locales.

## D828. The weekly snapshot tells « Pop calls out into a window » (asked by Clément, 2026-11-26; completes D824, D821)

D824 says the `settings_snapshot` event carries every option of Settings › Personalization. D821 added « Pop calls out into a window » (`popOutCalls`) there the same day, and the two pull requests crossed (#1461, #1464): the snapshot never told it, and the fixture of its spec broke the typecheck of `main` (fixed in #1472).

- **Behaviour**: `settings_snapshot` carries `popOutCalls: boolean` (`SettingsSnapshotEvent`, `buildSettingsSnapshot`, `docs/analytics.md`).
- **Check**: `settingsSnapshot.spec.ts` keeps a table typed `Record<keyof DisplayPreferences, …>` that names how each option is told, or why it is left out (`statusPreset` alone, D805). A new option of `DisplayPreferences` breaks the typecheck until it is named there, and a named option the snapshot does not carry fails the spec. `snapshotDocs.spec.ts` fails when a field of the event is missing from `docs/analytics.md`.
- The comments that still said « D??? » for D821 now say D821 (`popOut.ts`, `useJoinCall.ts`, `displayPreferences.ts`).
- **Risk**: none for the user; past snapshots have no `popOutCalls`, so the weekly report reads it as unknown before this version.

## D829. A deleted message is one quiet line (asked by Clément, 2026-11-26)

A deleted message drew « Message deleted » in italics, then its time and, for the user's own, the send or read tick under it: an empty message took more room and drew more attention than a real one. Chosen by Clément among three mockups (option A).

- **Behaviour**: the bubble holds one line: a ban icon (decorative), « Message deleted » upright in the secondary text colour, and the time beside it. No clock nor tick, and the accessible name says neither « Sent » nor « Read ». A pin and a thread card stay. Unsupported, unreadable and hidden-GIF notices stay in italics, their title now in the secondary text colour (the `color` prop that asked for it was not applied). A reply quoting a deleted message is unchanged, as is the room list.
- **Code**: `Notice` takes an `icon` (upright line); `MessageBubble` takes `isOneLine` (time beside the content, no reactions: a redacted event has none).
- **Choices made without Clément**: the bubble keeps its normal ground (the mockup drew a dimmer one); the icon is 14 px; at 320 px the time goes under the words rather than being clipped.
- **Risk**: the secondary text on a bubble is under 4.5:1 (about 3.5:1 in light), the palette of twake-mui untouched (D245).
- `src/ds/Notice/Notice.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`, `src/ui/MessageItem.tsx`; e2e `e2e/tests/message-deleted.e2e.ts`.

## D830. A bare address stays on one line in its pill (asked by Clément, 2026-11-27; updates D823)

Clément, on a long Figma address: the pill wrapped over two lines and left its icon alone at the end of a third.

- **Which links**: a web link whose text is its own address, `https://` left out or not, in plain and formatted messages (`bareLink`). A link with a label of its author, a mention, an e-mail address and a phone number are unchanged.
- **Display**: one line, as wide as the bubble at most, its end cut with « … » by CSS. The pointer shows the whole address (`title`).
- **Unchanged**: the text and the `href`, so a copy and the accessible name keep the whole address. The sender cannot set the mark (`data-bare-link` is removed from a formatted message).
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: a touch screen has no hover: the end of a long address shows only once the link is opened or copied.
- `src/ds/RichText/linkPill.ts`, `src/ds/RichText/sanitizeMessageHtml.ts`, `src/ds/RichText/RichText.tsx`.

## D831. The Translate menu names the language alone (asked by Clément, 2026-11-27; updates D587)

Every entry of the « Translate » submenu started with the same word (« Into French », « Into English »…), which the title of the menu already says.

- **Behaviour**: an entry is the name of the language, in the seven languages of the app (« French », « Français », « Französisch »…). The menu of Scribe in the composer and the language list of « Automatic translation » in the settings share the same keys and change too.
- **Check**: `translateLanguageNames.spec.ts` holds the eight names of each locale.
- `src/locales/*.json` (`translate-*`).

## D832. « Translate » shows a translation again after « Original » (2026-11-27; completes D588, D617, D826)

After « Original » the translation was thrown away and the button disappeared: reading it again meant the menu and a new request to the Scribe.

- **Behaviour**: « Original » only puts the translation aside. At the same place, a button « Translate » (« Translate · Show translation by Scribe », its tooltip too) shows the same translation again, with no new request, as often as wanted. A message edited since drops it.
- **Defaults chosen without Clément**: (1) automatic translation: the reader's last choice, original or translation, is kept for the message across remounts in the tab (the store of D617), and a translation is never applied again by itself after « Original »; (2) a translation asked by hand is still gone with its bubble (D588), except what that store already keeps; (3) when a language picked after « Original » fails, the previous translation stays offered.
- **Code**: `MessageTranslationState` gets the status `original`; in the store, a message without a translation is `none`. `src/ui/MessageTranslation.tsx` (`TranslationMark`, formerly `OriginalMark`), `src/ui/autoTranslate.ts` (`keepChoice`), `scribe.translateAgain` and `scribe.translateAgainTooltip` in the locales; e2e `e2e/tests/scribe.e2e.ts`.

## D833. A refused send tells Sentry which kind of event it was (reported through Sentry, TWAKE-CHAT-2S, 2026-11-27; updates D723)

A send answered `403 M_FORBIDDEN` reached Sentry with nothing to say whether a message, a reaction, a redaction or another event was refused.

- `quietLogger` reads the URL of a `MatrixError`: for `PUT …/rooms/{roomId}/send/{eventType}/{txnId}` (client-server API of the Matrix spec) the cause gets the event type, for `…/redact/{eventId}/{txnId}` it gets `redact`. `SentryReporting` adds it as the tag `event_type` and to the fingerprint, so two kinds are two issues. A report without it keeps its fingerprint.
- **Not sent**: the room, event and transaction ids, the query, the URL and the message of the server (D40). The type is written by whoever sends: only a name of at most 128 characters that starts with a letter and holds letters, digits, `_`, `.` and `-` is kept.
- **Limit**: in an encrypted room the type is `m.room.encrypted`, whatever it holds. The cause of the refusal of 2026-11-27 stays unknown: the next one will name its kind.
- `src/adapters/matrix/quietLogger.ts`, `src/adapters/sentry/SentryReporting.ts`, `src/application/ports/Diagnostics.ts`.

## D834. A reply shows what it answers above its bubble (asked by Clément, 2026-11-27; replaces the quoted-reply bar of D251)

Chosen by Clément among four mockups (option B, « bubble above »). It replaces the « Not done: the quoted-reply indicator » of D251: the 3 px primary bar inside the bubble is gone.

- **Display**: above the bubble, a caption « ↩ Reply to {name} » (12 px, secondary text, the quoted name never blue), then a pale « ghost » bubble with the quoted text (13 px, secondary, one line cut by « … », radius 16, 460 px at most). The bubble of the message covers its foot by 12 px, with a 2 px ring of the background of the conversation. The ghost lines up with the bubble: past the avatar for others, on the right edge for own messages. The name of the sender stays in the bubble.
- **Unchanged**: a click on the caption or the ghost goes to the quoted message (D138), one button for the keyboard; the accessible label « In reply to {name}: {text} »; an album quote takes no click and says « Message not loaded » for a deleted one.
- **No name known**: the caption is « Reply » alone.
- **Emoji only** (no bubble): no overlap and no ring.
- **Hover**: the quick reactions go above the quote, never over it.
- **Choices made without Clément**: the ghost has a 1 px divider line, as paper on paper (Twake Space, a thread, no wallpaper) would hide it; the ring is one colour close to the wallpaper (`--conversation-ground`, set by `wallpaper`), as a ring cannot show its gradient.
- **Code**: `src/ds/MessageBubble/ReplyQuote.tsx`, `src/ui/replyCaption.ts`, key `chat.replyTo` in the 7 locales; e2e `e2e/tests/chat.e2e.ts`.
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: a reply takes more height; on a highlighted or ticked message the ring keeps the colour of the plain background.

## D835. A room row tells the unread threads from the main timeline (asked by Clément, 2026-11-27; updates D60, D187, D615; completes D575)

The number of a row added the main timeline and the followed threads. Opening a room reads the main timeline only (D575), so the number stayed and nothing said why.

- **Row**: the number counts the main timeline alone. Unread replies of followed threads show the thread icon, named « Unread thread replies »: in place of the number, or before it when both. « Mentions only »: the same, in grey. « Nothing »: neither, unless « Badge every new message » (D767).
- **Mention**: the « @ » badge is unchanged; the icon shows beside it when a followed thread is unread. A thread not followed or muted (D60) never shows the icon.
- **Dot** (D615): « Mark as unread » shows its dot only when no number, « @ » nor icon shows.
- **Folded space**: the same shapes, summed over its rooms. As its number, the icon tells the counted rooms; those of « mentions only » rooms show only when nothing is counted.
- **Folded section**: the same shapes, counted rooms only: no grey count nor dot more than before.
- **Unchanged**: every total (Chat tab, space badges, tab counts) still counts the followed replies; the quick switcher and the Activity; what opening a room reads (D575).
- **Code**: one split in the domain (`computeThreadUnread`, `splitShownUnread` of `src/domain/readState.ts`), `ThreadBadge` of `src/ds/RoomRow`; e2e `thread-unread-badge.e2e.ts` and `threads.e2e.ts`, written, not run (D616).
- **Matrix spec** (D418): not concerned, display only.

## D836. A « @ » button jumps to the unread mentions of a room (asked by Clément, 2026-11-27; completes D575, D605, D692)

« When someone tags me, I need to scroll all messages to find the message. »

- **Behaviour**: a room with unread mentions of the user, main timeline and threads, shows a round « @ » button with their number over the conversation, above « Jump to latest », at the bottom too. A press goes to the oldest one and highlights it; for a thread reply it opens the window of the thread, unfolded, on that reply, a thread the user does not follow too. A press before the read receipt arrived goes to the next one; with all visited, back to the oldest. With none left the button goes, and the keyboard it held goes to the conversation. None in a room that notifies nothing, nor in a muted thread (D60).
- **Out of scope**: missed calls (D577) and requests of an assistant (D268) keep counting in the mention badge but are not jumped to, so the button may show less than the badge; no « mark all read ».
- **Mechanism**: the read state lists the mentions behind `mentionCount` (`TimelineReadState.mentions`, computed on the client from the events it holds), ordered by `listUnreadMentions`, read by `app.rooms.fetchUnreadMentions`. The jump is the link the app already follows (`?event=`, `?thread=`), a message far back through the anchor of D605. The jump needs no new port. Nothing is read by the jump itself: the timeline reads what it shows (D575).
- **Buttons and thread windows**: the « @ » and « Jump to latest » buttons are placed beside the thread windows, which covered them.
- **« Jump to latest »** still reads everything (D575 kept, as the user asked).
- **Limit**: only the mentions the client holds are counted and reached (sliding sync brings 20 events per room, and per D750 the threads the user takes part in): a mention far back received while away is neither (found in the real app). Loading history on open was tried and set aside: a visible jump, 1 to 2 s to settle, and a mention marked read after a slow answer.
- **Risk**: a mention read on screen also reads what came before it in its timeline, so a later one still shows but an earlier one never comes back. The read state of the room on screen is read once more at each of its changes (not measured).
- **Matrix**: nothing sent beyond `/messages` and the read receipts of the spec; a mention is what the `highlight` tweak of the push rules says, as before.
- `src/domain/readState.ts`, `src/adapters/matrix/readMainState.ts`, `src/adapters/matrix/readThreadStates.ts`, `src/application/useCases/readRoomUnread.ts`, `src/ui/useJumpToMention.ts`, `src/ds/Timeline/Timeline.tsx`; `docs/analytics.md` (`mention_jumped`); e2e `e2e/tests/mention-jump.e2e.ts`.

## D837. « Create a task » on a message opens the form of Twake Tasks (asked by Clément, 2026-11-27, ToM-Private#13, manual part; updates D201, D164)

« Create a task » in the menu of a message sent the message to the assistant (D201). With Twake Tasks, the user now fills the task themselves.

- **With `TWAKE_TASKS_URL`**: the item opens the form of Twake Tasks in a dialog of Chat, the cozy-stack intent `CREATE com.twake.tasks` (`io.cozy.tasks` until 2026-12-08), data `{ title, description }` and nothing else, as « Schedule a meeting » (D672). It needs no assistant and shows once, in place of the request to the assistant (with an assistant too, both items since 2026-12-09, D903). It shows inside Twake Space too, on its overlay (D158): D164 keeps the assistant out of Twake Space, not this form.
- **Prefill**: the title is the first line of the message (the name of its file when it has no text), 100 characters at most, as the title of a thread; the description is the whole message quoted in markdown, its author, its room and its link (D157). The names are escaped. The description keeps within 50 000 UTF-16 units, the limit of Twake Tasks: the quote is cut between two graphemes and ends with « … », never the author, the room or the link.
- **Where not**: no item on a message that cannot be decrypted, on a notice, or on a message not yet sent or failed (its link would not open it).
- **Loading**: until Tasks says its form shows (`readyToUse`), a progress bar lies over the dialog; the dialog stays closable and clicks reach the frame.
- **Saved**: the dialog closes; nothing is sent to the room. A toast says « Task created », with the link « Open task » to the task in a new tab (`noopener`). The address Tasks gives back is untrusted: it is linked only when it resolves to http(s) on the origin of `TWAKE_TASKS_URL`; otherwise the toast has no link. With the link the toast stays until closed (D636).
- **Capital**: the author is written in the description with the capital the bubble gives the name (D209, there by CSS only). A name that starts with `@`, `!` or `#`, as a Matrix id, is left as it is (D383).
- **Fallback**: without the stack of the workplace, when the sign-in fails or when Tasks cannot show its form (a failure, or none in 30 s), `<TWAKE_TASKS_URL>/?new=task` opens in a tab, a link when the browser refuses the tab. **The tab loses the prefill**: an accepted limit.
- **Known limit**: a sign-in screen of Tasks inside the frame never says it is ready, so after 30 s the dialog closes and the tab opens.
- **Privacy**: the text of the message, from an encrypted room too, goes to Twake Tasks, by that explicit action of the user only. Analytics hold nothing of it.
- **Without `TWAKE_TASKS_URL`**: unchanged, the assistant is asked (D201).
- **Platform**: the stack of the workplace must send the intent to Tasks, and Tasks must allow Chat to frame its intents page.
- **Matrix spec** (D418): not concerned, nothing is sent over Matrix.
- `src/domain/task.ts`, `src/application/ports/TaskCreator.ts`, `src/adapters/tasks/TwakeTaskCreator.ts`, `src/ui/useCreateTask.tsx`, `src/ui/TaskDialog.tsx`, `src/ui/useIntentForm.ts` (shared with `MeetingDialog`), `docker/40-twake-env.sh`; e2e `e2e/tests/create-task.e2e.ts`.

## D838. A draft in the room list: the label in red, the text upright (asked by Clément, 2026-11-28)

The line of a draft under the name of a room read as one grey italic string,
« Draft: half written »: the label was lost in the text. Clément chose option
A of four (red label, accent label, pencil icon, chip).

- **Label**: « Draft: » / « Brouillon : » in the error colour of the theme
  (`theme.vars.palette.error.main`), weight 500, as Telegram and WhatsApp mark
  an unsent message. The accent colour is left to the unread counts and links.
- **Text**: after a space, upright, `text.secondary`, one line cut by an ellipsis.
- **Unchanged**: who is typing (before a draft, D219) and the space of a
  favourite keep their grey italic line.
- `rooms.draft` holds the label alone in every locale. `RoomRow` takes
  `draft: { label, text }`; `RoomListRow` adds the label, so that its memo
  still compares strings.
- **Matrix spec** (D418): not concerned, a draft never leaves the device.
- `src/ds/RoomRow/RoomRow.tsx`, `src/ui/RoomListRow.tsx`, `src/ui/RoomList.tsx`;
  e2e `e2e/tests/organise.e2e.ts`.

## D839. A gap of wallpaper in place of the ring around the bubble of a reply (asked by Clément, 2026-11-28; amends D834)

« Why is there a sort of black border on this message? None of that. » Then, the ring removed: « not a border but a padding, only where the two overlap, so that the bubble stays as it is and does not touch the quote ».

- **Change**: the 2 px ring of one flat colour goes. Where the bubble of a reply covers the ghost, 3 px of the conversation background show between them, following the rounded corners of the bubble. Highlighted, ticked and keyboard-focused rows give the gap their tint. None on a message with no quote or with emoji alone.
- **Why**: one flat colour over the gradient wallpaper read as a dark border; with nothing, the two bubbles touched.
- **How**: CSS alone, no measure: an element in the bubble painted with `wallpaper` (fixed to the window, so it lines up with the conversation), masked to a ring and clipped to the overlap.
- **Chosen by Clément** over a straight cut (the ghost stopping 3 px above the bubble, no overlap), knowing the cost.
- **Cost**: a fixed background repaints on scroll. Bench in Chrome, 400 messages of which 200 replies, 4 s of scroll, loaded machine: paint 90–111 ms with the gap, 23–24 ms without (398–439 ms against 95–105 ms at CPU ×4). Not measured in the running app.
- **Risk**: an ancestor with `transform` or `filter` would break the alignment of the gap with the wallpaper (checked in the app: the greyscale setting, on `html`, keeps the alignment). On a highlighted, ticked or focused row one pixel of the rounded edge differs by 3 to 7 levels.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/MessageBubble/ReplyQuote.tsx`, `src/ds/MessageBubble/MessageBubble.tsx`, `src/ds/wallpaper.ts`.

## D840. The boot asks only what it uses and ends on a screen, never a blank page (asked by Clément, 2026-11-28; issues #1365, #1364, #1360; updates D530, D535)

- **Sentry (#1365, updates D530)**: the Sentry chunk is asked for only when `/.env.js` sets a DSN (`readSentry(window)` in `main.tsx`); with one it still downloads beside `/config.json`. A deployment without a DSN no longer downloads it for nothing.
- **`/config.json` early (#1364, updates D535)**: `public/preconnect.js` sends `fetch('/config.json', { cache: 'no-store' })` while the bundle downloads and keeps the promise on `window.twakeChatConfigRequest`; `loadConfig` takes it once and asks again only when it failed or is absent. Still no preload: the file stays `no-store`, which a preload never serves (D535). One request per page load.
- **Time limits (#1360)**: `loadConfig` gives up after 10 s (`CONFIG_TIMEOUT_MS`, `AbortSignal.timeout`): the whole read, the early request and the body of the answer too, is raced against that limit. `main.tsx` then shows the crash screen with « The server did not answer » and « Retry », in the 7 languages (i18n needs no configuration). While the retry runs the screen stays: the button is disabled, a status says « Retrying… » and the focus goes to the title; a retry that fails again gives « Retry » back.
- **Sentry at most 3 s (#1360)**: the first render waits for the handlers of Sentry (D530) 3 s at most (`SENTRY_WAIT_MS`), then the app starts without them, so a Sentry chunk that hangs never leaves a blank page. Cost: errors of the first render, before Sentry is up, are not reported, and a Sentry that starts later is not given to `createRoot` (its React error handlers miss that page load; the feedback button may not show). An absent or broken `/config.json` is still no config, not an error. The token and password logins give up after 15 s (`localTimeoutMs`, `REQUEST_TIMEOUT_MS`), so that the sign-in is offered again instead of the splash staying on (D676).
- The connection to Twake Space, the overlay and the theme are now set before `/config.json` is read, not after: none of them reads it.
- **The handoff on `window`** (`twakeChatConfigRequest`): a script that could replace it already runs in the page, so it can do anything the app can (XSS-equivalent); the CSP allows no inline script, and `/.env.js` and `preconnect.js` are the only scripts before the bundle.
- **`robots.txt`** (Lighthouse): the front serves `User-agent: *` / `Disallow: /` as a file (before, `/robots.txt` fell back to `index.html`), as the app is `noindex`. The front never serves `/b/`: the public pages and their own `robots.txt` live on `PUBLIC_PAGES_URL` (D398). The logo of the app bar has its size (151 × 28) so the bar does not shift.
- **Risk**: a `/config.json` slower than 10 s (a very slow network) shows « Retry » where the app used to wait.
- **Matrix spec** (D418): `localTimeoutMs` is a client option of matrix-js-sdk; the protocol is unchanged.
- `src/app/main.tsx`, `src/app/config.ts`, `public/preconnect.js`, `src/ui/RootErrorBoundary.tsx`, `src/adapters/matrix/matrixLogin.ts`.

## D841. The people search waits for the typing to rest; a group's info reads no address book (asked by Clément, 2026-11-28; issues #1363, #1362)

- **#1363**: the directory of ToM is asked once the typing rests for 250 ms (`TYPING_SETTLE_MS`, the delay the message search of the room list already used): « marketing » typed key by key is one `POST lookup/match`, not nine, each taken from the rate limit of the user at ToM (100 a minute). One query factory, `contactSearchQuery` (`src/ui/queries.ts`), for the room list and `useContactChoices` (Create, Contacts, add members, quick switcher): its query function waits 250 ms first and reads its `signal`, so TanStack Query cancels it when the next key changes the query key. The address book already held still filters at each key.
- **#1362**: the info pane reads the address book only for a direct room (`enabled: contact !== undefined`), where it renames the person (D188, D203); a group asks ToM for nothing of it.
- **Risk**: the people found show 250 ms later than before; the « searching » state of Contacts lasts those 250 ms too.
- **Matrix spec** (D418): not concerned (ToM only).
- `src/ui/queries.ts`, `src/ui/RoomList.tsx`, `src/ui/useContactChoices.ts`, `src/ui/InfoPanel.tsx`.

## D844. The menu item of the room info says what the panel is titled (issue #1479, 2026-11-28; amends D188)

The « … » of the header said « Room info » (« View contact » in a direct message) and opened a panel titled « Group info ».

- **Change**: the item uses the words of the title of the panel: « Group info », « Channel info », « Space info » or « Contact info », in every locale, from the same keys `info.title.*`.
- **How**: one pure function, `infoKindOf` of `src/domain/room.ts`, chooses the kind for both the panel and the menu. The keys `header.roomInfo` and `header.viewContact` go.
- **Matrix spec** (D418): not concerned, display only.
- `src/ui/RoomHeaderMenu.tsx`, `src/ui/RoomHeaderMenuItems.tsx`, `src/ui/InfoPanel.tsx`; e2e `e2e/tests/room-info-label.e2e.ts`.

## D845. The Members tab says it is loading or could not load, and tries again (issue #1361, 2026-11-28)

While `/members` hung or failed, the Members tab drew an empty list (or only the members known from the timeline) with no spinner, no error and no way to try again, until a reload.

- **Change**: a spinner while the members load; « The members could not be loaded. » (an alert for screen readers) and « Retry » when the load fails; the list again once the server answers, on « Retry » or when the network is back. The keyboard focus stays in the tab across « Retry ».
- **Default, decided by Clément after the review of the branch**: everywhere else (room info, mentions, calls, search, profile, bans, follow requests, the use cases), a failed or timed-out `/members` gives the members already known, as before: those screens never go empty. Only the Members tab asks `fetchMembers(roomId, { strict: true })`, which rejects, also for a room without live state, and never takes a partial list for the full one.
- **How**: `src/adapters/matrix/roomMembers.ts` asks `/members` itself, bounded by `REQUEST_TIMEOUT_MS`, instead of `room.loadMembersIfNeeded`, which has no time limit and hands every later call the same pending request. Loads of one room at the same time share one request; a failed one is dropped, so the next load asks again, and it never resets the state of the room, which would drop a success of the SDK at the same time. The tab reads its own query key (`chatKeys.membersStrict`, under `members`, so the same invalidations reach it): a partial list another screen cached never shows there as a success. `src/ui/MembersLoadState.tsx` draws the states.
- **Matrix spec** (D418): `GET /rooms/{roomId}/members` with `not_membership=leave`, as the SDK sends it.

## D846. A thread opened from the channel shown beside a call takes that column, with a Back button (issue #962, 2026-11-28; updates D105, completes D509 and D762)

- **What**: during the call of a channel, once « Show the channel » put the channel in the column beside the call, opening a thread from one of its messages no longer floats its window over the call: the thread takes the column, in place of the channel, with « Back » at the start of the band. « Back » returns to the channel where the reader left it; « Show the call thread » still returns to the thread of the call.
- **Unchanged**: outside a call, in the call of a direct room or a voice room (no call thread), and inside Twake Space (D39), the thread opens in its floating window (D3) as before. A mention that jumps to a thread keeps its window too.
- **A new join**: what the user chose in the column (the channel instead of the call thread, a thread opened from it) is forgotten when the call ends: a call joined again starts on its thread, as any join does (D105).
- **Focus** (D509, D762): a thread opened in the column with a mouse puts the caret in its reply field; its card, put away with the channel, can no longer hold the focus. D509's « the thread beside a call never takes the focus » is read as the call thread only, shown by the call and not by the user: it still never takes it. « Back » gives the caret to the message field of the room, as an expanded thread does when it leaves (the `compose` state of D509, the address unchanged); until that field is drawn again the toggle holds the focus, never the page.
- **Escape** (D762): pressed with the focus in the thread opened beside the call, it goes back to the channel as « Back » does, the innermost first: a list of suggestions, a message being corrected, the emoji picker, a menu or a dialog take the first press (`isFreeEscape`, `isEscapeClaimed`). Nothing changes when no such thread is open: neither the channel nor the call thread leaves on Escape.
- **Place**: the place in the channel is noted when the thread opens; « Back », pressed while the channel is put away, notes nothing over it.
- **Defaults taken** (plan of the issue): the label is « Back » (`common.back`); the toggle stays while the thread shows.
- **Matrix spec** (D418): not concerned, display only.
- `src/ui/CallThreadBand.tsx` (`useCallThread` keeps the opened thread and decides where a thread opens, `useColumnChoice` forgets it when the call ends, the band shows Back and takes Escape), `src/ui/ChatPane.tsx`, `src/ui/useRoomComposer.tsx` (`composeOnReturn`), `src/ds/KeyScope/KeyScope.tsx` (takes a `ref`); specs in `src/ui/ChatPane.spec.tsx`, e2e in `e2e/tests/calls.e2e.ts` (nightly).

## D847. Cheaper renders for the room list chips, the emoji picker and Contacts (issues #1359, #1358, #1356, 2026-11-28)

Measured by twake-frontperf: a chip of the room list (176 rooms) blocked up to 175 ms, an opening of the emoji picker 770 ms, a keystroke in Contacts (800 people) up to 422 ms.

- **Room list (#1359)**: the date formatters are made once per language, options and time zone for the page (`src/ui/format.ts`), never once per row; the drafts are read from the storage at most once per room until a draft appears or goes, another tab changes the text of one, or the open room changes (`src/ui/useRoomDrafts.ts`), never once per row and per render. The chip press stays an urgent update (a transition would grow `RoomList.tsx`, frozen at its size).
- **Emoji picker (#1358)**: a cell is a native `<button type="button">` with one class for all (`styled('button')`, colours from `theme.vars`), no ripple, no `sx` per cell. Same size (36 px), names and keyboard; the keyboard focus gains a 2 px ring of `primary.main` inside the cell (WCAG 2.4.7, 1.4.11).
- **Contacts (#1356)**: a row reads the presence once, for its text and the dot of its avatar (`PersonAvatar presence`), and only once it is within a screen of the view (`useNearViewport`, as the room list of D533). No virtualisation (D533). Past 8 rows on screen, the presence of the others is read once and not kept live: the poll watches 8 people at most (D761), by design.
- **Measured** in Jest (jsdom, development React, a loaded machine: rough): 3 chip presses over 176 rooms 78 s → 58 s; an opening of the picker of 1803 emojis 278–473 ms → 182–217 ms (median of 10); Contacts of 800 people, mount 3.5–7.2 s → 2.2–2.5 s, presence reads 800–1500 → 10, `subscribeShown` calls 4500 → 10. A keystroke in Contacts costs the same (no deferred search yet).
- **Time zone**: the formatters are kept per time zone of the system, read again when its offset from UTC changes: a move to another zone shows at once.
- **Matrix spec** (D418): not concerned, no request changes but fewer `GET /presence`.
- `src/ui/format.ts`, `src/ui/useRoomDrafts.ts`, `src/ui/RoomList.tsx`, `src/ds/EmojiPicker/EmojiPicker.tsx`, `src/ui/ContactRow.tsx`, `src/ui/PersonAvatar.tsx`, `src/ui/useStatus.ts`, `src/ui/useNearViewport.ts`; the complexity of `ContactRow` left `eslint-suppressions.json`.

## D848. The feedback button starts above the « @ » and « ↓ » buttons (issue #1387, asked by Clément, 2026-11-28)

- **Why**: the draggable feedback button (D40) started 80 px from the bottom, over the composer only, and so covered the round « @ » and « ↓ » buttons of the timeline, and their count.
- **What**: it starts above them, badge included, never over them; it stays bottom right and draggable. Its bottom offset is the composer clearance (80 px) plus the height of the stack of floating buttons (`FLOATING_BUTTONS_HEIGHT`: 16 px from the bottom, two buttons of 48 px, a gap of 12 px and the 10 px the count badge overhangs: 134 px), 214 px in all. Still no button without the feedback service; its place is kept under the storage key `twake-chat`.
- **One place**: the height is derived from the values `src/ds/Timeline/FloatingButtons.tsx` lays the buttons out with, as named constants; `src/ui/FeedbackButton.tsx` adds it to the composer clearance. A change of the stack moves the feedback button with it.
- **Limits**: when the tabs of the thread windows raise the floating buttons (`FLOATING_WINDOWS_GAP`), the fixed offset does not follow; a composer of several lines is taller than 80 px; the button can no longer be dragged below that height.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/Timeline/FloatingButtons.tsx`, `src/ui/FeedbackButton.tsx`; spec `src/ui/FeedbackButton.spec.tsx`; e2e `e2e/tests/feedback.e2e.ts` (nightly).

## D849. An album keeps a menu per image (issue #1311 closed, confirmed by Clément, 2026-11-28; confirms D802)

- Each image of an album keeps its own menu (on hover, and by a long press on a touch screen, D802); no single menu for the whole album. Issue #1311 is closed without change.

## D850. Rows of the room list: Copy link, and New group in a space (asked by Clément, 2026-11-28; updates D231, D822)

Clément asked for the share link in the menu of a room row, and for a way to start a group inside a space from the row of that space.

- **Copy link**: the menu of a row (the « … » and the right click) of any room but a direct one holds « Copy link ». It copies the share link of the info panel (D162): the address of the room, never the alias of the bridge of Space, else its id with `?via=`. It reverses D231's « no share link » for the rows: the header menu of a room still holds no such entry.
- **Safari**: the link is read when the menu opens, so `clipboard.writeText` runs inside the click, before any await (Safari refuses the clipboard once the click has awaited). The item is greyed until the link is ready. A copy says « Link copied »; a refusal is an error toast. `room_link_copied` is counted for it (`docs/analytics.md`).
- **New group**: the menu of a space row where the user may add children (any depth, the same test as the « + » of D822) holds « New group ». It opens the Create page of a group with that space as parent (`?parent=`), titled « New group in <space> » (the title follows the space picked in « In the space »; a space not known yet keeps the plain title).
- **Matrix spec** (D418): unchanged, the room still goes in with `m.space.child` / `m.space.parent`.
- **Risk**: none beyond D162 and D822.
- `src/ui/RoomRowMenu.tsx`, `src/ui/RoomListRow.tsx`, `src/ui/RoomList.tsx`, `src/ui/CreateRoomScreen.tsx`, `src/ds/MessageToolbar/MessageToolbar.tsx` (`isDisabled`); e2e `room-row-menu-link.e2e.ts`.

## D851. Pinned messages: a stepper banner, a numbered quick menu and folded cards (asked by Clément, 2026-11-28; updates D229, D461, D647)

- **Banner**: a segmented stepper (at most 4 segments, the current one filled), then « Pinned message » and, apart, « 1/5 » (spoken « 1 of 5 »). No button on the right. The hover hugs the content, as the title of the header does.
- **One pin**: a click goes to it. **Two or more**: a click opens a quick menu, « Pinned · N », one numbered row per pin (author · age), the current row selected, and « See all », which opens the pane (D461).
- **Pane**: one folded card per pin (body on 3 lines, « Read all » / « Show less », « Go to message », an Unpin icon), the body rendered as in the bubble (D647). « Back » closes the pane.
- **Banner and pane**: the banner follows « Go to message », and a row of the menu.
- **Lists in bubbles** get explicit bullets (circle, then square, in the shared text styles `ds/text.ts`), for the bubble, the pinned card and the pinned banner alike.
- `src/ds/PinnedBanner/PinnedBanner.tsx`, `src/ds/PinnedCard/PinnedCard.tsx`, `src/ui/PinnedBar.tsx`, `src/ui/PinnedView.tsx`, `src/ui/InfoPanel.tsx`, `src/ds/text.ts`. The e2e of the bar (`e2e/tests/message-extras.e2e.ts`, `thread-pinned-bar.e2e.ts`) is nightly.

## D852. The row of a space is a card with a summary (mockup given by Clément, 2026-11-28; reverses D777, updates D822, D625, D850)

Clément gave a mockup of the room list: a space and its open rooms sit in one rounded card, with a summary line instead of a time and a badge. Same design as the Flutter client (linagora/twake-on-matrix#3855).

- **Card**: a space and its open rooms are in one rounded card (`ds/SpaceGroup`); a sub-space is inside the card of its parent. Avatars are rounded squares, and a channel has « # ».
- **Summary** under the name of the space: open, « N rooms »; folded, « N rooms · N unread · @ ». Unread is in the primary colour, « @ » in the error colour and only when a mention is waiting. Replies of the threads the user follows count in unread. Only « N rooms » ellipsizes: « · N unread » and « · @ » are never cut, at 320 px too.
- **Removed from the space row**: the time (reverses D777), the unread badge (D625 put the count beside the chevron) and the « + » shown on hover (D822). Its menu keeps « Copy link » and « New group » (D850).
- **« Add a room »**: the last line of an open space the user may add rooms to, a dashed « + » and the label « Add a room »; its accessible name is « Add a room to <space> ». It opens Create for that space, as the « + » did (D822: `?parent=`, four kinds, no contacts).
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: none; the order of the list is unchanged.
- `src/ds/SpaceGroup`, `src/ds/RoomRow`, `src/ui/RoomList.tsx`, `src/ui/RoomListRow.tsx`, `src/ui/roomRowText.ts`; specs `src/ui/RoomList.spaceCard.spec.tsx`, `src/ui/RoomListRow.spec.tsx`, `src/ui/roomRowText.spec.ts`; e2e `e2e/tests/space-row-card.e2e.ts` (nightly).

## D853. Space rows like the others, contacts in Create of a space, pinned banner opens the pane (asked by Clément, 2026-11-29; updates D822, D851, D852)

Clément looked at 0.23.0 on the dev and asked for four changes.

- **Space row** (updates D852): the avatar of a space, of a sub-space and of a room inside a space is round, as every other avatar; a room keeps its « # ». No card with its own background around a space and its rooms: the space row is a row of the list like any other. The summary line and « Add a room » stay (`ds/AddRoomRow`, `ds/SpaceGroup` removed).
- **Create in a space** (updates D822, D852): the Create page of a space (`?parent=`, from « Add a room ») shows the search above its four kinds, then the people talked to recently and the contacts, as `/new`. A contact opens its direct conversation, never in the space (a direct room is in no space).
- **Pinned banner** (updates D851): the list button is back on the right of the banner (« All pinned messages »), and a click on the banner opens the pinned pane too, whatever the number of pins: no quick menu in a room. In a thread, which has no side pane, the banner keeps the quick menu of D851, without « See all ».
- **Pinned pane** (updates D851): the whole card goes to its message, as « Go to message »; Unpin, « Read all » / « Show less » and the links of the body keep their own action. The keyboard reaches the message through « Go to message ».
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: none.
- `src/ui/RoomList.tsx`, `src/ui/RoomListRow.tsx`, `src/ds/NameAvatar`, `src/ds/AddRoomRow`, `src/ui/CreatePage.tsx`, `src/ds/PinnedBanner`, `src/ui/PinnedBar.tsx`, `src/ds/PinnedCard`, `src/ui/PinnedView.tsx`; e2e `space-row-card.e2e.ts`, `space-tree.e2e.ts`, `message-extras.e2e.ts` (nightly).

## D854. The name of a space is bold only when its folded summary shows something waiting (asked by Clément, 2026-11-29; updates D852, D853)

Clément saw the space « Twake Release Notes » in bold with nothing unread: D852 put every space name in bold (as twake-on-matrix#3855).

- **Space row**: its name is medium, as every other row, and bold only when the space is folded and its summary shows « · N unread » or « @ » (the same data as the summary). Open, the space stays medium: its rooms show their own bold. A room only marked unread (D615) shows nothing in the summary, so its folded space stays medium.
- **Room of a space**: unchanged, bold when unread or mentioned.
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: none.
- `src/ui/RoomListRow.tsx`, `src/ds/RoomRow/RoomRow.tsx`; spec `src/ui/RoomListRow.spec.tsx`; e2e `e2e/tests/space-row-card.e2e.ts` (nightly).

## D856. 8 px, not 24, between the last message and the composer (asked by Clément, 2026-11-30)

Clément saw too much empty space between the « seen by » avatars and the message field: the list (16 px), its content (8 px) and the composer (8 px compact, 16 px otherwise) each added their own.

- **Conversation and thread**: the list adds nothing at its bottom, its content keeps its 8 px, the composer its padding: 16 px in compact instead of 32, 24 px otherwise instead of 40. The 16 px at the top stay.
- **Landing card of a space** (`isCentered`): keeps 16 px at the top and at the bottom, so it stays in the middle.
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: none known.
- `src/ds/Timeline/Timeline.tsx`; spec `src/ds/Timeline/Timeline.spec.tsx`; e2e `e2e/tests/chat.e2e.ts` (nightly).

## D857. The caption of an album is translated as any text (asked by Clément, 2026-12-02; completes D588, D617, D89)

Clément: a message with photos could not be translated from the right click, when only its text should go to the Scribe. One photo with a caption already could; photos sent together, drawn as an album, could not.

- **Behaviour**: in a received album with a caption, « Translate with Scribe » is in the menu of every photo (right click and « … ») and of the bubble. The translation takes the place of the caption, the photos stay, and « Original » / « Translate » sit beside the time (D826, D832). Not offered without a caption, on the user's own album or where the room does not offer the Scribe, as for a text.
- **What goes to the Scribe**: the caption alone, never a photo nor its name.
- **Automatic translation** (D617): the caption follows it too, with the same brakes.
- **Choice made without Clément**: the automatic translation starts once the last photo is on screen, since it carries the caption (D89).
- **Matrix spec** (D418): not concerned, nothing is sent to the room.
- **Risk**: a translation draws the tiles of its album again (ten at most), not the rest of the list; not measured.
- `src/ui/ImageAlbum.tsx`, `src/ui/AlbumCaption.tsx`, `src/ui/albumToolbar.tsx`; spec `src/ui/ImageAlbum.translate.spec.tsx`; e2e `e2e/tests/scribe.e2e.ts` (nightly).

## D858. « Start a thread » shows the thread logo, not a speech bubble (asked by Clément, 2026-12-02; updates D766)

Clément: wherever the mobile app or the React app shows the speech bubble for a thread, it shows the thread logo instead.

- **React**: the hover button and the item of the « … » menu « Start a thread » draw the path of `Thread` (`ds/icons.tsx`), as the « N comments » row (D800) and the room list (D835) do, framed tighter (`ThreadFramed`): at 16 px it looked smaller than the icons beside it.
- **Mobile**: already so since twake-on-matrix #3862 (2026-11-30).
- **Kept**: the bubble where it is not a thread (« Set my status », the « Mentions » level); « Move to thread » keeps its own icon.
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: none known.
- `src/ds/icons.tsx`, `src/ui/MessageItem.tsx`; spec `MessageItem.hoverStartThread.spec.tsx`; e2e `hover-start-thread.e2e.ts` (nightly).

## D859. A server that does not answer is not an unknown account (asked by Clément, 2026-12-02; updates D365, D417)

In the last week of November, 7 of 17 new direct messages on ng failed with `unknown_user`. That code mixed a 404 (nobody holds the id) and a 5xx (the server of the person does not answer), and the text proposed to delete a contact where nothing can be deleted.

- **Codes**: 404 stays `unknown_user`; 5xx is `server_unreachable`, « This person's server does not answer: check the ID, or try again later. » Still no room made and no invitation sent. A hidden profile (403) and a person gone (D673) are unchanged.
- **Delete**: offered as in D365 for both codes, for a contact the user added, as a wrong domain gives a 5xx. Elsewhere the text only says to check the id (`contacts.unknownAccount`).
- **Analytics**: `direct_room_create_failed` carries the new code.
- **Matrix spec** (D418): the status of `GET /profile/{userId}`, nothing new.
- **Risk**: a 5xx of the user's own homeserver reads as the person's server.
- `src/adapters/matrix/roomInvites.ts`, `src/application/ports/RoomManagement.ts`, `src/ui/ContactsScreen.tsx`, `src/ui/CreatePage.tsx`, `src/locales/`; specs `MatrixRoomManagement.spec.ts`, `ContactsScreen.openFailure.spec.tsx`, `CreatePage.openContact.spec.tsx`, `CreateRoomScreen.direct.spec.tsx`, `serverUnreachable.spec.ts`; e2e `contacts.e2e.ts` (nightly).

## D860. The time to the room list is split in three (asked by Clément, 2026-12-02)

On ng `room_list` has a p75 of 6 s, and nothing said where it goes.

- **Measures**: `accounts_start`, `sso_wait` (the wait for the Twake SSO, D511) and `first_rooms` are sent with `room_list`, as `performance_measured`. They add up to it within 2 ms of rounding.
- **Left alone**: a mark missing or out of order sends `room_list` alone.
- **Reading it**: the sync starts while the SSO is waited for, so `first_rooms` is what is left of it.
- **Matrix spec** (D418): not concerned, analytics only.
- **Risk**: when no account starts, both marks are set all the same, and a sign-in without a reload counts in `first_rooms`.
- `src/app/startMarks.ts`, `src/app/session.tsx`, `src/ui/RoomList.tsx`, `src/ui/performanceReport.ts`, `src/application/analytics/events.ts`, `docs/analytics.md`, `docs/performance.md`; specs `performanceReport.spec.ts`, `session.spec.tsx`; e2e `analytics.e2e.ts` (nightly).

## D861. The quote of a reply on one line, its arrow beside the text (asked by Clément, 2026-12-02; amends D834)

« Maybe we can move the arrow of « replied » at the left of the quote text, and remove the « answer to Clément » so it will be smaller. »

- **Change**: the caption « ↩ Reply to {name} » above the ghost is gone. The ghost holds the arrow, then the quoted text, on one line; the text alone is cut by « … », the arrow stays whole. The quote takes 44 px instead of 64 (34 instead of 54 over emoji alone), measured in the app. The quick reactions of the hover come down with it.
- **Kept**: « Reply to {name} » for screen readers, visually hidden in the quote, so the name of its button does not change; the click to the quoted message (D138); the ghost, its overlap and its gap (D839); albums, deleted and not loaded messages.
- **Choice made without Clément**: in an Arabic or Hebrew quote the arrow stays at the start of the line of the app, the text reads its own way beside it.
- **Cost**: the name of the quoted author no longer shows; a click on the quote goes to their message.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/MessageBubble/ReplyQuote.tsx`, `src/ui/replyCaption.ts`; e2e `e2e/tests/chat.e2e.ts`.

## D862. The example images of Personalization are drawn at 80 % (asked by Clément, 2026-12-02; updates D316, D686, completes D261)

The examples took too much room in Settings › Personalization and in the first-run dialog.

- **Frame**: `ds/InertPreview` has `zoom: 0.8`, so every example shrinks alike, with the same content: layout, room list, read receipts, message field, Markdown preview, messages. The radio and the label of a card keep their size.
- **Why `zoom`**: D261 rules it out for the whole app, whose menus opened away from their button. Nothing opens in an inert example. `transform: scale` would keep the room of the full size.
- **Measured** (real screens on made-up data): the page goes from 3049 to 2793 px at 1280 px wide, from 4284 to 3861 px at 390 px.
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: the smallest text of an example is harder to read; it is decorative and hidden from screen readers. The faint line in the tail of a bubble shows slightly more.
- `src/ds/InertPreview/InertPreview.tsx`; spec `InertPreview.spec.tsx`; e2e `personalize-new-steps.e2e.ts` (nightly).

## D863. The tables of a message show as tables (asked by Clément, 2026-12-02)

The weekly analytics report of the bot came as run-together text: the bot sent no table, and the sanitiser dropped the table tags, and `thead` with its text.

- **Tags**: `table`, `caption`, `thead`, `tbody`, `tr`, `th`, `td` are kept, with no attribute: no `colspan` nor `rowspan`.
- **Wide table**: it scrolls sideways in its own box, which takes the keyboard focus; the page never scrolls. The box scrolls, not the table: `display: block` on a table loses its role in Safari before 17.
- **Pinned card**: folded, a card with a table is cut at the height of its three lines, as `line-clamp` counts no line of a table.
- **Matrix spec** (D418): the tags are in the list of `m.room.message`, which gives tables no attribute.
- **Not done**: typing a table in the composer.
- **Risk**: every table is a stop of the Tab key, a narrow one too.
- `src/ds/RichText/sanitizeMessageHtml.ts`, `src/ds/RichText/tableStyles.ts`, `src/ds/RichText/RichText.tsx`, `src/ds/PinnedCard/PinnedCard.tsx`; specs `sanitizeMessageHtml.spec.ts`, `RichText.spec.tsx`; e2e `formatting.e2e.ts` (nightly).

## D864. The share link and the public link on one line, the invite-only note with a lock (asked by Clément, 2026-12-02; updates D749, D517)

In the info of a room, the address wrapped over three lines or more, cut inside words, and the sentence « Only people invited can open it. » under it looked like the end of the address.

- **The address**: the share link and the public link are each one line cut by an ellipsis. The text stays the whole address, also on hover; the copy button gives the whole address, as before.
- **The note**: a lock and « Invitation only », in the secondary colour, in the 7 languages. The former sentence was meant to be secondary: `color="text.secondary"` on a Typography sets no colour on MUI 9.
- **Set aside**: no address, only « Copy link » (D749 asks to show the address); the domain alone (the same text for every room, and a selection by hand copies an incomplete link).
- **Matrix spec** (D418): nothing new; the link is the one of D749.
- **Risk**: on a touch screen there is no hover, the copy is the only way to read the whole address. The translations are not reviewed by a native speaker.
- `src/ds/ShareLinkParts/ShareLinkParts.tsx`, `src/ui/InfoPanel.tsx`; spec `InfoPanel.shareLink.spec.tsx`; e2e `room-info.e2e.ts` (nightly).

## D865. No more « Add to contacts » banner; the row is in the Contact info (asked by Clément, 2026-12-02; updates D186, D356, D409, D586, D650, D742)

Clément asked to remove the banner above a direct message for good, and to put « Add to contacts » above « Share contact » in the right panel.

- **Banner**: gone at every width. The bar of notices (D356) keeps its other notices.
- **Contact info of a direct message**: the row of the profile of a member (`ContactBookAction`, D650), just above « Share contact »: « Add to contacts », then « Remove from contacts ». None without an address book (ToM), nor in the room with the user's assistant. It saves the person's Matrix name, never the name of the room nor a nickname (D409).
- **On a phone**: the « Add to contacts » item of the « … » stays (D586).
- **Blocked person, Twake Space**: the row shows there, as in the profile; the banner did not.
- **Matrix spec** (D418): not concerned, the address book is ToM's.
- **Risk**: adding a person is found from their info only on a large screen. The profile of a member still saves the name it shows, which may be a nickname.
- `src/ui/InfoPanel.tsx`, `src/ui/ContactBookAction.tsx`, `src/ui/DirectBanners.tsx`, `src/ui/ChatPaneTop.tsx`; specs `InfoPanel.contactRow.spec.tsx`, `ChatPane.spec.tsx`; e2e `room-header.e2e.ts`, `assistant-privacy.e2e.ts` (nightly).

## D866. A short screen shows more messages, and every quote names its author (asked by Clément, 2026-12-02; amends D470, D782, D861)

A user on a 1080p screen at 150 % (a window of 1267 × 627) saw fewer messages than in the Flutter client. Height was missing, not width. Nothing but the quote changes on a normal screen.

- **Short screen**: at least 769 px wide, at most 700 px tall, with a mouse (`pointer: fine`). Tablets are out: their keyboard shrinks the page, and the layout would switch while typing. It is no setting, and works with Compact or without.
- **Read receipts**: the avatars of D470 stand beside the bubble, right of the others' and left of the user's own. Reply, « Start a thread » and « … » take their place on hover, on keyboard focus and while the menu is open; nothing moves. Names stay under the bubble; ticks do not change.
- **Time** (D782): at the end of a one-line text. A text of several lines, or a bubble with reactions, keeps it below.
- **Thread row**: 28 px instead of 41.
- **Quote, every screen**: one line, « ↩ **Bob** text ». Clément chose the bold name over the nameless line of D861, and the same quote on every screen. The name never gives way to the text; it is cut past 184 px only.
- **Measured** in Chromium, Compact, 1267 × 627: a reply with a thread and a reader 198.8 → 128 px, an own one-line message 78 → 40 px. At 1440 × 900 the quote goes from 64 to 44 px, the other boxes measured do not change.
- **Cost**: where the toolbar takes the place of the avatars, their names no longer show in a tip; « Seen » of the menu lists them.
- **Not done here**: the one-row Modern composer, and the pinned message as a chip of the header.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/Density/Density.tsx` (`useShort`), `src/ds/MessageBubble/`, `src/ds/ThreadCard/ThreadCard.tsx`, `src/ui/MessageItem.tsx`, `src/ui/ImageAlbum.tsx`; e2e `short-screen-messages.e2e.ts`, `chat.e2e.ts` (nightly).

## D867. The tiles of a call follow its window in the same frame (reported by Clément, 2026-12-02; completes D571, D629)

> « après avoir redimensionné y'a comme un autre tick de redimensionnement »

In Chromium, the tiles were drawn one frame after the window: pulled smaller, a call of four flipped between 2x2 and a clipped column.

- **Tile width**: the `ResizeObserver` of the grid writes it as a CSS property (`--call-tile-width`), before the paint and with no render of React. `flushSync` was tried: right too, but slower than before on a slow processor (9 tiles, CPU / 4, gap between frames p95: 34 ms before, 36 with `flushSync`, 22 now).
- **Lost release**: a press whose `pointerup` never comes (Chromium with an `alert()` open) ends on `lostpointercapture`; a hover resized the window before.
- **Not explained**: in Dia, the window out of the tab (D618, D821) grows by itself from 559x500 to 659x600 when it opens. Not seen in Chromium, not changed here. That the flip is what Clément saw in Dia is inferred, not measured.
- **Matrix spec** (D418): not concerned.
- **Risk**: jsdom does not resolve `var()`; the specs read the property and the rule that uses it.
- `src/ds/CallStage/CallStage.tsx`, `src/ds/CallWindow/windowDrag.ts`; specs `CallStage.spec.tsx`, `FloatingCall.spec.tsx`; e2e `calls.e2e.ts` (nightly).

## D868. The dialog of Twake Calendar starts at the size of its form (asked by Clément, 2026-12-02; updates D672, D775)

Clément, on chat-ng: the form of Calendar shows as a dialog inside the dialog of Chat; he wants the content of one dialog only.

- **Size**: the box of the two dialogs of Calendar (a new event, D672; an event to answer, D775) starts at 570 × 680 instead of 900 × 800. 570 is the width Calendar gives its form, and the one linagora/twake-calendar-frontend#2218 asks for (`resize` of cozy-interapp, which still wins). Drive, Mail and Tasks stay at 900 × 800; a phone stays full screen.
- **One dialog needs #2218**: it draws the form in the page, without a dialog of its own. The Calendar of today keeps 32 px around its form, seen on chat-ng and measured (165 px before). Chat cannot remove it: it is in the page of Calendar.
- **« More options »** is laid out on 570 px, no longer 900. With #2218 the form asks for more height than the screen has: the frame scrolls as one, « Save » at its end. To settle in Calendar.
- **Attendees missing on chat-ng** (reported the same day, not changed here): in a room of four, the address book of ToM gave 468 people, 310 with an address, none for the three other members, whose directory entries have one. The code of ToM filters the addresses of the book by the visibility each person chose (D78), the likely cause; their choices were not read. D672 said the book did not hide them.
- **Matrix spec** (D418): not concerned, no event.
- `src/ds/IntentDialog/IntentDialog.tsx`, `IntentDialog.spec.tsx`; e2e `schedule-meeting.e2e.ts` (nightly).

## D869. Room under the last row of « Advanced settings » and « About » (asked by Clément, 2026-12-02; completes D767, D770)

Clément, with a screenshot of « Advanced settings »: « ça mériterait un peu plus de padding, notamment en bas ».

- **Cause**: twake-mui gives a `DialogContent` no bottom padding; the room under it comes from `DialogActions`, which these two dialogs do not have. The last row sat on the edge (0 px at 1280 px).
- **Now**: 24 px under the last row of both (32 px at 390 px, where the paper adds 8 px), and 24 px instead of 16 between the title and the first row of « Advanced settings ». A `Stack` inside the content, twake-mui untouched, as D704.
- **Not changed**: « Keyboard shortcuts », without a footer either, has 16 px from the browser's margin of its `dl`. The title of every dialog with an X stood 8 px right of its content (`DialogTitleBar`): see D873.
- **Matrix spec** (D418): not concerned.
- `src/ui/RoomNotificationPrefsDialog.tsx`, `src/ui/AppFrame.tsx`; specs `InfoPanel.advancedSettings.spec.tsx`, `AppFrame.spec.tsx` (helper `src/test/spaceBelow.ts`, shared with `PollDialog.spec.tsx`); e2e in `room-notification-prefs.e2e.ts` (nightly).

## D870. The people picked show in the footer of the picker, the button counts them (asked by Clément, 2026-12-02; updates D256, D480, D321, and the « Select all » of 2026-10-28)

The first pick pushed the rows down under the pointer, and the strip, « Selected users: n » and the ticks said the same thing. Clément approved a mockup.

- **Where**: Add members, Invite readers, New group and the pick step of Assign roles (`ui/PickedFooter`, outside the scroller). The pick of one person (direct chat, ownership) does not change.
- **Footer**: one line of pills (avatar, first name, cross; a press anywhere on a pill removes the person), « Clear all », and the count in the button: « Add (3) », « Invite (3) », « Next (3) ». Both give the focus back to the search.
- **« Select all »** stays in Assign roles only: elsewhere one press ticked the whole address book.
- **Steady rows**: the two dialogs are 640 px high and 480 px wide, full screen at the phone width (`usePickerDialog`). No scroll bar shows on a phone, touch scrolling stays.
- **Air and edges** (Clément, 2026-12-02, on the pull request): 4 px on each side of the line between two rows, in these pickers only and not in Compact (`ListRows` `isSpaced`); the pills scroll from edge to edge, with 16 px at both ends.
- **Rows**: `@localpart` for a person of the own server; the whole id, never cut, and « External » for another server, in Compact too. The e-mail line stays.
- **Add members**: the room and its member count under the title. A search lists only who matches, the people picked being in the footer. From two letters it also lists, greyed (« Already a member », « Invited »), who is in the room; those who are no contact are capped at 20. No result: how to type a whole id.
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: in a large room, a member who is no contact may be past the 20 greyed rows; a longer search finds them.
- Specs `src/ui/peoplePickerFooter.spec.tsx`, `src/ui/peoplePickerRows.spec.tsx`, `src/ds/PickedStrip/PickedStrip.spec.tsx`; e2e `e2e/tests/people-picker-footer.e2e.ts` (nightly).

## Dxxx. The wheel over the pinned banner browses the pins (asked by Clément, 2026-12-02; updates D34, D851, D853)

Clément: with the mouse over the banner of the pinned messages, the wheel should browse them, with an animation.

- **Wheel**: anywhere on the bar, down shows the next pin, up the previous one, stopping at both ends. In a room and in an expanded thread. It changes the banner alone: the conversation does not move, the address keeps its `?event=`, no `pinned_message_opened`. The click is unchanged (D853). Ctrl + wheel, a mostly horizontal wheel and the open quick menu are left alone.
- **Speed**: 40 px make a step (a notch is 100), and a step waits 250 ms after the last one, so that the inertia of a trackpad does not run through the list. Both are constants of `useWheelStep.ts`, tuned on simulated gestures, not on a real trackpad. A mouse that sends 4 px a notch needs ten notches.
- **Motion** (updates D34, which keeps banners still): the text arrives from below going down, from above going up, in 180 ms; beyond 4 pins the stepper slides by one segment, as its last segment stayed solid from the 4th pin on. Only a wheel step animates: not the opening of a room, a pin added or removed, the menu nor `?event=`. « Reduce motion » cuts it.
- **Stepper**: it keeps its 3 px beside a long text (it was squeezed below 1 px on a phone).
- **Matrix spec** (D418): not concerned, no event.
- `src/ds/PinnedBanner/PinnedBanner.tsx`, `useWheelStep.ts`, `src/ui/PinnedBar.tsx`, `PinnedBar.wheel.spec.tsx`; e2e `pinned-bar-wheel.e2e.ts` (nightly).

## D872. « @room » is orange and opens the room info; « @ » before a mentioned person (asked by Clément, 2026-12-02; updates D487, D648, D823)

Reported to Clément: « I receive the mention ping but it's not highlighted », about « @room ». He also asked for « @ » before the name in the pill of a person, « pour confirmer que c'est une mention », and for « @room » to be « cliquable comme les autres mentions ».

- **Orange**: « @room » names the reader too, so it takes the orange of a mention of the reader (D823) instead of the blue, in every bubble (own ones included), in the caption of an album and in a pinned card.
- **Recognised**: in a message that names everyone, also in brackets, after an emoji or a punctuation mark, and in any case; never glued to a letter, a digit or « _ » (foo@room.com, @roommate), in a link or in code. The same rule reads the messages without `m.mentions` (`EVERYONE_IN_TEXT`).
- **Click** (pointer or keyboard): the info of the room opens beside the conversation, from a thread window and in the frame of Twake Space too (`?info=1`, taken off the address at once, as `?search=1`). It never closes an info already open nor changes its view. « @room » is no link in Matrix, so nothing says what it opens: the info was chosen because it lists the members « @room » names. Tracked as `info_panel_toggled`.
- **« @ » before a person**: drawn in CSS from `data-mention="@"`, as the icons of the links (D823), in the bubbles and the composer. The text sent, copied and edited keeps the name alone, as other clients write it; never doubled, never on a room (#general).
- **Album captions** had no mention pill at all: they now get what a text message gets.
- **Not done**: in a pinned card « @room » is orange but opens nothing, and a person there has no pill, as before. In an album caption a link to a room still opens matrix.to.
- **Matrix spec** (D418): reads `m.mentions.room` (v1.7), sends nothing new.
- **Risk**: the pattern is written twice, in `domain/mention.ts` and `ds/RichText/roomMention.tsx`, as `ds/` imports no domain; each copy has its spec. A copied selection of a bubble has no « @ » before the name.
- **Analytics** (D404, D651; Clément, 2026-12-03): the button of « @room » is named `message-room-mention`, in a plain text and in a formatted body; its clicks were told as `message-bubble`.
- `src/ds/mentionPill.ts`, `src/ds/RichText/roomMention.tsx`, `src/ui/RoomsScreen.tsx`; e2e `room-mention.e2e.ts` (nightly).

## D871. The room list names the file sent (asked by Clément, 2026-12-02; updates D31)

> « autant mettre le nom du fichier que j'ai envoyé non ? Plutôt que le placeholder fichier ? »

- **Name**: a last message that is a file without a caption shows its name in the room list and the quick switcher, in a clear or an encrypted room. No name: « File », as before.
- **Unchanged**: image, video, audio and voice keep their word; a caption wins; a deleted or undecrypted message shows no name.
- **Drawn literally**: « 1. Contract.pdf » and « `__init__.py` » are no Markdown (`RoomPreview.isFileName`, `RoomRow.isPreviewPlain`).
- **Matrix spec** (D418): not concerned, display only; `filename`, then `body`, are read as before.
- **Risk**: the name of a file is read in the list without opening its room.
- `src/adapters/matrix/readMessages.ts`, `src/domain/roomPreview.ts`, `src/ui/roomRowText.ts`, `src/ds/RoomRow/RoomRow.tsx`; specs `readMessages.spec.ts`, `roomRowText.spec.ts`, `RoomRow.spec.tsx`; e2e `room-list-preview.e2e.ts` (nightly).

## D873. The title of a dialog with an X starts where its content starts (asked by Clément, 2026-12-02; completes D869)

- **Cause**: `DialogTitleBar` added 8 px on the left of the padding twake-mui gives the title, which already equals the one of the content (title at 440 px, content at 432 in a window of 1280 px; 48 and 40 at 390 px).
- **Now**: the bar has no left padding; its 8 px on the right stay, so the X does not move. Every dialog with the bar follows, twake-mui untouched.
- **Seen**: in « Move to a Space » the title lines up with the rows, no longer with the avatars, which the rows indent by 8 px. The focus ring of the title of « Advanced settings » touches the left edge of the dialog.
- **Matrix spec** (D418): not concerned.
- `src/ds/DialogTitleBar/DialogTitleBar.tsx`, spec beside it; e2e in `room-archive.e2e.ts` (nightly).

## D874. An older Safari skips no row off screen (bug of a user, asked by Clément, 2026-12-02; updates D533)

On Safari 18.3.1 the room list of a user jumped by about 10 px at nearly every frame with nobody touching it. Reproduced with the page zoomed out (the zoom of the user is inferred from their video): WebKit puts the remembered size of an element skipped by `content-visibility: auto` back without the zoom (at 85 %, 56 CSS px seen, 65.9 once skipped). The messages and the emoji groups jumped too.

- `ds/skipOffScreen` is the one place that writes `content-visibility` (ESLint), for `RoomRow`, `MessageBubble` and `EmojiPicker`. In a WebKit that knows `content-visibility` but not `anchor-name` (`@supports`, no user agent) nothing is skipped, and `contain: layout style paint` keeps the containment that skipping brings (D410). A WebKit without `content-visibility` gets neither, as before.
- Measured in the app, Safari 18.3.1, CSS zoom 0.85, scroll positions that jump before and after: rooms 5/40 and 0/40, messages 4/40 and 0/40, emojis 3/40 and 0/40. With the real page zoom, on a minimal page: rows 2/18 and 0/18, bubbles 4/18 and 0/18.
- **Cost**: there every row is laid out (500 at most, D527). A forced reflow of 337 rows took 23 to 31 ms with skipping and 25 to 32 ms without, in WebKit 18.4 on a busy Mac; the first mount was not measured, nor the cost for the messages and the emojis.
- **Not tested**: Safari 18.5 and 18.6 as Apple ships them (the WebKit 18.5 of Playwright is sound): if they lack `anchor-name`, they skip nothing either. Nor Safari 16 and 17, nor the page zoom of Firefox. Drop the rule once Safari before 26 is no longer supported.

## D875. The quote of a reply loads by itself (reported by Clément, 2026-12-02; completes D138, D605)

Clément, on chat-ng: messages sent from the Flutter app showed as « Message not loaded » in the React app, « alors que ça devrait être chargé »; a click on it made them load.

- **Cause**: the quote above a reply was read only among the events the room holds. A message answered from further back was never asked of the server, unless the user clicked the quote (D138).
- **Now**: the read answers at once, and each missing quoted message is asked in the background with `GET /_matrix/client/v3/rooms/{roomId}/event/{eventId}`. Once all settled, one change of that room alone reads the conversation, or the open thread, again. The members are loaded when the author is unknown, so that the name shows.
- **Errors**: 404 and 403 are final until a restart; any other failure is asked again at a later read.
- **Matrix spec** (D418): a standard endpoint, no custom name.
- **Risk**: an edit or a deletion of the quoted message after the fetch is not followed live. The case of chat-ng itself was not replayed.
- `src/adapters/matrix/QuotedMessages.ts`, `roomEventFinder.ts`, `readMessages.ts`; spec `MatrixTimelines.quotes.spec.ts`; e2e `quote-far-back.e2e.ts` (nightly).

## D876. The parents of the relations are asked together at the start (asked by Clément, 2026-12-03: « trouver les bottleneck et essayer de les corriger »)

- **Was**: matrix-js-sdk 43 asks the parent of each reaction, edit or poll answer that is not loaded, one after the other, and the room list waits for all of them.
- **Now**: `prefetchRelationParents` starts these requests when the sliding sync response arrives; `client.fetchRoomEvent` is wrapped so that the loop of the SDK, unchanged, takes each result once. A failed request is asked again once; what nobody takes is dropped.
- **Measured** (production images, 318 rooms, 80 ms added to each request): first row 7.7 s before, 2.5 s after, same data. Details in `docs/performance.md`. The gain on a real account was not measured.
- **Matrix spec** (D418): the same `GET /rooms/{roomId}/event/{eventId}` as before, only earlier. No new endpoint, no new event.
- **Risk**: no cap on the parallel requests; Synapse `develop` has no rate limit on this path as far as read, the proxy in front of it was not checked. To re-evaluate with matrix-js-sdk 44.
- `src/adapters/matrix/prefetchRelationParents.ts`, `startMatrixChat.ts`; spec `prefetchRelationParents.spec.ts`.

## D877. A prefetched panel shows at once at its first opening (asked by Clément, 2026-12-03: « trouver les bottleneck et essayer de les corriger »)

- **Was**: `React.lazy` suspends at its first render even when the chunk is loaded, and React holds the content about 300 ms. The search of the emoji picker did not get the focus at that first opening.
- **Now**: `ui/lazyPanels.tsx` draws a panel whose chunk is loaded directly, else through `lazy`. The choice is made once per mounted panel: an open one never remounts.
- **Measured** (production images, median of 10): emoji picker 345 to 54 ms, poll 332 to 32 ms.
- **Unchanged**: what is prefetched, and when. The Settings screen keeps its own `lazy`, not prefetched.
- **Matrix spec** (D418): not concerned, display only.
- `src/ui/lazyPanels.tsx`; spec `lazyPanels.firstOpen.spec.tsx`; e2e `polls.e2e.ts` and, for the focus, which jsdom cannot show, `chat.e2e.ts` (nightly).

## D878. « Jump to the beginning » asks for the first message once (asked by Clément, 2026-12-03: « trouver les bottleneck et essayer de les corriger »; part of #1357)

- **Was**: the address leaves the date in a React transition, later than the success of the request. The Effect of `useDateJump` saw the old date, asked again, and each answer interrupted the transition until React forced it after about 5 s.
- **Now**: once the beginning is named, the Effect waits for the address.
- **Measured** (production images, 5 000 messages, 8 jumps): 5.3 s before, 0.13 to 0.19 s after; one first-message request per jump.
- **Not done**: the way back and the memory kept, the other parts of #1357.
- **Matrix spec** (D418): the same `/messages` request as before, sent once.
- `src/ui/useTimelineJumps.ts`; spec `useDateJump.router.spec.tsx` (real router); e2e `room-header.e2e.ts` (nightly).

## D879. The composer keeps its place while a room is awaited (asked by Clément, 2026-12-03: « trouver les bottleneck et essayer de les corriger »; updates D166)

- **Was**: on a reload in a room, the view is null before the first sync. The footer took it for a room that is not there and drew no composer, while the head waited with its skeleton: the conversation jumped twice by 120 px.
- **Now**: `footerOf` waits as the head does (`isSettled`, `isOutside`). Meanwhile the composer is drawn disabled, with its usual hint: nobody writes to a room the app does not know yet. The real composer mounts when the room comes, with its draft and its focus.
- **Unchanged**: no composer in a room that is really absent or that the user is not in (D166), nor on the landing of a space (D170).
- **Measured** (production images): layout shift of a reload 0.18 to 0.21 before, 0.10 to 0.12 after in text rooms; a room of images stays near 0.5, its album is another matter.
- **Matrix spec** (D418): not concerned, display only.
- `src/domain/conversationParts.ts`, `src/ui/ChatPane.tsx`, `src/ui/ChatPaneFooter.tsx`; specs `conversationParts.spec.ts`, `ChatPane.spec.tsx`; e2e `composer-kept.e2e.ts` (nightly).

## D882. The Jest shards are balanced by known durations (asked by Clément, 2026-12-03; completes D881)

Clément wants a full CI run, image included, under 10 minutes. `jest --shard` spreads the files by a hash of their path: once `ChatPane.spec` is split in four, two of its files fall in the same shard (382 s of tests there, 206 s on average, simulated on the durations of run 47097414451).

- **`jest.sequencer.js`**, the `testSequencer` of Jest: the longest file first, each to the shard with the least to do. A file out of the list counts for 1 s. Without `--shard`, nothing changes.
- **`jest.slow-specs.json`**: the 30 slowest spec files and their seconds in the CI. A renamed or deleted file fails `src/test/jestSequencer.spec.ts`. An outdated duration only makes the shards less even, no test is lost: refresh it from the logs when one shard lags. The values are those of run 47102098349.
- **Measured** (run 47102098349, branch, no image, with a first list where the `ChatPane` files were estimated): 6 min 48 s; 149 to 282 s of tests in each shard, 797 files, each once. The list now holds the measured values.
- `@jest/test-sequencer`, already installed by Jest, becomes a devDependency.

## D883. Mute / Unmute is in the « … » of the open room (user feedback TWAKE-CHAT-2Z, issue #1546, asked by Clément, 2026-12-03; updates D231, D247)

- **Was**: the row menu of the list had Mute (D247), the « … » of the header did not (D231). Under the « Unread » filter the row of the open room leaves the list once read, and its menu with it: Mute was left only in the info panel.
- **Now**: the « … » of the header has Mute / Unmute after the info item, for a group and a direct message. Same meaning, words and icons as the row: muted is the level `none`, Mute sets `none`, Unmute sets `all`; a room on mentions only offers Mute.
- **Unchanged**: the three levels stay in the info panel (D188, D231). Inside Twake Space the header has no « … ».
- **Matrix spec** (D418): the push rules of D22, nothing new.
- `src/ui/RoomHeaderMenu.tsx`, `src/ui/RoomHeaderMenuItems.tsx`; spec `RoomHeaderMenu.mute.spec.tsx`; e2e `room-header.e2e.ts` (nightly).

## D886. « Assign roles »: the chips start where « Select role » does, each role has air around it (asked by Clément, 2026-12-03; completes D704)

- **Was**: in the step of the role, the chips of the picked people sat 4 px from the edge of the body (the padding of `PickerBody` alone), 16 px left of the « Select role » label; the role rows had no vertical padding, so the line between Moderator and Admin touched the help text of the first.
- **Now**: the chips row takes the 16 px inset of the label; each role row takes 8 px above and below. The 32 px margins of the body and the single line between the roles (D704) stay: with the 8 px of the rows, top and bottom both read 40 px.
- `src/ui/RoomPermissions.tsx`; unit spec on the emitted spacing (`src/test/emittedCss.ts`, shared with `Stack.spec`), e2e in `room-moderation.e2e.ts` (written, nightly, D616).

## D887. The main timeline starts afresh after a gap of the sync (reported by Clément, 2026-12-03)

Clément saw a message of 14:06 above a call of 10:03; a reload put them back in order. Reproduced on the e2e Synapse: a client that misses more than 20 events of a room (`timeline_limit`) gets the latest 20 with `limited: true`. matrix-js-sdk 43 adds them behind the old ones and takes the new backward token (its reset is a TODO, `sliding-sync-sdk.ts`, `processRoomData`). The missed messages then showed above the old ones, or never when the room was held since its creation.

- **Now**: `resetOnGap` resets the main timeline before the SDK adds the events, when none of them is held already. The older pages bring the rest, in the order of the server.
- **Unsent messages** (sending or failed) come back after the received ones.
- **A page asked before the gap** no longer reaches the conversation: the forgotten timelines leave their set (`getTimelineSet` overridden on them alone). Emptying them was tried and given up: it hid messages.
- **Threads** are not reset: `participatedThreads` catches up with them, and `room.resetLiveTimeline` sends a request for each.
- **Cost**: after a gap, the history loaded before is asked again, as after a reload; old mentions leave the Activity the same way.
- **Risk**: an event of the gap fetched into a thread before the sync counts as held, and the gap is not seen. A sort by date was not chosen: it hides the gap without filling it.
- **Not proved**: that the report came from such a gap (no log of that session).
- **Matrix spec** (D418): `limited` and `prev_batch` of MSC4186, used as defined.
- `src/adapters/matrix/resetOnGap.ts`; specs `resetOnGap.spec.ts`, `integration/timelineGap.integration.spec.ts`.

## D888. An indented list line is sent as a nested list (colleague feedback, asked by Clément, 2026-12-03)

A colleague had to write a list with sub-items in Element: the conversion of the typed Markdown read a list marker at the start of the line only, so an indented item became text and cut the list in pieces.

- **Nesting**: an item at least 2 columns deeper than its level opens a list inside the item above (a tab counts as 4); a line less indented goes back to the outer list. One space more stays at the same level. 100 levels at most, the depth the spec advises.
- **Continuation**: an indented line without a marker goes on with the item above, after a line break. A blank line ends the list, as before.
- **Also**: the one-line previews drop the marker of an indented item; a list button of the composer swaps the marker of an item (« - a » gives « 1. a », it gave « 1. - a ») and keeps its indentation.
- **Not done**: the Tab key does not indent in the composer; tables are still not converted.
- **Matrix spec** (D418): `ul`, `ol` and `li` of `org.matrix.custom.html`, nothing new. The messages already sent keep their HTML.
- `src/domain/markdown.ts`, `src/ds/InlineMarkdown/parseInlineMarkdown.ts`, `src/ds/Composer/applyFormat.ts`; specs beside them; e2e `formatting.e2e.ts` (nightly).

## D889. A table of a message is read in full: wider bubble, expand button (colleague feedback, asked by Clément, 2026-12-03; completes D656, D863)

A table that has to be scrolled cannot be understood. Full screen for all the Markdown was refused: everything is Markdown. So: tables only.

- **Width**: the bubble of a message with a table may take the width of the column, in CSS alone (`:has([data-table-scroll])`). A message without a table keeps its cap. Measured at 1440 px: 524 px before, 864 px after. On a touch screen the bubble also takes the place of the hover toolbar, which is then out of the flow and still shown on keyboard focus.
- **Expand button**: one per table, on hover, on keyboard focus, always on a touch screen. It opens the table in the window of the code block (`ExpandWindow`, shared), without Copy; the header row stays in view. The content is the sanitised HTML of the message.
- **Safety**: the place of the button comes from the sanitiser (`data-table-slot`), which refuses that attribute in what a sender writes.
- **Lesson turned into a check**: the styles of the window are an `sx` array, not a spread (a rule with the same key replaced a shared one twice); a spec compares the cells of the message and of the window.
- **Performance**: 162 bubbles, 3200 DOM changes, median of 6 runs: 1256 ms of style with the `:has()` rules, 1236 ms without, within the noise.
- **Limits**: with a mouse the button covers the top right corner of the table while hovered, as on a code block. At 769 px with a mouse, and at 360 px, the bubble is no wider than a plain one: the window is the way. On touch a 36 px row above each table holds the button. A table wider than the window still scrolls in it.
- **Matrix spec** (D418): not concerned, rendering only.
- `src/ds/RichText/` (`TableExpand`, `ExpandWindow`, `Expansions`, `formattedStyles`, `tableStyles`, `sanitizeMessageHtml`), `src/ds/MessageBubble/MessageBubble.tsx`; specs `RichText.spec.tsx`, `MessageItem.tableExpand.spec.tsx`, `tableExpand.spec.ts`; e2e `formatting.e2e.ts` (nightly).

## D890. The chip of the room list stays chosen in its tab (asked by Clément, 2026-12-03; completes D326, D666)

- **Was**: each route (`/`, a room, Create, folders) draws its own `RoomList`, and the chip was a state of it. « Unread » went back to « All » when a first room opened from `/`.
- **Now**: the chip is kept in `sessionStorage`, per account (`twake-chat.room-list-view:<user id>`, `useKeptView`). It also survives Settings, Contacts, Create, the way back to the list on a phone, and a reload. A new tab starts on « All »; a folder deleted or renamed reads as « All ».
- **While the list loads**: an empty view no longer says « Nothing here. » beside « Loading N more conversations… », seen after a reload with « Unread »; it says it once nothing is left to load. A search is unchanged.
- **Why the tab**: a filter left on from another day would hide conversations without the user knowing why.
- **Matrix spec** (D418): not concerned, display only, nothing sent.
- `src/ui/useKeptView.ts`, `src/ui/RoomList.tsx`, `src/domain/extensions.ts`; spec `RoomList.keptView.spec.tsx`; e2e `organise.e2e.ts` (nightly).

## D914. The floating room header blurs what scrolls under it, as WhatsApp (asked by Clément, 2026-12-09; updates D913)

Clément compared the header with WhatsApp (mockups:
https://claude.ai/artifact/E7qYSpxzCFz38QSKRWv4V9, option B): WhatsApp hides
nothing under its header, it blurs it.

- **Blur band**: behind the floating block, one full-width element
  (`floating-blur` of `ds/FloatingTop`) blurs the messages (12 px), with a
  light tint of the background; its mask fades it out 24 px under the
  block, so it has no edge. The list keeps no mask (D913).
- **Title**: no pill any more (reverses that part of D913); a text shadow
  keeps it readable on the blur.
- **Pills** (actions, pins): translucent glass, the paper at 40 % with an
  8 px blur (`glassSurface` of `ds/PaneHeader/ActionPill`), the border kept.
- **Bars** under the header stay on the opaque paper (D913).
- **Measure**: scrolling a room on the dev account, 120 fps with and
  without the band (Chrome, MacBook), no frame longer with it.
- **Matrix spec** (D418): not concerned, nothing goes to Matrix.
- **Risk**: `backdrop-filter` costs more on a weak GPU; a browser without it
  shows the tint alone, still readable.
- `src/ds/FloatingTop/FloatingTop.tsx`, `src/ds/PaneHeader/`,
  `src/ds/PinnedPill/PinnedPill.tsx`; specs in
  `src/ds/PaneHeader/PaneHeader.spec.tsx`,
  `src/ui/ChatPane.floatingHeader.spec.tsx`,
  `e2e/tests/floating-room-header.e2e.ts` (nightly).

## D915. Under the floating room header, the blur sits behind the room name alone (asked by Clément, 2026-12-09; replaces D914)

WhatsApp blurs what passes under the name of the chat, not the whole line;
the full-width band of D914 also looked cut sharply where it faded.

- **Veil**: one `title-blur` element behind the title zone of `PaneHeader`
  (`isTransparent`), 14 px backdrop blur with a tint of the background,
  a `radial-gradient(closest-side, …, transparent)` mask: solid behind the
  name, gone at every edge. No band across the line; elsewhere the messages
  stay sharp.
- **Stacking**: never `isolation` nor a negative z-index on the veil, which
  leave its backdrop empty (Chrome blurs nothing); the veil at 0, the
  other children of the zone at 1.
- **Title** without pill, with a text shadow; **pills** (actions, pins) in
  translucent glass (`glassSurface`); **bars** under the header opaque
  (D913).
- **Measure**: scrolling a room of the dev account, 120 fps with and
  without the veil.
- **Matrix spec** (D418): not concerned.
- **Risk**: a browser without `backdrop-filter` shows the tint alone.
- `src/ds/PaneHeader/PaneHeader.tsx`, `src/ds/FloatingTop/FloatingTop.tsx`;
  specs `src/ds/PaneHeader/PaneHeader.spec.tsx`,
  `src/ui/ChatPane.floatingHeader.spec.tsx`,
  `e2e/tests/floating-room-header.e2e.ts` (nightly).

### D2a. The messages of a space live in the space room itself (decided, 2026-10-05; replaced by D170 in Chat alone)

In Matrix a space is a room, so its timeline can hold the messages of its
channel: no extra room, no link to keep in sync. The cost: other Matrix
clients (Element) hide the timeline of a space. To confirm with the Twake
Space team: the alternative is a dedicated child room flagged as the channel
of the space.

## D210. Tokens go only to https services; CSP connect-src never open by default (asked by Clément, 2026-10-16; updates D11, security audit of 2026-10-16, finding 6)

The Matrix access token is sent to the ToM URL that the well-known of the
homeserver gives, and `connect-src` fell back to `https: wss:` without
`CSP_CONNECT_SRC`: a well-known pointing to another host would have received
the token.

- `isServiceUrl` (`src/domain/serviceUrl.ts`): `https:`, or `http:` on
  `localhost` / `127.0.0.1` only (dev, e2e stack). Every URL of the
  well-known (ToM, identity servers, LiveKit, Meet) and `ANALYTICS_URL`,
  `TWAKE_PROXY_URL`, `TWAKE_DRIVE_URL`, `SSO_URL` must pass it, otherwise the
  service is absent.
- `docker/40-twake-env.sh`: without `CSP_CONNECT_SRC`, `connect-src` holds
  only the homeserver, analytics, proxy, Sentry, Drive and SSO origins; ToM,
  LiveKit and Meet are blocked and the log says so. A deployment sets
  `CSP_CONNECT_SRC` to their origins.

### Services read from the well-known at start (asked by Clément, 2026-10-16)

The Helm values of Chat do not set `CSP_CONNECT_SRC`, so the first version
would have blocked ToM, LiveKit and Meet at the next restart. Now, without
`CSP_CONNECT_SRC`, `docker/40-twake-env.sh` reads
`<homeserver>/.well-known/matrix/client` (3 tries, 5 s each, busybox `wget`),
and adds every `https:` origin found in it, with its `wss:` counterpart, to
`connect-src`. The well-known is as trusted as the homeserver (the operator
controls both). Templated URLs (`{username}`) and `http:` are dropped. If the
fetch fails the CSP stays closed and the log warns; it never falls back to
`https: wss:`.

### CSP_CONNECT_SRC adds to the well-known (asked by Clément, 2026-10-16)

The LiveKit server of the calls is named by the token service, not by the
well-known (in dev `livekit.prod.twake-b2b.lin-infra.net`). `CSP_CONNECT_SRC`
now adds its origins to those of the well-known instead of replacing them, so
the Helm values only name that host.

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

## D902. « All on the left » follows the Figma: name in bold, count and add button on the reactions, no time on hover (asked by Clément, 2026-12-09; updates D782 in that mode)

Clément compared the flat rows with the Figma « left alignment » and asked to follow it on every point. Only the flat rows change (`bubbleAlign: 'left'`); the bubbles stay as they are.

- **Name**: the author's name of a flat row is in bold (600) in the colour of the text, not the primary blue of the bubbles.
- **Reactions**: a pill shows its count even for one person (« 😊 1 »); D782 keeps « 👍 » alone in the bubbles. After the pills, an « Add a reaction » pill with a smiley opens the emoji picker of the message (`MessageReactions`, shared by a message and an album).
- **Time**: a following message of a group shows no time, not even on hover in the avatar column (the gutter time of the flat rows is gone); its pin and « edited » stay after the text. The first message keeps its time beside the name.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/MessageBubble/FlatRow.tsx`, `MessageParts.tsx`, `src/ds/ReactionChips/ReactionChips.tsx`, `src/ui/MessageReactions.tsx`, `src/ui/ReactionPickerPopover.tsx`; specs beside them, `e2e/tests/all-left-figma.e2e.ts` (nightly).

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

## D642. A badge says what it counts: blue for unread, red for what targets the user (asked by Clément, 2026-11-09; reverses the all-blue of D615 for mentions and the bell)

The team preferred blue badges; on the bottom bar a blue count sat on the blue of the current tab, and the bell is blue too. Two previews followed: this one, and a WhatsApp-like one (all blue, the Chat tab counting conversations), judged a bit too funky by a colleague for the first and set aside by Clément for the second.

- **Blue** (`primary.main`): unread counts, on a room row, a folded section or space and the Chat tab (still a count of messages); the dot of « Marked as unread » (D615).
- **Red** (`error.main`): what targets the user: the « @ » of a mention wherever it shows, and the count of the bell. `UnreadBadge` takes `isAlert`, `hasMention` by default.
- **Grey**: a muted room, a mention included (D187). The count of the title of the Activity stays as D224.
- **Ring**: a badge on an icon (the bell, the bottom bar) has a 2 px ring of `background.paper` that detaches it from the icon; a row of the list has none (D601).
- Unchanged: the current tab of the bottom bar, its filled grey icon on a grey pill (D615).
- Risk: `isDot` with `isAlert` would draw a red dot; no caller does so today.
- `src/ds/RoomRow/RoomRow.tsx`, `src/ds/IconAction/IconAction.tsx`, `src/ds/BottomNav/BottomNav.tsx`, `e2e/tests/badge-colours.e2e.ts`.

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

## D919. With avatars or names under the messages, no read ticks at all (asked by Clément, 2026-12-10; updates D470)

With the avatars style, an older own message kept its blue double tick while the avatars of the readers sat under a later one, some readers missing: two signals that disagreed. When « Read receipts under messages » is Avatars or Names, no own message or album shows a tick, sent or read; the readers under the messages say who read, as on Messenger. The clock of a message being sent stays. Ticks only (the default) keeps its ticks and colours. The ticks of the room list do not change.

- All on the left (reverses the rule of PR #1613, 2026-12-08): the tick of an own message stands right after its text, as the marks, no longer on a line under the message; it shared that line with the avatars, which no longer show beside a tick. A message with no text (an attachment alone) keeps its tick under the attachment. The seen avatars stay under the message.
- **Matrix spec** (D418): not concerned, the same `m.read` receipts. **Risk**: with avatars or names, a sent message nobody read shows no mark once its clock goes.

## D929. The feedback button sits in the top bar instead of floating (asked by Clément, 2026-12-09; reverses D40 and D848 on the place of the button)

- **Why**: the draggable round button floated over the conversation and fought the composer and the « @ » and « ↓ » buttons (D848).
- **What**: it is an icon button of the top bar, before Help: `slots.right` of `TwakeBar` (`PlatformBar`) and the `feedback` prop of `ds/AppBar` (`LocalAppBar`). Only when the feedback service is enabled (`getFeedbackService`), never on an embed route. No drag, no stored place, no bottom offset (D848 no longer applies).
- **Dependency**: `FeedbackBarButton` of `@linagora/twake-feedback` 2.x, which no longer exports `FeedbackButton`.
- **Matrix spec** (D418): not concerned, display only.
- `src/ui/FeedbackButton.tsx`, `src/ui/AppFrame.tsx`, `src/ds/AppBar/AppBar.tsx`; specs beside them, `e2e/tests/feedback.e2e.ts` (nightly).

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

## Dxxx. In « All on the left », the hover toolbar holds the right edge of the content column (asked by Clément, 2026-12-11)

- **Why**: the toolbar of a flat row (quick reactions, Reply, « … ») stood at the right edge of the whole row: on a wide screen, about 1000 px from a short message.
- **Options**: the right edge of the row (Slack, Element: stable, far), the right edge of the content column (stable, closer), right after the text (closest, but it moves from one message to the next). Clément chose the column.
- **What**: the toolbar slot is drawn inside the content column of `FlatRow` (at most `FLAT_CONTENT_MAX_PX`, 900 px), above its top right. The tint of the hover stays the whole width of the row. The bubbles do not change.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/MessageBubble/FlatRow.tsx`; `MessageBubble.flatLayout.spec.tsx`.

## D940. The Drive picker waits 60 s before it gives up (2026-12-15; updates D760)

- **What**: the picker of Drive (`TwakeDrivePicker`) is given up as `intent-timeout` 60 s after the click, no longer 30 s. Mail, Calendar and Tasks keep 30 s.
- **Why**: Sentry TWAKE-CHAT-2P (19 events, 5 users since 2026-11-26): the stack answers the intent (`POST /intents` 200), but Drive's frame sends no `readyToUse` within 30 s on slow links (users in Vietnam, an Android phone).
- **Risk**: on a stack that really fails, the skeleton shows 30 s longer before the toast. The close button of the dialog stays shown meanwhile.
- **Matrix spec** (D418): not concerned.

## D939. Twake Assistant summarises a picked period (2026-12-15; updates D933)

- « Summarize › » in the header « … » menu offers periods (since my last read, today, 7 or 30 days, custom local days). A pick opens the pane of D933 on them; only a chip click sends them.
- A choice is a submenu, a form a dialog: never inside a menu.
- Past 20 pages or 40,000 characters, only the newest part counts. Upgrade: `/timestamp_to_event` (MSC3030).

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

## D930. A fade instead of the blur under the header, and the composer floats at every width (asked by the designer, 2026-12-11, mockup « Chat header fade »; replaces the blur of D916, updates D906 and D927; updated 2026-12-14)

Swann's mockup (https://claude.ai/artifact/TC5Nw5uPqtG9onWWnELC5y): a fade is softer to the eye than the blur glass and easier to reuse elsewhere.

- **Top**: no blur layer in `FloatingTop`. The timeline is masked, and its messages fade progressively behind the header: from the foot of the header, transparent 40 px above, 5 % at 24 px above, 15 % at 8 px above, opaque 8 px below (16, 32, 48 and 64 px under the 56 px header; Swann, 2026-12-13, tuned in the browser; was transparent down to the foot and opaque 48 px below). The stops follow the header height, so Compact fades the same. At every width, a phone too (Swann, 2026-12-11). The glass of the action pills stays (D914).
- **Bottom**: in the `new` layout the composer floats over the conversation at every width (was below 769 px only, D906). From 769 px up it is a card 16 px from the sides and the bottom, 8 px in Compact (Clément, 2026-12-14; was 32 px and 24 px at every density), rounded 24 px, set apart by its border alone, without a shadow (Swann, 2026-12-13); its side strips let the pointer through. The conversation runs to the bottom of the page under it and fades on the last 40 px. At the bottom of the conversation nothing fades. The room under the thread windows (D785) already counts the composer, so the larger of the two applies to the last message and the round buttons, never the sum.
- **Phone**: the field is rounded 28 px when collapsed and 22 px when open (was 28 px in both, D927), with the same easing.
- The classic layout keeps D564.
- **Matrix spec** (D418): not concerned, display only.
- **Risk**: a CSS mask over a long list costs a composite layer on low-end devices; the blur cost more.
- `src/ds/Timeline/Timeline.tsx`, `src/ds/FloatingTop/FloatingTop.tsx`, `src/ds/Composer/FloatingComposer.tsx`, `Composer.tsx`, `src/ui/ChatPaneFooter.tsx`; specs `Timeline.spec.tsx`, `FloatingComposer.spec.tsx`, `Composer.mobile.spec.tsx`, `ChatPane.floatingHeader.spec.tsx`, `ChatPane.floatingComposer.spec.tsx`; e2e `floating-composer.e2e.ts`, `floating-room-header.e2e.ts`, `timeline-edge-fade.e2e.ts`, `mobile-composer-states.e2e.ts` (nightly).

## D936. The reactions of an album caption show under the bubble (asked by Clément, 2026-12-15; updates D89)

- The caption of an album is the body of its last image (D89): a reaction to the caption is a reaction to that image.
- With a caption, the chips of the last image show under the bubble, where the user expects them for a text, not on its tile. The other tiles keep theirs; without a caption nothing changes.
- `src/ui/ImageAlbum.tsx`, `reactionChips`.

## D951. The assistant icon plays on mouse hover only; the mic is centred on a one-row Compact field (asked by Clément, 2026-12-16; updates PR #1734, D948)

- **Why**: the icon moved when it appeared, and on touch screens a tap played it; the round button of the Compact composer sat 1 px low against the one-row pill.
- **What**: `AssistantIcon` rests on its first frame (no autoplay) and plays on `pointerenter` only for `pointerType === 'mouse'`, never with reduced motion. In Compact, the row of « + », field and microphone / Send is centred while the field has one row and stays at the bottom once it has more (`isTall`); Modern unchanged.
- **Risk**: a line that only wraps softly grows the field without `isTall`, so the buttons stay centred until a line break.
- **Matrix spec** (D418): not concerned.
- The panel button of the header and « Summarize » of the menu draw it too; ESLint forbids importing `Ai` and `Assistant` of twake-icons.
- `src/ds/AssistantIcon/AssistantIcon.tsx`, `src/ds/Composer/Composer.tsx`; specs `AssistantIcon.spec.tsx`; e2e `composer-style.e2e.ts`.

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

## D941. The selection of messages takes the place of the room header (asked by Clément, 2026-12-15; updates D183)

- **Before**: a dark band at the top of the timeline, under the glass header (D914), which covered it.
- **Now**: in a room, the header shows the selection instead of the room: the cross and the count on the left, the actions (Forward, Download, Copy, Pin, Delete) in the glass pill on the right, as icons with a tooltip below `md`. One layer, the same height: nothing overlaps, nothing jumps. Escape or the cross brings the room back.
- **Unchanged**: the thread window and the room list keep the band (`ds/SelectionBar`): neither has a floating header.
- **Matrix spec** (D418): not concerned, display only.
- `src/ds/SelectionBar/SelectionHeader.tsx`, `PaneHeader` `bar`, `src/ui/MessageSelectionBar.tsx` `inHeader`.

## D943. The meeting card is drawn without a bubble; the room panel keeps its date tile (Bob and Clément, 2026-12-15; updates D769)

Bob's feedback, with the Figma frame « Eventcardinvitation » (file uLw3iWnOEGaRlJnfPz4Pv0, node 44390:12286). Clément: every piece of information shown today stays, only its look follows the design.

- **No bubble**: a message with a meeting is drawn as a jumbo emoji is (D226): bubble transparent, no shadow, no tail (`isBubbleless` of `MessageBubble`, same path, text size unchanged). The card keeps its own surface; time and status stay under it, on the right. This reverses « the bubble is its surface » of D769.
- **Card**: white, 12 px radius; header band tinted with the warning orange; date icon 50 px, a white rounded square whose top third is an orange band with the month in white, the day under it; « See in your Calendar » in the primary colour. Title, date, zone, participants, Join, copy and answers stay.
- **Orange of the band**: `palette.warning.main` of the theme, the month in `palette.warning.contrastText` (D245: no raw hex); Figma's `#f67e35` is the nearest, not the same.
- **Room panel**: each row keeps its date tile, now in the card's new look (orange band, month in white, day below; Clément, 2026-12-16); the date and hours text stays as it was, for a series too, with no recurrence label (a room may hold several series, daily or weekly).

## D881. The unit tests run in eight parallel CI jobs (asked by Clément, 2026-12-03: « la dev doit être déployé avec une CI qui prend moins de 20 minutes »; updates D411)

- **Was**: one `check` job played every spec file one after the other on its runner. It went from 24 to 29 minutes in a week, then was cut twice at 30 minutes: no image, no deploy.
- **Now**: the job `test` runs `jest --shard=N/8` on eight runners beside `check`, which keeps the rest. The image waits for both. The limit of both jobs is 20 minutes.
- **Unchanged**: every spec file runs, once. A pull request still runs the lint alone (D412).
- **Risk**: nine runners at once, shared with the other repositories.
- **Matrix spec** (D418): not concerned, CI only.
- `.github/workflows/ci.yml`.

## D911. The typecheck runs on a GitHub runner (asked by Clément, 2026-12-09; updates D881)

- **Was**: `npm run typecheck` ran in `check`, on a `linagora` runner (2 GiB in all, heap capped at 1536 MB). On 2026-12-09 `tsc` ran out of heap there (it needs about 1.55 GB): no image, no deploy.
- **Now**: a job `typecheck` runs it on `ubuntu-latest` (16 GB, free for a public repository); the image waits for it too. Still nightly, by hand or for a tag, never on a pull request (D411).
- **Why not more heap**: no more memory on `linagora` (Romain, 2026-10-27), and a heap near 2 GiB gets the runner's process killed (exit 137).
- **Risk**: depends on GitHub-hosted runners, and on the repository staying public.
- **Matrix spec** (D418): not concerned, CI only.
- `.github/workflows/ci.yml`.

## D935. A pull request also runs the typecheck and the size budgets (asked by Clément, 2026-12-15; updates D412, D922)

A type error and a budget over its limit were found only at night and held `main` red (#1684, 9c68821d) while D922 kept them off pull requests.

- **Now**: the `typecheck` job of `ci.yml` runs on a pull request too, and a `budget` job builds and checks the budgets there; both on a GitHub runner (D911): the 2 GiB `linagora` runners cannot hold tsc or the build.
- **Unchanged**: the specs of a pull request (D922); the lint (D884); the image at night, by hand and for a tag (D411).
- **Risk**: a few more minutes per pull request; the typecheck and the build run on every push of it.
- **Matrix spec** (D418): not concerned, CI only.
- `.github/workflows/ci.yml`.

## D955. Classic emoticons become their emoji as they are typed (suggestion of a user, asked by Clément, 2026-12-17)

« :D », « :) », « :P », « ;) », « <3 », « :3 », « ^^ »… become 😄, 🙂, 😛, 😉, ❤️, 😺, 😊 in the composer (table in `src/ds/Composer/emoticons.ts`).
- **When**: on the space or the new line typed right after the emoticon, and on send for the one that ends the message. The emoticon starts the text or follows a space: « http://x:D », « 12:30 » and « abc:P » stay. Never in code (a fence or an open « ` » on the line), never on a paste.
- **« :v »** (Clément, 2026-12-17): a Pac-Man, which neither Unicode nor the Flutter client has. It is sent as the text « :v » and the bubbles of Chat draw it as a Pac-Man image of the app (`ds/RichText`), with the same rules (after a space or the start, before a space or the end, never in code); other clients show « :v ». No custom emoji (MSC2545): no upload, nothing new on the wire.
- **Shortcodes**: « :clown » still opens the list of names, but an emoticon (« :P », « :D », « :o », « :v »…) opens none: Enter sent its first name in place of the message (`isEmoticon`, `ConversationComposer`). « :pa » and « :d » still open it.
- **Matrix spec**: not concerned (the emoji is plain text of the body). Files: `src/ds/Composer/emoticons.ts`, `typedEmoticon.ts`, `Composer.tsx`; e2e `emoticons.e2e.ts`.

## D963. The composer choice is asked again, since Compact changed (asked by Clément, 2026-12-20; updates D950, follows D960)

- **Why**: Compact now grows as one piece (D960); whoever chose before saw another composer. Every user picks again.
- **What**: the step `composer-choice` of the first-run dialog becomes `composer-choice-2`, so every account that saw it is asked that step alone. As in D950: « Done » alone closes it, the cards start on the 50/50 arm (`composerArm`, Clément: keeps the `kept` measure), the old ids stay in the seen list. Below 769 px it is not asked.
- **Risk**: same as D950 (not inside Twake Space, not with blocked storage). A user who keeps Compact still has to click « Done ».
- **Matrix spec** (D418): not concerned, the account data is unchanged.
- `src/domain/personalizedSteps.ts`, `src/ui/PersonalizeDialog.tsx`, `src/ui/PersonalizeStepBody.tsx`, `src/ui/PersonalizeSteps.tsx`; spec `PersonalizeDialog.spec.tsx`; e2e `flows.ts`.

## D944. A gallery goes out once all its files are up; videos join it (decided by Clément, 2026-12-15; completes D89)

- Events go out once every file is up, back to back: the recipient gets one ready gallery.
- A room turned encrypted after the upload refuses the send (`room_encryption_changed`); the files go up again.
- Images and videos share an album; other files stay apart.
- Caption and mentions are set at send time, on the last file sent.

## D954. The « + » menu with search, in both composers (asked by Clément, 2026-12-16; prototype of Bob and Swann)

The « + » of the Modern and of the Compact composer opens a panel of actions above the field, with a search.
- **Open**: « + » shows a cross (named « Close ») while the panel is open; the search takes the place of the text in the same box, after a fixed « / » that is never part of the draft. The draft is hidden, not cleared, and comes back on Escape, Close or after an action.
- **Rows**: only what the app does today, in order: Upload from device, Upload from Twake Drive, Create poll, Create event (Calendar), Create task. Note, video link, document, presentation and spreadsheet do not exist yet: not listed, never a dead row. A single source (attach alone) still picks a file at once.
- **Search**: title and subtitle (« Source • description »), case and accents apart; the first match of each line in bold primary; « No actions found for "…" ». Arrows move, Enter runs, Escape closes.
- **Matrix spec**: not concerned. Files: `src/ds/Composer/AttachMenu.tsx`, `PlusPanel.tsx`, `usePlusMenu.ts`, `plusRows.tsx`; specs `Composer.plusMenu.spec.tsx`; e2e `plus-menu-search.e2e.ts`.

## D960. The Compact composer grows as one piece (asked by Clément from the designers' feedback, 2026-12-18; updates D948, reverses the centring of D951)

- The field keeps a 24 px radius at every height; only its height animates (200 ms), measured from its content (`useMeasuredHeight`). The content sits at the bottom of the clipped box, so the input line never moves; popups stay outside the clip. « + », microphone and Send stay at the bottom at every height.
- The « + » keeps its Plus and turns 45° while open. The Scribe star stays still while its options are open (`AssistantIcon isStill`).
- No transition with reduced motion; Modern unchanged. Matrix spec (D418): not concerned.

## D964. A video leaves with its index first (asked by Clément, 2026-12-21; completes D526)

- The homeserver ignores `Range`: a `.mov` or `.mp4` whose `moov` follows its media plays only once downloaded whole. `uploadAttachment` moves it first, no re-encoding, in a clear room only. In any doubt the file leaves unchanged. Videos already sent stay slow.
- **Matrix spec** (D418): not concerned.
- `src/domain/videoIndex.ts`.
