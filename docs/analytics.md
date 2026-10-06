# Analytics

What Twake Chat sends, event by event: the contract ToM checks the events
against, and the page a data protection review reads (twake-react-app §12,
DECISION.md D26). It changes in the same commit as
`src/application/analytics/events.ts`; `events.spec.ts` fails when an event
of the catalogue is missing here.

## Path of an event

The app never talks to PostHog. It sends its events to **ToM**, the Twake
server it already calls with the identity of the user, and ToM publishes them
to the Twake PostHog instance, self-hosted in the EU.

- **Endpoint**: `POST {t.server}/_twake/v1/analytics/events`, `t.server` from
  the well-known of the homeserver. `ANALYTICS_URL` in `/.env.js` overrides
  the base (`POST {ANALYTICS_URL}/events`). Without ToM and without
  `ANALYTICS_URL`, nothing is asked and nothing leaves the browser.
- **Authentication**: `Authorization: Bearer <Matrix access token>`, as for
  every ToM call of the app (directory, recovery vault).
- **Body**:

  ```json
  {
    "app": "twake-chat",
    "version": "1.4.0",
    "events": [
      { "name": "message_sent", "properties": { "roomId": "!a:x", "input": "keyboard", "isReply": false, "mentionCount": 0 }, "at": "2026-10-05T10:00:00.000Z" },
      { "name": "page_viewed", "properties": {}, "view": "/rooms/:roomId", "at": "2026-10-05T10:00:01.000Z" }
    ]
  }
  ```

- **Batching**: events wait at most 5 s and leave together; when the page is
  hidden they leave at once (`fetch` with `keepalive`). A failure is logged
  and dropped: it never reaches the action it reports.
- **Answer**: `202`, no body. The app does not retry.

## What ToM must do (to build: not in ToM yet)

1. Check the Matrix token, as its other endpoints do.
2. Derive the distinct id from the user: a pseudonym of the Matrix id (a keyed
   hash, the key kept by ToM), never the id itself, a name or an address.
3. Read the consent in the account data of the user,
   `app.twake.chat.analytics_consent` (`{ "granted": true | false, "at": ISO 8601 }`),
   and drop every event of a user without `granted: true`.
4. Reject the whole batch when an event or a property is outside this page
   (`400`): names, property names, types and allowed values below.
5. Publish the rest to the Twake PostHog, in the EU only (never PostHog
   Cloud), with `app` and `version` as properties.
6. Accept the preflight (CORS) of the origin of Chat, with the
   `authorization` and `content-type` headers.

## Consent

- Asked once, by a bar at the bottom of the screen, after the first sync
  (when the account settings are known). Refusing is one click, as accepting.
- Changed at any time in the settings menu (« Usage measurement »).
- Stored in the account data `app.twake.chat.analytics_consent`: it follows
  the user from device to device, and ToM reads it.
- Before a yes, nothing is sent nor kept: a later yes sends nothing older.
  After a no, what waits is dropped. A refusal sends nothing, not even itself.

## Never sent

The text of a message, a file name, a room or space name, a topic, a search
query, an e-mail address, a phone number, a display name, a Matrix user id,
a token, a URL with an id in it, the content of a page. There is no
autocapture and no session recording. Page views carry the route pattern
(`/rooms/:roomId`), never the resolved URL.

## Common properties

| Property | Type | Values |
|---|---|---|
| `input` | enum | `pointer`, `keyboard`, `touch`: how the user triggered the action |
| `roomId` | string | the Matrix room id (`!opaque:server`): an id, not a name |
| `errorCode` | string | a code of the app or of the server (`request_failed`, `M_FORBIDDEN`...), never a message |

An action that calls a server reports how it ended: `<action>_succeeded` /
`<action>_failed` (or the name in the tables), the failure with `errorCode`.

## Catalogue

### Views and screens

| Event | When | Properties |
|---|---|---|
| `page_viewed` | A screen is shown (wire name of `page()`) | `view`: `/`, `/rooms/:roomId`, `/activity`, `*` |
| `room_opened` | A conversation is opened | `roomId`, `input` |
| `more_rooms_requested` | The room list asks for its next rooms | — |
| `room_list_filtered` | The first character typed in the room list filter (once per search) | `input` |
| `info_panel_toggled` | The info panel is shown or hidden | `roomId`, `isOpen`: boolean, `input` |
| `shared_tab_opened` | A tab of the shared content is chosen | `roomId`, `tab`: `media`, `links`, `files`, `input` |
| `settings_opened` | The settings menu or one of its dialogs | `what`: `menu`, `notifications`, `devices`, `input` |
| `theme_changed` | A theme is chosen | `mode`: `light`, `dark`, `system`, `input` |
| `twake_space_opened` | The link back to Twake Space | `input` |
| `attachment_viewed` | The image of a message is opened large | `roomId`, `input` |
| `attachment_discarded` | The files about to be sent are given up, in the dialog shown before sending | `roomId`, `input` |
| `profile_opened` | The profile of a person is opened | `roomId`, `source`: `author`, `mention`, `warning`, `input` |
| `analytics_consent_given` | The user says yes to the measurement | `input` |

### Messages

| Event | When | Properties |
|---|---|---|
| `message_sent` | A message is sent; then `message_send_succeeded` / `message_send_failed` | `roomId`, `input`, `isReply`: boolean, `mentionCount`: number, `isBotCommand`: boolean (the text is a command of a bot of the room, MSC4332) |
| `message_send_succeeded` | | `roomId` |
| `message_send_failed` | | `roomId`, `errorCode` |
| `message_retried` | A message that failed is sent again; then `message_send_succeeded` / `_failed` | `roomId`, `input` |
| `message_discarded` | A message that failed is given up | `roomId`, `input` |
| `message_edited` | A message is corrected | `roomId`, `input` |
| `message_edit_succeeded` | | `roomId` |
| `message_edit_failed` | | `roomId`, `errorCode` |
| `message_deleted` | A message is deleted | `roomId`, `input` |
| `message_delete_succeeded` | | `roomId` |
| `message_delete_failed` | | `roomId`, `errorCode` |
| `message_link_copied` | The link of a message is copied | `roomId`, `input` |
| `message_link_copy_failed` | The clipboard refused | `roomId`, `errorCode` |
| `reaction_toggled` | A reaction is added or taken back | `roomId`, `input`, `isAdded`: boolean |
| `reaction_toggle_succeeded` | | `roomId` |
| `reaction_toggle_failed` | | `roomId`, `errorCode` |
| `older_messages_requested` | Older messages are asked for | `roomId`, `input` |
| `older_messages_loaded` | | `roomId` |
| `older_messages_failed` | | `roomId`, `errorCode` |
| `attachment_sent` | A file is sent, confirmed in the dialog shown before sending | `roomId`, `kind`: `image`, `video`, `audio`, `file`, `hasCaption`: boolean, `input` |
| `attachment_send_succeeded` | | `roomId`, `kind` |
| `attachment_send_failed` | | `roomId`, `errorCode` (`empty_file`, `too_large`...) |
| `attachment_opened` | A file is opened or downloaded | `roomId`, `input` |
| `attachment_open_failed` | | `roomId`, `errorCode` |
| `thread_opened` | A thread is opened | `roomId`, `input` |
| `thread_reply_sent` | A reply in a thread | `roomId`, `input`, `mentionCount`: number, `isBotCommand`: boolean |
| `thread_reply_succeeded` | | `roomId` |
| `thread_reply_failed` | | `roomId`, `errorCode` |
| `room_search_submitted` | A search in a conversation | `roomId`, `input`, `hasAuthorFilter`, `hasDateFilter`, `hasFileFilter`: booleans |
| `room_search_completed` | | `roomId`, `resultCount`: number, `isComplete`: boolean |
| `room_search_failed` | | `roomId`, `errorCode` |

### Read state and notifications

| Event | When | Properties |
|---|---|---|
| `room_marked_read` | A room is marked as read (opened, or from its menu) | `roomId`, `input` |
| `room_marked_read_succeeded` | | `roomId`, `receiptCount`: number |
| `room_marked_read_failed` | | `roomId`, `errorCode` |
| `room_marked_unread` | « Mark as unread » | `roomId`, `input` |
| `room_marked_unread_failed` | | `roomId`, `errorCode` |
| `space_marked_read` | A whole space is marked as read | `roomId` (the space), `roomCount`: number, `input` |
| `room_notifications_changed` | The notification level of a room | `roomId`, `level`: `all`, `mentions`, `none`, `input` |
| `room_notifications_succeeded` | | `roomId` |
| `room_notifications_failed` | | `roomId`, `errorCode` |
| `notification_settings_changed` | The account-wide levels | `directMessages`: `all`, `mentions`, `groups`: `all`, `mentions`, `input` |
| `notification_settings_failed` | | `errorCode` |
| `notification_device_changed` | Browser notifications and sound on this device | `browser`: boolean, `sound`: boolean, `permission`: `default`, `granted`, `denied`, `unsupported`, `input` |

### Rooms and people

| Event | When | Properties |
|---|---|---|
| `room_created` | A conversation, channel or space is created | `kind`: `discussion`, `broadcast`, `space`, `isInSpace`: boolean, `input` |
| `room_create_failed` | | `errorCode` |
| `direct_room_created` | A direct conversation is started | `input` |
| `direct_room_create_failed` | | `errorCode` |
| `assistant_opened` | The direct room with the assistant of the user is opened (D27) | `input` |
| `assistant_open_failed` | | `errorCode`: `no_assistant`, `bot_identity_mismatch`, … |
| `assistant_invited` | The assistant is invited to a room the user owns | `roomId`, `input` |
| `assistant_invite_failed` | | `roomId`, `errorCode` |
| `invite_answered` | An invitation is accepted or declined | `accept`: boolean, `input` |
| `invite_answer_failed` | | `errorCode` |
| `room_joined` | A channel of a space is joined | `input` |
| `room_join_failed` | | `errorCode` |
| `room_left` | A room is left | `roomId`, `input` |
| `room_leave_failed` | | `roomId`, `errorCode` |
| `member_invited` | Someone is invited | `roomId`, `input` |
| `member_invite_failed` | | `roomId`, `errorCode` |
| `member_removed` | Someone is removed | `roomId`, `input` |
| `member_remove_failed` | | `roomId`, `errorCode` |
| `member_role_changed` | The role of a member changes | `roomId`, `role`: `member`, `moderator`, `admin`, `input` |
| `member_role_change_failed` | | `roomId`, `errorCode` |
| `room_settings_saved` | The name, topic or picture of a room | `roomId`, `field`: `name`, `topic`, `avatar`, `input` |
| `room_settings_save_failed` | | `roomId`, `errorCode` |
| `contacts_searched` | A search of contacts through ToM | `input`, `resultCount`: number |
| `invitation_sent` | An invitation by e-mail or phone through ToM | `medium`: `email`, `msisdn`, `unknown` (neither), `input` |
| `invitation_succeeded` | | `medium` |
| `invitation_failed` | | `errorCode` |

### Calls

| Event | When | Properties |
|---|---|---|
| `call_started` | Join is pressed, before the call | `roomId`, `isVideo`: boolean, `input` |
| `call_joined` | The user is in the call | `roomId` |
| `call_failed` | | `roomId`, `errorCode`: `no_focus`, `no_permission`, `room_not_found`, `token_failed`, `media_failed`, `connection_failed` |
| `call_left` | The user hangs up | `roomId`, `input` |
| `call_media_toggled` | Microphone, camera or screen sharing | `roomId`, `kind`: `microphone`, `camera`, `screen`, `isOn`: boolean, `input` |

### Security

| Event | When | Properties |
|---|---|---|
| `device_verification_submitted` | A recovery key is entered | `method`: `recovery_key`, `input` |
| `device_verification_succeeded` | | `method` |
| `device_verification_failed` | | `method`, `errorCode` |
| `history_restore_requested` | The history of the account is restored | `input` |
| `history_restore_succeeded` | | — |
| `history_restore_failed` | | `errorCode` |
| `recovery_setup_requested` | A recovery is set up | `input` |
| `recovery_setup_succeeded` | | — |
| `recovery_setup_failed` | | `errorCode` |
| `verification_requested` | A verification with another device | `input`, `target`: `this_device`, `other_device` |
| `verification_accepted` | | `input` |
| `verification_compared` | The emojis are compared | `input`, `isSame`: boolean |
| `verification_emojis_chosen` | Emojis chosen over the QR code | `input` |
| `verification_scan_confirmed` | The other device scanned the QR code; does it show a success | `input`, `isOk`: boolean |
| `verification_qr_scanned` | This device scanned the QR code of the other one with its camera | `input` |
| `verification_cancelled` | | `input` |
| `verification_failed` | | `errorCode` |
| `identity_change_approved` | A changed identity is accepted | `input` |
| `identity_reset_requested` | The identity is reset | `input` |
| `identity_reset_succeeded` | | `keySaved`: boolean |
| `identity_reset_failed` | | `errorCode` |
| `device_removed` | Another device is signed out | `input` |
| `device_remove_failed` | | `errorCode` |

## Not tracked, on purpose

- Reads (lists, messages, members, media): they follow from a tracked action,
  or from the sync.
- Typing: not an action of the product, and it would tell when a user writes.
- The automatic unlock after sign-in and the loading of an image: the user
  did nothing.
- A refusal of consent: after a no, nothing leaves the browser.
