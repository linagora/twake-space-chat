# Meetings in Chat plan

**Status (2026-11-20)**: proposal, validated in its outline by Clément the
same day (« OK j'aime tes idées go »). Lot 1 is being built (branch
`feat/meeting-card-v2`, Twake Calendar branch `feat/chat-intents-v2`). Lots
2 to 4 are not built. Each lot records its own Dnn (number chosen at merge).

Goal (Clément, 2026-11-20): « pas avoir besoin d'aller sur Calendar pour
faire des trucs depuis Chat ». A member sends an event of Twake Calendar
into a room as a card, a moderator associates meetings (one-off or
recurring) with a room, and at the time of a meeting everyone in the room is
told and joins it from Chat.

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

## Lot 1: the card, v2 (in progress)

The card of D769 shows the attendees and lets each invited member answer.

- **Card** (design « B » chosen by Clément on 2026-11-20 among three mockups): a band in the
  yellow-orange of Calendar holding the date tile, the title, the day and
  hours, the zone; under it the attendees (avatars, « N participants »),
  « Rejoindre » with its copy button, « Oui | Non », « Voir dans l'agenda ».
- **Attendees** come from the result of the `CREATE` intent of Calendar.
  The message carries them as `{ user_id, name }`, never their e-mail
  addresses (the room may be public, the message may be forwarded).
- **Oui / Non**: a member whose user id is among the attendees, other than
  the sender, answers for themselves. A click opens the `OPEN` intent of
  Calendar with the answer; Calendar sends it and shows its own preview of
  the event (attendees and their answers). Without the intent, the event
  opens in Calendar in a tab.
- **Calendar**: the page of the intents draws its form in the page and asks
  for its size (`resizeClient`); Chat already applies it, so the dialog fits
  the form (no white borders).

## Lot 2: share an event

- **Where**: the « + » of the composer, « Partager un événement », beside
  « Planifier une réunion ».
- **When**: on the click, Chat opens the new `PICK io.cozy.calendar.events`
  intent of Calendar in its `IntentDialog`: the coming events of the user,
  with a search. The event picked comes back as the result of `CREATE`
  (uid, title, start, end, zone, recurrence, links, attendees).
- **Render**: the card of lot 1 in the room. A recurring event says its rule
  (« Tous les lundis · 10:00 – 10:30 ») and its tile shows the next
  occurrence.
- **Requests**: the intent only, at the click.

## Lot 3: meetings of a room

- **Where**: the info pane of a channel or a direct room, a section
  « Réunions » under the tiles (Message, Video, Search, More):
  - the next three occurrences: small tile, title, hours, « Rejoindre »
    while one is on;
  - « Tout voir »: every associated meeting, a view of the pane as Media is;
  - « Associer une réunion » (moderators): « Choisir dans mon agenda »
    (`PICK`) or « Nouvelle réunion » (`CREATE`, the members as attendees);
  - the « … » of a meeting: « Voir dans l'agenda », « Partager dans le
    salon », « Retirer » (moderators).
- **When a meeting is associated**: a message goes to the room with its card
  (« Clément a associé « Point d'équipe », tous les lundis à 10:00 »), so
  that the members learn of it.
- **Storage**: one state event per meeting, `app.twake.chat.meeting`, its
  state key an opaque random id (never the uid of Calendar, which the
  operator could match; never an event id, which would take two writes per
  update). In a room in the clear, its content is the meeting as the card
  reads it (no e-mail). In an encrypted room, its content is only
  `{ "event_id": "$…" }`, pointing to an encrypted `m.text` of the room whose
  readable `body` serves other clients and whose key `app.twake.chat.meeting`
  holds the meeting (see « Encrypted rooms »). Removing it = an empty
  content. Only a moderator may send it: it falls on `state_default` (50),
  enforced by the server; the client checks `maySendStateEvent` first, as
  the pins do. In a direct room both people are at 100, so both may
  associate.
- **Freshness**: when the pane opens (and before a reminder, lot 4), the
  client of an attendee reads each associated event in Calendar (cache
  5 min). Only attendees can read the event, so a moderator's client that
  sees a difference (new hours, cancelled) writes the new content of the
  association; the other members get it with the room. Needs the API of
  Calendar read from the browser: the audience `tcalendar` of the client
  `twake-chat-react` exists (Khaled, 2026-11-05); the CORS of
  `calendar-backend` does not list Chat yet.

## Lot 4: at the time of a meeting

- **Occurrences**: the client computes the next occurrences of the
  associated meetings (one-off and RRULE) for the next 24 h, in the shared
  worker, and arms one timer per occurrence. The repository has no RRULE
  library yet: one is to be chosen (size budget).
- **15 min before**: the occurrence is read again in Calendar (hours,
  cancellation).
- **10 min before, until the end**: a banner at the top of the room
  (« Point d'équipe dans 10 min », then « En cours depuis 3 min ») with
  « Rejoindre »; a mark « en cours » on the row of the room in the list.
- **At the start**: a floating card over the whole app, at the bottom right
  as the card of the questions of the assistant (D193): « Rejoindre »,
  « Plus tard » (5 min), « Fermer ». Shown once per occurrence on a device,
  whatever the number of tabs (a Web Lock, as `AssistantQuestionHost`).
  Inside Twake Space, the same card on the overlay page.
- **Rejoindre**: the Meet link of the event when it has one, in the call
  window (`openCallInTwakeSpace` inside Twake Space); else the call of the
  room, through the screen before a call (D751).
- **Requests**: the read of Calendar 15 min before; nothing at the click.

## More, once the four lots work

- **A thread per occurrence**, as the thread of a call (D105): the agenda
  before, the notes during.
- **The summary after the meeting**: the Scribe posts the summary of the
  transcription of Meet in that thread.
- **Live answers** in the banner: « 4 oui, 2 en attente ».
- **« Mes réunions du jour »** in Activity, across rooms.

## Encrypted rooms

The state of a room is never encrypted in Matrix, so in an encrypted room
the state only points to an encrypted event, as `m.room.pinned_events` does
(analysis of 2026-11-20, option chosen among five):

| Option | Rejected because |
|---|---|
| Whole meeting in the state | the server reads title, hours and links |
| Encrypted state (MSC4362, MSC3414) | open MSCs; MSC4362 encrypts the whole state of the room (name, topic, pins), which breaks the readers of state in the clear (bots, the harness, other clients) |
| Only the uid of Calendar in the state | only the attendees of the event can read it in Calendar; the uid can be matched by the operator |
| Account data of the room | per user: the other members never see it |

Client rules:

- only the event the state points to counts; an edit (`m.replace`) of it is
  ignored, an update is a new event and a new pointer;
- a target redacted, missing or undecryptable shows « Détails
  indisponibles », as the spec allows for pins (« the current user may not
  be able to see some of the events pinned »);
- the cache of a target that failed to decrypt is retried when its keys
  arrive (unlike `MatrixPins.findEvent` today).

Limits:

- a member who joins later reads the target only with its keys: with the
  history `shared`, keys are sent on invite from a cross-signed device (spec
  v1.19, « Sharing keys between users ») or come from the key backup; a
  `restricted` join of a channel of a space has no inviter, so no keys. A
  moderator then uses « Partager à nouveau » (a new event, a new pointer);
  no automatic resend on each join, which would fill the timeline;
- with the history `invited` or `joined`, a later member never reads it.

A room in the clear and `world_readable` (public page): the association, its
links included, is as public as any message of that room.
## Not in v1

- A reminder with the app closed (push).
- Editing the event from Chat beyond answering: it stays in Calendar.

## Calendar side

Pull requests on linagora/twake-calendar-frontend and the manifest
cozy/cozy-twakecalendar, the Calendar team told (one message):

- lot 1: page of the intents drawn in the page and sized, attendees in the
  result of `CREATE`, intent `OPEN` (branch `feat/chat-intents-v2`, manifest
  branch `feat/open-event-intent`);
- lot 2: intent `PICK`;
- lot 3: the CORS of `calendar-backend` for the origins of Chat.
- lot 4: nothing.

## Decisions to record

One Dnn per lot when it is built: the card v2 (updates D769), the share
(lot 2), the association and its storage (lot 3: `app.twake.chat.meeting`,
its two forms, the client rules above, no deviation from D418, MSC4362
set aside), the reminders (lot 4). The name `app.twake.chat.meeting` is both
the key of the card in a message (D769) and the type of the state event: one
meeting, one shape.
