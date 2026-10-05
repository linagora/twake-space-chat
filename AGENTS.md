# Twake Chat

Matrix client of the Twake suite, in React. Written from scratch: nothing is
taken from the Flutter client.

Follow the `twake-react-app` skill of
[linagora/twake-guidelines](https://github.com/linagora/twake-guidelines/blob/main/skills/twake-react-app/SKILL.md)
and the skills it lists. This file only adds what is specific to this app.

## Decisions

- **SDK**: `matrix-js-sdk` (Rust crypto). Protocol types stay in
  `src/adapters/matrix/`.
- **Sync**: Simplified Sliding Sync (MSC4186). Homeserver target: Synapse.
- **Channels**: a discussion or a broadcast room inside a space. A broadcast
  room is one where posting needs more than the default power level.
- **Unread**: one count per room, main timeline plus the threads the user
  takes part in (`src/domain/readState.ts`). Marking a room as read sends a
  receipt for the main timeline and for every unread thread.
- **Calls**: MatrixRTC with LiveKit, own UI. No Element Call.
- **Analytics**: every user action is an event of
  `src/application/analytics/events.ts`.

## Not there yet

- `src/ui/`, `src/ds/`, `src/locales/`, React and the build: waiting for the
  React 19 release of `@linagora/twake-mui`.
- `src/app/` (composition root), the Dockerised stack and `e2e/`.
- How the Matrix session is obtained from the OIDC sign-in (see below):
  `adapters/oidc/` only signs the user in to the Twake SSO.
- Thread mentions: sliding sync sends no per-thread count, so thread unreads
  are computed from the replies the client holds and the threaded read
  receipts (`readThreadStates.ts`); thread mentions are not computed yet.
- The client must be started with `threadSupport: true`, or the SDK keeps no
  thread and every thread reply lands in the main timeline.
- `MatrixChatRepository` runs under Jest with the real client and the real
  `SlidingSync` object, fed by hand: no fake homeserver yet, so no HTTP
  round trip is tested. `matrix-js-sdk` and its ES-only dependencies are
  listed in `jest.config.js` to be transpiled.
- The Matrix adapter ignores `ReceiptTarget.threadId`: the SDK derives the
  thread of a receipt from the event.

## Copies to replace

- `src/adapters/oidc/` is copied from Twake Mail and must be replaced by the
  shared OIDC package of twake-libs once published. Do not extend it.

## Analytics

`PostHogAnalytics` starts opted out: the composition root must call
`setConsent(true)` once the user accepts, and read the key and host from
`window.POSTHOG_KEY` / `window.POSTHOG_HOST` (self-hosted EU instance).
Only `adapters/posthog/` may import `posthog-js` (ESLint).

## Checks

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

`docs/research/critiques-element.md` lists what users reproach Element with:
read it before designing a feature it covers.
