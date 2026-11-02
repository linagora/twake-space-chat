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

Done: « / » menu of the commands bots announce (MSC4332), sent as `!command`,
« Bot » badge, state right for bots in new rooms; « My assistant » (encrypted
direct room with the bot twake-harness gives through the side service, its
device verified on the key the harness attests, D386), « Invite my assistant »
for the owner of a room, commands offered to the owner of the bot only.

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
- [ ] Add the Chat host to `sso.client_whitelist` of Synapse, to skip the
      « Continue to your account » page.
- [ ] Calls: a MatrixRTC token service (lk-jwt-service) next to LiveKit, in
      `org.matrix.msc4143.rtc_foci` of the well-known. Is `meet.linagora.com`
      one? (D25)
- [x] Web push: built (D22). Left to check by hand: a real push on a
      closed tab against `push.twake.app`.
- [ ] Once every environment publishes `app.twake.chat.side_service.base_url`,
      remove the fallback on `assistants.base_url` from Chat and the former
      key from the well-knowns (D405).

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
