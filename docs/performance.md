# Performance budgets

What the app must not exceed, and how it is measured. Every budget is a test
that fails on a regression; the ceilings are the measures of the reference
machine times 1.5, so that a slower CI passes and a real regression does not.

Reference machine: Apple M5, 32 GB, Chromium of the e2e suite, the stack of
`e2e/docker` on the same machine (Synapse, Postgres, ToM, LiveKit, dev
server). Measures of 2026-10-06.

## Size of the first page

`npm run budget` (`scripts/budget.mjs`): the JavaScript of the first page,
before sign-in, and the crypto WASM after it. See `docs/release.md`.

## Time to the room list on a reload

`e2e/tests/perf.e2e.ts`: the mark `twake-chat:room-list` on the demo
account (a handful of rooms), after a reload. Budget 3 000 ms.

## A large account: 300 rooms, 5 000 messages

`e2e/tests/perf-large.e2e.ts` (tag `perf`), on the account `perf` seeded by
`e2e/scripts/seed-large.mjs` (a space of 300 channels, one with 5 000
messages; 47 s on the reference machine). The tests skip themselves when
that account is not there; the suite runs them when it is (about 45 s):

```bash
cd e2e && node scripts/seed-large.mjs   # once, or SEED_LARGE=1 scripts/start.sh
npx e2e run perf-large                  # or --tag perf
```

| Budget | Measure | Reference | Ceiling |
| --- | --- | --- | --- |
| Room list, first sign-in | mark `twake-chat:room-list` from the navigation (the first page of 100 rooms) | 653 ms | 1 000 ms |
| Every room on screen | scrolling the list to its end, pages of 100 | 3 283 ms more | 5 000 ms |
| JS heap after 10 s at rest | `performance.memory.usedJSHeapSize` | 125 MB | 190 MB |
| Main thread at rest, 5 s | long tasks (> 50 ms) added up; the lag of a 50 ms timer is logged | 0 ms (lag 34 ms) | 100 ms |
| A page of history, ten pages back | « Load earlier messages », 30 messages, until they show | 174 → 390 ms | 750 ms |
| Search in the 5 000-message room | from the click to the first result, over the 320 messages read | 144 ms | 1 000 ms |

Fixed (2026-10-06): a page of history used to cost more the deeper it went
(206 ms for the first, 1 036 ms for the tenth), because every loaded
message rendered again at each page: the query shared its data by position,
and a page of older messages shifts every position. `chatViewQuery` now
keeps the identity of every unchanged message (`keepUnchangedMessages`),
`MessageItem` is memoised and its actions are cached per message: a page
renders its thirty messages, not the hundreds already there. The data layer
is not the cost (`fetchChatView` takes about 1 ms for 320 messages). What
remains grows with the DOM (layout of a longer list): virtualising the
timeline would remove it, not needed under the budget.

Limits of the method:

- No CDP from the e2e framework: the heap comes from the non-standard
  `performance.memory` of Chrome, the CPU from the Long Tasks API inside the
  page, not from the process. The ceilings of the two fastest measures
  (search, room list) are rounded up past 1.5 times, for the noise of a CI.
- The search runs on what the device holds of the room (the sliding sync
  window and the pages the user went back to), as in the app: ten pages,
  not the 5 000 messages.
- The big room is not encrypted: a script cannot share its keys with the
  browser device that reads it. The cost of decrypting 5 000 messages on a
  first sync is not measured.
