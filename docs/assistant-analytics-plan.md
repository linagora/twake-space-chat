# Assistant usage: tracking plan

Status, 2026-12-03: option A chosen by Clément (D880). The Chat part is built
with D880; H1 and H2 of Harness are in linagora/twake-harness#288, off by
default; H3 and H4 are not built. It covers the assistant in Twake Chat and
Twake Harness behind it, and completes `docs/analytics-plan.md`.
Sources read: Chat `1415ff61`, twake-harness `597b5cb`,
twake-chat-side-service `a725b79`, twake-user-activity `e858cdd`.

## Decision

« Messages exchanged per user » meets D805: no event says who did it, not even
under a pseudonym.

| Option | What product gets | Cost |
|---|---|---|
| **A. Anonymous distribution (chosen)** | per deployment and day: active owners, messages, median, and how many owners sent 1-5, 6-20, 21+ | keeps D805; no list of users, no retention per person |
| B. Pseudonym per user (rejected) | a line per user, retention, cohorts | reverses D805; needs the DPO, a legal basis and the erasure source of the bridge |

## Who measures what

- **Harness: what happened.** It alone sees every answer: the card and the
  buttons of Chat, a typed « oui », Twake Space, another Matrix client.
- **Chat: how it was done.** Card shown or closed, menu item, pointer or keyboard,
  after consent only. A part of the users, never the total.

Never add the two: a « yes » on the card is counted by both.

## What exists today

PostHog, project 1, 30 days to 2026-12-03. Noncanonical one-off counts. Chat on
`linagora.com` (ng) reports since 2026-11-25 only.

| Event | `linagora.com` | no `deployment` (dev) |
|---|---|---|
| `assistant_activated` | 1 | 0 |
| `assistant_opened` | 1 | 2 |
| `message_asked_assistant` | 0 | 2 |
| `assistant_question_shown` / `_answered` / `_dismissed` | 0 / 0 / 0 | 5 / 1 / 2 |
| `scribe_used` | 75 (18 visits) | 0 |
| `message_translated` / `message_auto_translated` | 2 / 193 | 0 / 8 |

The assistant has almost no recorded use on ng: the first weeks give a baseline,
not a trend.

Harness sends nothing to PostHog. It has:

- `harness_consent_*_total` on `/metrics` (requests, answers, expiries,
  supersessions, replays), by `domain`, `level`, `reason`: no `origin`, so a
  suggestion is not told from another question; in memory, lost at a restart;
- `usage_daily` (owner, day): tokens, no message count;
- `suggestions`: purged after a day or so, so no history;
- log lines (`suggestion made`, `turn finished`…), which hold the owner.

## Gaps and faults found in Chat

As found before D880, which fixes 1, 2, 3, 5 and 6. Gap 4 stays: Harness counts
these messages (H1).

1. **Inline buttons are not tracked as answers.** `QuestionAnswers.tsx` sends
   « Oui » / « Non » by `sendMessage`: only `AssistantQuestionHost` sends
   `assistant_question_answered`. Accepted and refused are undercounted.
2. **A suggestion is not told from a permission question**: the events have no kind.
3. **`assistant_opened` is inflated**: `askAssistant` and `activateMyAssistant`
   call the tracked `openMyAssistant`.
4. **Messages to the assistant are not told from others** in `message_sent`.
5. **`roomId` weakens D805.** A direct room id is stable and belongs to two
   people, one for an assistant room: it can link visits that `visit` keeps
   apart. All 1,857 `message_sent` of ng carry it. Over 7 days on
   ng, 79 of 119 direct rooms opened show up in two visits or more (some may be
   the two members). To settle for every event,
   not only these.
6. **`docs/analytics.md`**, « What the side service and the bridge do », still
   describes the LDAP lookup and the pseudonym D805 removed.

## The questions and their measures

| Question | Measure | Source |
|---|---|---|
| How many have an assistant, how many use it? | owners with an assistant; owners with a message that day | Harness H1 |
| How many messages are exchanged? | from owners, from assistants; median and buckets per owner | Harness H1 |
| What becomes of suggestions? | made → accepted, refused, expired, superseded → done, failed | Harness H2 |
| Why are they refused? | no reason, `another_time`, `not_useful` | Harness H2 |
| Are cards closed without an answer? | `assistant_question_dismissed` / `_shown`, `kind = meeting` | Chat C1 |
| How is the message menu used? | table below | Chat, exists |
| Does it answer, and fast? | turns by outcome, p50 and p95 duration | Harness H3 |
| What does it do? | calls by `domain` and `level`, done or failed | Harness H4 |
| Do people turn it off? | `assistant_suggestions_changed`, `channel_suggestions_disabled`, `assistant_removed` | Chat, exists |

**Closed is not refused.** × on a card hides it: the question stays open under
its message, and may still be accepted, refused or expire.

### The message menu

| Item | Event |
|---|---|
| Translate with Scribe | `message_translated` (`prompt`) |
| Ask the AI | `message_asked_assistant`, no `task` |
| Send an e-mail | `message_asked_assistant`, `task = email` |
| Create a task | with `TWAKE_TASKS_URL`: `task_form_opened`, then `task_form_closed` (`outcome`), the assistant is not involved; without it: `message_asked_assistant`, `task = task` |
| Create a meeting | `message_asked_assistant`, `task = meeting` |

Each is sent at the click. A failed request adds `message_ask_assistant_failed`:
failure rate = failed / asked.

## Built in Chat (D880)

- **C1.** `assistant_question_shown`, `_answered`, `_opened`, `_dismissed`:
  `kind`, `meeting` or `other`, never the question's text or id.
- **C2.** `assistant_question_answered`: `surface`, `card` or `inline`, sent by
  the buttons under the message too, once per answer.
- **C3.** Asking and activating open the room without `assistant_opened`.
- **C4.** No `roomId` nor `toRoomId` leaves the browser, on any event.

Numbers of before and after this version do not compare for `assistant_opened`
and `assistant_question_answered`.

## Harness

H1 and H2 are in linagora/twake-harness#288, whose `docs/statistics.md` is the
reference. They differ from the first plan:

- H2 is counted when the hourly purge forgets a suggestion, without `done`,
  `failed` nor `notMade`: the database keeps no result of an accepted call.
- The day is the one of `ASSISTANT_TIMEZONE`, not UTC.
- The counters per owner go back to 0 once their day is published, instead of a
  retention of 30 days.

The first plan:

Only the worker role reaches RabbitMQ, so the api and matrix roles cannot
publish. They count in the database, the worker publishes once a day:

```
api, matrix → counters in PostgreSQL → worker, daily → RabbitMQ `user-activity`
  → twake-user-activity → PostHog
```

- A table without owner, `stats_daily (day, name, labels, n)`, as
  `usage_window_global` already has none; and two columns, `messages` and
  `answers`, on `usage_daily`.
- CloudEvent `com.twake.assistant.user.active.v1`, category `background`, no
  actor, no visit, `deployment` as property: the bridge takes it as it is for
  PostHog. `@linagora/rabbitmq-client` is already a dependency.
- A setting turns it on, off by default. The `user-activity` exchange, its
  broker rights and the chart value are to be agreed with the platform team.

| | Event | Properties |
|---|---|---|
| H1 | `assistant_daily_usage` | `assistants`, `activeOwners`, `ownerMessages`, `assistantMessages`, `medianMessages`, `owners1to5`, `owners6to20`, `owners21plus` |
| H2 | `assistant_daily_suggestions` | `made`, `accepted`, `refused`, `refusedAnotherTime`, `refusedNotUseful`, `expired`, `superseded`; later `done`, `failed`, `notMade` (model or calendar failed) |
| H3 | `assistant_daily_turns` | by `origin` (`owner`, `event`, `suggestion`, `brief`): `answered`, `limited`, `failed`, `refused`, `p50Ms`, `p95Ms`, `tokens` |
| H4 | `assistant_daily_actions` | by `domain` and `level`: `asked`, `allowed`, `denied`, `done`, `failed` |

Hook points: `consentMetrics` is already called where a question is asked,
answered, expired, superseded and replayed. `CallSubject` gains the `origin`
that `pending_calls` already stores. Turns: `turn finished` / `turn failed` of
`src/agent/service.ts`. Suggestions: `recordSuggestion` in
`src/agent/turn-worker.ts`.

Definitions, to keep the same everywhere:

- **Message from an owner**: one that starts a turn. A « oui » is an answer to
  a question, not a message.
- **Acceptance rate** = accepted / made, on the day the suggestion was made. A
  second try (`attempt` 1) is a suggestion of its own.
- **Day**: UTC, published once it can no longer change (a question lives a day
  by default): two days later.

## Privacy

- Never: text, title, attendee, e-mail, Matrix id, room id, owner, pending call id.
- With fewer than 5 active owners on a deployment, H1 sends `assistants` and
  `activeOwners` alone, and H2 to H4 are not sent: a total would describe a person.
- **Consent, open question for the DPO**: the « yes » of Chat is in the account
  data, which Harness does not read. H1 to H4 are server aggregates without
  consent.
- `usage_daily` gains a count per owner, inside Harness only. No deletion of
  this table was found in `src/`: give the new columns a retention (30 days proposed).

## Dashboard « Chat — Assistant » (PostHog, project 1)

Split by `deployment`: active owners and messages per day; the suggestion funnel
and refusal reasons; the menu by item; cards shown, answered, closed; turn
failures and p95; actions by application.

## Order

1. Chat: done with D880.
2. Dashboard on the Chat events, once a deployment has that version.
3. DPO: are the server aggregates of Harness fine without the consent of Chat?
4. Harness H1 and H2 (twake-harness#288), then H3 and H4: merged by the Harness
   team.
5. Side service: drop `roomId` and `toRoomId` too, for older and other clients.
6. Broker rights, chart value, deployment: platform team, on request.
7. After four weeks, set targets from the baseline.
