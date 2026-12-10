# Twake Chat

Matrix client of the Twake suite, in React. Written from scratch: nothing is
taken from the Flutter client.

Follow the `twake-react-app` skill of
[linagora/twake-guidelines](https://github.com/linagora/twake-guidelines/blob/main/skills/twake-react-app/SKILL.md)
and the skills it lists. This file only adds what is specific to this app.

## Scope of the screen

Twake Chat is the central area of the Chat tab of Twake Space, nothing around
it: the message list (bubbles with author, avatar, time, read ticks, own
messages on the right; with « All on the left » of Settings › Appearance, every message is a flat row over the whole width, no bubble: avatar at the top, name on the left and time on the right of the first message of a group, the message answered one plain line above the text) (hover, with a mouse only: the quick reactions over its top right, the ones the user gave highlighted (D782), Reply, « Start a thread » where the menu offers it (D766) and « … »; the menu of the « … », also opened by a right click at the pointer or a long press at the finger (D634), holds the same reactions, the row of the hover hidden while it is open (D489), « Seen » and « Reactions » (who gave what, also in a direct room, D738), and the rest, the AI actions (« Translate with Scribe » and its languages, the assistant) in one « AI » submenu, the sparkle and the icons in the primary blue (D907), « Translate with Scribe » for the reader alone (D588; « Original » beside the time, with the icon of the Scribe, brings the text back, D826), « Copy link » for a web link of the text (a submenu of them when several), « Download » › « To Twake Drive » (folder « Twake Chat ») / « To my device » when Drive is there (D904), « Move to thread » on an own message, a copy in the thread of the quoted message, or in one chosen in a dialog, then the original deleted (D771, D799), Delete last (D201, D234, D274); the reactions are one pill per emoji at the foot of the bubble, a number from two people on, toggled at once (D782); the time sits under the text, paler; a pinned message shows a pin; an e-mail address of a message opens the Mail composer, its menu « Open in Mail » (D795); a forwarded one says « Forwarded message » at the top of its bubble (D745); ticked messages show a dark bar at the top, D183), the composer (the text on top, the reply and the files above it, and under it one row of small tools (D675): « + », Scribe, « Aa », the smiley, then the microphone while there is nothing to send, the blue Send once there is; right after « Aa » (last of the formats bar in the classic layout), the eye that shows the message rendered in place of its Markdown, once « Markdown preview » is on in Settings › Appearance (D803, D817; reverses D807); « Aa » unfolds the formats, no lists (« / » at the start of a line offers them with the code block and the quote, D803), and the Scribe its options, to their right in the same row, one at a time, the row scrolling sideways when narrow, `ds/Composer/ComposerBar`; Settings › Appearance lets each user choose the classic composer instead, the formats bar over the text and the round Send button outside the field, `app.twake.chat.composer_style`, `Composer`'s `layout`, `ds/Composer/ClassicBar`, D681; a right click or a long press on Send opens its menu: « Send without sound », D714, and « Schedule message », D763, whose clock in the composer opens the scheduled messages of the room in place of the conversation) and the
info of the room, opened by its header beside the conversation (D192)
(the header has a « … » menu of the room or of the person (Report, Group info — Channel info, Space info: the title of the panel it opens, D844 —, Mute / Unmute, D883, Delete chat, Leave room; for a direct message Contact info, Mute / Unmute, Report, Block user, D317), with Delete chat, which
hides the history for the user alone in the account data
`app.twake.chat.deleted_chats`, and Block user, D186; DECISION.md D75, on the « Contact info » template, D188: header with back arrow, title and
« Edit »; avatar, name, member count (for a direct message, the person card of the author profile: status and presence on two lines, bot and « verified by Twake » badges, `ui/PersonHero`, `ui/PersonCard`, D639), tiles Message (a generic bubble) / Video / Search (turns the panel into the search, advanced search hidden) /
More (notification levels, date, links, e-mail, report; reverses D121; D162),
description, « Edit », a view of the panel closed by « Done » (D236), to change picture, name and description, to turn encryption on for good, the per-room switches of the owner and the roles (« Assign roles » › « Permissions », and the « Role » row of a profile where one may change it, D727) (D104, D203; a direct message, in the clear by default, edits the name of the person when in the address book and gets the encryption switch), share link with copy in every room but a direct one (its address, never the alias of the bridge of Space, D162, else its id with `?via=`, D749), Members / Media / Links / Files tabs, no Members in a direct message, D161; its card has the Matrix id, phone and e-mail with copy, « Share contact » and « Block user », which does not leave the room (reverses D109 on leaving; no « Leave chat » there, D225)). The header of a room floats over the conversation, which fades out under it (a mask, any theme or wallpaper); its actions in one pill, the pins a pill in its line, a pin button alone below `md` (D910). Light and dark
themes. The info pane is a 360 px column beside the
conversation from 769 px up, as wide as the list (`ds/ChatShell/layout.ts`); where
the conversation would keep less than 360 px it floats over it (D220). Around them, Chat always draws its own frame, whatever
`TWAKE_SPACE_URL` says (DECISION.md D29): the app bar (logo; help, Twake
apps, account menu) and the bottom bar under the list (Contacts, Activity, Chat, Settings, with
the unread count on Chat and the mentions on Activity, D182), built in
`src/ds/AppBar` and `src/ds/BottomNav`, wired
in `src/ui/AppFrame.tsx`. A button without an action is shown disabled. With
a Twake platform (`TWAKE_DRIVE_URL`, `SSO_URL`, `SSO_CLIENT_ID`), the app
bar is the platform's, `@linagora/twake-bar` on `@linagora/twake-sdk` (D64):
the session signs in at the Twake SSO once per page load, standalone only.

Inside Twake Space (DECISION.md D39, ADR 010 of Twake Space), the Chat tab
frames `/embed/rooms/:roomId` (the Matrix space of the Twake Space space),
which shows its General room (`findSpaceGeneral`, D129; the space while it
has none): the room alone, without that frame or the room list; its info opens in
the side pane, beside the conversation (D103). Its call asks for the
page of Twake Space (`fillPage` of `@linagora/twake-embed`, D47), which draws
it in a call window on its other tabs, while on the Chat tab the frame
stays in place (D594); below 769 px the call shows alone, and `?call=start`
opens the screen before the call (D91, D751, D778, D779: room name, the camera, on or off as the last call joined from this browser left it, in a 16:9 tile with the blur of D715, the microphone and camera switches and the background menu over it, device pickers in a row under it; the camera comes from `CallMedia.openCameraPreview`, never `getUserMedia`; its choice is what `join` gets, a refused input never fails the join). While a call lasts, the frame
shows the room of the call, under its name, its conversation beside it,
whichever room it is (D195). It is a route,
never a condition on `TWAKE_SPACE_URL`; a page loaded under `/embed/` keeps
its one room: another room opens in a tab of Chat (D144, `StayInFrame`). The frame never navigates for the
SSO: `src/app/embedSignIn.ts` signs in in a hidden frame, then a popup.
Only `/embed/` and `/intents` (D924) may be framed (`docker/nginx/embed-headers.conf`, `intents-headers.conf`), and
`/oidc/callback`, whose popup Twake Space sandboxes: no COOP there. The
history and the overlay page (`/embed/overlay.html`) come
from `@linagora/twake-embed` through `src/app/twakeSpace.ts` (D43); the
dialogs render on that overlay, over the whole page of Twake Space, through
`SpaceOverlay` of twake-mui (D111), those of the cozy intents too
(cozy-interapp listens on the overlay's window, D158). The page
is the `background.paper` of the theme alone, no card (D158). Voice
messages need `allow="microphone"` on the frame of Twake Space (D54). The
unread messages of each space go to its tab in Twake Space (`reportBadges`,
`src/ui/EmbedBadges.tsx`, D66); the theme follows the common settings, Space
sends none (D94).

## Decisions

The product decisions (a space and its channels, Discord-like threads, entry
point) are in `DECISION.md`: search it before a change, by number or by word.

An entry is written only for a rule that the next changes must follow and
that the code does not give, chosen among real options (D891, the
`twake-decisions` skill of twake-guidelines). A bug fix, a visual detail or
the behaviour of one feature is a commit message and a test, never an entry;
most changes add none, and when in doubt the report says none was written.
The older entries that are no such rule are in `docs/decisions-archive.md`
under their number: a `Dnn` cited here or in the code is in one of the two
files. `DECISION.md` stays under 400 kB (`src/test/decisions.spec.ts`).

When an instruction file and the existing code disagree, follow the
conventions in the code, and point out each mismatch in your final reply. A
decision of `DECISION.md` the code contradicts is pointed out too, never
settled in silence (D620).

- **Matrix spec** (DECISION.md D418): every technical choice, client and
  server (`synapse-module/`, Synapse config, ToM, twake-chat-side-service,
  twake-harness), follows the
  Matrix spec or an MSC named in DECISION.md. Custom names go under
  `app.twake.*`; an unstable MSC name is read under both names and moved to
  the stable one once merged. A deviation is a Dnn with its reason and risk.
  A `UserPromptSubmit` hook of `.claude/settings.json` recalls it; the state
  of the app is in `docs/research/matrix-spec-audit-2026-10-28.md`.
- **SDK**: `matrix-js-sdk` (Rust crypto). Protocol types stay in
  `src/adapters/matrix/`, the only folder that may import it (ESLint).
- **Layers**: the screens call the use cases of `ChatApp`
  (`src/app/createChatApp.ts`), grouped by topic (`app.rooms`, `app.messages`,
  `app.threads`, `app.encryption`…, each function keeps its name), never an
  adapter (ESLint). The exception:
  `drivePicker`, `mailComposer`, `taskCreator` and `gifs` reach the screens as bare ports,
  since a use case would only pass the call on; `scribe` is a port wrapped
  by `makeGuardedScribe`, which refuses a room that does not offer it (in an
  encrypted room the Scribe is off unless its owner turned it on, never in
  an encrypted direct room: `offersScribe`, state `app.twake.chat.scribe`,
  DECISION.md D215).
- **Sync**: Simplified Sliding Sync (MSC4186). Homeserver target: Synapse.
- **Channels**: a room inside a space, or outside any. A space is no
  conversation in Chat alone: its row opens its page, a list in one column (`ui/SpaceLanding`, D170, D542): header with Invite and the info, « Your channels » as the rows of the room list with « New group », « To join » with a Join button, and one created in Chat comes with a first channel named like the space (D729). `Room.isSpace` says it contains
  rooms, `Room.kind` (`discussion`, `broadcast`, `direct`) says who can post. A
  broadcast room is one where posting needs more than the default power level.
  An existing room moves to another space (or out of any) from its « Edit »
  panel, « Move to a Space » (D669, `saveRoomSpace`): the links are rewritten
  and a room open to the members of its space follows it (a `restricted` rule
  names the new space, or falls back to invite-only out of any space).
- **Unread**: computed by the client, not by the server (Synapse sends none
  with sliding sync): the count of a room, in the totals, is the main timeline
  plus the threads the user takes part in (`src/domain/readState.ts`); its row
  tells them apart, the number for the main timeline alone and a thread icon
  for the threads (D835); a thread reply notifies the tab only as it counts
  there (`shouldNotify`, D752). « Mark as read » sends a receipt for
  the main timeline and for every unread thread. On its own a timeline reads
  only what it shows (`useReadOnScreen`, D558, D575): up to the last message
  fully on screen, to its latest event at its end, a thread only from its window,
  while the page is visible, used in the last 30 s and focused (in the frame of
  Twake Space, used alone). With unread mentions, a round « @ » button over
  the conversation jumps to the oldest one, in the thread window for a reply
  (`ui/useJumpToMention`, D836). An unread reply in a thread the user takes part
  in folds its window at the bottom right, with the count, on every screen
  (D692, `app.threads.fetchUnreadThreads`); what scrolls under the windows ends
  above their tabs while one is there (`FloatingWindowsGap`, D785). The client
  knows a thread only by the events it holds, and sliding sync brings 20 per room: after a gap on a room
  with unread messages, `adapters/matrix/participatedThreads.ts` asks the
  server for the threads the user takes part in, and loads again the held
  ones the gap emptied (D750); never in a read.
- **Create** (DECISION.md D187, D208, updates D75): the pen of the room list opens
  the Create page `/new` (`/rooms/:id/new` from a room, which stays open in the centre while Create replaces the list) (`ui/CreatePage`: group chat, feed, space, broadcast,
  then the contacts A to Z, each opening its direct room; with none, a panda card says to type a full Matrix id); the « Add a room » line that ends an open space (« Add a room to <space> », D852) opens it for that space (`/new?parent=`, D822): « Create in <space> », its four kinds in that space, no search nor contacts; the folder opens
  « New folder » (name, then the chats to put in it: `u.<name>` tags, one chip each in the
  filters of the list; a Space is made from `/new`). A new group is two steps (« Add people », « Create a group »)
  with `NewRoom.isEncrypted`, in the clear unless the creator asks; never
  encrypted and public. Every `/new/:kind` takes the place of the room list
  too, its button wide and round at the foot (D208); inside Twake Space, in
  the main pane. A new conversation greets with the Figma card: the mascot,
  what it offers ticked, encryption only where the room has it. « Browse
  public groups », under the search of the room list, lists the public
  directory not joined yet (`PublicRoomsDialog`, D202).
- **Conversation with a person** (D773, D774): every « write to X » ends in `createDirectRoom` (`adapters/matrix/directRooms.ts`), which picks among `m.direct`, `is_direct` invitations and the unnamed rooms of two found by the room index (fetched once the room list has stopped widening; only a click and the search of the list force it, the links and the adoption of an open room wait for it; read again when the room count changes), loads the missing ones, then decides; the room opened is written to `m.direct` and recorded in `app.twake.chat.direct_migrated` (`added`), an empty duplicate DM is hidden from the list only when known empty (its loaded timeline reaches its creation with no message) and never with unread, never left.
- **My notes** (D908): « My notes (you) », first row of `/new`, opens the user's own room, alone and encrypted, typed `app.twake.chat.notes` in its `m.room.create` and found again on every device through the account data `app.twake.chat.notes_room` (`adapters/matrix/notesRoom.ts`, checked on the server: type and own membership `join`); one room only: a held notes room is reused before any creation, empty duplicates are left at the next open; pinned at the top of the room list after the assistant room.
- **Invitations** (D248, D556): every invitation of the own server, direct, group or space, is joined at once (`acceptInvites`, run by `LiveUpdates`), never from an ignored person; one from another server waits in `ui/InvitesSection` above the room list, with Join / Decline and the Matrix id of the inviter. A room joined from an invitation starts with its history unread (`ownReadEventIds`). Banning a member asks for no reason.
- **Accounts** (DECISION.md D373): up to 5 Matrix accounts at once, on
  any homeserver, keyed by their user id (`ReadyAccount` of
  `src/app/session.tsx`). One on screen (`ChatAppProvider`), the others in
  `ui/BackgroundAccount` (sync, invitations, notifications, rings). A new
  one signs in by the `/login` of its server (`discoverHomeserver`: SSO in a
  popup, password). Only the first account of the configured homeserver
  gets the services of the deployment (`isDeployment` of `wireChatApp`), web push too).
  The popup of a new account comes back on `/accounts/callback`; a login
  token the deployment issued is never handed to another server
  (`claimLoginToken`), and an account whose server part does not point at
  its homeserver is refused (`servesUser`).
- **Sign-in**: the Matrix session comes from the SSO of Synapse (Synapse
  delegates to the Twake identity provider): `buildSsoLoginUrl`, then
  `loginWithToken` on the `loginToken` of the callback. A visit with no
  session goes straight to that SSO; the welcome page shows only after a
  deliberate sign-out, the end of a session or a failed sign-in. The session is
  kept in IndexedDB under a key the browser cannot export, which stops a copy
  of the files, not of the whole profile, and outlives the tabs (DECISION.md D72); the device id is kept so
  that the next sign-in reuses the device and its end-to-end keys. `adapters/oidc/` (the Twake SSO
  itself) is for the identity of the user and the other Twake services.
- **Call window** (D571): leaving the room of a call, or its « Detach », sends
  the call to `ui/calls/FloatingCall` (`ds/CallWindow`), over every screen of
  the frame: dragged and resized freely up to the edges of the screen (the
  DOM follows the pointer, the rect is state on release; edges of 24 px and
  more on a coarse pointer, D629), its one
  button a menu of the corners and « Full screen » (D645), which goes back
  to the call in its room. Over the thread windows. A band on a phone, none
  inside Twake Space. Changing account ends the call.
  Switching tab during a call pops it out into a window of the system
  (Document Picture-in-Picture, `ui/calls/PipCall`, D618), Chromium only and
  never inside Twake Space; meanwhile the page shows only a band, « Bring back » and hang up (D646), and the return to the
  tab closes it, whatever the browser (D646); « Pop out of the tab » of the window menu
  opens it by hand (Firefox 151, D619). With « Pop calls out into a window »
  of Settings › Personalization (off by default, D821), the click that starts,
  joins or answers a call asks for that window at once (`requestCallWindow`,
  decided by `useCallWindowAtClick`), which `PipCall` fills once the call is
  up and a failed join closes; never inside Twake Space nor in the frame of
  Meet, and an answer from the notification of the system joins in the page.
- **Calls**: MatrixRTC with LiveKit, own UI. No Element Call. `MatrixCalls`
  (signalling, token service of the well-known) and `LiveKitCallMedia`
  (media); only `adapters/livekit/` touches `livekit-client`. The media is
  connected before the user is announced in the call (DECISION.md D25).
  Whoever starts a call in a room in the clear invites the account of
  `side_service.user_id` there, never awaited (`inviteSideService`): it posts what Meet finishes.
  The arrows of the microphone and the camera choose the devices during the
  call (D570; `switchDevice`), and the next calls of the browser start on
  them (D573).
  The notification of a ring stays on screen while it rings and has a button
  that answers from the system (D578, by that click alone, never from an
  address), with no click on the page: a browser that still blocks the sound gets « Turn on sound ». A ring
  lasts 60 s and « Decline » tells the caller (D579). The push worker reads the
  session while a call rings, for that alone (`public/call-watch.js`). With the
  browser closed nothing rings: a browser with no window gets no push.
  « Do not disturb » (D652) is the push rule `.m.rule.master` of the account,
  nowhere else: the bell of the room list and the status preset write it; while
  on, no push, notification or ring, but mentions and missed calls still count
  (`pushActionsWithoutMaster`).
  The token service is twake-chat-side-service, with Meet behind it (D387, D30): `adapters/meet/`
  asks Meet what it does in a call beyond the media (recording, captions,
  transcription, raised hands), with the LiveKit token of the call. A call
  is encrypted when its room is, never otherwise (D430, reverses D-c); an
  encrypted call keeps only the raised hand of Meet.
  A voice room (D61) is typed in its `m.room.create` (`app.twake.chat.voice_room`,
  `Room.isVoice`): its row joins and leaves the call and shows who is in it;
  joining it never rings.
  A call starts ringing or not (D921): « Without ringing » sends the
  notification of MSC4075 (`notification_type: notification`): a push with
  the sound of a message and a call card in the conversation, no ring.
  Whoever starts a call in a channel (not direct, not voice) sends a marked
  root (`app.twake.chat.call_thread`): the column beside the call is its
  thread, the channel a press away (D105, `findCallThread`).
  A ring of someone else that ended unanswered is a missed call (D577,
  `readMissedCalls`): no event says so, the client infers it from the ring,
  the memberships and the decline of MSC4075. It counts as a mention
  until read, and shows in the activity and as a line of the conversation.
  Every call is a bubble of the conversation (D682): the caller writes
  `app.twake.chat.call` on leaving (intent, answer, end); without it, the
  inferred missed line stays. In a channel that bubble is the root of the
  call thread (D806, `withCallCards`): « Join » while anyone is in the call,
  then missed or answered with the duration; a channel call is missed once
  over, not at the end of its ring. A ring whose `sender_ts` lies more than
  20 s before `origin_server_ts` (a slow caller clock) counts from the latter.
- **Bots** (DECISION.md D27): a bot is a Matrix account that announces its
  commands in the room (`org.matrix.msc4332.commands`, read by
  `adapters/matrix/botCommands.ts`) or whose id starts with `@bot_` /
  `@hermes_` (the demo bot of the e2e stack) or has a localpart ending in `-bot` / `_bot` (D819). The composer offers them after the block formats (D803), after
  « / » and sends a known one as `!command` with the MSC4332 content; `/me` and `/shrug` are those of the
  client, any other `/word` is refused and `//` sends one « / »
  (`prepareCommandText`). `/discardsession` runs on the device and sends
  nothing (`findLocalCommand`): the next message to the room goes out with a
  new encryption session, as the assistant asks when it no longer accepts
  the keys of a message. Rooms created by the app let any
  member write that state. Each user has one assistant, provisioned by
  twake-harness through twake-chat-side-service, which relays to it
  (`SideServiceBotProvisioning`, called with a Matrix OpenID token and its
  `x-matrix-server-name` at `side_service.base_url` of the well-known,
  `app.twake.chat` object, or the former `assistants.base_url` (D405);
  without it, no assistant feature shows) on their request only (D98, from Settings › Assistant, `ui/MyAssistantSetting`; the room list has no assistant button, its room is pinned at the top): the page reads it
  (`GET /assistants/me`, 404 `no assistant` while there is none) and
  « Activate my assistant » creates it (`PUT`, with the timezone of the
  browser). A 503 or a 429 is tried again after its Retry-After. « My assistant » opens the encrypted direct room with it,
  its device marked verified on the word of the harness
  (`Encryption.saveTrustedDevice`, only if the key the harness attests signed
  the device, D212). When its devices or identity
  change, `watchMyAssistantKeys` (in `LiveUpdates`) asks the harness again and
  trusts, and approves, only what the harness attests. The owner of an encrypted room asks for
  it (where only another member's assistant reads, a band offers it, D193); the commands of a bot are offered to its owner only, and those of the
  creator of the platform (`ASSISTANT_CREATOR_USER_ID`) to everyone (D151,
  `offersCommandsOf`).
  Its empty room says what it does and offers first requests, sent as typed
  (`AssistantOnboarding`, D153).
  « Ask my assistant » (message menu, D74; never inside Twake Space, D164) sends one message to that room as a
  quote marked with its author and room (`makeAskAssistant`), never as words
  of the owner.
  When the assistant leaves its room (/delete), `fetchMyBotAgain` (in
  `LiveUpdates`) asks the harness again, for 15 s at most, and « My assistant » asks
  it again before it makes a new room (D152).
  A yes/no question of the assistant, or of the creator of the
  platform (`ASSISTANT_CREATOR_USER_ID`), marked in its content
  (`app.twake.assistant.question`: `id`, `expires_ts`) gets « Oui » /
  « Non » under it (D96, `findOpenQuestion`): the newest of the main
  timeline only, until the user writes after it, in the room or a thread,
  it expires or 24 h went by. The same question floats
  as a card over the whole app (D193, `AssistantQuestionHost`, source
  `AssistantQuestions` in the shared worker, one display by Web Lock, one
  answer in the worker). A click sends the answer as a typed message
  would go (« yes » / « no » outside French).
  The listener of the suggestions (D74, `suggestions_user_id` of the
  well-known, `ChatApp.rooms.channelSuggestions`) is invited to every room
  the app creates, in a space or not (D102), and by Synapse to every room
  created in the clear by any client (`synapse-module/`, D113; with
  `invite-listener.mjs` for the older ones); its membership is the per-channel switch
  (`ui/RoomSuggestionsSection`), never offered for a direct or encrypted room.
  Each user turns the suggestions off for themselves in the Settings (D139,
  `ui/AssistantSuggestionsSetting`): `GET` / `PUT` on
  `/assistants/me/suggestions` of the side service.
- **Twake Tasks** (DECISION.md D837): with `TWAKE_TASKS_URL`, « Create a task » in the menu of a message opens the form of Tasks (intent `CREATE com.twake.tasks`, `TaskCreator`, `adapters/tasks/TwakeTaskCreator`, `ui/useCreateTask`, `ui/TaskDialog`), prefilled with the quoted message and its link, inside Twake Space too, with or without an assistant; when it cannot show, `<tasks>/?new=task` opens in a tab. With an assistant too, the menu has both items: « Create a task » (the form) and « Create a task with the assistant » (D201, `assistant-task`); without the URL, the item asks the assistant alone. « / » in the composer offers both too, as « Create a task » and « Create a task with the assistant » (only with a text typed besides the « /query »), among the app actions (D903).
- **Twake Docs** (DECISION.md D930): with `TWAKE_DOCS_URL` and the stack of the workplace, « Create a document » in the menu of a message (the selection made in it when the menu opens, else the message, `ui/useMessageSelection`) is the intent `CREATE application/vnd.twake.docs` (`DocsIntents`, `adapters/docs/TwakeDocs`, `ui/useDocs`, `ui/DocsDialog`), then `OPEN` of the document made; a plain click on a `<TWAKE_DOCS_URL>/docs/<uuid>` link opens it the same way, in a tab when Docs cannot show it. Without the URL, no item and links as before.
- **Twake Calendar** (DECISION.md D672): « Schedule a meeting » in the « + » of the composer opens the form of Calendar for a new event, the other members as attendees by their address in the address book of ToM. With the stack of the workplace, signed in to the Twake SSO first as the Drive picker when needed, it is the cozy-stack intent `CREATE io.cozy.calendar.events` (`MeetingScheduler`, `adapters/calendar/TwakeCalendarScheduler`, `ui/MeetingDialog`) in an `IntentDialog`, as the composer of Twake Mail (D65), on the overlay inside Twake Space (D158); otherwise, or when that sign-in fails, `/newEvent` of `TWAKE_CALENDAR_URL` in a tab. The event created sends one message to the room: the plain text of `meetingMessageText` for every client, plus `app.twake.chat.meeting`, which Twake Chat draws as a card (`ds/MeetingCard`, D769: date, hours in the zone of the reader, « Join », Calendar; read as untrusted, « Join » and « See in your Calendar » only for links of Meet and Calendar, any other link shows its host; D775: the attendees by Matrix id, never their address, as avatars and a count, and « Yes » / « No » for a reader whose own id is listed, which open the event with the intent `OPEN io.cozy.calendar.events`, its page in a tab when Calendar cannot); a failure, or no form in 30 s, opens `/newEvent` in a tab (a link when the tab is refused). The Meet link of an event stays a Meet link: nothing in Calendar leads to a room. A room keeps its meetings in the section « Meetings » of its info (D810): one state `app.twake.chat.meeting` each, the meeting in the clear, a pointer `{ event_id }` to its encrypted card otherwise (`MatrixRoomMeetings`, `ui/RoomMeetings`). « Associate a meeting » offers a new event or one of the calendar (intent `PICK`, D901); a series shows at its next occurrence (`domain/meetingRecurrence.ts`). Admins and both members of a direct message change the meetings of a room: Chat names `app.twake.chat.meeting` in its power levels at creation and when a room opens (D905), as matrix.linagora.com leaves it at `state_default` 100.
- **Notifications per room and quiet hours** (D767, D764, D768): « Advanced
  settings » of the « … » of the room info (Follow every thread, Badge every new
  message) live in `app.twake.chat.room_notification_prefs`. The notification
  schedule (`app.twake.chat.notification_schedule`, Settings › Notifications,
  shown only with `quiet_hours: true` in `app.twake.chat` of the well-known) is
  applied by the Synapse module `synapse-module/twake_quiet_hours.py`, which
  turns `.m.rule.master` on outside the window; the app never silences by it.
- **Public rooms** (DECISION.md D543): a room with the join rule `public` allows
  its own server alone (`m.room.server_acl`, set by `synapse-module/twake_public_rooms.py`
  for every client, `close-public-rooms.mjs` for the older ones, proved between two
  servers by `check-federation.sh`). People of another server come on invitation, in a
  room that is not public. The directory hides a room, it does not protect it.
- **Broadcasts** (DECISION.md D90): a room typed `app.twake.chat.page` in
  its `m.room.create` (`Room.isPage`), listed with the discussions, under
  their filter « Broadcasts » with the channels where only moderators post
  (D109); when the server rewrites the power levels of `createRoom`, the app raises
  `events_default` again after it (D895). An open one has an address `#slug`. A room has a public web
  page, served by twake-chat-side-service (D398), only when its history is
  `world_readable`, anyone may join it, it is not encrypted AND its owner
  turned it on (state `app.twake.chat.public_page`, `{ enabled: true }`,
  `Room.hasPublicPage`, `setChannelPublicPage`, D178, D388; an open
  Broadcast is created with it off, D896). The page and the room directory
  are apart: anyone lists a room, the switch of the page never does (D896). The page is
  `/b/<slug>` or `/b/<room id>` of `PUBLIC_PAGES_URL`, server-side HTML,
  read only: visitors neither react nor report; `usePublicLink` gives its
  link to the empty broadcast channel, the info and the settings of a
  Broadcast. The e2e stack still serves the pages with ToM.
- **Voice, polls, status** (DECISION.md D54): a voice message is `m.audio`
  with MSC3245 and its waveform (`adapters/matrix/matrixAttachments.ts`);
  polls are MSC3381, read under both names, sent under the unstable ones
  (`adapters/matrix/polls.ts`); the status is the `status_msg` of presence,
  read where a person is shown and read again while still shown: 8 people at
  most, once a minute, the person in focus (priority) every 15 s with the
  focus, everyone once a minute without (D474, D761); a visible tab keeps the
  user online, a GET of their own status before each PUT (two browsers of one
  account would overwrite each other's status otherwise)
  (`MatrixPresence`); Do not disturb makes it `unavailable` and sets the profile field `app.twake.chat.do_not_disturb` (MSC4133) that shows a moon to the others (D893); a person
  shows a presence dot on the avatar (`ds/PresenceBadge`) and `status ·
  presence` under the name of a direct message (`ds/StatusLine`, D466); never a
  second `/sync`: it would take the to-device messages of the sliding sync; votes are sent in the clear in an
  encrypted room.
- **GIFs** (DECISION.md D63): through twake-common-proxy (`TWAKE_PROXY_URL`,
  `TwakeProxyGifs`), which calls Klipy: the browser never calls Klipy. The
  proxy takes a Matrix OpenID token, never the access token. The GIF picked
  is downloaded and re-uploaded as an `m.image`. No button without the proxy
  or when its `/v1/modules` has no GIFs; media of another origin are dropped.
  The GIFs are a tab of the emoji picker of the composer (D276).
  The owner of a channel turns its GIFs off (`app.twake.chat.gifs`, D146):
  no GIFs tab, no GIF file, every `image/gif` shown as a notice.
- **Shortcuts** (D772): Settings › Shortcuts sets the keys of Spotchat, previous/next channel, open/close thread (`domain/shortcuts.ts`, per device). Keys match by `code`; browser keys are refused by the letter they print. An arrow, Home or End pressed with Alt, Ctrl or ⌘ belongs to the shortcuts: every handler that moves with arrows leaves it (`ds/commandModifier.ts`), a new one too.
- **Analytics**: every user action is an event of
  `src/application/analytics/events.ts`.

## Not there yet

What is left, in order, is in `docs/implementation-plan.md`.

## SSO of the user

`adapters/oidc/TwakeOidcSession` wraps the shared `@linagora/twake-oidc`
package (PKCE, tokens in memory, sign-out in every tab). The package does not
renew tokens: a 401 sends the user back to the SSO. It gives the identity of
the user (`sub`, for analytics); the Matrix session comes from the SSO of
Synapse (DECISION.md D4), not from this token.

## Analytics

The app never talks to PostHog (twake-react-app §12, DECISION.md D404):
`HttpAnalytics` sends the events of `src/application/analytics/events.ts` to
`POST {side service}/activity/events` in batches (never `/analytics/`, which
content blockers drop), with an OpenID token; the
side service publishes them to twake-user-activity, which records them in
PostHog. Every click on a control (its static test id, and `checked` for a
choice), every screen and its visible time, every dialog closed
(`dialog_left`) and the session are captured too, on the overlay of Twake
Space as well (`ui/analyticsCapture.ts`, `ui/watchDialogs.ts`, D651). Every
control and every `<Dialog>` carries its own static `data-testid` (the shared
dialogs by a required prop), built from enums only, never a name or an id.
No `identify()`: the token authenticates the batch, and no event says who did it (D805): a random visit id, the same in every tab, and the deployment, nothing else. The consent lives in
the account data (`app.twake.chat.analytics_consent`) and is checked by the
app: nothing is kept before it. It covers the analytics alone: the error
reports of Sentry ask none, are scrubbed (`adapters/sentry/scrub.ts`), carry
no user, and leave before sign-in too (D40). Every event is documented in
`docs/analytics.md` (a test fails when one is missing).
No file may import `posthog-js` (ESLint).

## Modern web platform

Before writing HTML, CSS or browser-side JS (dialogs and menus, forms and
inputs, animation, scroll, layout, dates and times, sanitizing, performance,
clipboard, media), use the `modern-web-guidance` skill
(`.claude/skills/modern-web-guidance/`, from
[GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)):
`npx -y modern-web-guidance@latest search "<2-5 word capability>"`, then
`retrieve "<id>"`. Platform first, no new dependency for what the browser does.
It never beats the rules of this file: twake-mui components are used as they
are (no `Popover` or `Dialog` rebuilt on the `popover` attribute), and a guide
applies only inside the supported browsers. Skip it for backend, tooling and
tests. Before a PR, `npx -y modern-web-guidance@latest legacy-scan <file>` once per
changed file (it reads one path only; never the whole tree): this rule of the
project comes before step 3 of the skill, which says not to run it. State of the app: `docs/research/modern-web-audit-2026-11-11.md`.

An Enter that submits or picks goes through `isSubmitEnter` / `isImeEnter` of `ds/imeEnter`, never a bare `event.key === 'Enter'`.

## Accessibility

Every e2e test ends with axe (`e2e/tests/a11y.ts`): a violation fails it,
except the contrast of colours. Take colours from the theme, the palette of
twake-mui untouched (DECISION.md D245, reverses D23), and, in `ds/`, from `theme.vars` so that they follow the
dark scheme. A list holds list items only; a new view focuses its title
(`PaneHeader focusKey`). A button drawn as an icon is `ds/IconAction`: its
name shows in a tooltip on hover and keyboard focus, never in a native
`title`. Axe also runs the AA rules of WCAG 2.2 (targets of 24 px). See
`docs/accessibility.md`.

## End-to-end tests

Every feature has an `e2e` test (DECISION.md D9, https://tester.army/e2e) in
the separate `e2e/` package. A Claude Code hook blocks a commit that changes
`src/ui/` without one. The suite runs every night on `main` alone, never on a
pull request, by hand or locally (D616). The stack, the runner, the seeds and
their pitfalls are in `docs/e2e.md`: read it before writing one.

## Encryption

The Matrix clients run in a shared worker, one for every tab
(`src/app/matrixWorker.ts`, DECISION.md D19), one client per account
(D373): the tabs call its ports through `src/app/rpc.ts`, a target per port
and account (`accountTarget`). A port method answers a promise, or is a `subscribe…`
answering its unsubscribe; nothing in `adapters/matrix/` may touch
`window` or `document`. Without a shared worker the page runs the client.
A worker that lost its network while it lists a running session is replaced at boot: `reloadIfWorkerDead` (`running()` bounded at 10 s, probe and page fetch together, `start` bounded at 60 s) probes it, then `stopAll`, a new worker name (`workerGeneration`) and a reload, once per tab session (the mark is cleared on a healthy boot), also after the start of the only account failed (`reloadIfStartFailed`); a boot that fails ends on the sign-in screen, never the splash (D676, issue #1210). A silent `running()` is inconclusive and probed (recovery only if the probe fails while the page reaches the server; adding an account waits up to 60 s for `running()`, then fails with `chat_start_failed`); the recovery mark is written before `stopAll` and stays set after a recovery; two tabs may each recover once; the check is awaited before the start of every tab joining a running session (D674).
The browser may close the IndexedDB of the origin under the running client, and every send then fails: `watchKeysStore` (in the worker, or in the page that runs the client) reports it, the worker sends `'store-closed'`, the page reloads once its call is over, at most once in 10 minutes (`storeClosedReload.ts`), and the next `control.start` replaces the dead client (D781).

`startMatrixChat` starts the Rust crypto: the keys live in IndexedDB
(`useIndexedDB: false` only in tests), encrypted with a key kept beside the
session (D218, `storageKey`): it stops a copy of the IndexedDB files, not a
copy of the whole profile. The page reads and makes that key, never the
shared worker: WebKit cannot keep a `CryptoKey` in a shared worker
(`SharedSessionTab.readStoreKey` / `createStoreKey` of the tab that starts the
account, D899); a key that cannot be saved is reported. A device whose store has no key (an old clear one)
moves to a new device once its key backup is up to date (`rekeyDevice`); it
is never opened with a key, nor wiped under the same device id. A store that
is not the one the server knows for the device (`DEVICE_KEYS_DIVERGED`, D282)
is abandoned at start, as one whose key is lost: a new device signs in. The recovery key is held in memory for
the time of one verification (`RecoveryKeyHolder`), never stored. Never ask
sliding sync for less state than `REQUIRED_STATE` of `startMatrixChat.ts`,
except the room index (`roomIndex.ts`, D503, D774): a connection of its own,
without extensions, fetched for every account once the room list has stopped widening, at once on demand (a click, a search), that
reads of every room its `bump_stamp`, name, member counts and heroes, and the
`m.space.child` of the spaces (the search of the list, D504, and the rooms of
two of a person, D774); the rooms it finds come through a subscription with
the full state.

## History and recovery

`loadOlderMessages` pages the main timeline back (30 events a page) and the
screen learns about it through `subscribe`. A link to a message not loaded
(`?event=`: a pin, a search result) never pages back to it: the view takes it
as an anchor (`fetchChatView(roomId, anchorEventId)`, kept by `ChatPane`, never
in the shared worker) and the adapter jumps there with one `/context`
(`timelineSupport: true`); `loadNewerMessages` pages down until the window
joins live, `hasNewerMessages` says it has not, and no receipt is sent
meanwhile (DECISION.md D605). Readers of the view read the chain of
neighbouring timelines (`mainTimelineOf`), never the live one alone. After a gap of the sync (`limited`, nothing received already held) the main timeline starts afresh (`resetOnGap`, D887). The quoted message a read does not find is asked of the server in the background (`QuotedMessages`, D875). An open room mounts its latest 50 messages, reaching back to what it must show (the first unread, where the reader left, a linked message, a day), and widens from memory first as the reader goes up (`timelineWindowOf`, DECISION.md D628). `setUpRecovery` creates the
cross-signing identity, the recovery key and the key backup of a new account,
and refuses to replace an existing one (`already_set_up`). It needs the
`reauthenticate` callback of `startMatrixChat`: a password in tests, the SSO
re-authentication page of Synapse in the app (not written yet).

## Links and side pane

Twake Space opens Chat by a link (D15): `/rooms/:roomId` with `?event=` (a
message), `?thread=` (the thread opens in a window over the room, which stays open
across navigation, D3; its button expands it into the middle column, in place of the
conversation, D406; Escape with the focus in it folds the window, or sends the
expanded thread back to its window, folded, after whatever else Escape closes
there, `ds/escapeKey.ts`, D762) or
`?user=` (the side pane shows the profile in place of the room info),
`?info=1` (the side pane opens on the room info, D872), and
`?via=`: the servers of a matrix.to link, through which a room the user is not
in is previewed (MSC3266 summary) and joined (D581; Spotchat offers « Join » for one such address typed whole, D678). In a message, a link to a room draws the card of that room (`ui/LinkedRoom`): a room of the list read locally, any other by that summary, with one button by reader (Open, Join, Ask, Request sent); in an encrypted room the summary of a room the reader is not in is never asked before a click (as D211). `TWAKE_SPACE_URL` (run time) is the
origin that may frame `/embed/`; there is no arrow back to Space in the
room list (Clément, 2026-10-07). The search of a room reads the local index (`SearchIndex`, D21),
encrypted on the device with a key derived from the one of the crypto store
(D218) and served by a worker: never send its content anywhere. A link to a
message, in a bubble, draws the quote card of that message (`ui/LinkedMessage`,
`ds/LinkedMessageCard`, D827): each reader reads it with their own rights
(`app.messages.fetchLinkedMessage`), nothing of it is copied into the sent
event, and a reader who cannot read it keeps the plain link.

## Twake services

`discoverTwakeServices` reads the well-known of the homeserver: ToM, identity
and federated identity servers, the LiveKit server of the calls, and the
switches of `app.twake.chat` (invitations, profile updates, `enable_bans`: off unless true, D252). Matrix works
without any of them. `parseClientConfig` reads the `config.json` of the client.
`TomDirectory` searches contacts and invites by e-mail or phone through ToM
(`searchContacts` and `inviteContact` are null in `ChatApp` without ToM). See
`DECISION.md` D11 to D13.

## Recovery key

`unlockDevice` runs after sign-in: the recovery key is kept by ToM
(`TomRecoveryVault`), as the Flutter client does (DECISION.md D14). A new
account reserves its key at ToM before building its secret storage, so that
two devices starting at once never build two. Never show a « verified » state
the encryption did not confirm.

## Checks

`npm run test:integration` runs the adapters against a real Synapse and Dex:
start them first with `e2e/scripts/start.sh`, stop with `e2e/scripts/stop.sh`.

```bash
npm run lint && npm run knip && npm run format:check && npm run typecheck && npm test
```

Quality gates as a ratchet (DECISION.md D582): ESLint `complexity` 10 and
`max-lines` 300 on production code in `src/` (specs, `src/test/` and port
contract suites excluded), today's sites frozen in `eslint-suppressions.json`,
which may only shrink; `npm run knip` fails on an unused file or dependency.
Fix a frozen site, then `npx eslint . --prune-suppressions`; never add one.

A port with a contract suite (`src/application/ports/contracts/`, DECISION.md
D446) runs it on its fake in `npm test` and on its adapter in
`npm run test:integration`: a bug from a gap between the fake and the adapter
adds a case there, and the fake follows the adapter.

`docs/research/critiques-element.md` lists what users reproach Element with:
read it before designing a feature it covers.

## Release

A `vX.Y.Z` tag publishes the manifest to the registry, with the version of the
tag, and the publication fails when `package.json` says another one. Nothing
is pushed to `main` directly, so a release is a version PR, then the tag on
its merge commit (`tag-chat-deploy.sh` of the `harbor-publish` skill does both):

```bash
npm version X.Y.Z --no-git-tag-version   # package.json and package-lock.json
# commit "chore: bump version to X.Y.Z", PR, merge, then tag vX.Y.Z on the merge commit
git push origin vX.Y.Z
```

X.Y.Z comes from the commits since the last tag: a breaking change bumps the
major, a `feat` the minor, anything else the patch. Never create the tag from
the GitHub interface.

Each build has its own id (`BUILD_ID`, the commit in CI) in the bundle and in
`/version.json`: a tab that reads another id there offers a reload
(`@linagora/twake-react-new-version`, D594, D684; its panda banner, D698).
« Reload » opens the Release notes room of `RELEASE_NOTES_ROOM`, with its
preview and « Join » for a non-member (D820).
The dialog shows the release notes of `release-notes.json` (one text per
language, copied into `/version.json` by the build, D744): update that file by
a pull request before the image is built.
