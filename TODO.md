# TODO

What is left after the implementation plan (`docs/implementation-plan.md`),
by who can do it. Updated 2026-10-06, image `0.1.0-5a2f048` published.

## Clément / product owner

- [ ] Review and merge linagora/twake-guidelines#63 (analytics through the
      server) and #60 (e2e for every feature).
- [ ] Give the repository a remote and decide the branch and review cadence:
      `feat/scaffold-core` holds every commit and was never pushed. The CI
      (`.github/workflows/ci.yml`) has never run.
- [ ] Put the OpenRouter key in the CI secrets (`OPENROUTER_API_KEY`).
- [ ] Standalone mode in production: does Chat keep its own room list, or is
      it only a development aid next to Twake Space?

## Bots (D27, started 2026-10-06)

Done: « / » menu of the commands bots announce (MSC4332), sent as `!command`
for Hermes, « Bot » badge, state right for bots in new rooms; a Hermes
profile in the e2e stack (`@hermes_demo`), with a publisher of its commands,
and the round trip proven in integration (invite, join, commands offered,
`!help` answered).

- [ ] Chat: « My assistant » (ToM `POST /_twake/v1/bots/me` → encrypted direct
      room, bot marked verified from the master key ToM gives), « Invite my
      assistant » for the owner of a room, commands of a bot offered to its
      owner only. A fake `bots/me` in the e2e stack points to `@hermes_demo`.
- [ ] ToM team: `POST /_twake/v1/bots/me` (D27): creates `@bot_<localpart>`
      with the Synapse admin API, a device and a profile on the shared
      Hermes (E2EE on, persistent store), answers `{ userId, deviceId,
      masterKey }`, idempotent; publishes the commands of the bot in its
      rooms (MSC4332, `e2e/scripts/hermes-commands.mjs` shows how).
- [ ] Infra: the shared Hermes agent, its model key, one profile per user.

## ToM team

- [ ] Add `POST /_twake/v1/analytics/events` (contract in
      `docs/analytics.md`, D26): authenticate with the Matrix token, a
      pseudonym of the SSO subject as distinct id, consent read from the
      account data `app.twake.chat.analytics_consent`, reject anything outside
      the catalogue, publish to the self-hosted EU PostHog. Until then the
      events fail without effect on the app.

## Infra

- [ ] Deploy `harbor.linagora.com/twake-workplace/twake-chat-react:0.1.0-5a2f048`
      (`docs/deploy.md`): read-only root, `tmpfs` on `/tmp`, port 8080,
      `HOMESERVER_URL`, `TWAKE_SPACE_URL`.
- [ ] Set `CSP_CONNECT_SRC` (ToM, LiveKit and its token service): without it
      the CSP allows any https/wss origin.
- [ ] Add the Chat host to `sso.client_whitelist` of Synapse, to skip the
      « Continue to your account » page.
- [ ] Calls: a MatrixRTC token service (lk-jwt-service) next to LiveKit, in
      `org.matrix.msc4143.rtc_foci` of the well-known. Is `meet.linagora.com`
      one? (D25)
- [ ] Web push: a push gateway (Sygnal), the VAPID key, then the service
      worker of the app (D22).

## Twake Space team

- [ ] How Space gets the unread counts and the threads of Chat without a
      frame (D15).
- [ ] Messages of a space in the space room (D2a): Element hides that
      timeline; confirm.
- [ ] Link to Chat (`/rooms/:roomId`, `?thread=`, `?event=`, `?user=`) and
      set `TWAKE_SPACE_URL` for the way back.

## Design system (twake-mui)

- [ ] Colours that fail AA contrast (D23), corrected locally in
      `src/app/theme.ts`.
- [ ] SearchBar not following a dark scheme set through CSS variables
      (`SearchField` works around it).
- [ ] The components of `docs/twake-mui-gaps.md`, candidates for twake-ui.
- [ ] Publish `rsbuild-config-twake-app`, then switch to it.

## Mobile team

- [ ] Check calls between this client and the Flutter one (D25).

## Chat, still to build or measure

- [ ] An account whose first device died between the upload of its identity
      and the storing of its secrets (a window of ~100 ms, seen on the test
      stack) cannot be finished by another device: replacing the identity
      needs the SSO re-authentication (UIA) of Synapse, not written yet (see
      `reauthenticate` in AGENTS.md). Until then the next device asks for a
      key nobody has; the way out is a reset of the identity.

- [ ] Accessibility audit by a person (screen reader, RGAA 4.1): axe covers
      about a third of the criteria (`docs/accessibility.md`).
