# Meetings in Chat plan

**Status (2026-11-25)**: decided. Clément validated its outline on
2026-11-20 (« OK j'aime tes idées go ») and decided the two tables below on
2026-11-20 and 2026-11-25. Lot 1 is built in Chat (D769; D775, archived in `docs/decisions-archive.md`); its Twake
Calendar side is linagora/twake-calendar-frontend#2218 and
cozy/cozy-twakecalendar#22. Lots 2 to 4 are not built. The request is recorded in DECISION.md (D918 of this
pull request); each lot records its own Dnn when built.

Goal (Clément, 2026-11-20): « pas avoir besoin d'aller sur Calendar pour
faire des trucs depuis Chat ». A member sends an event of Twake Calendar
into a room as a card, a moderator associates meetings (one-off or
recurring) with a room, and at the time of a meeting everyone in the room is
told and joins it from Chat.

UI labels below are the English ones of `src/locales/en.json` (new ones are
proposals).

## Decided (Clément, 2026-11-20)

| Topic | Decision |
|---|---|
| Video | the Meet link of the event when it has one, else the call of the room (MatrixRTC) |
| Source | events already in Calendar (picked) and new ones (created), one-off and recurring |
| At the time | a banner in the room and a floating card over the whole app |
| Who sees | every member of the room |
| Who associates | moderators only |
| Freshness | an associated meeting follows its event in Calendar (moved, cancelled) |
| App closed | no reminder in v1 (no push) |
| Calendar side | we write the pull requests (intents) and tell the Calendar team |

## Decided (Clément, 2026-11-25)

| Topic | Decision |
|---|---|
| Encrypted room | the state points to an encrypted event that holds the meeting (« Encrypted rooms » below) |
| Public room (`world_readable`, public page) | the association is allowed, as public as any message of the room, its Meet link included |
| Direct room | both people (power level 100) may associate a meeting |
| « Share again » | yes: a moderator sends the meeting again for members who cannot read an encrypted association |

## Matrix spec (D418)

No stable spec. MSC4496 (`m.calendar.event`, calendar rooms, invites,
availability) and MSC4569 (`m.calendar` rooms, events kept as
`m.jscalendar.event` state) are open and unimplemented (checked
2026-11-20). Both keep a calendar in Matrix: here the event lives in Twake
Calendar (CalDAV) and a channel is not a calendar room, so their types are
not used; D769 already set them aside for the card. Risk: if MSC4569 lands,
an association could become an `m.jscalendar.event` state of the room; the
Dnn of lot 3 says how it would move.

## Lot 1: the card, v2 (in progress)

The card of D769 shows the attendees and lets each invited member answer.

- **Card** (design « B » chosen by Clément on 2026-11-20 among three
  mockups): a band in the yellow-orange of Calendar holding the date tile,
  the title, the day and hours, the zone; under it the attendees (avatars,
  « N participants »), « Join » with its copy button, « Yes | No », « See in
  your Calendar ».
- **Attendees** come from the result of the `CREATE` intent of Calendar.
  The message carries them as `{ user_id, name }`, never their e-mail
  addresses (the room may be public, the message may be forwarded).
- **Yes / No**: a member whose user id is among the attendees, other than
  the sender, answers for themselves. A click opens the `OPEN` intent of
  Calendar with the answer; Calendar sends it and shows its own preview of
  the event (attendees and their answers). Without the intent, the event
  opens in Calendar in a tab.
- **Calendar**: the page of the intents draws its form in the page and asks
  for its size (`resizeClient`); Chat already applies it, so the dialog fits
  the form (no white borders).

## Lot 2: share an event

- **Where**: the « + » of the composer, « Share an event », beside
  « Schedule a meeting ».
- **When**: on the click, Chat opens a new `PICK io.cozy.calendar.events`
  intent of Calendar in its `IntentDialog`: the coming events of the user,
  with a search.
- **Result of `PICK`** (and of `CREATE` from then on): the result of
  `CREATE` today plus `recurrence`, null for a one-off event:

  ```json
  "recurrence": {
    "rrule": "FREQ=WEEKLY;BYDAY=MO",
    "exdates": ["2026-12-28T10:00:00"],
    "overrides": [
      { "recurrenceId": "2026-12-07T10:00:00", "start": "…", "end": "…", "cancelled": false }
    ]
  }
  ```

  `rrule` is the RRULE of RFC 5545; `exdates`, the cancelled occurrences;
  `overrides`, the occurrences moved one by one (RECURRENCE-ID), all local
  times of `timeZone`. Occurrences are expanded in that zone, so a weekly
  meeting at 10:00 Paris stays at 10:00 Paris across a change of daylight
  saving time. This field joins the request to the Calendar team.
- **Render**: the card of lot 1 in the room. A recurring event says its rule
  (« Every Monday · 10:00 – 10:30 ») and its tile shows the next
  occurrence.
- **Requests**: the intent only, at the click.

## Lot 3: meetings of a room

- **Where**: the info pane of a channel or a direct room, a section
  « Meetings » under the tiles (Message, Video, Search, More):
  - the next three occurrences: small tile, title, hours, « Join » while one
    is on;
  - « See all »: every associated meeting, a view of the pane as Media is;
  - « Associate a meeting » (moderators): « Pick from my calendar »
    (`PICK`) or « New meeting » (`CREATE`, the members as attendees);
  - the « … » of a meeting: « See in your Calendar », « Share in the room »,
    « Remove » (moderators).
- **When a meeting is associated**: a message goes to the room with its card
  (« Clément associated « Team sync », every Monday at 10:00 »), so that the
  members learn of it.
- **Storage**: one state event per meeting, `app.twake.chat.meeting`, its
  state key an opaque random id (never the uid of Calendar, which the
  operator could match; never an event id, which would take two writes per
  update). In a room in the clear, its content is the meeting as the card
  reads it (no e-mail). In an encrypted room, see « Encrypted rooms ».
  Removing it = an empty content. Only a moderator may send it: it falls on
  `state_default` (50), enforced by the server; the client checks
  `maySendStateEvent` first, as the pins do.
- **Sync**: `app.twake.chat.meeting` (every state key) joins
  `REQUIRED_STATE` of `startMatrixChat.ts`: one more state type per room in
  sliding sync.
- **Freshness — to verify before lot 3**:
  - the read: the endpoint of Twake Calendar that returns an event by uid
    for the signed-in user is not identified yet (the `/events/:uid` link of
    Calendar loads it through `getEventByUid`); the audience `tcalendar` of
    the client `twake-chat-react` was reported added (Khaled, 2026-11-05),
    never tried with a real token; the CORS of `calendar-backend` does not
    list the origins of Chat, and it is the deploy configuration of another
    team: a request, not our merge request;
  - who reads: only the attendees of the event can read it, so the client of
    a moderator who is an attendee reads it when the pane opens and before a
    reminder (cache 5 min), and writes the new content of the association
    when it differs; the others get it with the room;
  - holes to close in the Dnn of lot 3: clients write to the room with no
    action of a person; two moderators online write twice (last write
    wins, same content); in an encrypted room each change posts a new
    message; the card already in the timeline stays as sent; nothing updates
    when no moderator is an attendee.

## Lot 4: at the time of a meeting

- **Occurrences**: the client computes the next occurrences of the
  associated meetings (one-off, `rrule`, `exdates`, `overrides`) for the
  next 24 h and arms one timer per occurrence, in the shared worker (D19),
  which holds the rooms. The repository has no RRULE library yet: one is to
  be chosen (size budget).
- **Encrypted targets**: the worker fetches and decrypts the target event of
  each pointer once, at start and when a pointer changes (`GET
  /rooms/{roomId}/event/{eventId}`), and keeps the meeting in memory.
- **Limits**: only the rooms the room list holds (500 at most,
  `MatrixRoomListReader`); a room beyond gets no reminder.
- **15 min before**: the occurrence is read again in Calendar (hours,
  cancellation). The token of the Twake SSO lives in the page, not in the
  worker (`TwakeOidcSession`, tokens in memory): this read is done by an open
  tab, the worker asks it.
- **10 min before, until the end**: a banner at the top of the room
  (« Team sync in 10 min », then « Started 3 min ago ») with « Join »; a
  mark « Live » on the row of the room in the list.
- **At the start**: a floating card over the whole app, at the bottom right
  as the card of the questions of the assistant (D193): « Join »,
  « Later » (5 min), « Close ». Shown once per occurrence on a device,
  whatever the number of tabs (a Web Lock, as `AssistantQuestionHost`).
  Inside Twake Space, the same card on the overlay page.
- **What silences the floating card** (the banner stays): a room whose
  notification level is « Mute », the presence « Do not disturb », the
  notification schedule outside its hours (D764, D768); an account in the
  background (D373) gets no card in v1.
- **Join**: the Meet link of the event when it has one, in the call window
  (`openCallInTwakeSpace` inside Twake Space); else the call of the room,
  through the screen before a call (D751).
- **Requests**: the read of Calendar 15 min before; nothing at the click.

## More, once the four lots work

- **A thread per occurrence**, as the thread of a call (D105): the agenda
  before, the notes during.
- **The summary after the meeting**: the Scribe posts the summary of the
  transcription of Meet in that thread.
- **Live answers** in the banner: « 4 yes, 2 waiting ».
- **« My meetings today »** in Activity, across rooms.

## Encrypted rooms (decided 2026-11-25)

The state of a room is never encrypted in Matrix. Decided (analysis of
2026-11-20, five options compared; chosen by Clément on 2026-11-25): in an encrypted room the state only
points to an encrypted event, as `m.room.pinned_events` does. The state
content is `{ "event_id": "$…" }`; the target is an encrypted `m.text`
whose readable `body` serves other clients and whose key
`app.twake.chat.meeting` holds the meeting.

| Option | Set aside because |
|---|---|
| Whole meeting in the state | the server reads title, hours and links |
| Encrypted state (MSC4362, MSC3414) | open MSCs; MSC4362 encrypts the whole state of the room (name, topic, pins), which breaks the readers of state in the clear (bots, the harness, other clients) |
| Only the uid of Calendar in the state | only the attendees of the event can read it in Calendar; the uid can be matched by the operator |
| Account data of the room | per user: the other members never see it |

Client rules:

- only the event the state points to counts; an update is a new event and a
  new pointer. An edit (`m.replace`) of the target is ignored: matrix-js-sdk
  applies a replacement to `getContent()`, so the client reads the original
  content (`getOriginalContent()`);
- a target redacted, missing or undecryptable shows « Details unavailable »,
  as the spec allows for pins (« the current user may not be able to see
  some of the events pinned »);
- the cache of a target that failed to decrypt is retried when its keys
  arrive (unlike `MatrixPins.findEvent` today).

Limits:

- a member who joins later reads the target only with its keys: with the
  history `shared`, keys are sent on invite from a cross-signed device (spec
  v1.19, « Sharing keys between users ») or come from the key backup; a
  `restricted` join of a channel of a space has no inviter, so no keys. A
  moderator then uses « Share again » (a new event, a new pointer); no
  automatic resend on each join, which would fill the timeline;
- with the history `invited` or `joined`, a later member never reads it.

## Not in v1

- A reminder with the app closed (push).
- Editing the event from Chat beyond answering: it stays in Calendar.

## Calendar side

Pull requests on linagora/twake-calendar-frontend and the manifest
cozy/cozy-twakecalendar, the Calendar team told in one message:

- lot 1: page of the intents drawn in the page and sized, attendees in the
  result of `CREATE`, intent `OPEN` (branch `feat/chat-intents-v2`, manifest
  branch `feat/open-event-intent`);
- lot 2: intent `PICK`, and `recurrence` in the results (not written yet);
- lot 3: the endpoint to read an event by uid from Chat. The CORS of
  `calendar-backend` is a request to the team that deploys it, not our pull
  request.

## Decisions to record

The request and the decided table: the D918 of this pull request. Then one
Dnn per lot when it is built: the card v2 (updates D769), the share
(lot 2), the association and its storage (lot 3: `app.twake.chat.meeting`,
its two forms, the client rules above, no deviation from D418, MSC4362 set
aside), the reminders (lot 4). The name `app.twake.chat.meeting` is both the
key of the card in a message (D769) and the type of the state event: one
meeting, one shape.
