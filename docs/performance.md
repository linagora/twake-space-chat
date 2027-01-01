# Performance budgets

What the app must not exceed, and how it is measured. Every budget is a test
that fails on a regression; the ceilings are the measures of the reference
machine times 1.5. The time budgets of the e2e suite (`perf.e2e.ts`,
`perf-thread-send.e2e.ts`) are checked on a developer machine only: on the
CI runner (`CI` set) the tests run and log their measures, without the
ceilings, as that runner is 2 to 7 times slower (D409).

Reference machine: Apple M5, 32 GB, Chromium of the e2e suite, the stack of
`e2e/docker` on the same machine (Synapse, Postgres, ToM, LiveKit, dev
server). Measures of 2026-10-06.

## Size of the first page

`npm run budget` (`scripts/budget.mjs`): the JavaScript of the first page,
before sign-in, and the crypto WASM after it. See `docs/release.md`.

## The first room opened

The first room after a load paid 0.5 – 2 s of style work (emotion, `useSlot`)
for what was closed. Menus and dialogs are built at their first opening
(`ds/useOpenedOnce`), a room without a call mounts no call view, and the call
view, poll, Create pages, viewers and emoji picker are chunks of
`ui/lazyPanels.tsx`, fetched on idle. Initial JavaScript: 906 → 900 kB
gzip (DECISION.md D534). Do not import those modules elsewhere.
twake-mui is read as free of side effects (`rsbuild.config.ts`), or every
component its index names would ship: 642 → 556 kB gzip (DECISION.md D649).
## Fonts and compression

Inter is a woff2 (344 kB, was an 859 kB TTF), preloaded in `index.html`,
cached 30 days. `npm run build` writes a `.gz` (level 9) next to each text
file (`scripts/precompress.mjs`) and nginx serves it with `gzip_static`; the
rest is gzipped on the fly at level 6.

The nginx image has no brotli module, so the same script writes the brotli
files (level 11) of `/static/` and `/assets/mediapipe/` under `dist/br/`, and
`docker/nginx/default.conf` sends there a client that accepts `br`. It adds
30 s to the build, most of it for the wasm. The bytes, then a cold load of the
production build, account `perf` (318 rooms), 10 Mbit/s shared and 40 ms per
request for the files of the app, 80 ms per request to Synapse, HTTP/1.1,
8 alternated loads, median and range (2026-12-31):

| | gzip | brotli |
| --- | --- | --- |
| Initial JavaScript | 681 kB | 555 kB |
| Crypto wasm | 2 058 kB | 1 408 kB |
| First paint, signed in | 908 ms (884–968) | 796 ms (776–808) |
| Sign-in form, signed out | 1 392 ms (1 354–1 514) | 1 250 ms (1 192–1 274) |
| First room | 4 887 ms (4 734–5 136) | 4 148 ms (4 092–4 246) |

## What a session starts with

The shared worker loads its chunks one after the other (`importScripts`), and
the crypto wasm last, once the homeserver has answered `whoami`: on a cold load
at 10 Mbit/s the link stayed mostly idle for half a second before its largest
file. The build now lists these files in `index.html`
(`<meta name="twake-chat:worker-files">`, `rsbuild.config.ts`), and a page about
to start an account (a device kept from a sign-in, the return from the SSO, a
frame) fetches them together into the HTTP cache as soon as its own scripts
have run (`adapters/browser/workerFiles.ts`), once per build: a reload has them
in the cache. The sign-in page fetches none of them. The image of the splash is
preloaded, or it would wait behind them.

Same bench as above, 8 alternated cold loads:

| | Before | After |
| --- | --- | --- |
| First paint | 812 ms (792–868) | 772 ms (752–860) |
| Session ready | 3 185 ms (3 132–3 264) | 2 596 ms (2 567–2 699) |
| First room | 4 325 ms (4 145–4 481) | 3 704 ms (3 563–4 317) |

## What the first page holds

`main.tsx` and the session, the theme, the splash and the sign-in page. The
screens of a signed-in account are one chunk (`ui/SignedIn.tsx`), asked for by
the first scripts when an account is about to start, beside the files of the
worker. The first page imports it through `ui/signedInPanel.tsx`, never through
`ui/lazyPanels.tsx`: with the panels reachable from the first page, what they
share with the screens split into forty small files, and the first room came no
sooner. The state read from a component by the first page has a file of its own
(`miniVideo.ts`, `languageWithoutAccount.ts`), and `date-fns` with its seven locales, brought by the unused
`f` of `twake-i18n`, is left out (`rsbuild.config.ts`).

Same bench, 8 alternated cold loads:

| | Before | After |
| --- | --- | --- |
| Initial JavaScript, gzip (328 kB once merged with the tab of Teams) | 682 kB | 325 kB |
| Initial JavaScript, brotli | 555 kB | 276 kB |
| First paint, signed in | 780 ms (764–792) | 520 ms (504–524) |
| Sign-in form, signed out | 1 303 ms (1 260–1 322) | 1 056 ms (992–1 090) |
| First room | 3 702 ms (3 624–3 811) | 3 612 ms (3 534–3 701) |

The three changes together (brotli, the files of the worker, this one), same
bench: first paint 908 → 500 ms, sign-in form 1 377 → 1 019 ms, first room
4 897 → 3 589 ms. On a reload with a warm cache (12 alternated), the session
and the first room are within the noise: 907 → 937 ms and 1 893 → 1 931 ms.

## Memory of the media

A video is not downloaded when it is shown: the message holds its still (the
small `thumbnail_url` or `thumbnail_file`, decrypted in an encrypted room), the
duration and a play button, and the file is fetched at the first press on
play, mini player, expand or full screen. Images, voice messages and avatars
are fetched when shown. Each file lives as a blob URL in a react-query entry
(`media` keys) that stays 5 minutes after the last screen using it
(`MEDIA_GC_MS`); when the entry is dropped its URL is revoked
(`revokeMediaUrls`), unless the corner player plays it. The shared worker
keeps no copy of a download and hands its buffer to the tab (transfer, not
copy; `rpc.ts`). Before D525 every blob lived for the whole session: a room
of many videos could hold more than a gigabyte.

In an unencrypted room the video is not downloaded by the page at all: its
`<video src>` is the homeserver media URL and the service worker
(`public/push-sw.js`, rules in `public/media-auth.js`) adds the token, so the
browser streams it with its own media cache. Since D528 the same holds for unencrypted
images (not SVG) and avatars: the `<img src>` is the media URL, with
`loading="lazy"` and `decoding="async"`. Encrypted media (decrypted in the
page) keep the blob path. Without a controlling worker, or when the URL fails
(a capture listener notes the failed `<img>`, `mediaWorker.ts`), the media is
downloaded as before. Avatars ask two thumbnail sizes only (96 px up to 48,
320 px above, `avatarThumbnailSize`), so a person is fetched once for the
lists and the messages. The worker keeps thumbnails (not full downloads) in the
Cache API (`twake-chat.thumbnails:<userId>`): cache first, keyed by URL without the
token, 300 entries of at most 160 kB (48 MB), oldest out, cleared by
`forgetAccount` for that account only. One store per account, never shared:
the page hands the worker its user id with the token, the worker opens the
store of the account whose token it adds, and caches nothing for an origin
without a known account. `img-src` of the
CSP names the homeserver. Synapse
(1.163) does not answer `Range` on media: it sends the whole file with a 200,
so a seek past the buffered part waits for the download.

Audit of 2026-10-30 (measures on chat-ng, 26 findings ranked):
`docs/research/perf-audit-2026-10-30.md`. On that account a room switch
took 0 to 51 ms of long tasks.

## Memory of a call

A call on a bare LiveKit page takes 445 MB in the whole browser: that is the
floor (D580). What Chat adds must not grow with the account: a screen around a
call follows its members (`useCallUpdates`), and only the call follows its media
(`useCallMediaUpdates`), or each change of speaker redraws the room list.

## Time to the room list on a reload

`e2e/tests/perf.e2e.ts`: the mark `twake-chat:room-list` on the demo
account (a handful of rooms), after a reload. Budget 3 000 ms.

Two marks before it (`src/app/startMarks.ts`) split that time in three, sent
with `room_list` as `performance_measured`: `twake-chat:accounts-started` ends
`accounts_start`, `twake-chat:session-ready` ends `sso_wait` (the wait for the
Twake SSO, D511), the room list ends `first_rooms`. The sync starts while the
SSO is waited for: `first_rooms` is what is left of it.

Measured on production (87 rooms), a reload took about 5.4 s to the first
rows: page and OIDC about 1 s, then the worker (crypto and the first sliding
sync, 1 to 3.7 s on the server), the sync `ready` at 3.6 s, and the rows only
at 5.4 s. In the worker `fetchRoomList` answers in 3 to 4 ms; the 1.8 s gap
was the first read of the address book, which ran only after `ready` and
which the list awaited (ToM `/_twake/addressbook` took 1.7 s, and a request
times out at 15 s).

What changed (the room list shows without waiting for contact names):

- The names are read when the ChatApp is created, in parallel with the crypto
  and the sync, kept on the device (`twake-chat.contact-names:<account>`) and
  served at once on the next reload. Without a kept copy (first sign-in), the
  list and the chat view wait for them 300 ms at most
  (`FIRST_NAMES_WAIT_MS`), then answer with Matrix names; `LiveUpdates` reads
  the rooms and chat views again when the names land.
- The names ask ToM for the contacts of the user alone
  (`/_twake/addressbook?personal=true`), without reading the organisation; the
  contacts screen and the other lists read the whole book (D546).
- The list widens by itself after the first response, 100 rooms per step
  (about 0.4 to 0.6 s and 820 KB each on 300 local rooms), one step at a time,
  250 ms apart and never while a room is opening, up to 500 rooms
  (`ROOM_LIST_AUTO_MAX`); past that, scrolling 80 % of the list, or its footer coming into view,
  widens it. The first paint waits for none of it. The skeleton stays until
  the first rooms are in, and a footer under the list says how many are still
  loading. Not measured: the cost of decrypting the previews of each step on
  an encrypted account.

### The last known list, until the first sync

Until the sync answered, a reload showed a splash, then a skeleton. The last
list drawn (names, avatars, order; no count, time nor preview, D972) now stands
there, in the place of the live rows, which take over without a move. Production
images, account `perf`, 9 reloads per image, alternated, median (min to max), in
ms (2026-12-31):

| Reload                               | Before                 | After                  |
| ------------------------------------ | ---------------------- | ---------------------- |
| First known row, 80 ms per request   | 1 961 (1 607 to 2 110) | 310 (246 to 406)       |
| Live list, 80 ms                     | 1 934 (1 588 to 2 082) | 1 910 (1 441 to 2 170) |
| First known row, no added latency    | 750 (638 to 1 129)     | 287 (186 to 378)       |
| Live list, no added latency          | 733 (628 to 1 121)     | 790 (645 to 1 270)     |
| Layout shift, 80 ms                  | 0.039                  | 0.006                  |

A second round gives 1 825 → 280 and 916 → 312 for the first known row, 1 802 →
1 834 and 907 → 931 for the live list. With no latency the live list may come 20
to 60 ms later: the worker starts while the page draws. The rows, a chunk apart,
are only those that fit the window, and are moved to the live list, not drawn
twice.

### The parents of the relations

For a reaction, an edit or a poll answer whose parent is not loaded,
matrix-js-sdk 43 asks the parent, one after the other, and the room list waits
for all of them. `prefetchRelationParents` starts these requests together when
the response arrives. Production images, account `perf` (318 rooms), 4 reloads
per series, two series per image, alternated, median of each series
(2026-12-03). The latency is added to every request to Synapse:

| Reload                         | Before           | After            |
| ------------------------------ | ---------------- | ---------------- |
| First row, 80 ms per request   | 7 786 / 7 679 ms | 2 420 / 2 511 ms |
| All the rooms, 80 ms           | 9 553 / 9 489 ms | 4 185 / 4 238 ms |
| First row, no added latency    | 956 / 987 ms     | 502 / 471 ms     |

The event requests stay the same in number: 53 / 53 before, 53 / 51 after.
Not measured: how many such parents a real account has, which sets its gain.

## Time to send a message

Two measures of the page, in DevTools (Performance, Timings) or the
console (`performance.getEntriesByType('measure')`), for a message sent
from the composer of a room (`src/ui/sendTiming.ts`):
`twake-chat:send-shown` from Enter to its bubble on screen, and
`twake-chat:send-sent` to its bubble marked sent by the server. Their
difference is the round trip to the homeserver.

## Time to open a room, and the Web Vitals

`twake-chat:room-open` (DevTools, Performance, Timings; `src/ui/roomOpenTiming.ts`)
runs from the first render of the route naming a room (mark
`twake-chat:room-open-start`) to the commit that shows its first message or
its empty state (`ChatPane`). Only the last one is kept. It is the number
the « Main thread of a room switch » row below still lacks.

With the analytics consent, `performance_measured` carries it to the
server, with the Web Vitals (INP, LCP, CLS, FCP, TTFB, from the
`web-vitals` package, loaded after the first paint) and `room_list` with its
three durations (`accounts_start`, `sso_wait`, `first_rooms`). One
room opening in 10 is sent (`sampleRate: 10`; multiply the count by it),
the rest once per page. Every measure carries `isEmbedded`: read the speed of
Chat alone and of Chat framed apart. The room switch and the filters are React
transitions: the router sets its location in `startTransition`, and the
room list and the quick switcher read their field through
`useDeferredValue`.

## The first response of the sync

The LCP of a signed-in reload is the first message, so the first response of
the sliding sync: the page itself paints in about 500 ms on chat-ng (cold,
anonymous). That request asked for 100 rooms with 20 messages each, and not
for the room on screen, which the page only names once it is `ready`. It now
asks for 30 rooms and the open room (D559); the list widens by itself after it.

Measured on the large account (302 rooms, the e2e stack, production build,
headless, 2 × 5 reloads per build, median per series), to the first message
on screen:

| Room opened by the URL | Before | After |
| ---------------------- | ------------ | ---------- |
| Recent | 1.31–1.85 s | 0.60–0.74 s |
| Far past the window | 1.09–1.83 s | 0.63–0.70 s |

On the real homeserver (`matrix.linagora.com`, an account of 94 rooms, without
VPN, 4 alternated requests, without the `to_device` and `e2ee` extensions), the
request alone: `[0, 99]` 1.0 to 5.2 s and 1 613 KB; `[0, 29]` and a room past
the window 0.57 to 1.54 s and 615 KB.

Raw request on the same stack: 110 ms and 592 KB for `[0, 99]`, 30 ms and
199 KB for `[0, 19]`: on this stack most of the time was the client reading
the response. Not measured: the same reload on production with the Twake SSO
frame, which `ready` also waits for (D511, 3 s at most).

`public/preconnect.js` opens the connections to the homeserver and the SSO
(`preconnect`, `dns-prefetch`) from the runtime configuration, before the
bundle runs. The service worker routes navigations to the network
(`addRoutes`), so that it does not wake for a page.

### The requests before the first sync

On a reload, whoami waited for a worker still loading, the well-known for
whoami, then the crypto WASM, `/keys/query`, `/versions` and the push rules
came one after the other. Now:

- The worker loads beside `config.json` (`main.tsx`), and whoami and the
  well-known are asked beside its first answer (`validOthers`). An account still
  starts only once both the worker and whoami have answered.
- Meanwhile the worker gets the WASM, `/versions`, the push rules and the
  published keys of the device (`earlyAnswers.ts`). Only a good answer is used: a
  401 or a failure is asked again by the client, and an early `/keys/query`
  may only confirm the keys, never say that they diverged (D282).

Account `perf` (318 rooms), minified build served as in production, reload,
alternated, median (min-max), 2026-12-31:

| Room list on screen             | n  | Before                 | After                  |
| ---------------------------------- | -- | ---------------------- | ---------------------- |
| Side by side, 80 ms                | 11 | 1 801 (1 375-1 913) ms | 1 634 (1 347-1 738) ms |
| Then early answers, 80 ms          | 11 | 1 666 (1 332-1 921) ms | 1 147 (888-1 327) ms   |
| Both, 80 ms                        | 11 | 1 756 (1 398-1 907) ms | 1 119 (994-1 223) ms   |
| Early, 80 ms, no `SharedWorker`    | 7  | 1 527 (1 334-1 771) ms | 1 264 (1 040-1 379) ms |
| First message of a room, both, 80 ms | 9 | 2 073 (1 806-2 255) ms | 1 410 (1 042-1 640) ms |
| Both, no added latency             | 11 | 881 (721-1 614) ms     | 928 (708-1 592) ms     |

Without latency nothing is gained: the difference is within the noise. What is
left after the first response waits for no request: about 110 ms of worker,
45 ms of reads by the page and 130 ms of React for the rows (readable build).

## The room list of a large account

Up to 500 rows are mounted (D527). `RoomRow` carries `content-visibility:
auto` with an intrinsic size (56 px, 44 px compact or in a space), as the
message bubbles do: the browser neither lays out nor paints the rows far from
the view, and find-in-page, keyboard focus and the list semantics stay. A
WebKit that knows `content-visibility` but not `anchor-name` (Safari 18.3.1)
puts the remembered size back without the page zoom, which makes the list jump
at 85 %: `ds/skipOffScreen` skips nothing there. The
avatar of a row (`DeferredAvatar`) shows the initials until the row is within
one screen of the scroll container (`useNearViewport`, one shared
`IntersectionObserver` per container); only then does it fetch its picture and,
for a direct room, its presence, and it keeps them. A virtualiser
(`@tanstack/react-virtual`) was left out: it would take over focus, scroll to
the active row, find-in-page and the 80 % load, for a cost that these two
changes already cut; reconsider if the production benchmark with 500 rows
still shows mounting (React commit) as the main cost.

Estimate for 500 rows with a picture each: about 15 avatar downloads and
presence reads at mount (one screen of rows plus one screen of margin)
instead of 500; layout and paint of about 30 rows instead of 500. To verify on
the production image.

Drawing the rows (2026-12-31): the list is one component from the home to a
room, so the first room opened does not draw it again; the « … » of a row is
a bare button until the pointer or the focus is on the row; the rows below
the first screen come in a second render that any input interrupts
(`RoomListRow isFar`), each keeping its place meanwhile; the look of a row is
a class written once per theme (`ds/SxClasses`), not an `sx` read at every
row. Account of 320 rooms, production build, alternated, median of 5 (10 for
« All »):

| Room list                              | Before | After  |
| -------------------------------------- | ------ | ------ |
| First room opened from the home        | 556 ms | 186 ms |
| Back to « All », first rows painted    | 310 ms | 39 ms  |
| Back to « All », the 320 rows drawn    | 311 ms | 118 ms |
| Back to « All », long tasks            | 292 ms | 0 ms   |
| Reload until 320 rows, long tasks      | 570 ms | 214 ms |
| Reload until 320 rows, JavaScript      | 812 ms | 569 ms |

A switch between two rooms already seen did not change beyond the noise.

## Every e2e run measures the performance

`e2e/scripts/run.sh [files / options]` (`npm test` in `e2e/`) runs the
requested tests, then always `--tag perf --workers 1` alone on the machine
with `PERF_RECORD=1`, then `scripts/perf-report.mjs`. The perf tests record
`{name, value, unit}` lines in `e2e/.e2e/perf/current.jsonl`
(`tests/perfRecord.ts`). The room open, long tasks, heap and JavaScript loaded
are measured inside the page (rAF, `PerformanceObserver`, `performance.memory`,
resource timing), not through the round trips of the driver; a room open is
repeated 3 times in its test (from another room) and the median is recorded.

The report adds one line `{date, commit, host, measures}` to
`e2e/.e2e/perf/history.jsonl` and compares each measure with the median of the
last 5 runs of the same machine (`os.hostname()`, or `ci:<runner name>`).
`e2e/perf-baseline.json` stands in only while that machine has fewer than 3
runs and only if the baseline names the same machine; on another machine (a CI
runner with no history yet) the report shows the table and never fails. A
regression is a measure worse than its reference by more than
`PERF_TOLERANCE` (25 % by default, plus a floor per unit: 10 ms, 2 MB, 5 kB)
on two runs in a row: one noisy run fails nothing. The nightly keeps the
history across nights (cache) and uploads `e2e/.e2e/perf/` (90 days).

Measures that drift with the stack, not with the code, are marked
`(stack-dependent)` in the table and never fail: the encrypted room
(`encrypted_first_read`, `encrypted_first_page_read`, `heap_encrypted`) adds a
device to the account at every run. Judge them on a fresh stack
(`stop.sh`, then `start.sh`).

The ceilings of `perf-large.e2e.ts` are those of the production image: they
apply only with `E2E_APP_URL` (`scripts/e2e-image.sh`). On the dev server the
measure is logged and recorded without its ceiling, as with `CI` (D409). The
ceilings of the production image are not loosened.

To refresh the fallback baseline after a wanted change: run
`scripts/run.sh --tag perf` on a quiet machine on the seeded stack
(`SEED_LARGE=1 scripts/start.sh`, `node scripts/seed-empty-window.mjs`) and
write `host` and the measures of a typical line of `history.jsonl` into
`perf-baseline.json`.

## A large account: 300 rooms, 5 000 messages

`e2e/tests/perf-large.e2e.ts` (tag `perf`), on the account `perf` seeded by
`e2e/scripts/seed-large.mjs` (a space of 300 channels, one with 5 000
messages; 47 s on the reference machine) and `seed-large-encrypted.mjs` (an
encrypted room of 5 000 messages sent by a throwaway device, every session
in the key backup, the recovery key at ToM as the app keeps it; 85 s). The
tests skip themselves when that account is not there; the suite runs them
when it is (about 50 s):

```bash
cd e2e && node scripts/seed-large.mjs && node scripts/seed-large-encrypted.mjs
# or SEED_LARGE=1 scripts/start.sh
npx e2e run perf-large                  # or --tag perf
```

Past 100 rooms, the client also reads the room index once after the first
response (D503): on the stack, 2 000 rooms make 436 kB in 1.1 to 2.6 s, in
the background, after the first page of the list.

| Budget | Measure | Reference | Ceiling |
| --- | --- | --- | --- |
| Room list, first sign-in | mark `twake-chat:room-list` from the navigation (the first sliding-sync page: 30 rooms, `FIRST_WINDOW_END = 29`) | 653 ms | 1 000 ms |
| Every room on screen | scrolling the list to its end, pages of 100 | 3 283 ms more | 5 000 ms |
| JS heap after 10 s at rest | `performance.memory.usedJSHeapSize` | 125 MB | 190 MB |
| Main thread at rest, 5 s | long tasks (> 50 ms) added up; the lag of a 50 ms timer is logged | 0 ms (lag 34 ms) | 100 ms |
| Main thread of a room switch | six switches between rows of the list, long tasks (> 50 ms) added up, per switch | not measured yet (0.6.2: 85 to 185 ms) | 50 ms |
| A page of history, ten pages back | « Load earlier messages », 30 messages, until they show | 174 → 390 ms | 750 ms |
| Search in the 5 000-message room | from the click to the first result, over the 320 messages read | 144 ms | 1 000 ms |
| Encrypted room on a new device, first message read | from the click on the room, the device unlocked with the key of ToM a moment before | 240 ms | 1 000 ms |
| Encrypted room on a new device, the 20 messages of the sync read | same start, until nothing is left unreadable | 492 ms | 1 500 ms |
| JS heap after that, and a page of history read | `performance.memory.usedJSHeapSize` | 111 MB | 170 MB |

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

Fixed (2026-12-31): every loaded message rendered again at each page once more.
The actions of the messages (`actionsFor`) were new at each render of the pane:
one callback of `useDriveSaves` followed a query key, an array made at each
render. The names of the contacts, a `Map` react-query never finds equal, did
the same at each read. Production builds, « Perf 5000 », scrolled up 12 steps,
page by page in turn with `main`, median of 3 runs (min – max):

| Per page of 30 messages | Before | After |
| --- | --- | --- |
| Main thread, 500 to 800 messages loaded | 2 796 ms (2 660 – 3 130) | 173 ms (151 – 211) |
| Longest task, 500 to 800 loaded | 1 545 ms (1 280 – 1 567) | 79 ms (79 – 83) |
| Slowest frame of the run | 1 585 ms (1 504 – 1 595) | 175 ms (127 – 198) |

`ChatPane.renderCost.spec.tsx` counts the bubbles each change draws.

A bubble reads no router hook (`messageAddress.tsx`): `Routes` gives its context
a new value each time the screen renders, so a message in any other room drew
every bubble of the open one. With 350 messages loaded, one message in another
room, 6 per build: 383 ms of script (339 – 537) before, 51 ms (43 – 55) after.

`ImageAlbum` is memoised on the messages it holds, grouped again at each render.
« Perf media », the long tasks of its first page back, 4 runs: 1 006 ms
(771 – 1 063) before, 141 ms (135 – 151) after.

Fixed (#889): every room switch and every message drew every row of the
room list again, most of the time spent in the styles of the rows. The same
two causes: `roomListQuery` keeps the identity of every unchanged room
(`keepUnchangedRooms`), and `RoomListRow` is memoised, its handlers one
object for the whole list. A switch draws the two rows it changes, a message
the row of its room.

Limits of the method:

- No CDP from the e2e framework: the heap comes from the non-standard
  `performance.memory` of Chrome, the CPU from the Long Tasks API inside the
  page, not from the process. The ceilings of the two fastest measures
  (search, room list) are rounded up past 1.5 times, for the noise of a CI.
- The search runs on what the device holds of the room (the sliding sync
  window and the pages the user went back to), as in the app: ten pages,
  not the 5 000 messages.
- The encrypted room measures what a new device pays to read a room whose
  keys are in the backup (the key of each session is fetched when a message
  that needs it is shown; the whole backup is restored in the background),
  not the decryption of 5 000 messages at once: the device reads the 20 of
  the sync, then a page at a time, as a user does.

Fixed (2026-10-06) while measuring: with sliding sync the SDK decrypts by
itself only the last event of a room and those past the read receipt; the
other messages of an encrypted room stayed as empty bubbles until something
else made them decrypt. `MatrixChatRepository` now asks for the decryption
of every message it serves (`decryptEventIfNeeded`), tells the screen when
one is read (`MatrixEventEvent.Decrypted`), and a message still encrypted
shows as « cannot be read yet » rather than empty.

## What a sync refetches

A change of the client carries its room and its kind (DECISION.md D537):
a typing, a receipt or a message in room B leaves the chat view, the threads
and the members of the open room A alone; the room list is read again once
per burst, and once a second at most for typing. A change without a room is
read as `all`, which refetches every query that follows the sync, as before.
The readers of a message are computed in one pass per read (a bisection per
member over the live timeline, `makeIsReadByOthers`), the quotes and polls
use one index per read (`makeReadLookup`), and the search index writes the
messages of 100 ms together.

### One room changes, one room is read

The worker keeps the row of each room (`RoomRows`) and reads again only the
rooms a change names; the page keeps the rows it has (`keepRoomList`) and asks
for what changed since (`fetchRoomListChanges`). A new input of a row (an
account data, a timer, another room) must drop it: add it to `accountInputs`,
`roomInputs`, `nextCallTurn` or `MatrixChatRepository`, and to
`roomListChanges.properties.spec.ts`, which compares the rows with a full read
after random changes. `fetchRoomList` of the worker is that full read.

Account `perf` (318 rooms), minified builds, alternated, median [min-max] of
the CPU samples of a trace (2026-12-31):

| Measure                                      | Before             | After              |
| -------------------------------------------- | ------------------ | ------------------ |
| Answers of the worker, per message received  | 367 kB             | 2 kB               |
| Answers of the worker, per room opened       | 681 kB             | 36 kB              |
| Worker, per message received (4 × 13)        | 38 ms [29-48]      | 11 ms [8-16]       |
| Worker, six pages of history (3 runs)        | 368 ms [358-424]   | 105 ms [84-134]    |
| Worker, per room opened (4 × 5)              | 51 ms [42-74]      | 28 ms [19-40]      |
| Worker, a reload (5 runs)                    | 567 ms [543-891]   | 531 ms [514-784]   |
| From the send to the row (52 messages)       | 326 ms [272-548]   | 294 ms [264-618]   |

The JavaScript of the page did not change beyond the noise in any of them.


## A jump to a message far back

A pin, a search result or a link (`?event=`) to a message not loaded is
fetched with one `/context`, plus one `/messages` below it when the window
does not fill the screen (DECISION.md D605). Bench of the production image,
headless, 5 runs per case, clear and encrypted, client in the shared worker
and in the page (2026-11-06):

| Pin              | Before                           | After                      |
| ---------------- | -------------------------------- | -------------------------- |
| 100 events back  | 232 to 356 ms, 3 `/messages`     | 87 to 107 ms, 2 requests   |
| 1 500 back       | never shown, 10 `/messages`, 30 s | 92 to 113 ms, 2 requests  |
| 5 000 back       | never shown, 10 `/messages`, 30 s | 94 to 118 ms, 2 requests  |
| 10 jumps, heap   | 178 to 1 155 MB                  | 72 to 78 MB                |

« Jump to latest » goes back to the live timeline in about 45 ms, with no
request. Scrolling down by hand from 5 000 messages back to the live ones
loads every page on the way (166 `/messages`, about 2.5 GB of heap), as
scrolling up does: the list is not windowed. `tests/perf-pin-jump.e2e.ts`
(tag `perf`) checks 1 500 ms and a heap under 190 MB at the latest view.

« Jump to the beginning » asks for the first message once. Before, the Effect
of `useDateJump` asked again at every render until React had taken the date
out of the address, about 5 s later. Production images, a room of 5 000
messages, 8 jumps each, alternated (2026-12-03): 5 251 to 5 335 ms before, 130
to 189 ms after. Four jumps read in the log of Synapse after the change: four
requests for the first message and four for the page after it; before, close
to 300 per jump. The way back and the memory kept (#1357) were not measured
again.

## The first opening of a panel

`React.lazy` suspends at its first render even when the chunk is loaded, and
React then keeps the fallback about 300 ms. `ui/lazyPanels.tsx` draws a panel
whose chunk is there directly. Production images, alternated, 10 openings each,
median (2026-12-03):

| First opening in the page | Before | After |
| ------------------------- | ------ | ----- |
| Emoji picker              | 345 ms | 54 ms |
| Poll dialog               | 332 ms | 32 ms |

## The layout shift of a reload in a room

Reloading on `/rooms/:id`, the composer showed, went away while the room was
awaited, then came back with the messages: the conversation jumped twice by
120 px. It now keeps its place, disabled, under the skeleton. Production
images, two rounds, with and without 80 ms per request, sum of the layout
shifts up to 5 s after the first message (2026-12-03, good is under 0.1):

| Reload in           | Before         | After          |
| ------------------- | -------------- | -------------- |
| A text room (three) | 0.183 to 0.208 | 0.098 to 0.117 |
| A room of images    | 0.475 to 0.508 | 0.462 to 0.505 |

What is left in a text room is the skeleton replaced by the messages. In the
room of images it is the album (an entry of 0.29), not touched.

## Every action, under load

`scripts/perf-bench/` times every page and action of the app in a real
browser while a load generator writes to the Synapse of the e2e stack. One
row per user action (calls, mean, p99, long tasks, failures), at three
levels: idle, a load the server holds, a load that saturates it. Thresholds
as in a twake-hotspot run: mean ≤ 500 ms, p99 ≤ 2 s.

```bash
SEED_LARGE=1 e2e/scripts/start.sh        # the stack, with the account `perf`
node scripts/perf-bench/seed.mjs         # 100 load accounts, load rooms, media room
# the production image on :3100 (e2e/scripts/e2e-image.sh), then:
LEVELS="held:60:6 saturated:100:20" scripts/perf-bench/run.sh
node scripts/perf-bench/seed.mjs --clean # the account `perf` leaves what was added
```

- `bench.mjs` signs in once as `perf` and runs `scenarios/*.mjs`. A measure
  is taken in the page: the clock starts at the timestamp of the real
  pointer or key event and stops at the painted frame where the result shows
  (`measure` of `lib.mjs`). Never the latency of the driver. A scenario that
  cannot run on the stack keeps its row, with the reason (`skip`).
- `load.mjs` is an open loop: N accounts in a sliding sync long poll, and
  actions fired at a fixed rate whatever is still in flight. A level is
  valid when 95 % of what was fired was answered, with at most 1 % of
  failures; the report gives the rate delivered.
- `run.sh` runs the load in a container of the Docker network of the stack.
  From the host, a high rate goes through the port forwards of the Docker VM
  and measures them, not Synapse (and Colima loses them at 150 requests/s).
- `report.mjs` writes `results/report.md`: the levels, the server-side
  actions, then one table per area. A row measured while the machine load
  (1 min) was above `BENCH_MAX_LOAD` is flagged, never dropped.
  `report.mjs <before> <after>` writes `compare.md` instead: before → after per
  action and level (mean, p99, failures); under 20 % or 30 ms is « unchanged ».
  `--no-write` only prints.
- Flags of `bench.mjs`: `--resume` skips the scenarios already in
  `<out>/<level>.jsonl` (`RESUME=1 run.sh` does the same and keeps the files);
  `BENCH_MAX_LOAD` (default 12) makes a scenario wait up to 5 min for the load
  average to fall below it; `BENCH_SCENARIO_TIMEOUT_MS` (default 10 min) ends a
  scenario that hangs. A failed `reset` writes a `resetFailed` row and does
  not fail the run. The log says why the pass ended (exception, signal, exit
  code). « First opening in the page » scenarios reload the page before each
  run (`ctx.newPageLoad`, which waits for the idle prefetch of the lazy chunks).

Limits: Synapse, the generator and Chromium share one machine, so the
saturated level also measures the machine; the Matrix client runs in a
shared worker the page cannot see; with 10 runs the p99 is the maximum; the
call scenarios time the stage and the own tile, not the media.
