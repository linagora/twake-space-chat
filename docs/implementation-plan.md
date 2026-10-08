# Implementation plan

What is left to make Twake Chat a complete v1, in the order to do it. Decisions
are referenced by their id in `DECISION.md` (D1 to D13), Element complaints by
their rank in `docs/research/critiques-element.md` (C1 to C10). Written
2026-10-05; update it when a phase closes.

No durations: order, dependencies and a size (S, M, L) only.

## Before anything: the demo

- `npm run dev`, then `http://localhost:3000`: sign-in goes to the SSO of
  `matrix.linagora.com`.
- **Not verified yet**: a real session on `matrix.linagora.com`. Everything was
  tested on the local stack. The first sign-in with a real account tells
  whether Synapse accepts the `localhost` redirect, how long the first sync of
  a large account takes, and whether encrypted rooms decrypt after the
  recovery key.

## 1. Where we are

| Area | Done | Partial | Missing |
|---|---|---|---|
| Domain, use cases | Rooms, channels, unread (threads and their mentions included, mute honoured, mark as unread), messages, attachments (inline images, threads, server size limit), history paging, search, mute, contacts, invitations, reply, edit, delete, reactions, typing, mentions in rooms and threads, message links, room management (create DM/channel/space/sub-space, invitations, join, leave, invite, remove, roles, settings, space hierarchy, read a whole space) | Voice messages, polls, status (D54, phase 10) | |
| Matrix adapter | Sliding sync (growing window, open-room subscription), SSO sign-in, session shared by the tabs (D19), soft and hard logout, local echo with retry, send text and files, receipts, relations (edits, replies, reactions), redaction, typing, `m.push_rules` and `m.marked_unread` account data, `RoomManagement` (createRoom per D17, invitations, membership, power levels, hierarchy) | Memory store (full resync on reload) | Persistence |
| Encryption | Rust crypto, recovery-key verification, recovery setup, undecryptable reasons, encrypted attachments, SSO re-authentication (fallback page), verification by another device (SAS emoji, both ways), identity reset (key to ToM, D14), device list (verify, sign out), identity-change warning (accept), local search index (IndexedDB, filters) | SSO re-authentication tested with unit tests only (the popup needs a real SSO); the index is plain text on the device (D21) | Crypto off the main thread |
| Twake services | Well-known discovery (`app.twake.chat` included), ToM directory (contacts, person card, invitation), client config parser | `@linagora/twake-oidc` wrapped but not wired in the session | Address book (D18: ToM has no `twake_chat` to read) |
| UI | Light, dark and system themes, phone layout (stacked panes), keyboard (one stop per conversation and per toolbar, F6 regions, focus on view change), Sign-in, links from Twake Space (`?event=`, `?thread=`, `?user=`, back link), profile of a person from a message, settings of the account (D32, D41: profile, recovery key, public key of the device, rename and sign out all devices, ignored people, language, help), verification dialog, room list (mark read/unread, favourites, low priority, quick filters, drafts, Ctrl+K; author, last message, time, ticks and mute of each row, D31; spaces as a tree with their channels and sub-spaces, foldable, « Add subspace », D2b), timeline (new-messages line, inline images, typing line, pinned banner, go to a date), composer (« @ » completion, emoji picker, drop and paste, drafts, ↑ to edit, Markdown), thread card and panel, info panel, room search, device verification, message actions (toolbar, quote, reactions with their names, copy link, delete confirmation, forward, pin, edit history, seen by, report), ignore a person, creation dialog (DM through ToM contacts or Matrix id, channel, space), invitations, members with roles and person card, room settings and leaving, channels of a space | 5 locales are English copies except what phases 2 and 3 added; no editing of the own profile (D18, D41) | Calls |
| Notifications | Levels per room (every message, mentions, nothing) and account defaults in push rules (D22), browser notifications (live, decrypted, once per message, permission asked at the first action), tab title and icon badge, optional sound, activity view (mentions, followed threads), web push with the tab closed (Sygnal gateway, sender, room and text in the clear, on by default, D22, D62, D70, D71) | | |
| Analytics | `Analytics` port, typed catalogue documented event by event, consent in the account data, batches to ToM (D26), page views | | The endpoint in ToM (ToM team) |
| Tests, tooling | 272 unit, 50 integration (Synapse, Postgres, Dex, LDAP, ToM, mail), 35 e2e with axe on every screen (one agent assertion through OpenRouter, skipped without a key), CI workflow, e2e hook, demo data in `e2e/scripts/seed.mjs`, a room per e2e test that writes | `realHomeserver` « reply in a thread, then reads it all » fails about one full run in three (`event_not_found` on the receipt) | A first green CI run (no remote yet), perf budgets, screen reader audit |
| Production | Rsbuild build; POC image (nginx non-root, read-only, `/.env.js` and CSP from the environment, `docs/deploy.md`) | CSP `connect-src` open to any https origin | Narrowed CSP, e2e against the image, release process |

## 2. Scope of v1

Rooms, direct messages, Spaces, Channels (discussion and broadcast), Threads,
end-to-end encryption, calls, search, responsive layout, and the embedding in
Twake Space (D1).

**Not in v1**, so that nobody assumes it: multi-account, stickers and custom
emoji packs, the online state of presence, location sharing, bridges UI,
widgets, the recovery words on ToM (D11). Polls, voice messages and the
status came into v1 on 2026-10-07 (D54, phase 10).

## 3. Definition of done, for every item

1. Unit tests on the domain and use case, with the in-memory adapters.
2. Integration test of the adapter against the Docker stack (`test:integration`).
3. One `e2e/**/*.e2e.ts` per screen or flow changed (the commit hook enforces it).
4. axe clean on the screen, usable with the keyboard only.
5. Every user action in the analytics catalogue, with its outcome event.
6. Every string in the seven locale files.
7. `DECISION.md` updated when the real server contradicted an assumption.
8. `npm run lint && npm run format:check && npm run typecheck && npm test`.

## 4. Phases

### Phase 1. Real server and foundations (M) — done, 2026-10-05

Goal: the app holds on a real account, and a reload is instant. Addresses C5.

- Done: first real session on `matrix.linagora.com`; a room list that grows on
  scroll and a subscription for the open room; the tabs share one client
  in a shared worker (D19).
- Done: persistence. Sliding sync keeps nothing on the device (the SDK restores
  a saved sync only for `/sync`), so the app keeps the last room list per
  account and shows it until the first sync answers (D19); the crypto store is
  in IndexedDB.
- Done: local echo (« Sending… », then sent, or « Not sent » with Retry and
  Discard); session end (soft logout through the SSO on the same device, hard
  logout forgetting device, list and keys; sign-out clears the keys store).
- Done: day dividers and grouping; off-screen messages skipped with
  `content-visibility` instead of a windowing library.
- Done: the five copied locales translated; CI workflow
  (`.github/workflows/ci.yml`, checked with actionlint, never run: the
  repository has no remote yet).
- Left: switch to `rsbuild-config-twake-app` when it is published; an
  integration test with a 300-room account; true windowing if a timeline of
  thousands of loaded messages shows in the profiles.

### Phase 2. Complete messaging (L) — done, 2026-10-05

Goal: nothing a Slack user expects is missing in a conversation. Addresses C7, C10.

Done: everything below except what « Left » lists, each with its e2e test.
Left, small and not blocking: a searchable full emoji set (the picker has
64 common ones), a formatting toolbar in the composer. Video preview and
real upload progress: done, 2026-10-06.

- Thread panel: opens from the card in place of the info panel (D3), reply in
  thread, threaded receipts, thread mention counts.
- Message actions: reply, edit, delete, reactions, copy link to a message.
- Rendering: formatted messages (sanitised HTML, behind `render_html`),
  mentions with completion and `m.mentions`, links, emoji picker.
- Typing indicator that does not move the timeline; read receipts of others.
- Media: authenticated media for avatars and thumbnails, inline image and
  video preview (decrypted for encrypted rooms), drag and drop, paste, upload
  progress, size limit from `/_matrix/media/v3/config`.
- Unread: honour the push rules (a muted room does not count), unread marker
  in the timeline, mark as unread.

Done when: each action has its e2e test; the thread scenario of D3 passes in
the browser (card, panel, reply, room becomes unread for the other user).

### Phase 2b. What other messengers taught us (« top 20 ») — done, 2026-10-06

Chosen from `docs/research/bonnes-idees-messageries.md` for their low cost
and high use; each item has its unit tests and an e2e test
(`organise`, `message-extras`, `display`), the adapter work its integration
test (`messageExtras.integration.spec.ts`).

- Room list: favourites and low priority (`m.tag`, row menu, sections on top
  and at the bottom), quick filters All / Unread / Favourites / Direct (the
  open room stays in Unread), the draft of a conversation on its row,
  Ctrl/Cmd+K to open a conversation by its name.
- Composer: a draft per conversation and per thread (storage of the tab,
  never `localStorage`), ↑ in an empty composer corrects the last message,
  chat Markdown (bold, italic, struck, code, code blocks, links, quotes,
  lists; Enter inside a ``` block makes a new line), for edits too.
- Messages, under « More actions »: forward (a file keeps its key), pin and
  unpin (`m.room.pinned_events`, banner under the header, list in the info
  panel), edit history, « Seen by », report to the server admins; the names
  behind a reaction on its chip; the recent reactions first.
- People: ignore someone from their profile (`m.ignored_user_list`), their
  messages hidden, held ones included.
- Settings: a Display dialog (12/24-hour clock, compact layout), the text of
  the message in browser notifications or not; « Go to a date » in the info
  panel (`?date=`).
- Not done, known ceilings: « Go to a date » reads at most 20 pages back;
  the filters only see the rooms synced so far; a forwarded encrypted file
  carries its key into the target room, as in Element (in clear text if
  that room is not encrypted).

### Phase 3. Rooms, Spaces, people (M)

Goal: a user organises their conversations without another client.

- Create a direct message, a channel (discussion or broadcast), a sub-space
  (D2b); join, leave, invite, remove; accept or decline an invitation.
- Member list, roles (power levels), room settings (name, topic, avatar).
- Channel discovery inside a space; mark a whole space as read.
- Contacts and invitation screens on the existing ToM use cases; person card
  (`ContactPopover` of twake-mui); hide profile edition when
  `matrix_profile_updates_allowed` is false (D12).
- Read the client environment (`twake_chat`) from ToM instead of constants.

Done when: a new user creates a space, a channel in it, invites a contact
found through ToM, and both exchange messages (e2e on the Docker stack).

**Closed 2026-10-05.** The e2e « a new user creates a space and a channel,
invites a contact found through ToM, and they talk » passes. Left aside: an
account profile screen (none exists, so nothing to hide yet, D18); paging of
the member list past 50; reusing an existing DM instead of creating one.

### Phase 4. Encryption, complete (L)

Goal: none of the top complaints about Element. Addresses C1, C2, C8.

- Done (D14): the recovery key is kept by ToM and a new device unlocks itself.
- Done: re-authentication through the SSO fallback page of Synapse (D20),
  for a device sign-out and an identity reset.
- Done: verification by another device by comparing emojis, asked from
  either side; one at a time. QR code shown for the other device to scan,
  or scanned from the other device with the camera (D28).
- Done: identity reset, saying what it costs; the new key goes to ToM.
- Done: « Security and devices »: list, verify, sign out (a client without
  keys says so and offers no verification).
- Done: trust shows only when actionable: a member whose identity changed
  (room warning, profile, accept).
- Done: local search index in IndexedDB fed by every message read
  (decrypted, edited, deleted); filters author, date, with a file (D21);
  sealed at rest and served by a worker.
- Left: crypto and index off the main thread if the measurements ask for it;
  the 5 000-message measurement of the index.

Done when: the two-device scenario passes in real browsers with persisted
stores, including a reload in the middle; a search on a 5 000-message
encrypted room answers from the index.

### Phase 5. Twake Space integration (S)

Goal: Twake Space sends the user to Chat (D15: a link, no iframe).

- Done: `/rooms/:roomId`, `?event=` (scrolled to, highlighted, history read
  back up to ten pages), `?thread=`, `?user=`; an unknown or not-joined
  room explains itself and offers to join.
- Done: sign-in keeps the URL asked for (e2e from a signed-out link).
- Done: « Back to Twake Space » from `TWAKE_SPACE_URL` (run-time config).
- Done: the Chat tab of Twake Space frames `/embed/rooms/:roomId` (D39,
  ADR 010): the room alone with its info panel, sign-in in a hidden frame
  then a popup, `frame-ancestors` from `TWAKE_SPACE_URL`.
- To do: the entry of Chat in the table of embedded apps of Twake Space
  (their repository).
- To define with the Twake Space team: how Space gets the unread counts and
  the threads of a channel without a frame.

Done when: a link from another origin to a room opens that room after the
sign-in (e2e).

### Phase 7 bis. Meet behind the calls (M) — local stack done (DECISION.md D30)

Goal: the functions of Meet (recording, captions, LinTO transcription,
raised hands) in the calls of Chat, with Chat's own call screen.

- Done: ToM is the MatrixRTC token service (`POST /sfu/get`, MSC4195) and
  asks Meet (fork `linto-ai/meet@linto`, external API) the room and the
  LiveKit token of each participant, with the identity MatrixRTC derives
  (`user:device`); it signs the token itself when Meet is down. `lk-jwt` is
  gone from the stack. The stack runs Meet, Redis, MinIO and LiveKit Egress.
- Done: the actions of Meet in a call (`adapters/meet/MeetActions.ts`, the
  LiveKit token as bearer): record and stop, captions, transcription, hand
  raised; the recording badge and the raised hands come from LiveKit, never
  assumed; nothing of Meet in an encrypted call (D-c). E2E `calls.e2e.ts`
  (a serial group: every call rings Alice, in a modal dialog).
- Done: whoever starts a call rings everyone of the room (MSC4075, D-m),
  read even when the call began before the session (the session manager of
  matrix-js-sdk misses those under sliding sync: the memberships are read
  from the room state) and when the ring came encrypted.
- Not done: the LinTO live transcription itself (Meet accepts it, the bot is
  driven by the LinTO Studio SDK of Meet's screen: to bring into Chat or to
  make server side); the captions text in e2e (no speech engine in the
  stack); mute and remove a participant (fork F6/F7, D-l); a declined ring
  rings again after a reload (MSC4310 decline event); the rebase of the
  fork; a table for the room mapping of ToM (in memory today).

### Phase 6. Notifications (M) — done

Goal: a message is never missed, never announced twice. Addresses C3.

- Done: levels per room and account defaults in push rules (D22); browser
  notifications, tab title and icon badge, optional sound; activity view of
  mentions and followed threads, working in encrypted rooms.
- Web push with the tab closed: service worker, subscription and pusher
  (D22). Sender, room, and the text of a message in the clear; an encrypted
  one says so: the worker has no keys (D62, D70, D71). Delivery
  through the Sygnal of Twake and FCM to Chrome checked by hand
  (2026-10-08).

Done when (met): reading on one device clears the badge on the other
(integration, two devices of one user), and a mention in a muted room still
notifies (integration).

### Phase 7. Calls (L) — done, without the Flutter check

Goal: calls that work between Twake clients. Addresses C9. After messaging.

- Done: LiveKit and the MatrixRTC token service (`lk-jwt`) in the Docker
  stack, announced by the well-known (`livekit_service_url`; Twake's
  `livekit_base_url` is read too); MatrixRTC session (`org.matrix.msc3401.call.member`
  state event), media connected before the user is announced; screen before
  the call (encrypted or not, D-c; the microphone asked for once the call
  shows), grid,
  microphone, camera and screen sharing with sound, clear error per cause
  (no call server, no permission, token, media, connection); a direct
  conversation rings, with an incoming call bar. Rooms created by the app let
  everyone join a call (D25).
- Checked: integration on the real stack (a real LiveKit token, the other
  user sees the caller come and go); e2e with two browsers (Bob with the fake
  devices of Chromium): each sees the other, Bob's camera shows and his sound
  plays, axe passes during the call.
- Done: end-to-end encryption of the media in encrypted rooms (MatrixRTC
  media keys to the LiveKit E2EE worker, D25); the key exchange between two
  real devices is checked in integration.
- Not done: an e2e test of an encrypted call in two browsers (the e2e call
  is in a room without encryption); the interoperability with the Flutter
  client, which cannot be checked here and whose `meet.*` focus may not be a
  token service (open decisions 11 and 12); live captions.

### Phase 8. Accessibility, responsive, themes (M) — done, without an audit

Goal: RGAA 4.1 / WCAG 2.1 AA, a requirement for public-sector customers.

- Done: axe at the end of every e2e test and on every screen in both themes;
  AA colours (D23); a keyboard-only spec; named regions and F6; one tab stop
  per conversation (arrows between messages) and per message toolbar; focus
  on the title of a new view; view titles; reduced motion; 200 % zoom and
  320 px reflow (e2e); stacked panes on a phone; dark theme;
  `docs/accessibility.md`.
- Not done: an audit with screen readers and by an auditor (axe covers
  about a third of RGAA criteria).

Done when (met): no axe violation on any screen in light and dark, the
keyboard spec passes, the layout holds at 320 px.

### Phase 9. Analytics and production (M) — done

Goal: one image runs everywhere, and usage is measured with consent.

- Done: consent bar and setting, stored in the account data; events sent in
  batches to ToM, which publishes them to PostHog (D26: no PostHog in the
  app); page views as route patterns; the catalogue reviewed against every
  screen and documented event by event (`docs/analytics.md`, a test fails on
  a missing one); `@linagora/twake-oidc` kept for the other Twake services.
- Waiting: the endpoint in ToM (open decision 10).
- Done: image (nginx, non-root, read-only filesystem, `/.env.js` and the CSP
  from the environment, `docs/deploy.md`); `CSP_CONNECT_SRC` lists ToM,
  LiveKit and its token service; the e2e suite runs on the production image
  (`e2e/scripts/e2e-image.sh`), where a CSP violation fails a test.
- Done: size budget of the first page (`npm run budget`, the WASM after
  sign-in), time to the room list on reload (perf e2e test), the version
  injected at build, `docs/release.md`. The CI runs them all.
- Done: budgets of a 300-room account (time to the list, heap and main
  thread at rest), of a search in a 5 000-message room and of a new device
  reading a 5 000-message encrypted room from the key backup
  (`e2e/tests/perf-large.e2e.ts`, `docs/performance.md`).

### Phase 10. Voice messages, polls, status (M) — done (D54)

Goal: what the Flutter client and Element users expect beyond text.

- Voice messages: record in the composer (30 min at most), send `m.audio`
  with MSC3245 and the waveform, play in the timeline; encrypted upload in
  an encrypted room.
- Polls (MSC3381) in rooms and spaces: create, vote, results, end; read the
  stable and unstable names, send the unstable ones; every broadcast channel lets
  every member vote (levels lowered at creation, or when a poll starts).
- Status: set one's own `status_msg`; read another's, live, in the profile panel
  and the header of a direct room (a second `/sync` limited to presence,
  paused when the tab is hidden).
- Left: the entry `allow="microphone"` on the frame of Twake Space (their
  repository).

Done when: `voice-message`, `polls` and `status` e2e pass on the stack, the
voice upload and the presence round trip pass in integration.

### Phase 11. What other messengers taught us, second pick (L)

Chosen by Clément on 2026-10-08 from
`docs/research/bonnes-idees-messageries.md` (ids in brackets).

- Room list: multiple selection (mark read, mute, favourite, leave)
  [ORG-15].
- Messages: a view of the saved messages, reachable from the rail or the
  account menu [ORG-12]; the rooms in common on the profile of a person
  [ORG-16]; the typing line names who types [MSG-11]; checklists next to
  polls [THR-11].
- Translation by Scribe [MSG-15]: « Translate » with its icon in
  « More actions » of a message from someone else; the translation replaces
  the text in the bubble, in italics, between quotes, with a small
  « TRANSLATED » label and a way back to the original. Through the Scribe
  of the composer (D53); never in a private encrypted conversation (D73).
- Transcription of voice messages [MSG-13]: in unencrypted rooms only;
  encrypted rooms only if it runs on the device or on a service that never
  sees the clear audio.
- Composer: spoiler in the formatting bar (the timeline already renders
  `data-mx-spoiler`) [MSG-23]; scheduled sending, editable until it leaves
  [CMP-03].
- Links: the preview drawn inside the message, not on hover, and the author
  can remove it [CMP-09].
- Media: clicking an image opens a viewer that moves through the images of
  this room only, back from the latest one; the info panel tabs Media /
  Links / Files open in it [MED-01, MED-02]; PDF preview [MED-03].
- Do not disturb [NOT-03]: a banner at the top of the app while it is on,
  with a text button « Turn off Do not disturb » on its right.
- Status [NOT-04]: shown on the avatar of the author in the timeline, at the
  bottom right.
- Calls: screen sharing with its sound [CAL-03].
- Encryption: verify a device or a person by QR code, next to the emoji
  [SEC-02].
- Session: it outlives the closing of the tab, shared by the tabs [SEC-14].
  Done, 2026-10-08 (D72).
- Display: text size and bubble alignment (mine on the right or all on the
  left) [UX-02]; keyboard shortcuts with their help on `?` [UX-05];
  resizable panes [UX-07].
- Performance [PERF-01 to 03]: instant opening, the history at once on a
  new device, low memory and CPU; budgets in `docs/performance.md`.
- Accessibility [A11Y-01 to 04]: accessibility settings in one place,
  subtitles of calls and voice messages, alternative text on sent images.
- Already there, nothing to do: search in encrypted rooms on the web (local
  index, D21), accent-insensitive search (`normalizeForSearch`), web push
  (phase 6), emoji verification (phase 4), themes, compact layout and
  12/24-hour clock (phase 2b), keyboard navigation by region (phase 8).
- Not done: broadcast lists [MSG-29]. A broadcast channel is not one: it is
  one room where only some post; a broadcast list sends the message into
  each direct room, and the answers come back there.

## 5. Order and dependencies

```
1 Foundations ──► 2 Messaging ──► 3 Rooms, people ──► 6 Notifications
        │                └──────► 4 Encryption
        ├──► 5 Twake Space (a link, small)
        └──► 9 Production (CI first, image last)
7 Calls: after 2, needs infra.      8 Accessibility: inside every phase.
```

The first real session on `matrix.linagora.com` comes first: it is the answer
that can change the plan.

## 6. Open decisions

| # | Question | Who |
|---|---|---|
| 2 | How Twake Space gets unread counts and threads from Chat, now that there is no frame (D15) | Twake Space team |
| 3 | Does the deployment run the LiveKit token service? | Infra |
| 4 | ~~Web push: which push gateway?~~ Sygnal of Twake (D22) | Infra |
| 5 | Does Chat keep its own room list in standalone mode in production, or is it only a development aid? | Product owner |
| 7 | Model key of the e2e agent steps as a CI secret (kimi-k3 on ai-api.linagora.com, set locally in `e2e/.env`, D9) | Product owner |
| 8 | Branch and review cadence: `feat/scaffold-core` holds every commit and was never pushed; the repository has no remote | Product owner |
| 9 | Messages of a space in the space room (D2a): confirm with the Twake Space team, since Element hides that timeline | Twake Space team |
| 10 | Analytics endpoint to add in ToM: `POST /_twake/v1/analytics/events`, contract in `docs/analytics.md` (D26) | ToM team |
| 11 | Is `meet.linagora.com` (`livekit_base_url` of the well-known) a MatrixRTC token service? Calls need one (D25) | Infra |
| 12 | Who checks the call interoperability with the Flutter client (D25) | Mobile team |

## 7. Risks

- **The recovery key on ToM** (D14): ToM can read the encrypted history.
- **First sync of large accounts**: unmeasured (phase 1).
- **ToM in production** may differ from the test stack: LDAP, TLS and feature
  switches were inferred (D13).
- **Rust crypto in several tabs**: one store, one owner.
- **Thread and unread counts are computed by the client** (D12): they are only
  as complete as the history the client holds.

## 8. Code quality backlog

The audit of 2026-10-08 (simplification, duplication, architecture) was
applied in PRs #114 to #143. Left on purpose, to do only when the zone is
touched for another reason:

- **`ChatApp` namespaces** (`app.messages.send`…): a rename across every
  screen, little gain now that `ChatApp` is inferred from `createChatApp`.
- **Split of the `ChatRepository` and `Encryption` ports**: use cases already
  take `Pick<>` of them; a real split means splitting the Matrix and in-memory
  implementations too. `MatrixEncryption` keeps eight one-line delegations to
  `MatrixVerification` until then.
- **`useCallUpdates`**: the call state still re-renders its users on every
  track change; measure with the profiler before changing it.
- **Shared debounce hook**: the Spotchat and GIF picker delays differ (250 and
  300 ms) and Spotchat resets its term on opening.
- **Tests that fail on `main`** (not caused by the audit): integration —
  encryption « refuses a recovery key… », messageActions « removes a deleted
  message… », roomManagement « creates a space and a broadcast channel… »,
  TomDirectory « finds a person of the LDAP directory… »; flaky e2e — the two
  QR verifications of `chat.e2e.ts`, « the status of bob… », « creates a
  space… invites a contact », and under the load of the whole suite « the
  assistant of a new user shows up… » and « a channel is public only when its
  creator asks » (both pass alone). The whole suite on a fresh stack gave 142
  of 149 on 2026-10-08, the 4 perf tests skipped without the large seed.
