# Data protection impact assessment: assistant suggestions (draft)

Draft for the DPO, to review before the pilot (DECISION.md D74, GDPR art. 35).
It describes the processing as built; the DPO completes the legal parts.

## 1. The processing

- **Purpose**: offer a user an action from what is said in a channel, such
  as a meeting after « ok, let's talk on Monday ». The user confirms or
  dismisses it; nothing is done without that click.
- **Controller**: the organisation that runs Twake Workplace. Linagora acts as
  processor when it hosts the service.
- **Data subjects**: the members of the channels the « Twake Assistant »
  member was invited to; the users who receive suggestions. A module of
  Synapse invites it to every room created in the clear, by any client
  (D113); a one-off migration invites it to the channels that existed before.
- **Data**: the text of a channel message and of the message before it, their
  authors and the room; the free/busy of the user and of the people of the
  meeting (never the details of their events); the suggestion (day, time,
  title, attendees).
- **Out of scope by design**: direct conversations and encrypted rooms. The
  listener refuses them and leaves a room that turns encrypted; the harness
  receives no event of them, not even metadata. Every other room the listener
  is in, in a space or not, is read continuously until it is removed. In
  direct and encrypted rooms the assistant only sees one message the user sends to it on purpose (« Ask my assistant »),
  unless a member of an encrypted direct conversation invites their own
  assistant into it, warned first (D128), once the other member accepted
  (D132): it is then a visible member that
  reads the messages sent from then on, for its owner alone, until either
  member removes it.
- **Scribe** (D215): the writing help of the composer sends the draft the user
  is rewriting, one text at a time and on their click, to the AI of the
  workplace stack. It is off in encrypted rooms unless the room owner turned it
  on, never in an encrypted direct conversation, and the composer says the text
  leaves the encryption. Log retention of the stack, the RAG and the model is
  not known: to confirm with the operator.

## 2. Flow

1. Synapse pushes the events of the channels where the « Twake Assistant »
   listener is a member to Twake Harness (application service).
2. A filter without AI (dates and meeting verbs, French and English) drops
   almost all messages; nothing of them is kept.
3. For a message that passes, the model of our infrastructure receives that
   message and the one before, marked as data from other people, never as
   instructions, with two calendar tools.
4. A prepared meeting waits as a pending call. Twake Space shows the
   suggestion to that user only; the user's assistant room in Chat gets it
   too.
5. « Create the meeting » runs the call with the user's rights; « Another
   time » and « Not useful » refuse it.

## 3. Necessity and proportionality

- **Legal basis** (to confirm by the DPO): legitimate interest of the
  organisation (art. 6.1.f) in a productivity tool, for channels whose members
  are informed. Consent is not the basis: the other members do not consent
  for the user who gets the suggestion.
- **Minimisation**: two messages at most go to the model, only after the
  filter; no direct or encrypted conversation; free/busy only for others.
- **Retention**: the quoted messages live in memory (15 min) and in the job
  payload, deleted when the model has answered or after 10 min; never in
  history, memory or logs. A suggestion stays until the user closes it.
- **Logs**: metadata only at `info`. Content is logged only at `debug`,
  which stays off in production.
- **No training** on messages.
- **Model location**: in our infrastructure, no transfer outside the EU (to
  confirm per deployment).

## 4. Rights and information

- **Information** (art. 13-14): the « Twake Assistant » shows in the member
  list of every analysed channel, and the room info says what it does.
- **Objection** (art. 21): a room admin removes the listener from the
  channel; any user turns suggestions off for themselves in the Settings of
  Twake Chat (D139, through ToM) or mutes a channel
  (`/v1/suggestions/settings`); the organisation turns the feature off
  (`SUGGESTIONS_ENABLED=false`).
- **Access and erasure**: suggestions are Twake Space notifications of the
  user; pending calls expire after one day.

## 5. Risks and measures

| Risk                                                      | Measure                                                                                |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Reading private or encrypted conversations                | Listener refuses DMs and encrypted rooms, leaves on encryption; no rooms namespace     |
| A member did not know their messages are analysed         | Visible member in the channel, text in the room info                                   |
| Prompt injection by another member (« cancel all meetings ») | Quoted as data; tools limited to slots and meeting creation; every write waits for a click |
| Leak of the user's calendar to the channel                | The suggestion shows to its user only; nothing is posted in the channel                |
| Content in logs                                           | Content only at `debug`, off in production                                             |
| The other members of an encrypted room (direct or channel, D142) did not want the assistant | It comes in only after their yes, given after the request (D132); a refusal withdraws an invitation; either member removes it at any time |
| Rooms enrolled by the migration, nobody asked             | Channels only (3 members or in a space, no `m.direct`); the invitation shows in the room, from a member who may invite, with its reason; a room that removed the listener is skipped |
| Compromise of the harness                                 | It reads only channels where its member was invited; no key of any encrypted room      |
| Notification fatigue, false positives                     | Filter, 3 suggestions per user per day, 1 per channel per 12 h, « Not useful » mutes 7 days |

## 6. Open points for the DPO

- Confirm the legal basis and the balancing test for channels on by default.
- Check the wording shown in the room info as the art. 13 information.
- Approve the migration before it runs anywhere: it invites the listener
  to existing channels in the name of one of their members (an admin
  token of that member, valid 10 minutes, no device), and their members
  learn it from the invitation shown in the room.
- Decide whether the works council must be consulted before the pilot.
- Confirm the model location for each hosting offer.
