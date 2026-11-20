# Meetings in Chat plan

**Status (2026-11-20)**: proposal, validated in its outline by Clément the
same day (« OK j'aime tes idées go »). Lot 1 is being built (branch
`feat/meeting-card-v2`, Twake Calendar branch `feat/chat-intents-v2`). Lots
2 to 4 are not built. One section waits for an analysis: encrypted rooms.
Each lot records its own Dnn (number chosen at merge).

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
- **Storage**: in a room in the clear, one state event per meeting,
  `app.twake.chat.meeting_link`, state key = the uid of the event, content =
  the meeting as the card reads it (no e-mail). Removing it = an empty
  content. Only a moderator may send it: its power level is the one of the
  state events (50), enforced by the server. In an encrypted room: see
  « Encrypted rooms ».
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

The state of a room is never encrypted in Matrix: in an encrypted room, the
title, hours and links of an associated meeting would be readable by the
server. Options are being analysed (2026-11-20); this section will hold the
choice and its Dnn.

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

## Decisions to record

One Dnn per lot when it is built: the card v2 (updates D769), the share
(lot 2), the association and its storage (lot 3, with the encrypted case),
the reminders (lot 4).
