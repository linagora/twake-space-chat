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

- [ ] Clément: answer the open questions of D27 (who creates a bot, where
      Hermes runs and who pays, what the « new bot » CTA triggers, listing,
      encryption of bot DMs, who may invite a bot).
- [ ] Then: the « new bot » flow (BotFather-like bot or HTTP call), a « Bots »
      section when creating a conversation.
- [ ] Hermes does not announce its commands (no MSC4332):
      `e2e/scripts/hermes-commands.mjs` does it for the test stack; a Hermes
      plugin (or the same script next to each profile) is needed in production.
- [ ] Bot DMs and E2EE: the demo bot runs with `MATRIX_E2EE_MODE=off`; the
      channels of the app are encrypted (D17), so a bot in a channel needs
      E2EE on, and its device signed or shown as unverified (D8).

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

- [ ] Accessibility audit by a person (screen reader, RGAA 4.1): axe covers
      about a third of the criteria (`docs/accessibility.md`).
- [ ] Device verification by QR code.
- [ ] A key reserved at ToM whose setup never finished (tab closed in
      between, D14) makes every sign-in ask for a key nobody has: offer a way
      out in the key dialog (start over, DELETE at ToM) when the account has
      no secret storage.
- [ ] Search index encrypted on the device (D21) and off the main thread.
- [ ] Budgets of memory and idle CPU; a 300-room account; a 5 000-message
      encrypted search.
- [ ] Video preview in the timeline; real upload progress.
- [ ] The test « reply in a thread, then reads it all » of
      `realHomeserver.integration.spec.ts` fails about one full run in three
      (`event_not_found` on the receipt).
