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
| Domain, use cases | Rooms, channels, unread (threads included), messages, attachments, history paging, search, mute, contacts, invitations | Thread mentions (always 0) | Edit, reply, reactions, redaction, typing, room management |
| Matrix adapter | Sliding sync, SSO sign-in, stable device, send text and files, receipts | Sync window fixed to 100 rooms; memory store (full resync on reload) | Persistence, relations, membership |
| Encryption | Rust crypto, recovery-key verification, recovery setup, undecryptable reasons, encrypted attachments | `setUpRecovery` needs a re-authentication only tested with a password | Other-device verification, identity reset, device list, search index |
| Twake services | Well-known discovery, ToM directory (contacts, person, invitation), client config parser | `@linagora/twake-oidc` wrapped but not wired in the session | Reading `twake_chat` from ToM, address book |
| UI | Sign-in, room list, timeline, composer, thread card, info panel, room search, device verification | `sx` still in `ui/`; 5 locales are English copies; no dark theme, no mobile layout | Thread panel, contacts and invitation screens, settings, calls, Twake Space embedding |
| Analytics | `Analytics` port, typed catalogue, PostHog adapter with consent | No consent screen, no `identify`, no page views | |
| Tests, tooling | 158 unit, 23 integration (Synapse, Postgres, Dex, LDAP, ToM, mail), 3 e2e, e2e hook | e2e steps are deterministic only (no OpenRouter key) | CI, axe, keyboard spec, perf budgets |
| Production | Rsbuild build | | Dockerfile, CSP, runtime config in the image |

## 2. Scope of v1

Rooms, direct messages, Spaces, Channels (discussion and broadcast), Threads,
end-to-end encryption, calls, search, responsive layout, and the embedding in
Twake Space (D1).

**Not in v1**, so that nobody assumes it: multi-account, polls, voice
messages, stickers and custom emoji packs, presence, location sharing, bridges
UI, widgets, the recovery words on ToM (D11).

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

### Phase 1. Real server and foundations (M)

Goal: the app holds on a real account, and a reload is instant. Addresses C5.

- First real session on `matrix.linagora.com`; fix what it shows.
- Sliding sync windows: a list that grows on scroll and a subscription for the
  open room, instead of the fixed `[0, 99]` range (rooms past 100 are invisible
  today).
- Persistence: IndexedDB store for the sync and the crypto, so the room list
  shows from the cache before the sync answers. One tab owns the crypto store:
  decide what a second tab does.
- Local echo: a message shows as sending, then sent or failed with a retry.
- Session end: token expiry and soft logout, sign-out clearing the stores.
- Timeline virtualisation; date separators and grouping of consecutive messages.
- Debt: move the `sx` of `ui/` into `ds/` and make the rule an error; switch to
  `rsbuild-config-twake-app` when published; translate the five copied locales
  (`locales` command of twake-guidelines).
- CI: GitHub Actions running the four checks, the integration suite on the
  Docker stack and the e2e suite.

Done when: a reload shows the room list without waiting for the network (e2e),
a 300-room account lists every room (integration), the CI is green.

### Phase 2. Complete messaging (L)

Goal: nothing a Slack user expects is missing in a conversation. Addresses C7, C10.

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

### Phase 4. Encryption, complete (L)

Goal: none of the top complaints about Element. Addresses C1, C2, C8.

- **Top remaining risk**: re-authentication through the SSO (user-interactive
  auth) for `setUpRecovery` on accounts without a password. Needs a real
  browser against a Synapse with SSO only; spike first.
- Recovery setup screen: shows the key once, makes the user confirm they kept it.
- Verification by another device (emoji, then QR), incoming requests.
- Identity reset flow, with what it costs said plainly.
- Devices screen: list, verify, sign out another device.
- Trust shown on a room and a user only when it is actionable.
- Encrypted search: a local index (IndexedDB) fed as messages are decrypted,
  replacing the 20-page scan; filters by author, date, has-file.
- Crypto and index off the main thread if the measurements ask for it.

Done when: the two-device scenario passes in real browsers with persisted
stores, including a reload in the middle; a search on a 5 000-message
encrypted room answers from the index.

### Phase 5. Twake Space embedding (M)

Goal: Chat runs in its tab of Twake Space (D1). Starts with a spike.

- **Spike**: sign-in inside an iframe. The SSO redirect in a frame meets
  `X-Frame-Options` and third-party cookie limits; `prompt=none` or a token
  handed over by Twake Space are the candidates. Outcome decides D7.
- Entry point (D7, still proposed): `/intents` route with ids, room change
  through `postMessage`.
- What Chat gives Twake Space: unread counts per space and room, the threads
  of a channel (D3), navigation requests.
- Embedded mode without the room list (the sidebar is Twake Space's);
  standalone mode keeps it.
- `frame-ancestors` for the Twake Space origin.

Done when: a Twake Space page (or a stub of it in the e2e stack) opens a
channel, switches room and shows a badge that follows a new message.

### Phase 6. Notifications (M)

Goal: a message is never missed, never announced twice. Addresses C3.

- Notification settings per room and global (push rules).
- Browser notifications and web push (`web_push_enabled` and the VAPID key of
  the client config); needs the push gateway of the deployment.
- Tab title and favicon badge; optional sound.
- An activity view: mentions and followed threads, working in encrypted rooms.

Done when: reading on one device clears the badge on the other (integration,
two clients), and a mention in a muted room still notifies.

### Phase 7. Calls (L)

Goal: calls that work between Twake clients. Addresses C9. After messaging.

- MatrixRTC session with the LiveKit focus of the well-known (D12).
- **Dependency**: the service that turns a Matrix OpenID token into a LiveKit
  token must exist in the deployment; add LiveKit and that service to the
  Docker stack.
- Own UI: pre-call screen, microphone only by default and remembered, grid,
  screen sharing with sound, device choice, clear error when the server has no
  focus.
- Ringing for direct calls; encryption of the media keys.
- Interoperability check with the Flutter client before shipping.

Done when: two browsers of the e2e stack hold a call with audio verified, and
a call started from the Flutter client is joined from this one.

### Phase 8. Accessibility, responsive, themes (M, runs along every phase)

Goal: RGAA 4.1 / WCAG 2.1 AA, a requirement for public-sector customers.

- axe in every e2e test; one keyboard-only spec of the main path.
- Focus management on route change, dialogs and panels; region shortcut (F6);
  message-by-message navigation; live regions for new messages.
- View titles; reduced motion; 200 % zoom; 320 px reflow.
- Responsive layout: stacked panes on a phone.
- Dark theme (the mockups show it).
- Accessibility statement.

Done when: no axe violation on any screen in light and dark, the keyboard
spec passes, the layout holds at 320 px.

### Phase 9. Analytics and production (M)

Goal: one image runs everywhere, and usage is measured with consent.

- Consent screen and setting wired to `setConsent`; `identify` with the SSO
  subject; page views from the router; review of the catalogue against every
  screen (D5).
- Decide the role of `@linagora/twake-oidc`: it gives the SSO subject and the
  token for other Twake services, but the session does not use it today.
- Dockerfile: nginx, non-root, read-only filesystem, `/.env.js` from the
  environment.
- CSP: `connect-src` for the homeserver, ToM, PostHog and LiveKit;
  self-hosted fonts and WASM; a CSP violation fails the e2e tests.
- e2e against the production image; perf budgets in CI (time to room list,
  memory at N rooms, idle CPU); the 7.8 MB WASM loaded lazily.
- Release process and versioning.

Done when: the e2e suite passes against the production image with the CSP on.

## 5. Order and dependencies

```
1 Foundations ──► 2 Messaging ──► 3 Rooms, people ──► 6 Notifications
        │                └──────► 4 Encryption
        ├──► 5 Twake Space (spike can start now, in parallel)
        └──► 9 Production (CI first, image last)
7 Calls: after 2, needs infra.      8 Accessibility: inside every phase.
```

The two spikes (SSO re-authentication, sign-in in an iframe) start first: they
are the two answers that can change the plan.

## 6. Open decisions

| # | Question | Who |
|---|---|---|
| 1 | Recovery words on ToM: keep, remove or replace (D11)? | Product owner |
| 2 | Entry point and messages between Twake Space and Chat (D7), and who signs the user in inside the frame | Twake Space team |
| 3 | Does the deployment run the LiveKit token service? | Infra |
| 4 | Web push: which push gateway? | Infra |
| 5 | Does Chat keep its own room list in standalone mode in production, or is it only a development aid? | Product owner |
| 6 | What does a second tab do while one tab owns the crypto store? | Product owner |
| 7 | OpenRouter key for the agent steps of `e2e`, locally and in CI | Product owner |
| 8 | Branch and review cadence: `feat/scaffold-core` holds every commit and was never pushed; the repository has no remote | Product owner |
| 9 | Messages of a space in the space room (D2a): confirm with the Twake Space team, since Element hides that timeline | Twake Space team |

## 7. Risks

- **Sign-in inside an iframe** may force a different session model (phase 5).
- **SSO re-authentication** may make recovery setup impossible from this
  client on SSO-only accounts (phase 4).
- **First sync of large accounts**: unmeasured (phase 1).
- **ToM in production** may differ from the test stack: LDAP, TLS and feature
  switches were inferred (D13).
- **Rust crypto in several tabs**: one store, one owner.
- **Thread and unread counts are computed by the client** (D12): they are only
  as complete as the history the client holds.
