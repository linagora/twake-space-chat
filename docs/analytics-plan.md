# Analytics plan

What product questions the analytics of Twake Chat answer, with which events,
and where to read them. The catalogue of events is `docs/analytics.md`; this
file says what they are for.

Analytics are anonymous (DECISION.md D805): one `distinct_id` is one visit
(30 minutes without an event), and nothing links two visits. Every number is
per visit, per browser (the weekly snapshot) or per deployment, never per
person. Split by `deployment` (`linagora.com` is ng).

The assistant and Twake Harness have their own plan:
`docs/assistant-analytics-plan.md`.

## Questions and their answers

| Question | Measure | Where |
|---|---|---|
| Is Chat used, and more each week? | visits per day; messages, thread replies, reactions, files, calls | Chat — Usage |
| How many DMs, rooms, threads does a visit open? | `room_opened` per visit, by `kind` | Chat — Usage |
| Do people who open Chat write? | funnel `page_viewed` → `room_opened` → `message_sent` (30 min) | Chat — Usage |
| Which features live, which die? | share of visits using each feature event, 7 days | Chat — Usage |
| Who goes to Settings, what do they change? | share of visits with `settings_opened`; change events | Chat — Usage, Chat — Personalization |
| At time T, how many have option A or B? | `settings_snapshot`, one per browser per ISO week, with every option | Chat — Personalization |
| From which browsers, OS, installed app, Twake Space? | `settings_snapshot` (`browser`, `os`, `isInstalled`, `isEmbedded`) | Chat — Personalization |
| Which screen sizes, and which composer on each? | `settings_snapshot` (`viewport`, `screen`, `composerStyle`); `composer_style_changed` (`source`, `viewport`, `screen`) | Chat — Personalization |
| What looks broken? | every `*_failed` with `errorCode`; failure rate of key actions | Chat — Frictions |
| What confuses people? | rage clicks, dialogs left in under 2 s, searches with no result, the same failure 3 times in a visit | Chat — Frictions |
| Is it fast? | p75 of LCP, INP, `room_list`, `room_open` | Chat — Frictions |

## Signals of a bug or a misunderstanding

- **Failures**: every action that can fail has its `*_failed` event with an
  `errorCode`. A code that appears, or a rate that rises after a release.
- **Stuck**: the same `*_failed`, or the same `ui_clicked` target, three times
  or more in one visit.
- **Rage click**: `ui_rage_clicked`, three clicks or more on one control within
  one second: the control did not answer, or did not look like it did.
- **Dialog left at once**: `dialog_left` under 2 s: opened by mistake, or not
  what the person expected.
- **Search with no result**: `messages_searched`, `contacts_searched`,
  `public_rooms_searched` with `resultCount = 0`.
- **Slow**: performance p75 over its budget (LCP 2.5 s, INP 200 ms).

## The weekly snapshot

Changes alone cannot tell the state: analytics started after people had
chosen their options. Once per ISO week, each browser that consented sends
`settings_snapshot` with the current value of every option of Settings ›
Personalization, even when nothing changed. Counting the snapshots of a week
by value gives the share of browsers per option. The unit is the browser:
someone on two browsers counts twice, as the display options are kept per
browser anyway.

## Clients

- **Twake Chat web**: browser, OS, installed or not, inside Twake Space or not,
  from `settings_snapshot` (coarse families, never the user agent).
- **Other Matrix clients** (Element, Twake Flutter…): the web client cannot see
  them. The way that stays anonymous is server side: a weekly count of active
  devices per client family from the user agents Synapse already records
  (`user_ips`), published as one aggregate per deployment, no user id. Not
  built: it needs access to the Synapse database of each deployment.

## Dashboards (PostHog dev, project 1)

- Chat — Usage: https://posthog.dev.twake.lin-saas.com/project/1/dashboard/5
- Chat — Frictions: https://posthog.dev.twake.lin-saas.com/project/1/dashboard/6
- Chat — Personalization: https://posthog.dev.twake.lin-saas.com/project/1/dashboard/7

A report is written every Monday from these dashboards.

## Known data issues

- Before the version of Chat with D805 reaches a deployment, every event there
  has its own `distinct_id`: per-visit numbers are wrong on it until then.
- `messages_searched`, `contacts_searched` and `public_rooms_searched` are sent
  for each settled query while typing (D651), so their counts and their
  « no result » share are inflated.
