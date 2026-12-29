# Analytics

What Twake Chat sends, event by event: the contract of the events, and the page a data protection review reads (twake-react-app §12,
DECISION.md D26). It changes in the same commit as
`src/application/analytics/events.ts`; `events.spec.ts` fails when an event
of the catalogue is missing here.

## Path of an event

The app never talks to PostHog (D404, replaces the ToM path of D26):

```
Chat (browser) → twake-chat-side-service → RabbitMQ `user-activity`
  → twake-user-activity (bridge) → PostHog
```

- **Endpoint**: `POST {side service}/activity/events` (never `/analytics/`:
  content blockers drop `/analytics/event`, EasyPrivacy), the base of the side
  service from the well-known of the homeserver
  (`app.twake.chat.side_service.base_url`, or the former
  `assistants.base_url`, D405).
  `ANALYTICS_URL` in `/.env.js` overrides the base (`POST {ANALYTICS_URL}/events`).
  Without either, nothing is asked and nothing leaves the browser.
- **Authentication**: a Matrix OpenID token, never the access token:
  `Authorization: Bearer <OpenID token>` and `x-matrix-server-name`, as for
  every call of the app to the side service.
- **Body**:

  ```json
  {
    "app": "twake-chat",
    "version": "1.4.0",
    "visit": "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b",
    "events": [
      { "name": "message_sent", "properties": { "input": "keyboard", "isReply": false, "mentionCount": 0, "client": "react" }, "at": "2026-10-05T10:00:00.000Z" },
      { "name": "page_viewed", "properties": { "client": "react" }, "view": "/rooms/:roomId", "at": "2026-10-05T10:00:01.000Z" }
    ]
  }
  ```

- **Visit**: `visit` is a random UUID v4, the same in every tab, kept in
  `localStorage` (`twake-chat.analytics-visit`, `{ id, lastAt }`). A new one
  after 30 minutes without an event, or when the key is missing or invalid;
  removed on a no; in memory where the storage refuses. Events carry no user:
  the side service adds `deployment`.
- **Batching**: events wait at most 5 s and leave together; when the page is
  hidden they leave at once (`fetch` with `keepalive`). A failure is logged
  and dropped: it never reaches the action it reports.
- **Answer**: `202`, no body. The app does not retry.

## What the side service and the bridge do

1. The side service checks the OpenID token, skips bots (`@bot_…`,
   `@hermes_…`), and publishes one anonymous CloudEvent
   `com.twake.chat.user.active.v1` per event on the `user-activity` exchange,
   with no actor nor organization (D805): `data.action` is the event name,
   `data.visit` the visit, `data.properties` its properties plus `view`,
   `appVersion` and `deployment`. A bad event is dropped alone; a too long
   string is cut to 200 characters.
2. The bridge sends the event to PostHog with its properties, under the visit
   as `distinct_id` (a random one without it), with no person profile.
3. Consent is checked by the app only: nothing is kept nor sent before
   `granted: true` (the side service cannot read the account data).

## Consent

- Asked once, by a bar at the bottom of the screen, after the first sync
  (when the account settings are known). Refusing is one click, as accepting.
- Only with an analytics endpoint. It covers the usage measurement alone: the
  error reports of Sentry (`SENTRY_DSN`) ask no consent and leave before and
  after sign-in, scrubbed of ids and tokens, with no user and no screenshot
  (D40).
- Changed at any time in the settings (« Usage measurement »).
- Stored in the account data `app.twake.chat.analytics_consent`: it follows
  the user from device to device.
- Before a yes, nothing is sent nor kept: a later yes sends nothing older.
  After a no, what waits is dropped. A refusal sends nothing, not even itself.

## Never sent

The text of a message, a file name, a room or space name, a topic, a search
query, an e-mail address, a phone number, a display name, a Matrix user id,
a room id, a token, a URL with an id in it, the content of a page. There is no
autocapture and no session recording. Page views carry the route pattern
(`/rooms/:roomId`), never the resolved URL.

## Common properties

| Property | Type | Values |
|---|---|---|
| `input` | enum | `pointer`, `keyboard`, `touch`, `auto` (the app, as the other left a direct call): how the action was triggered |
| `roomId`, `toRoomId` | string | in the code only, for the action: `HttpAnalytics` drops both from every event, they never leave the browser (D880) |
| `client` | string | on every event, added by `HttpAnalytics` and winning over an event property of the same key: `react` (the Flutter client sends `flutter`), so PostHog splits visits by client; anonymous, no user id |
| `errorCode` | string | a code of the app or of the server (`request_failed`, `M_FORBIDDEN`...), never a message |

An action that calls a server reports how it ended: `<action>_succeeded` /
`<action>_failed` (or the name in the tables), the failure with `errorCode`.

## Catalogue

### Views and screens

| Event | When | Properties |
|---|---|---|
| `page_viewed` | A screen is shown (wire name of `page()`) | `view`: the route pattern of `viewOf` (`src/ui/analyticsCapture.ts`): `/`, `/rooms/:roomId`, `/embed/rooms/:roomId`, `/activity`, `/contacts`, `/settings`, `/settings/:section`, `/new`, `/new/:kind`, `/folders/...`, `*` |
| `ui_clicked` | Any click or key activation on a button, link, tab, menu item, option, switch, checkbox, radio, summary or text field (autocapture), on the page or on the overlay of Twake Space (D111). Sends the static test id only: never the text, label, value, link or an id | `target`: the `data-testid` (letters, digits, `-`, `_`) or `unknown`, `role`: `button`, `link`, `menuitem`, `menuitemcheckbox`, `menuitemradio`, `tab`, `option`, `switch`, `checkbox`, `radio`, `summary`, `textbox`, `view`, `input`, `checked`: boolean, the state a switch, checkbox or radio is set to by the click (a radio: always true), absent for any other control |
| `page_left` | A screen is left (route change) or the page is hidden: the visible time on it, a hidden tab not counted | `view`, `durationMs` |
| `dialog_left` | A dialog is closed, on the page or on the overlay of Twake Space, or the page is hidden while it is open (its time so far, then it counts again): its visible time | `dialog`: the static `data-testid` of the dialog or `unknown`, `view`: the route pattern under it, `durationMs` |
| `session_started` | Once per page load, after consent | — |
| `ui_rage_clicked` | One control clicked 3 times or more within 1 s of its first click (a rage click: it seems to do nothing), told once when the burst ends: a click on another control, or 1 s without a click. A control without a static test id is never counted | `target`: the `data-testid` of the control, `view`: the route pattern of the first click, `count`: the clicks of the burst |
| `settings_snapshot` | Once per ISO week per browser, after consent: the options of Settings › Personalization chosen on this browser (D805: no id, the browser and the system coarse, never the user agent nor the status). The week told is kept on the device (`twake-chat.analytics-snapshot`); a blocked storage sends nothing | `themeMode`: `light`, `dark`, `system`, `language`: a language code or `auto`, `density`: `comfortable`, `compact`, `roomOrder`: `recent`, `sections`, `wallpaper`: `default`, `none`, `seenStyle`: `ticks`, `avatars`, `names`, `markdownPreview`: boolean, `textSize`: `small`, `normal`, `large`, `highContrast`: `on`, `off`, `system`, `grayscale`: boolean, `bubbleAlign`: `own-right`, `left`, `clock`: `auto`, `12h`, `24h`, `popOutCalls`: boolean, `isAutoplay`: boolean, `composerStyle`: `new`, `compact`, `composerArm`: `new`, `compact` (the arm of the composer A/B test the account falls in, drawn from the user id, never the id; D950), `autoTranslate`: a prompt (`translate-french`…) or `off`, `browser`: `chrome`, `edge`, `firefox`, `safari`, `other`, `os`: `mac`, `windows`, `linux`, `ios`, `android`, `other`, `isInstalled`: runs in its own window, `isEmbedded`: in the frame of Twake Space, `accountCount`: 1 to 5, `viewport`: the width of the window at that moment, `screen`: the width of the screen, both in coarse buckets `under-769`, `769-1279`, `1280-1679`, `1680-up` (D947: never exact pixels) |
| `performance_measured` | A speed measure, once consent is given: the Web Vitals of the page (`web-vitals`, loaded after the first paint; each reported once, when the page is hidden or the value is final), `room_list` (time to the room list, reported when the page is hidden) and, with it, the three durations it is made of: `accounts_start` (navigation to the accounts started), `sso_wait` (then the wait for the Twake SSO), `first_rooms` (then the first rooms on screen; the sync starts while the SSO is waited for, so this is only what is left of it). The three add up to `room_list` within 2 ms of rounding; `room_list` goes alone when a mark is missing or later than the room list. `room_open` (route to first message or empty state; one opening in 10) | `metric`: `INP`, `LCP`, `CLS`, `FCP`, `TTFB`, `room_list`, `accounts_start`, `sso_wait`, `first_rooms`, `room_open`; `value`: ms, rounded (CLS: score times 1000); `sampleRate`: 1, or 10 for `room_open` (multiply counts by it); `isEmbedded`: in the frame of Twake Space, which may load while hidden: read its speed apart from that of Chat alone |
| `session_ended` | The page is hidden: visible time since the last report | `activeMs` |
| `room_opened` | A conversation is opened | `roomId`, `input`, `kind`: `direct`, `discussion`, `broadcast`, `space` (a space whatever its posting rule), `unknown` (not in the room list yet, or the list could not be read) |
| `more_rooms_requested` | The room list asks for its next rooms | — |
| `voice_room_toggled` | The row of a voice room is pressed to join or leave its call (D61) | `roomId`, `isJoining`: boolean, `input` |
| `room_list_filtered` | The first character typed in the room list filter (once per search) | `input` |
| `space_folded` | The rooms under a space folded or shown again, in the room list | `isFolded`: boolean, `input` |
| `room_section_folded` | A section of the room list folded or shown again by its title | `section`: `invites`, `spaces`, `channels`, `directs`, `low_priority`, `isFolded`: boolean, `input` |
| `info_panel_toggled` | The info panel is shown or hidden | `roomId`, `isOpen`: boolean, `input` |
| `latest_messages_shown` | The button over the messages that takes a reader who went up down to the latest ones | `roomId`, `count`: messages of others that came below (0 for none), `input` |
| `mention_jumped` | The « @ » button over the messages, which goes to the oldest unread mention not visited yet | `roomId`, `isThread`: boolean (the mention is a thread reply), `count`: unread mentions at the click, `input` |
| `call_window_changed` | The call goes to its window, back to its room, out of the tab or back in (a hang-up while out counts as back in), or its window is moved or resized (D571, D618) | `roomId`, `change`: `detached`, `expanded`, `moved`, `resized`, `popped_out`, `popped_in`, `input` |
| `call_channel_shown` | During a call in a channel, the channel is shown in place of the thread of the call, or the thread again (D105) | `roomId`, `isShown`: boolean, `input` |
| `thread_window_minimized` | The window of a thread is folded down to its header, or brought back | `roomId`, `isMinimized`: boolean, `input` |
| `thread_window_expanded` | A thread leaves its window for the middle column, in place of the conversation, or goes back to its window | `roomId`, `isExpanded`: boolean, `input` |
| `thread_room_opened` | The room of a thread is opened from « Thread in <room> » in the subtitle of its window, or from « Go to original message » in its « … » menu | `roomId`, `source`: `subtitle`, `menu`, `input` |
| `room_list_folded` | The room list is put away or brought back, on a large screen (it folds by itself during a call) | `roomId`, `isFolded`: boolean, `input` |
| `shared_tab_opened` | A tab of the info panel is chosen | `roomId`, `tab`: `members`, `media`, `links`, `files`, `input` |
| `phone_number_used` | A phone number of a received message is called (tel: link) or copied from its menu | `roomId`, `action`: `call`, `copy`, `input` |
| `email_address_used` | An e-mail address of a message is written to in the mail composer (click, or « Compose an e-mail » of its menu) or opened in Twake Mail from its menu | `roomId`, `action`: `compose`, `open_in_mail`, `input` |
| `shared_media_opened` | A picture or a video of the Media tab of the info is opened in the viewer | `roomId`, `input` |
| `settings_opened` | The settings screen (from the rail) or one of its sections | `what`: `screen`, `account`, `accounts`, `notifications`, `appearance`, `shortcuts`, `archive`, `folders`, `assistant`, `bots`, `analytics`, `security`, `about`, `development` (hidden section, shown after 10 clicks on About), `input` |
| `dev_flag_changed` | A switch of the hidden Development section, kept on this device | `flag`: `meet_iframe` (Meet call in a frame, trial), `value` (`true` / `false`), `input` |
| `display_setting_changed` | A display setting of this device: the clock, the reduced view | `setting`: `clock`, `density`, `room_order` (the order of the room list), `text_size` (`small`, `normal`, `large`), `bubble_align` (`own-right`, `left`), `language`, `do_not_disturb` (Do not disturb of the account, the push rule `.m.rule.master`: no notification, no ring; D652), `wallpaper` (`default`, `none`), `seen_style` (who has read, under the messages: `avatars`, `names`, `ticks`), `grayscale` (the app in shades of grey), `high_contrast` (the high-contrast palette), `markdown_preview` (the eye of the Markdown preview in the composer), `pop_out_calls` (a call opens in its own window), `value`: the choice (`auto`, `12h`, `24h`, `comfortable`, `compact`, `recent`, `sections`, a language code, a wallpaper, `true`, `false`), `input` |
| `drive_picker_opened` | The Twake Drive button of the composer (the first time in a page, it goes through the Twake SSO) | `roomId`, `input` |
| `drive_files_picked` | Files picked in Twake Drive, sent as attachments or as public links (D200) | `roomId`, `count`: number, `as`: `attachment` or `link`, `input` |
| `assistant_panel_toggled` | The assistant is shown or hidden beside a room (D933) | `roomId`, `scope`: `room` or `thread`, `isOpen`: boolean, `input` |
| `assistant_summary_period_picked` | A period is picked in « Summarize » of the header menu, the assistant opens on it (extends D933). Never a date | `roomId`, `period`: `unread`, `today`, `days7`, `days30`, `range`, `input` |
| `assistant_panel_ready` | The assistant beside a room can be used | `roomId`, `scope` |
| `assistant_panel_failed` | The assistant beside a room could not show | `roomId`, `errorCode` |
| `assistant_answer_inserted` | An answer of the assistant is put in the composer. Never its text | `roomId`, `input` |
| `scribe_used` | An option of the Scribe of the composer: the AI of Twake Assistant rewrites the text in place (the first time in a page, it goes through the Twake SSO) | `roomId`, `prompt`: the prompt of the catalogue (`correct-grammar`, `make-shorter`, `expand-context`, `emojify`, `transform-to-bullets`, `change-tone-professional`, `change-tone-casual`, `change-tone-polite`, `translate-french`, `translate-english`, `translate-russian`, `translate-vietnamese`, `translate-german`, `translate-spanish`, `translate-italian`, `translate-mongolian`, `summarize`), `input` |
| `message_auto_translated` | The Scribe translated a message of someone else by itself, the automatic translation on: once per message, on screen, in a room in the clear, at most 20 a minute per tab | `roomId`, `prompt`: `translate-french`, `translate-english`, `translate-russian`, `translate-vietnamese`, `translate-german`, `translate-spanish`, `translate-italian`, `translate-mongolian` |
| `message_translated` | A language of « Translate » in the menu of a message of someone else: the Scribe shows it translated in its bubble, for the reader alone, nothing sent to the room (the first time in a page, it goes through the Twake SSO) | `roomId`, `prompt`: `translate-french`, `translate-english`, `translate-russian`, `translate-vietnamese`, `translate-german`, `translate-spanish`, `translate-italian`, `translate-mongolian`, `input` |
| `search_result_opened` | A message found by the search of a room, opened from the list of results | `roomId`, `input` |
| `direct_conversation_opened_from_banner` | « Open » of the notice of an old group of two whose conversation with the person goes on in the direct message (PR #1379) | `roomId` (the old group), `input` |
| `former_conversation_opened` | A link of « Earlier conversations with » at the top of a direct message, to an old group of two with the person (PR #1379) | `roomId` (the direct message), `input` |
| `search_match_moved` | ↑ or ↓ of the bar of a search, to an older or newer message found | `roomId`, `direction`: `older`, `newer`, `input` |
| `text_formatted` | A format of the composer (the tools « Aa » unfolds, no lists, or a shortcut) | `roomId`, `format`: `bold`, `italic`, `underline`, `strike`, `link`, `ordered_list`, `bullet_list`, `quote`, `code`, `code_block`, `input` |
| `room_list_bulk_action` | An action of the bar of the selection mode of the room list, for all the rooms ticked: mark as read, mute, favourite, leave | `action`: `mark_read`, `mute`, `favourite`, `leave`, `count`: number, `input` |
| `message_bulk_action` | An action of the bar of the message selection mode, for all the messages ticked: copy, forward, download, delete | `roomId`, `action`: `copy`, `forward`, `download`, `delete`, `count`: number, `input` |
| `room_list_view_chosen` | A quick filter of the room list: all, unread, favourites, spaces (a space and the rooms in a space, D187), direct messages, Broadcasts (D109) | `view`: `all`, `unread`, `favourites`, `spaces`, `directs`, `broadcasts`, `input` |
| `personalize_dialog_closed` | The dialog of the first visit of the web app, which asks for the layout, the order of the room list, the theme, the read receipts, the message field and the messages (only the steps not seen yet), is closed | `action`: `done`, `input` |
| `theme_changed` | A theme is chosen | `mode`: `light`, `dark`, `system`, `input` |
| `help_opened` | The help page of the deployment (`support_url`), from About | `input` |
| `help_menu_opened` | The Help button of the app bar is opened (D379) | `input` |
| `shortcuts_opened` | The list of keyboard shortcuts is opened (D379) | `source`: `help_menu`, `quick_search`; `input` |
| `shortcut_used` | A key of Settings › Shortcuts pressed, and it did something: the previous or next channel of the room list, the newest thread of the room opened, the thread window opened last closed. Spotchat opened by its key sends `quick_switcher_opened` instead | `action`: `previousRoom`, `nextRoom`, `openThread`, `closeThread`; `input` (`keyboard`) |
| `shortcut_changed` | A new key saved for an action in Settings › Shortcuts | `action`: `openSpotchat`, `previousRoom`, `nextRoom`, `openThread`, `closeThread`; `input` (`keyboard`) |
| `shortcut_reset` | « Reset » gives an action of Settings › Shortcuts its default key back | `action`, as for `shortcut_changed`; `input` |
| `account_added` | Another Matrix account joins the browser, from the account menu or the Accounts settings (D373); sent by the account on screen when it was added | `method`: `sso`, `password`; `input` |
| `account_switched` | Another account of the browser is put on screen (D373) | `input` |
| `account_signed_out` | The account on screen is signed out (`this`), or every account (`all`), from the account menu or the settings (D373) | `scope`, `input` |
| `support_opened` | The direct room with the support contact of the well-known (`support_contact`, D12) is opened, from About | `input` |
| `support_open_failed` | | `errorCode` |
| `user_id_copied` | The Matrix id of the user is copied, from the profile of the settings | `input` |
| `invite_link_copied` | The personal invitation link (matrix.to) is copied, from « Invite a friend » (D227) | `input` |
| `invite_link_shared` | The personal invitation link is handed to the sharing of the system | `input` |
| `common_settings_opened` | The link to the common settings, where the shared theme and language, the profile and the account are changed (D38, D67) | `input` |
| `app_frame_used` | A button of the bottom bar (Contacts, Chat, Activity) or the account menu of the app bar (Settings sends `settings_opened`; D29, D182) | `target`: `discussions` (Chat), `contacts`, `activity`, `account`, `input` |
| `page_link_copied` | The link of the public page of a room is copied: from the empty broadcast channel, its info, or the settings of a Broadcast (D90, D112) | `roomId`, `input` |
| `room_link_copied` | The link of a room in Twake Chat is copied, from « Share link » in the menu of its info (D172) or « Copy link » in the menu of its row in the room list | `roomId`, `input` |
| `contact_field_copied` | The username, phone number or e-mail of a person is copied from the card of the info of a direct message or of a profile (D188) | `field`: `username`, `phone`, `email`; `input` |
| `contact_shared` | « Share contact » of the info of a direct message or of a profile: the matrix.to link of the person goes to the sharing of the system (`share`) or, without it, is copied (`copy`) | `method`, `input` |
| `attachment_viewed` | The image, PDF or video of a message is opened in the viewer | `roomId`, `input` |
| `attachment_stepped` | The viewer moves to the previous (older) or next (newer) image or video of the room, by its arrows or the keys ← → | `roomId`, `direction`: `previous`, `next`, `input` |
| `saved_message_opened` | A message opened from the saved messages of the activity view | `roomId`, `input` |
| `pinned_message_opened` | A pinned message shown from the banner or the info panel | `roomId`, `input` |
| `room_meetings_opened` | « See all » of the meetings of a room, in its info pane | `roomId`, `input` |
| `quoted_message_opened` | The message a reply answers, shown from its quote | `roomId`, `input` |
| `assistant_privacy_opened` | « Invite the assistant » in an encrypted direct conversation opens the warning before the request to the other member (D128, D132) | `roomId`, `input` |
| `room_date_jumped` | « Go to a date » in a conversation | `roomId`, `input` |
| `room_start_jumped` | « Jump to the beginning » in a conversation | `roomId`, `input` |
| `profile_email_opened` | « Send an e-mail » on a profile: a new message to that person | `hasTwakeMail`: in Twake Mail (`TWAKE_MAIL_URL`) rather than the mail app of the device, `isInWindow`: in the composer of Twake Mail in a dialog of Chat (D65) rather than a tab, `input` |
| `meeting_form_opened` | « Schedule a meeting » in the « + » of the composer: the form of Twake Calendar, in a dialog of Chat or, without the stack of the workplace, in a tab (D672), tracked at the click | `input` |
| `meeting_form_closed` | That dialog closed | `outcome`: `created` (the room got the meeting), `cancelled`, or `unavailable` (Calendar failed, or did not show its form in 30 s: it opens in a tab); `attendeeCount`: members prefilled; `missingCount`: members left out, without an address or past the limit (both 0 when it closed before the members were read) |
| `task_form_opened` | « Create a task » in the menu of a message, with `TWAKE_TASKS_URL`: the form of Twake Tasks, in a dialog of Chat or, without the stack of the workplace or a sign-in, in a tab; tracked at the click, nothing of the message | `input` |
| `task_form_closed` | That dialog closed | `outcome`: `created` (saved in Twake Tasks), `cancelled`, or `unavailable` (Tasks failed, or did not show its form in 30 s: it opens in a tab) |
| `doc_form_opened` | « Create a document » in the menu of a message, with `TWAKE_DOCS_URL`: Twake Docs in a dialog of Chat; tracked at the click, nothing of the message | `input` |
| `doc_form_closed` | That creation ended, once per creation; closing the document then shown tracks nothing | `outcome`: `created` (Docs gave a document), `cancelled` (closed without one, at the warning of an encrypted room too, or the room left), or `unavailable` (Docs, the sign-in before it, or the code of the dialog failed) |
| `doc_link_opened` | A click on a link to Twake Docs that Chat opens itself, not the document shown after its creation; nothing of the link | none |
| `task_card_section_changed` | The section of a task is changed on its card under a message (D932), tracked once Tasks saved it: nothing of the task, a refusal tracks nothing | none |
| `task_card_assignees_changed` | The assignees of a task are changed on its card (D932), tracked once Tasks saved them; never who | `count`: how many people the task has now |
| `meeting_answer_opened` | « Yes » or « No » on the card of a meeting, by a reader it invites by their Matrix id (D775): the event in Twake Calendar (intent `OPEN io.cozy.calendar.events`) in a dialog of Chat or, when it cannot show there, its page in a tab; tracked at the click, the answer itself is Calendar's | `roomId`, `answer`: `accepted` or `declined` |
| `profile_email_closed` | The composer of Twake Mail in Chat (D65) closed | `outcome`: `sent`, `draft` (kept in the drafts of Twake Mail) or `cancelled` (closed in Twake Mail: no `input`) |
| `quick_switcher_opened` | Spotchat, the quick switcher (Ctrl/Cmd+K) | `input` |
| `quick_switcher_create_chosen` | No conversation matched in Spotchat: the user chose to create a channel of that name | `input` |
| `quick_switcher_address_chosen` | A room of another server typed whole in Spotchat: « Join » opens its preview (D581), nothing joined yet | `input` |
| `room_list_message_opened` | A message found by the search of the room list, opened at its place with its words marked (D21) | `input` |
| `quick_switcher_room_opened` | A conversation opened from Spotchat | `input`, `isFromDirectory`: a channel of the public directory, joined on the way (D42), `isMessage`: a message of the local index (D21), opened at its place |
| `room_mention_inserted` | A room picked after « # » in the composer, linked in the text (`roomId`: the room being written in) | `roomId`, `input` |
| `replacement_room_opened` | « Open the new room » on an upgraded room (`m.room.tombstone`) | `roomId`: the old room, `input` |
| `room_link_card_opened` | The card of a room linked in a message (D827), opened: its « Open » or « View » button, or a click on the card (« Join » and « Ask » are `room_joined` and `page_followed`) | `roomId`, `input`, `isButton` |
| `inbox_room_opened` | A conversation opened from the inbox of the activity view | `roomId`, `input` |
| `activity_missed_call_opened` | A room opened from a missed call in the activity | `roomId`, `input` |
| `activity_missed_call_back` | The call-back button of a missed call in the activity | `roomId`, `input` |
| `activity_reaction_opened` | A message opened from a reaction in the activity view | `roomId`, `input` |
| `activity_filter_changed` | A chip of the activity view chosen (D179) | `filter`, `input` |
| `display_setting_changed` | A display setting of this device: clock, compact layout | `setting`: `clock`, `density`, `room_order` (the order of the room list), `text_size` (`small`, `normal`, `large`), `bubble_align` (`own-right`, `left`), `language`, `do_not_disturb` (Do not disturb of the account, the push rule `.m.rule.master`: no notification, no ring; D652), `wallpaper` (`default`, `none`), `seen_style` (who has read, under the messages: `avatars`, `names`, `ticks`), `grayscale` (the app in shades of grey), `high_contrast` (the high-contrast palette), `markdown_preview` (the eye of the Markdown preview in the composer), `pop_out_calls` (a call opens in its own window), `value`: the choice (`auto`, `12h`, `24h`, `comfortable`, `compact`, `recent`, `sections`, a language code, a wallpaper, `true`, `false`), `input` |
| `attachment_discarded` | The files about to be sent are given up, in the dialog shown before sending, or a file going up is stopped, or one that failed is dropped | `roomId`, `input` |
| `profile_opened` | The profile of a person is opened | `roomId`, `source`: `author`, `mention`, `warning`, `account_menu` (« My profile »), `header_menu` (« View contact »), `member` (the members of a room), `input` |
| `analytics_consent_given` | The user says yes to the measurement | `input` |

### Messages

| Event | When | Properties |
|---|---|---|
| `message_sent` | A message is sent; then `message_send_succeeded` / `message_send_failed` | `roomId`, `input`, `isReply`: boolean, `mentionCount`: number, `isBotCommand`: boolean (the text is a command of a bot of the room, MSC4332), `isSilent`: boolean (sent without sound; only present when true) |
| `message_send_succeeded` | | `roomId` |
| `message_send_failed` | | `roomId`, `errorCode` |
| `message_retried` | A message that failed is sent again; then `message_send_succeeded` / `_failed` | `roomId`, `input` |
| `message_discarded` | A message that failed is given up | `roomId`, `input` |
| `message_discard_failed` | | `roomId`, `errorCode` |
| `message_edited` | A message is corrected | `roomId`, `input` |
| `message_edit_succeeded` | | `roomId` |
| `message_edit_failed` | | `roomId`, `errorCode` |
| `message_deleted` | A message is deleted; `own` false: the message of someone else, deleted as a moderator | `roomId`, `own`: boolean, `input` |
| `message_delete_succeeded` | | `roomId` |
| `message_delete_failed` | | `roomId`, `errorCode` |
| `message_moved_to_thread` | A reply is moved into the thread of the message it quotes (copied there, the original deleted) | `roomId`, `input` |
| `message_move_to_thread_failed` | The copy failed (`cannot_thread` when the quoted message cannot root a thread), or the original could not be deleted (`original_kept`) | `roomId`, `errorCode` |
| `person_ignored` | A person ignored (their messages hidden) or shown again, from their profile; never who | `isIgnored`: boolean, `input` |
| `person_ignore_failed` | | `errorCode` |
| `message_reported` | A message reported to the administrators of the homeserver; never the reason | `roomId`, `hasReason`: boolean, `input` |
| `message_report_failed` | | `roomId`, `errorCode` |
| `message_forwarded` | A message sent again to another conversation | `roomId`, `toRoomId`, `input` |
| `message_forward_failed` | | `roomId`, `errorCode` |
| `message_asked_assistant` | A message of a conversation sent to the assistant on request (D74), with what to do with it (D201) | `roomId`, `input`, `task`: `email`, `task` or `meeting`, absent for a plain request |
| `message_ask_assistant_failed` | | `roomId`, `errorCode` |
| `message_pinned` | A message pinned or unpinned for every member | `roomId`, `isPinned`: boolean, `count`: number, `input` |
| `message_pin_failed` | | `roomId`, `errorCode` |
| `meeting_associated` | A meeting associated with a room (`app.twake.chat.meeting`, lot 3 of Meetings in Chat): a new one from the form of Twake Calendar, one picked in its list, or a card already in the room | `roomId`, `source`: `new`, `picked` or `card`, `input` |
| `meeting_associate_failed` | | `roomId`, `errorCode` |
| `meeting_shared_again` | « Share in the room » of an associated meeting: its card sent again | `roomId`, `input` |
| `meeting_share_failed` | | `roomId`, `errorCode` |
| `meeting_removed` | An associated meeting taken out of the room | `roomId`, `input` |
| `meeting_remove_failed` | | `roomId`, `errorCode` |
| `message_saved` | A message saved for the user alone, or forgotten | `roomId`, `isSaved`: boolean, `input` |
| `message_save_failed` | | `roomId`, `errorCode` |
| `message_history_opened` | The earlier versions of a corrected message | `roomId`, `versionCount`: number, `input` |
| `message_readers_opened` | The menu of a message is opened: who has read it | `roomId`, `readerCount`: number, `input` |
| `message_copied` | The text of a message is copied, from its menu | `roomId`, `input` |
| `message_web_link_copied` | A web link found in the text of a message is copied, from its menu | `roomId`, `input` |
| `attachment_saved_to_drive` | The file of a message is saved in the Twake Drive of the user, from its menu | `roomId`, `input` |
| `attachment_opened_in_drive` | The file of a message already saved is opened in Twake Drive (« See in Drive »), from its menu | `roomId`, `input` |
| `attachment_organized_in_drive` | « Organize » of the popup after « Save to Drive » is clicked, which opens the folder picker of Drive for the saved file | `roomId`, `input` |
| `message_scheduled` | A message is scheduled (the server sends it later, MSC4140) | `roomId`, `input` |
| `message_schedule_failed` | A message could not be scheduled, or its new time or words could not | `roomId`, `errorCode` |
| `scheduled_message_cancelled` | A scheduled message is cancelled | `roomId`, `input` |
| `scheduled_message_sent_now` | A scheduled message is sent at once | `roomId`, `input` |
| `scheduled_message_edited` | The words of a scheduled message are changed | `roomId`, `input` |
| `scheduled_message_rescheduled` | The time of a scheduled message is changed | `roomId`, `input` |
| `message_link_copied` | The link of a message is copied | `roomId`, `input` |
| `message_link_copy_failed` | The clipboard refused | `roomId`, `errorCode` |
| `reaction_toggled` | A reaction is added or taken back | `roomId`, `input`, `isAdded`: boolean |
| `reaction_toggle_succeeded` | | `roomId` |
| `reaction_toggle_failed` | | `roomId`, `errorCode` |
| `older_messages_requested` | Older messages are asked for | `roomId`, `input` |
| `older_messages_loaded` | | `roomId` |
| `older_messages_failed` | | `roomId`, `errorCode` |
| `attachment_sent` | A file is sent, confirmed in the dialog shown before sending; for a gallery, each file once every file is uploaded | `roomId`, `kind`: `image`, `video`, `audio`, `file`, `hasCaption`: boolean, `input` |
| `attachment_send_succeeded` | | `roomId`, `kind` |
| `attachment_send_failed` | Also when a file of a gallery fails to upload, before any `attachment_sent` | `roomId`, `errorCode` (`empty_file`, `too_large`, `room_encryption_changed`...) |
| `attachment_opened` | A file is opened or downloaded | `roomId`, `input` |
| `attachment_open_failed` | | `roomId`, `errorCode` |
| `voice_recording_started` | The microphone of the composer starts a voice message (D54) | `roomId`, `input` |
| `voice_recording_cancelled` | A voice message being recorded is given up | `roomId`, `input` |
| `voice_message_sent` | A voice message is sent; then `attachment_sent` and its outcome, with `kind`: `audio` | `roomId`, `durationMs`: number, `isAtLimit`: boolean (stopped by the 30-minute limit), `input` |
| `voice_message_played` | A voice message of the timeline is played | `roomId`, `input` |
| `audio_played` | An audio file of the timeline (not a voice message) is played | `roomId`, `input` |
| `poll_created` | A poll is sent (D54); never the question nor the answers | `roomId`, `answerCount`: number, `input` |
| `poll_create_failed` | | `roomId`, `errorCode` |
| `poll_voted` | An answer of a poll is chosen | `roomId`, `input` |
| `poll_vote_failed` | | `roomId`, `errorCode` |
| `poll_ended` | A poll is ended, its results final | `roomId`, `input` |
| `poll_end_failed` | | `roomId`, `errorCode` |
| `poll_edited` | A poll nobody voted in is corrected by its author | `roomId`, `input` |
| `poll_edit_failed` | | `roomId`, `errorCode` |
| `forum_post_created` | A post is sent in a forum room; never its title nor its text | `roomId`, `kind` (`bug`, `idea`), `input` |
| `forum_post_create_failed` | | `roomId`, `errorCode` |
| `forum_vote_toggled` | The user votes for a post or takes the vote back | `roomId`, `isVoted`: boolean (the state asked for), `input` |
| `forum_vote_failed` | | `roomId`, `errorCode` |
| `forum_status_set` | A moderator gives a post its status | `roomId`, `status` (`review`, `confirmed`, `planned`, `in_progress`, `done`), `input` |
| `forum_status_failed` | | `roomId`, `errorCode` |
| `gif_picker_opened` | The GIFs tab of the picker of the composer opens (D63, D276) | `roomId`, `input` |
| `gif_sent` | A GIF is picked; then `attachment_sent` and its outcome, with `kind`: `image`; never what was searched | `roomId`, `input` |
| `gif_download_failed` | The GIF picked could not be downloaded (`expired`, `download_failed`) | `roomId`, `errorCode` |
| `thread_opened` | A thread is opened | `roomId`, `input` |
| `thread_reply_sent` | A reply in a thread | `roomId`, `input`, `isReply`: boolean, `mentionCount`: number, `isBotCommand`: boolean |
| `thread_reply_succeeded` | | `roomId` |
| `thread_reply_failed` | | `roomId`, `errorCode` |
| `thread_resolved_changed` | A thread is marked resolved or open again | `roomId`, `isResolved`, `input` |
| `thread_resolved_failed` | | `roomId`, `errorCode` |
| `thread_follow_changed` | A thread followed, unfollowed or muted | `roomId`, `pref`: `follow` / `unfollow` / `mute`, `input` |
| `thread_follow_failed` | | `roomId`, `errorCode` |
| `room_search_submitted` | A search in a conversation (not the further pages of the server) | `roomId`, `input`, `hasAuthorFilter`, `hasDateFilter`, `hasFileFilter`: booleans |
| `room_search_completed` | | `roomId`, `resultCount`: number, `isComplete`: boolean |
| `room_search_failed` | | `roomId`, `errorCode` |
| `room_search_older_requested` | « Search older » pressed in the search of a conversation | `roomId` |
| `room_search_older_ended` | The older history was read back for a search | `roomId`, `pages`, `resultCount`: numbers, `stop`: `found`, `start`, `cap`, `stopped` or `failed`, `errorCode` when it failed |
| `room_search_advanced_toggled` | The advanced search of a room (author, date, files) unfolded or folded | `roomId`, `isOpen`, `input` |

### Read state and notifications

| Event | When | Properties |
|---|---|---|
| `room_marked_read` | A room is marked as read (what it shows, or all of it from its menu) | `roomId`, `input` |
| `room_marked_read_succeeded` | | `roomId`, `receiptCount`: number |
| `room_marked_read_failed` | | `roomId`, `errorCode` |
| `room_marked_unread` | « Mark as unread » | `roomId`, `input` |
| `room_marked_unread_failed` | | `roomId`, `errorCode` |
| `room_tag_changed` | A room filed among the favourites, at the bottom (low priority), or back by its kind | `roomId`, `tag`: `favourite`, `low_priority`, `none`, `input` |
| `room_tag_failed` | | `roomId`, `errorCode` |
| `room_notification_prefs_changed` | « Advanced settings » of a room saved: « Desktop notifications », « Mobile notifications », « Follow every thread », « Badge every new message », « Suppress @room », a timed mute (only whether one is set, never its end) | `roomId`, `desktop`, `mobile`, `followAllThreads`, `badgeEveryMessage`, `suppressRoomMention`, `isTimedMute`: booleans, `input` |
| `room_notification_prefs_failed` | | `roomId`, `errorCode` |
| `room_folder_changed` | A room put in a folder of the user, or taken out (create, rename and delete of a folder send one per room) (D237) | `roomId`, `isIn`: boolean, `input` |
| `room_folder_failed` | | `roomId`, `errorCode` |
| `folders_saved` | The folders of the user saved at once: created, edited, reordered, deleted, a recommended one added (D348); the built-in filters among them (D354) | `count`: number of folders shown, built-ins included, `input` |
| `folders_failed` | | `errorCode` |
| `space_marked_read` | A whole space is marked as read | `roomId` (the space), `roomCount`: number, `input` |
| `room_notifications_changed` | The notification level of a room | `roomId`, `level`: `all`, `mentions`, `none`, `input` |
| `chat_deleted` | A conversation deleted for the user alone (D186) | `roomId`, `input` |
| `chat_delete_failed` | | `roomId`, `errorCode` |
| `chat_delete_undone` | The deletion of a conversation undone from its notice (D186) | `roomId`, `input` |
| `chat_delete_undo_failed` | | `roomId`, `errorCode` |
| `room_notifications_succeeded` | | `roomId` |
| `room_notifications_failed` | | `roomId`, `errorCode` |
| `notification_settings_changed` | The account-wide levels | `directMessages`: `all`, `mentions`, `groups`: `all`, `mentions`, `mentionsOfMe`: boolean, `invitations`: boolean, `memberEvents`: boolean, `notices`: boolean, `input` |
| `notification_settings_failed` | | `errorCode` |
| `private_receipts_changed` | The switch of private read receipts in the security settings | `isPrivate`, `input` |
| `private_receipts_failed` | | `errorCode` |
| `autoplay_changed` | The switch of animated images playing by themselves in the display settings | `isAutoplay`, `input` |
| `autoplay_failed` | | `errorCode` |
| `auto_translate_changed` | The switch, or the language, of the automatic translation of received messages by the Scribe in the display settings (off by default) | `prompt`: `translate-french`, `translate-english`, `translate-russian`, `translate-vietnamese`, `translate-german`, `translate-spanish`, `translate-italian`, `translate-mongolian`, or null when turned off, `input` |
| `auto_translate_failed` | | `errorCode` |
| `composer_style_changed` | The message field chosen in the display settings: the new composer (a row of small tools under the text, the default) or the Compact one, a pill field with « + » and Send outside it (D681, D948) | `style`: `new`, `compact`, `input`, `source`: `dialog` (first-run Personalize) or `settings`, `preselected`: the style the dialog started on (the arm of the account) and `kept`: the user left it unchanged, both only for `dialog` (D950), `viewport`, `screen`: the buckets of the window and of the screen, as in `settings_snapshot` (D947) |
| `composer_style_failed` | | `errorCode` |
| `notification_schedule_changed` | The user saves the notification schedule of Settings › Notifications (D764); never its time zone | `enabled`: boolean, `days`: the number of days listed, `start`, `end` (`HH:MM`), `input` |
| `notification_schedule_failed` | | `errorCode` |
| `notification_device_changed` | Browser notifications, sound and the text of the message in them, on this device | `browser`: boolean, `sound`: boolean, `showText`: boolean, `permission`: `default`, `granted`, `denied`, `unsupported`, `input` |

### Rooms and people

| Event | When | Properties |
|---|---|---|
| `status_set` | The user sets or clears their status (D54); never its text | `isCleared`: boolean, `input`, `preset` (`available`, `away`, `dnd`, `offline`) when picked |
| `status_preset_set` | The user picks a preset alone, with the « Do not disturb » switch (D439) | `preset`, `input` |
| `status_set_failed` | | `errorCode` |
| `own_profile_saved` | The user saves their name or picture in the Matrix profile (D239); never their content | `hasName`: boolean, `picture`: `kept`, `changed`, `removed`, `input` |
| `own_profile_save_failed` | | `errorCode` |
| `contacts_visibility_changed` | The user chooses who sees their e-mail and phone in ToM, from the profile of the settings (D78) | `visibility`: `private`, `contacts`, `public`, `input` |
| `contacts_visibility_failed` | | `errorCode` |
| `room_created` | A conversation, channel, space or Broadcast is created | `kind`: `discussion`, `broadcast`, `space`, `voice`, `page` (a Broadcast, D90), `isInSpace`: boolean, `isPublic`: boolean (in the public directory, D56; an open Broadcast is), `isEncrypted`: boolean (end-to-end encrypted from its creation, D187), `access`: for a Broadcast, `open`, `invite` or `approval`, `input` |
| `room_create_failed` | | `errorCode` |
| `direct_room_created` | A direct conversation is started | `input` |
| `direct_room_create_failed` | | `errorCode` |
| `mail_shared` | An e-mail of Twake Mail is posted in a room (the intent SHARE, contract C4); never its content | `roomId`, `hasComment`: boolean, `input` |
| `mail_share_failed` | | `errorCode` |
| `mail_share_cancelled` | The user closes the share without posting | `input` |
| `notes_room_opened` | « My notes (you) » is opened, made on the first time | `input` |
| `notes_room_open_failed` | | `errorCode` |
| `assistant_opened` | The user opens the direct room with their assistant (D27); not when a message is asked about nor when the assistant is activated | `input` |
| `assistant_question_shown` | The card of a yes/no question of the assistant appears over the app (D193) | `kind`: `meeting` (a meeting suggestion) or `other` |
| `assistant_question_answered` | « Yes » or « No » on the card or under the message, once the answer went out; a typed answer is a `message_sent` only | `surface`: `card`, `inline`, `kind`, `answer`: `yes`, `no`, `input` |
| `assistant_question_opened` | « Open » on the card goes to the assistant room | `kind`, `input` |
| `assistant_question_dismissed` | The card is closed with × or Escape: no refusal, the question stays under its message | `kind`, `input` |
| `assistant_question_text_toggled` | « More » or « Less » on the text of the card | `roomId`, `isExpanded` |
| `assistant_question_popups_changed` | The switch of the questions in a pop-up, in the assistant settings | `isEnabled`, `input` |
| `assistant_question_dismiss_failed` | Closing a card could not be stored in the account data: the card comes back with a notice | `errorCode` |
| `assistant_question_popups_failed` | The switch of the questions in a pop-up could not be saved | `errorCode` |
| `assistant_open_failed` | | `errorCode`: `no_assistant`, `bot_identity_mismatch`, … |
| `assistant_activated` | The user activates their assistant: ToM creates it, then its room opens (D98) | `input` |
| `assistant_activate_failed` | | `errorCode`: `no_assistant`, `recovery_needed`, … |
| `assistant_invited` | The assistant is invited to a room the user owns | `roomId`, `input` |
| `assistant_invite_failed` | | `roomId`, `errorCode` |
| `assistant_requested` | The owner asks the other member of an encrypted direct conversation to let their assistant in; `assistant_invited` follows once they accept (D132) | `roomId`, `input` |
| `assistant_request_failed` | | `roomId`, `errorCode` |
| `assistant_request_answered` | The other member accepts or refuses the assistant; a refusal withdraws an invitation already sent (D132) | `roomId`, `accepted`, `input` |
| `assistant_answer_failed` | | `roomId`, `errorCode` |
| `assistant_removed` | Either member takes the assistant out of an encrypted direct conversation; it comes back only through a new request and a new yes (D132) | `roomId`, `input` |
| `assistant_remove_failed` | | `roomId`, `errorCode` |
| `assistant_suggestions_changed` | The user turns the suggestions of the assistant on or off in the settings; off, it reads none of their messages in channels and offers them nothing (D139) | `enabled`: boolean, `input` |
| `assistant_suggestions_failed` | | `errorCode` |
| `bot_created` | The user creates a bot account for an agent in Settings › Bots (D946) | `input` |
| `bot_renamed` | The user renames a bot account | `input` |
| `bot_agent_token_issued` | The user asks the token of the agent of a bot, the first time or to regenerate it; the token is never in the event | `input` |
| `bot_suspended` | The user suspends the agent of a bot (its device is deleted, the bot stays) | `input` |
| `bot_removed` | The user deletes a bot account | `input` |
| `bot_taken_over` | The owner presses « Take over » in a room of a supervised bot account, to write as the bot (D946) | `roomId`, `input` |
| `bot_token_copied` | The user copies the token of an agent, or its environment block | `what`: `token`, `environment` (never the text copied), `input` |
| `bot_scope_saved` | The user saves the channels a bot may go to | `rooms`: the number of channels, `null` for all the rooms (never their ids), `input` |
| `bot_failed` | A bot action failed or was refused before it left | `action`: `create`, `rename`, `issue_token`, `suspend`, `remove`, `errorCode` |
| `assistant_recovery_asked` | The identity of the assistant is asked back, after the agent lost it | |
| `assistant_recovery_failed` | | |
| `invite_answered` | An invitation is accepted or declined | `accept`: boolean, `input` |
| `invite_answer_failed` | | `errorCode` |
| `room_joined` | A channel of a space is joined | `input` |
| `room_join_failed` | | `errorCode` |
| `room_left` | A room is left | `roomId`, `input` |
| `room_leave_failed` | | `roomId`, `errorCode` |
| `room_forgotten` | A left room is forgotten, from the archive | `roomId`, `input` |
| `room_forget_failed` | | `roomId`, `errorCode` |
| `member_invited` | Someone is invited | `roomId`, `input` |
| `member_invite_failed` | | `roomId`, `errorCode` |
| `channel_suggestions_enabled` | The assistant is invited to listen to a channel | `roomId`, `input` |
| `channel_suggestions_disabled` | The assistant is removed from a channel | `roomId`, `input` |
| `channel_suggestions_toggle_failed` | | `roomId`, `errorCode` |
| `channel_gifs_enabled` | The owner of a channel turns its GIFs back on (D146) | `roomId`, `input` |
| `channel_gifs_disabled` | The owner of a channel turns its GIFs off (D146) | `roomId`, `input` |
| `channel_gifs_toggle_failed` | | `roomId`, `errorCode` |
| `space_members_add_channels_enabled` | The owner of a space lets its members add channels (D952) | `spaceId`, `input` |
| `space_members_add_channels_disabled` | The owner of a space stops its members adding channels (D952) | `spaceId`, `input` |
| `space_members_add_channels_toggle_failed` | | `spaceId`, `errorCode` |
| `channel_scribe_enabled` | The owner of an encrypted channel turns its Scribe on (D215) | `roomId`, `input` |
| `channel_scribe_disabled` | The owner of an encrypted channel turns its Scribe off (D215) | `roomId`, `input` |
| `channel_scribe_toggle_failed` | | `roomId`, `errorCode` |
| `room_encryption_enabled` | A member turns the encryption of a group or a direct conversation on, for good (D203) | `roomId`, `input` |
| `room_encryption_failed` | | `roomId`, `errorCode` |
| `channel_public_page_enabled` | The owner of a channel turns its public web page on (D178) | `roomId`, `input` |
| `channel_public_page_disabled` | The owner of a channel turns its public web page off (D178) | `roomId`, `input` |
| `channel_public_page_toggle_failed` | | `roomId`, `errorCode` |
| `member_removed` | Someone is removed | `roomId`, `input` |
| `member_remove_failed` | | `roomId`, `errorCode` |
| `room_reported` | A room reported to the administrators of the homeserver; never the reason | `roomId`, `hasReason`: boolean, `input` |
| `room_report_failed` | | `roomId`, `errorCode` |
| `member_banned` | Someone is banned (the reason is never sent) | `roomId`, `input` |
| `member_ban_failed` | | `roomId`, `errorCode` |
| `member_unbanned` | A ban is lifted | `roomId`, `input` |
| `member_unban_failed` | | `roomId`, `errorCode` |
| `member_read_only_changed` | A member becomes read-only, or may post again | `roomId`, `readOnly`: boolean, `input` |
| `member_read_only_change_failed` | | `roomId`, `errorCode` |
| `member_role_changed` | The role of a member changes | `roomId`, `role`: `member`, `moderator`, `admin`, `input` |
| `member_role_change_failed` | | `roomId`, `errorCode` |
| `ownership_transferred` | The owner hands the room over to a member (rooms below v12, D95) | `roomId`, `input` |
| `ownership_transfer_failed` | | `roomId`, `errorCode` |
| `room_settings_saved` | The name, topic or picture of a room | `roomId`, `field`: `name`, `topic`, `avatar`, `access` (who can join, listing in the directory, D516), `input`, with `access` and when changed: `joinRule`: `invite`, `knock`, `public`, `isListed`: boolean |
| `room_settings_save_failed` | | `roomId`, `errorCode` |
| `room_moved_to_space` | A room is moved into a space, or out of its space, from its edit panel | `roomId`, `isInSpace`, `input` |
| `room_move_failed` | | `roomId`, `errorCode` |
| `page_followed` | A Broadcast of the directory is followed (joined), or asked for when it is on approval (knock, D90) | `access`: `open`, `approval`, `input` |
| `page_follow_failed` | | `errorCode` |
| `follow_request_answered` | An administrator approves (invitation) or refuses (kick) a request to follow a Broadcast (D90) | `roomId`, `accept`: boolean, `input` |
| `follow_request_answer_failed` | | `roomId`, `errorCode` |
| `page_style_saved` | The cover or the colour of the public page of a Broadcast is changed (D90) | `roomId`, `field`: `cover`, `accent_color`, `input`, with `accent_color`: `color`, the hex of the palette chosen |
| `page_style_save_failed` | | `roomId`, `errorCode`: `not_an_image`, `invalid_color`, … |
| `public_rooms_searched` | The public directory of the homeserver is searched from Spotchat (D42), never the text | `resultCount`: number |
| `public_rooms_browsed` | « Browse public groups » under the search of the room list lists the whole public directory (D202) | `resultCount`: number |
| `picked_person_removed` | The cross on a person of the strip of people picked (new group, add members, assign roles; D480) | `input` |
| `contacts_searched` | A search of contacts through ToM | `input`, `resultCount`: number |
| `messages_searched` | A search of the messages of every room this device has read (the search of the room list, the quick switcher); none for empty words. Never the words, nor their length. Sent by the query of the search: each settled search (`useDeferredValue`, no debounce) and a refetch send it again; the further pages of the server send none | `resultCount`: number, the messages found |
| `invitation_sent` | An invitation by e-mail or phone through ToM | `medium`: `email`, `msisdn`, `unknown` (neither), `input` |
| `invitation_succeeded` | | `medium` |
| `invitation_failed` | | `errorCode` |
| `contact_added` | A person is added to the address book at ToM, from their profile | `input` |
| `contact_add_failed` | | `errorCode` |
| `contact_updated` | A person of the address book is renamed, from their profile | `input` |
| `contact_update_failed` | | `errorCode` |
| `contact_removed` | A person is taken out of the address book at ToM, from their profile | `input` |
| `contact_remove_failed` | | `errorCode` |

### Calls

| Event | When | Properties |
|---|---|---|
| `call_started` | Join is pressed, before the call | `roomId`, `isVideo`: boolean, `isQuiet`: `true` only when the call starts without ringing, `input` |
| `call_joined` | The user is in the call | `roomId` |
| `call_failed` | | `roomId`, `errorCode`: `no_focus`, `no_permission`, `room_not_found`, `token_failed`, `token_refused`, `token_bad_response`, `token_timeout`, `media_failed`, `connection_failed`, `joined_elsewhere`, `frame_failed` |
| `call_left` | The user hangs up | `roomId`, `input` |
| `call_disconnected` | The media lost the call without the user or the app asking (never for a hang-up); recorded to find why people drop out | `roomId`, `reason`: the LiveKit `DisconnectReason` name (`ROOM_DELETED`, `PARTICIPANT_REMOVED`, `DUPLICATE_IDENTITY`, `UNKNOWN`…) |
| `call_declined` | The user declines a ring in the page (the button of the notification sends nothing: the worker has no analytics) | `roomId`, `input` |
| `call_media_toggled` | Microphone, camera or screen sharing | `roomId`, `kind`: `microphone`, `camera`, `screen`, `isOn`: boolean, `input` |
| `call_device_switched` | Another microphone, speaker or camera chosen during a call (the device itself is never sent) | `roomId`, `kind`: `audioinput`, `audiooutput`, `videoinput`, `input` |
| `call_background_changed` | Background of the camera chosen, in a call or on the screen before it (#1115) | `effect`: `none`, `blur-light`, `blur-strong`, `input` |
| `call_recording_toggled` | Recording asked to Meet (D30), on or off | `roomId`, `isOn`: boolean, `input` |
| `call_subtitles_started` | Live captions asked to Meet | `roomId`, `input` |
| `call_transcription_toggled` | Transcription asked to Meet, on or off | `roomId`, `isOn`: boolean, `input` |
| `call_hand_toggled` | Hand raised or lowered | `roomId`, `isRaised`: boolean, `input` |
| `call_meet_action_failed` | Meet refused or failed an action | `roomId`, `action`: `recording`, `subtitles`, `transcription`, `hand`, `errorCode`: `meet_failed`, `meet_forbidden` |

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
| `verification_requested` | A verification with another device | `input`, `target`: `this_device`, `other_device`, `person` |
| `verification_accepted` | | `input` |
| `verification_compared` | The emojis, or the numbers of the decimal SAS, are compared | `input`, `isSame`: boolean |
| `verification_emojis_chosen` | Emojis chosen over the QR code | `input` |
| `verification_scan_confirmed` | The other device scanned the QR code; does it show a success | `input`, `isOk`: boolean |
| `verification_qr_scanned` | This device scanned the QR code of the other one with its camera | `input` |
| `verification_cancelled` | | `input` |
| `verification_failed` | | `errorCode` |
| `identity_change_approved` | A changed identity is accepted | `input` |
| `identity_change_approve_failed` | | `errorCode` |
| `identity_reset_requested` | The identity is reset | `input` |
| `identity_reset_succeeded` | | `keySaved`: boolean |
| `identity_reset_failed` | | `errorCode` |
| `device_removed` | Other devices are signed out: one, or all of them | `count`, `input` |
| `device_renamed` | A device of the user is renamed | `input` |
| `device_rename_failed` | | `errorCode` |
| `device_block_changed` | A device of the user is blocked or unblocked: it gets no message keys from this browser | `isBlocked`: boolean, `input` |
| `device_block_failed` | | `errorCode` |
| `device_remove_failed` | | `errorCode` |
| `new_device_answered` | The user answers « New device signed in. Was it you? »: yes, or no (then they sign it out) | `wasMe`: boolean, `input` |
| `recovery_key_copied` | The recovery key ToM keeps is copied, after the warning | `input` |
| `room_session_discarded` | « /discardsession »: the next message to the room goes out with a new encryption session | `roomId`, `input` |
| `room_session_discard_failed` | | `roomId`, `errorCode` |

## Not tracked, on purpose

- Reads (lists, messages, members, media): they follow from a tracked action,
  or from the sync.
- Typing: not an action of the product, and it would tell when a user writes.
- The automatic unlock after sign-in and the loading of an image: the user
  did nothing.
- A refusal of consent: after a no, nothing leaves the browser.
