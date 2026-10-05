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
- `src/app/` (composition root), OIDC (`AuthSession` port), the PostHog
  adapter, `e2e/`.
- Thread read states: sliding sync carries no per-thread count, they have to
  be computed from threaded read receipts.
- `MatrixChatRepository` is only type-checked. `matrix-js-sdk` is an ES
  module: Jest fails to load it on Node 22 ("Must use import to load ES
  Module") and says Node 24.9+ loads it natively, which has not been tried.
  Its mapping logic is tested in `normalizeSlidingSyncRoom.spec.ts`, on
  fixture payloads; a fake homeserver comes with the first real sync.
- The Matrix adapter ignores `ReceiptTarget.threadId`: the SDK derives the
  thread of a receipt from the event.

## Checks

```bash
npm run lint && npm run format:check && npm run typecheck && npm test
```

`docs/research/critiques-element.md` lists what users reproach Element with:
read it before designing a feature it covers.
