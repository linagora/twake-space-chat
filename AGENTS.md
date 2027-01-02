# Twake Chat

Matrix client of the Twake suite, in React, written from scratch (nothing from
the Flutter client). Twake Chat is the Chat tab of Twake Space: room list,
conversation, composer, room info, calls. It also runs alone with its own
frame (`src/ui/AppFrame.tsx`) and framed by Twake Space under `/embed/`.

Follow the `twake-react-app` skill of
[linagora/twake-guidelines](https://github.com/linagora/twake-guidelines/blob/main/skills/twake-react-app/SKILL.md).
This file lists only the rules the code does not show. For how a feature
behaves, read its code and its tests, then search `DECISION.md`.

## Code over instructions

When this file, a skill or `DECISION.md` and the existing code disagree,
follow the conventions in the code, and point out each mismatch in your final
reply. A decision the code contradicts is pointed out, never settled in
silence (D620). Every name in backticks here must exist in the repository:
`npm run lint` runs `scripts/check-agents-refs.sh`.

## Decisions

`DECISION.md` is too long to read whole: grep it for the `Dnn` or the words of
the area you touch before a change. A `Dnn` cited in the code is in
`DECISION.md` or `docs/decisions-archive.md`.

Write an entry only for a rule the next changes must follow, that the code
does not give, chosen among real options (D891, the `twake-decisions` skill of
twake-guidelines). A bug fix, a visual detail or the behaviour of one feature
is a commit message and a test, never an entry. `DECISION.md` stays under
400 kB (`src/test/decisions.spec.ts`).

## Comments

A comment says why, never what the code does. A rule goes into a lint rule or
a test, not a comment. Never justify a workaround in a comment: fix the cause.
No `ponytail:` comments.

## Rules the code does not show

- **Matrix spec** (D418): every technical choice, client and server
  (`synapse-module/`, Synapse config, ToM, twake-chat-side-service,
  twake-harness), follows the Matrix spec or an MSC named in `DECISION.md`.
  Custom names go under `app.twake.*`; an unstable MSC name is read under both
  names and moved to the stable one once merged. A deviation is a `Dnn` with
  its reason and risk. State of the app:
  `docs/research/matrix-spec-audit-2026-10-28.md`.
- **Layers** (Rslint enforces them): only `src/adapters/matrix/` imports
  `matrix-js-sdk`, only `adapters/livekit/` imports `livekit-client`; screens
  call the use cases of `ChatApp` (`src/app/createChatApp.ts`), never an
  adapter. No file imports `posthog-js`.
- **Sync**: Simplified Sliding Sync (MSC4186) on Synapse. Never a second
  `/sync`: it would take the to-device messages of the sliding sync. Never ask
  for less state than `REQUIRED_STATE` of `startMatrixChat.ts`, except the
  room index (`roomIndex.ts`, D503).
- **Unread** is computed by the client (`src/domain/readState.ts`): Synapse
  sends none with sliding sync.
- **Shared worker** (D19): the Matrix clients run in one shared worker for all
  tabs, one client per account (D373), called through `src/app/rpc.ts`.
  Nothing in `adapters/matrix/` touches `window` or `document`. The page, never
  the worker, reads and makes the key of the crypto store: WebKit cannot keep a
  `CryptoKey` in a shared worker (D899).
- **Encryption**: never show a « verified » state the encryption did not
  confirm. The recovery key is held in memory for one verification
  (`RecoveryKeyHolder`), never stored. A device whose store has no key moves to
  a new device (`rekeyDevice`); it is never opened with a key nor wiped under
  the same device id. A call is encrypted when its room is, never otherwise
  (D430).
- **Sign-in**: the Matrix session comes from the SSO of Synapse
  (`buildSsoLoginUrl`, then `loginWithToken`), not from the Twake OIDC token,
  which only gives the identity of the user (`adapters/oidc/`). A login token
  of the deployment is never handed to another server (`claimLoginToken`).
- **Local data**: the search index (`SearchIndex`, D21) is encrypted on the
  device; never send its content anywhere.
- **Embedding**: only `/embed/`, `/intents` and `/oidc/callback` may be framed
  (`docker/nginx/embed-headers.conf`), and every page by Microsoft Teams with
  `TEAMS_TAB_ENABLED` (D967). A page under `/embed/` keeps its one room
  (`isEmbedded`). Neither it nor the tab of Teams navigates for the SSO
  (`isHosted` of `src/app/teamsTab.ts`).
- **Third parties**: GIFs go through twake-common-proxy with a Matrix OpenID
  token, never the access token; the browser never calls Klipy (D63).
  Analytics go to the side service, never to PostHog, and no event says who
  did it (D404, D805); every event is documented in `docs/analytics.md`.
- **Public rooms** allow their own server alone (`m.room.server_acl`, D543).
- **Bot accounts** (D946): `@bot.<owner>.<slug>`, made by the side service,
  never through `/_synapse/admin`. A supervised one sends nothing on its own
  (`quietServices`); the agent token comes only once its identity is ready.
- **Keyboard**: an Enter that submits or picks goes through `isSubmitEnter` /
  `isImeEnter` of `ds/imeEnter`, never a bare `event.key === 'Enter'`.

## Modern web platform

Before writing HTML, CSS or browser-side JS, search the `modern-web-guidance`
skill (`.claude/skills/modern-web-guidance/`):
`npx -y modern-web-guidance@latest search "<2-5 word capability>"`. Platform
first, no new dependency for what the browser does. twake-mui components are
used as they are. Before a PR, run
`npx -y modern-web-guidance@latest legacy-scan <file>` once per changed file.

## Accessibility

Every e2e test ends with axe (`e2e/tests/a11y.ts`), WCAG 2.2 AA (targets of
24 px), contrast excepted. Colours come from the theme, the palette of
twake-mui untouched (D245); in `ds/`, from `theme.vars`. A list holds list
items only; a new view focuses its title (`PaneHeader focusKey`). An icon
button is `ds/IconAction`, named in a tooltip, never a native `title`. See
`docs/accessibility.md`.

## Tests

Every feature has an e2e test (D9) in the `e2e/` package; a hook blocks a
commit that changes `src/ui/` without one. The suite runs every night on
`main` alone, never on a pull request nor locally (D616). Read `docs/e2e.md`
before writing one.

A port with a contract suite (`src/application/ports/contracts/`, D446) runs
it on its fake in `npm test` and on its adapter in `npm run test:integration`
(start Synapse and Dex with `e2e/scripts/start.sh`). A gap between fake and
adapter adds a case there; the fake follows the adapter.

## Checks

Run the list below once, at the end. Write the specs, but leave playing them to
the CI, which runs those of the changed files on a pull request (D922):
`npm test` locally only when asked. Do not re-run a green check, benchmark, or
compare old and new unless asked. Check as much as needed for a bug that is
hard to reproduce, a migration, encryption or sync. Other work worth doing goes
in your final reply, not in the diff.

```bash
npm run lint && npm run knip && npm run format:check && npm run typecheck
```

Quality gates as a ratchet (D582): Rslint `complexity` 10 and `max-lines` 300
on production code in `src/`, today's sites frozen in
`eslint-suppressions.json`, which may only shrink. Fix a frozen site, then
`npx rslint --suppressions-location eslint-suppressions.json --prune-suppressions`;
never add one.

## Release

A `vX.Y.Z` tag publishes the manifest; it fails when `package.json` says
another version. Nothing is pushed to `main` directly: a release is a version
PR, then the tag on its merge commit (`tag-chat-deploy.sh` of the
`harbor-publish` skill does both):

```bash
npm version X.Y.Z --no-git-tag-version
# commit "chore: bump version to X.Y.Z", PR, merge, then tag vX.Y.Z on the merge commit
git push origin vX.Y.Z
```

A breaking change bumps the major, a `feat` the minor, anything else the
patch. Never create the tag from the GitHub interface. Update
`release-notes.json` by a pull request before the image is built (D744).

What is left to build, in order: `docs/implementation-plan.md`.
