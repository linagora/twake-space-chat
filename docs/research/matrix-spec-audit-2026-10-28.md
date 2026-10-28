# Matrix spec audit (2026-10-28)

How far Twake Chat and its backend follow the Matrix spec. Audited against
**spec v1.19 (2026-07-08)** and the MSCs listed at the end, on `main` at
`a205de76` and ToM-Server `feat/twake-chat-calls` at `611b4d8`. Code is the
source of truth; DECISION.md gives the reason of each deliberate deviation.
Rule from now on: DECISION.md D418 (every choice follows the spec or a named
MSC; a deviation is a decision).

Previous audit cited: `docs/research/security-audit-2026-10-16.md` (SA#n).
Its findings SA#1, #3, #8 are fixed in the code, SA#5 in part.

## Scope

Audited: the client (`src/`), `synapse-module/`, the Synapse config of the
e2e stack, and ToM-Server `feat/twake-chat-calls`, which the e2e stack still
runs for calls, bots and public pages. In production these moved out of ToM:
call tokens and public pages to twake-chat-side-service (D387, D388), bots to
twake-harness, an application service (D386). Those two were only glanced at:
the side service reads rooms through the client API
(`src/room-reader.ts`, `src/homeserver.ts`, with the unstable
`io.element.msc4502` `is_joined`), and the harness registers as an
appservice (`src/matrix/registration.ts`). Not audited: those two in
depth, and the production Synapse config (cozy-apps values).

## Scorecard

| Domain | Verdict | Main gap |
|---|---|---|
| Login, session, discovery | Good | SSO-only re-auth; Twake well-known read on the homeserver host |
| Sync | Good, on an unstable MSC | MSC4186 is accepted (2026-06-29) but not yet in the spec text |
| Read state, notifications | Mixed | Mentions from `m.mentions` only, not push rules; `m.fully_read` never written |
| Messages, relations | Good | Reply does not mention the replied-to sender; edits drop `m.mentions` |
| Rooms, spaces, state | Good | `via` derived from the room id breaks on room v12 |
| Custom identifiers | Good (client), poor (ToM) | ToM uses `m.` and `M_` names it does not own |
| E2EE | Aligned mechanics, deliberate trust deviations | Recovery key at ToM (D14) lets any new sign-in verify itself |
| Media | Good | No `thumbnail_file` / blurhash on send |
| Push | Good | `format: 'full'` is not a spec value |
| Calls (MatrixRTC) | Aligned on the SDK, interop gaps | Per-call encryption choice, legacy `/sfu/get`, legacy `m.call.invite` ignored |
| Backend | Mixed | Public pages read through the admin API; bots by password login; DB reads |

## What we do well

- **Login and device identity.** `m.login.sso` + `m.login.token` through the
  SDK; device id reused per account; soft logout keeps keys
  (`adapters/matrix/matrixLogin.ts:108-158`, `app/matrixSession.ts:201-210`);
  a crypto store the server does not know is dropped before upload (D282).
- **Discovery.** `AutoDiscovery`, `/versions` validated, https enforced
  (`adapters/matrix/discoverHomeserver.ts:66-78`).
- **Sync.** `required_state` always holds `m.room.encryption` and lazy members
  (`startMatrixChat.ts:31-68`): nothing goes out in the clear by mistake. One
  client and one to-device consumer per device through the shared worker
  (D19).
- **Read state.** Threaded and private receipts (`m.read.private`,
  `thread_id`), `m.marked_unread` written stable and read under both names,
  room notification levels as push rules, thread mute with
  `event_property_is`.
- **Messages.** No reply fallback sent, old ones stripped (spec 1.13);
  `m.mentions` on every text; edits only from the original sender; incoming
  HTML through a strict allow-list.
- **Namespacing in the client.** Every custom name is `app.twake.*`
  (twake.app, reverse DNS); every unstable MSC name is read under both names.
  State that belongs to one user is keyed by user id, so the server enforces
  it (MSC4332 commands, assistant consent).
- **Rooms.** Presets, `trusted_private_chat` + `m.direct` merged with the
  server copy, `restricted` join rule + canonical `m.space.parent`, custom
  room types in `m.room.create` (allowed by the spec), broadcast as power
  levels, block as `m.ignored_user_list`, pins as `m.room.pinned_events`.
- **E2EE mechanics.** Standard SDK bootstrap of cross-signing, secret storage
  and `m.megolm_backup.v1`; never replaces an existing setup; « verified »
  means cross-signing verified (`MatrixEncryption.ts:126-128`).
- **Media.** Authenticated media (`/_matrix/client/v1/media`, spec 1.11)
  everywhere, Bearer only to the homeserver; encrypted attachments v2 with hash
  check; no link previews in encrypted rooms (D211).
- **Calls.** SDK MatrixRTC: `org.matrix.msc3401.call.member`, delayed leave
  events (MSC4140), keys over to-device, stale memberships swept.
- **Backend.** The MatrixRTC OpenID check pins `matrix_server_name` and `sub`
  (`ToM visio/openid.ts`); the D113 module fails closed and only issues a
  normal invite; the identity server API v2 hashes as the spec says; ToM's own
  APIs mostly live under `/_twake/`.

## Deliberate deviations (with their risk)

| Deviation | Decision | Risk |
|---|---|---|
| Recovery key kept by ToM (`adapters/tom/TomRecoveryVault.ts`) | D14 | The spec model keeps it with the user only. Here a stolen access token gives the whole history, and the new device cross-signs itself: other users see it as verified, with no warning. |
| Poll votes sent in the clear in **every** encrypted room (`MatrixPolls.ts:107-123`) | D54 | Needed only where the user cannot post `m.room.encrypted` (broadcasts). Elsewhere it leaks who voted, when and which answer id. |
| Call ring in the clear in encrypted rooms (`MatrixCalls.ts:257-271`) | D108 | Metadata only. |
| Whoever starts a call chooses its encryption (`app.twake.encrypted`) | D30 D-c | Element Call follows the room: an Element X user in a mismatched call cannot decode the media. |
| Unread counts computed by the client (`readMainState.ts`) | D10, D66 | Synapse sends none over MSC4186; counts are capped to the loaded window. |
| Presence polled every 15 s (`MatrixPresence.ts`) | D54 | MSC4186 has no presence extension. |
| Sliding sync only, no `/v3/sync` fallback | D10, D12 | Needs a server with MSC4186. |
| Delete chat in account data, not `/forget` | D186, D225 | Other clients of the same user still show the history. |
| Assistant device trusted on the word of ToM / the harness | D212, D386 | Identity changes still approved on the harness's word alone (`useCases/assistant.ts:265-271`). |
| Listener invited by a Synapse module to every room in the clear | D113 | Normal invite on the wire, but the creator did not ask; an invite of `createRoom` carries no `reason` (spec). |
| Token service on legacy `/sfu/get`, not MSC4195 `get_token` | D25, D387 | Fine today; MSC4195 merged 2026-10-21. |
| No OAuth 2.0 API (spec 1.15) | D12, D395 | Works through the MAS compatibility layer only. |

## To fix, ranked

**Security**

1. **D14 amplification.** Warn the user's other devices when a new device
   signs in with the key from ToM; wrap the stored key (SA §4.7).
2. **No verification of other users.** Only own devices can be verified
   (`MatrixVerification.ts:48`); others are pinned on first sight. Add SAS in
   a direct room so the user-signing key is used.
3. **Votes in the clear.** Send them unencrypted only when the user cannot
   send `m.room.encrypted` (`MatrixPolls.ts:107`); update D54.
4. **Public pages through the Synapse admin API in the e2e stack** (ToM
   `public-pages/source.ts:18-61`). Bypasses `history_visibility`; only ToM
   code guards it. Production uses the side service on the client API
   (D388): switch the e2e stack (`e2e/docker/tom/config.yaml:69`) so tests
   cover what runs, and drop the ToM module.
5. **Assistant identity changes** approved on the harness's word: have ToM
   attest the master key stored at provisioning.

**Interop with other Matrix clients**

6. **Reply mention.** Add the replied-to sender to `m.mentions.user_ids`
   (`MatrixMessageSender.ts:168`, `useCases/sendMessage.ts`): today Element
   and FluffyChat users are not notified of a reply from Twake.
7. **Mentions read from `m.mentions` only** (`isShownMessage.ts:34-42`).
   Keyword rules, bridges and older clients are missed, and anyone can trigger
   `@room` (no power-level check). Use the SDK push processor
   (`getPushActionsForEvent`) and its `highlight` tweak.
8. **Room v12 `via`.** `serverOf(roomId)` (`MatrixRoomManagement.ts:156`)
   gives `["!id"]` for a v12 room id. Take servers from members, the
   hierarchy's `children_state` or the user's server.
9. **`m.fully_read` never written.** Element's read marker never moves for
   Twake users: send it with the receipt (`/read_markers`).
10. **Edits drop `m.mentions`** (`MatrixMessageSender.ts:272`): keep it in
    `m.new_content`, add the newly mentioned users at top level. Add an empty
    `m.mentions` to captionless attachments and the call-thread root.
11. **Calls with Element Call.** In an encrypted room, follow the room's
    encryption; show a notice for a legacy `m.call.invite` (dropped silently
    today).
12. **Twake well-known read on the homeserver host**
    (`adapters/tom/discoverTwakeServices.ts:16`, `app/session.tsx:416`). The
    spec serves it on the server name: follow it.

**Robustness**

13. **Re-auth handles `m.login.sso` only** (`ssoReauthenticate.ts:17-23`),
    though password login is supported: cross-signing reset and device
    deletion fail there. Fall back to `/auth/{type}/fallback/web`.
14. **No `/versions` feature check** before sliding sync
    (`org.matrix.simplified_msc3575`) and authenticated media (v1.11): show a
    clear error instead of failing silently.
15. **Pin the Synapse image and set `default_room_version`.** The module reads
    a private attribute (`api._hs.config.room`) and the stack runs
    `synapse:latest`.
16. **Bots by password login + admin token in the e2e stack** (ToM
    `bots/service.ts:215`): production uses the harness appservice (D386);
    add it and the D113 module to the e2e stack.
17. **Direct reads of Synapse tables** in ToM legacy metrics, user-info and
    cron: break silently on a schema change.

**Namespacing (backend)**

18. Error codes `M_BOT_NOT_FOUND` and `M_BOT_RECOVERY_NEEDED`: `M_` is
    reserved. Live in twake-chat-side-service (renamed `APP.TWAKE.*` in
    linagora/twake-chat-side-service#10; clients read `error`, not these
    codes); also in the bots module of ToM `feat/twake-chat-calls`, with
    `M_BAD_GATEWAY` and `M_UNPROCESSABLE`, a copy that production does not
    run (ToM `main` has none, D386).
19. Well-known keys `m.federated_identity_services` (reserved `m.`) and
    `t.server` (not namespaced); endpoint `/_matrix/identity/v2/lookups` (not
    in the spec, under the spec prefix): move under `app.twake.*` / `/_twake/`
    or propose an MSC.

**Low**

20. Pusher `format: 'full'` (`MatrixPushPusher.ts:34`) is not a spec value;
    leave it out. Send `thumbnail_file` and blurhash. Editing a `/me` sends
    `m.text`. Forward copies `app.twake.*` markers (a forwarded message can
    pass as a call-thread root, `callThread.ts:7`). Call memberships not
    filtered on `application`. Ring cap 90 s in `push-display.js`, 120 s in
    `MatrixCalls.ts:33`. Presence keep-alive overwrites `unavailable`. No
    refresh tokens.

## Unstable names to watch

| MSC | Status (2026-10-28) | We use | Stable name | Action |
|---|---|---|---|---|
| MSC4186 sliding sync | accepted 2026-06-29, not in spec | `unstable/org.matrix.simplified_msc3575/sync` (SDK) | `POST /_matrix/client/v4/sync` | Move with the SDK |
| MSC3381 polls | accepted 2023, not in spec | `org.matrix.msc3381.poll.*` sent, both read | `m.poll.*` | Keep sending unstable until in the spec |
| MSC3245 voice | open | `m.audio` + `org.matrix.msc3245.voice` | (MSC now `m.voice` on extensible events) | Keep; falls back to audio |
| MSC4332 bot commands | open | `org.matrix.msc4332.commands`, both read | `m.bot.commands` | Keep |
| MSC4143 MatrixRTC | accepted 2026-10-21, not in spec | `org.matrix.msc3401.call.member` (SDK) | `m.rtc.member`, `m.rtc.slot` | Move with the SDK |
| MSC4195 LiveKit | accepted 2026-10-21, not in spec | legacy `/sfu/get` (D387) | `m.livekit`, `get_token` | Plan in the side service |
| MSC4140 delayed events | accepted 2026-09-08, not in spec | via the SDK | `m.delayed_events` | Move with the SDK |
| MSC4075 call ring | open | `org.matrix.msc4075.rtc.notification`, old `call.notify` read | `m.rtc.invite` | Push rule matches the new name only |
| MSC2867 marked unread | spec 1.12 | stable written, both read | `m.marked_unread` | Done |
| MSC3861 OAuth 2.0 | spec 1.15 | not used | — | See D395 |
