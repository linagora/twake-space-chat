# Performance audit, 2026-10-30

Asked by Clément: load time, requests, async work, visual and data loading,
storage, best practices; some conversations and the first load are slow.

Method: measures on chat-ng.linagora.com (real account, ~100 rooms, Chrome on
an M5, fibre), a production build of `origin/main` (39806013), and a reading
of the code in three areas (start, opening a room, cache and rendering). The
claims that carry the ranking were checked by hand in the code. The e2e stack
was not started (`perf-large` not run).

The deployed ng build is slightly behind main (`index.b10134de86.js` there,
`index.c5fd7ff0d7.js` here; the vendor chunks are identical): D518, D525 and
D526 may be missing there. The causes below are all present in main.

## Measures

| What | Measure | Budget |
| --- | --- | --- |
| HTML first byte / FCP (reload) | 113 ms / 264 ms | — |
| Room list on screen (`twake-chat:room-list`), reload | **4 154 – 4 360 ms** | 3 000 ms (demo account) |
| ToM `/_twake/addressbook`, the same page | **2 requests**, 1.7 s and 3.3 s, in parallel | — |
| Twake SSO (`/oauth2/token`, hidden frame) | 180 – 560 ms | — |
| Opening a room never opened (6 rooms) | 160 – 220 ms to the first bubbles, settled at 190 – 535 ms | — |
| Opening « LNG - General » (6 messages shown out of a window of 20 events) | settled at 796 ms | — |
| Opening a room already opened | 73 – 76 ms | — |
| Long tasks on a room switch | 0 – 51 ms | 50 ms |
| JS heap after 12 room switches | 72 MB | 190 MB |
| Initial JS (`npm run budget`) | 905 kB gzip, 3.1 MB raw | 920 kB |
| Crypto WASM | 7.8 MB, after sign-in | — |
| `InterVariable.ttf` | 880 kB, not compressed, cached 1 day | — |
| Storage of the origin | 5 MB (crypto store, search index, session) | — |

On three reloads the room list mark landed 54 to 89 ms after the slower
address book response ended (4 082 → 4 154, 4 251 → 4 340 ms…). The sliding
sync runs in the shared worker and is not visible from the page, so its own
end is not measured; the code proves the wait (finding 1), the share of the
4 s it takes is inferred.

## Findings, by impact

### Start and reload

1. **The room list waits for the address book of ToM** (high, S).
   `fetchRoomList.ts:43-47` awaits `contactNames()` in the same
   `Promise.all` as the rooms; the first call has no cache and waits for
   `GET /_twake/addressbook` (`contactNames.ts:57`), 3.3 s on ng. The same
   wait sits in `fetchChatView.ts:59` and in every use case wrapped by
   `named` (`createChatApp.ts:403-412`). Fix: answer with the Matrix names
   when no names are cached yet, refresh the queries when the book arrives.
2. **The address book is fetched twice at start** (medium, S): once by
   `contactNames` (`contactNames.ts:39`) and once by the contacts query
   (`queries.ts:466`). Fix: the query reads through the same cache, or
   `contactNames` reads the query.
3. **The Matrix SDK is in the initial bundle of the page** (high, S/M),
   though the client runs in the shared worker. `sharedSession.ts:3-7`
   imports the value `accountTarget` from `matrixWorker.ts`, which imports
   `matrixSession` statically; `session.tsx:18-44` imports `matrixLogin`,
   `discoverHomeserver` and `startMatrixChat` (for two constants), which
   pull `createClient`. Build check: `8.*.js` holds
   `org.matrix.simplified_msc3575`, `initRustCrypto`, `RoomStateEvent`. The
   `import('./matrixSession')` of `session.tsx:445` saves nothing. Fix: move
   the constants and `accountTarget` to dependency-free files, load login and
   discovery with `import()`. Expected: a few hundred kB gzip less to
   download and parse before the first paint (to measure).
4. **Nothing of the last session is shown before the network** (high, M).
   `createClient` has no store (`startMatrixChat.ts:158`): every reload is a
   cold sliding sync, and the list is a skeleton until its first response is
   read with its receipts (D518). The list cache is still written at every
   refresh (`fetchRoomList.ts:57`, a `JSON.stringify` and a synchronous
   `localStorage.setItem` on the main thread) but never read since D518.
   Either drop the write, or show the cached rows greyed, without counts,
   until the sync is ready (D518 kept: no wrong unread).
5. **`ready` waits for the Twake SSO** (medium, S). `session.tsx:577`
   (`leaveForTwakeSso`) runs after every account started; its hidden frame
   may take up to 3 s (`embedSignIn.ts:24`) and runs at every reload (token
   in memory). Measured 0.2 – 0.6 s on ng. Fix: mark the session ready, plug
   the platform bar in when the SSO answers.
6. **Accounts start one after the other** (medium for multi-account, S):
   `session.tsx:562-575`. Start the shown account first, the others after,
   in parallel.
7. **First sliding sync request is heavy** (medium, M):
   `startMatrixChat.ts:42-80, 173-179`: 100 rooms × `timeline_limit` 20
   (up to 2 000 events, all decrypted by the SDK mapper) and 27
   `required_state` entries, 8 of them `*`, the same set for the list and
   for the open room. Move what only the open room needs (pins, thread
   resolved, assistant requests, page style, GIFs, Scribe, topic, bot
   commands) to the room subscription. Lowering `timeline_limit` of the list
   would break the client-side unread counts (`domain/readState.ts`):
   measure before.
8. **Serial round trips before the worker starts** (medium, S): `whoami`
   per account (`session.tsx:673`), the Twake well-known
   (`session.tsx:411`, needed for calls only), `/keys/query`
   (`startMatrixChat.ts:207`, needed only for a fresh store, D282). The WASM
   is fetched only when `initRustCrypto` runs: start `initAsync()` of the
   crypto WASM as soon as the worker starts.
9. **Sentry blocks the first render** (low, S): `main.tsx:49` awaits its
   chunk before `createRoot`. Load it in parallel with `loadConfig`.
10. **Font** (medium on the first visit, S): `InterVariable.ttf`, 880 kB,
    not compressed (`gzip_types` has no font type), `max-age` 1 day, no
    preload. Ship a woff2 (about 3× smaller), cache it immutable, preload it.
11. **Compression** (low, S): nginx gzips at level 1 on the fly, no brotli,
    no `gzip_static`; the 7.8 MB WASM is compressed again at each request.
    Pre-compress at build time (`.br`, `.gz`).
12. **One lazy screen only** (medium, M): only `SettingsScreen` is
    `lazy()`. Call view, polls, Create, space landing, PDF and image
    viewers, emoji picker panel are in the first bundle. With finding 3,
    this frees the 920 kB budget for good.

### Opening a conversation

Measured fast on ng (160 – 220 ms) for the rooms tried. The slow cases come
from the shape of a room; none was reproduced on that account, they are
read in the code:

13. **A sync window without messages loops on the network** (high for those
    rooms, S). `fetchChatView.ts:66-76`: when the 20 events of the window
    hold no shown message (a call, a burst of members, bots writing state,
    reactions and edits), it pages back up to `MAX_EMPTY_PAGES` (10) times,
    each a `/messages`, a wait for decryption and a new probe, in series,
    before anything shows. The one slow room seen on ng (« LNG - General »,
    796 ms, 6 messages in a window of 20 events) has that shape. Fix: paint at once, page in the background; or a
    bigger `timeline_limit` for the open room's subscription only.
14. **A network probe on the path of the first paint** (high, S).
    `fetchHasOlderMessages` (`readMessages.ts:475-505`, a `/messages` of one
    event) is awaited in the `Promise.all` of `fetchChatView.ts:52-60`. The
    first opening of a room waits for one round trip although the sync
    holds its events: likely most of the 160 – 220 ms measured (not isolated). Fix: take
    it out of the first paint; only « Load earlier » needs it.
15. **Readers computed in O(messages × members × timeline)** (high in big
    rooms, M). `readMessages.ts:372` calls `readersOf`
    (`messageReaders.ts:12-26`) per message, which asks
    `room.hasUserReadEvent` for every joined member; the SDK walks the
    timeline for each. In an encrypted or Broadcast room `membersQuery`
    loads every member (`ChatPane.tsx:246-249`). Redone at every update
    (finding 16). Fix: one pass: index of each event, position of each
    member's receipt.
16. **Every sync tick reads the whole open room again** (high, M).
    `LiveUpdates.tsx:41-46` refetches every active query of `FOLLOWS_SYNC`
    (`queries.ts:175`) 150 ms after any event of any room: a typing
    notification elsewhere re-reads the open room (with finding 15), clones
    its whole `ChatView` over RPC, and re-reads the room list
    (`fetchRoomList.ts`: 1 + 2 × rooms RPC calls). Fix: notify per room and
    per kind (typing and receipts only refresh their queries); later, diffs
    instead of snapshots.
17. **Presence follows the sync** (high on the network, S). `presence: true`
    in `FOLLOWS_SYNC` (`queries.ts:204`): every active presence query (each
    mounted direct row of the list, each shown person; `MAX_WATCHED` = 20
    bounds the 15 s poll, not these queries) sends
    `GET /presence/{id}/status` at each sync tick, on top of the 15 s poll.
    The live value is already set by `LiveUpdates`. Fix: `presence: false`,
    `staleTime: POLL_MS`.
18. **Every bubble subscribes to the room list** (medium, S):
    `MessageItem.tsx:143, 543` (`roomListQuery`, plus a `rooms.find` per
    bubble); `memo` does not stop a hook. A message in another room redraws
    every bubble of the open one. Pass `kind` from `ChatPane`, or `select`.
19. **Linear lookups per message** (medium, S): `readQuote` →
    `findEventById` (`readMessages.ts:168`) scans the timeline then every
    thread; polls scan the timeline once per poll (`polls.ts:115-123`);
    `readThreadStates.ts:44` uses `indexOf` in a `filter`. One `Map` by
    event id per read.
20. **Link previews refetched at each sync** (low, S): `'link-preview': true`
    in `FOLLOWS_SYNC` overrides `staleTime: Infinity`; the SDK caches per
    minute, so one `/preview_url` per link per minute. Set it to `false`.
21. **The first room opened after a reload waits for ToM** (see finding 1).

### Storage, cache and rendering

22. **The room list is not windowed** (medium, S/M): every row is mounted
    and fetches its avatar (blob, so `loading="lazy"` cannot apply) and, for
    a direct room, its presence. Quick fix: `content-visibility: auto` on
    `RoomRow`, as the bubbles have; then fetch avatars on intersection.
23. **One avatar downloaded per size** (medium, S): `PersonAvatar.tsx:57`
    asks `size × 2` and the size is part of the key (`useMediaUrl.ts:21`);
    sizes 24 to 80 are drawn: up to four downloads per person. Use two
    sizes (96, 320).
24. **Images and avatars are downloaded again each session** (medium, M):
    the service worker serves videos only and caches nothing
    (`push-sw.js:144`). Extend its route to unencrypted `<img>` (native lazy
    loading and the HTTP cache, no blob in memory), and a bounded Cache API
    for thumbnails.
25. **Search index, one transaction per message** (low, S):
    `feedSearchIndex.ts:43` encrypts and writes each entry alone, a burst at
    the first sync. Batch for 100 ms.
26. **Common settings polled every minute** (low, S): `useThemeMode.ts:55`.
    Five minutes, not in the background.

## Practices of 2026 not in place

- No `startTransition` / `useDeferredValue` (room switch, list filter, quick
  switcher); no React Compiler.
- No Web Vitals (INP, LCP) sent to analytics; three performance marks only
  (`room-list`, the two send measures). No mark on opening a room: the room
  switch budget of `docs/performance.md` is still « not measured yet ».
- No `preconnect` to the homeserver or the SSO, no `modulepreload` /
  `fetchpriority`, no preload of `/config.json` or of the font.
- No navigation preload in the service worker, whose `fetch` handler sees
  every request (`push-sw.js:170`).
- No persistent client cache (rooms, last timelines): every reload starts
  from nothing.

## Already good

Structural sharing of rooms and messages with memoised rows and bubbles
(#889); `content-visibility` on bubbles; images sized by `aspectRatio`;
media fetched on demand, revoked after 5 min, transferred not copied (D525);
unencrypted videos streamed by the service worker (D526); WASM out of the
first page, streamed; hashed assets `immutable`; LiveKit, emojis, locales,
lottie, QR loaded on demand; updates batched (microtask, 150 ms, once per
sync response, D518); room index past 100 rooms off the critical path
(D503); presence paused in a hidden tab; inactive queries not refetched.

## Order of work

Quick wins (S, a PR each, measurable on ng):

1. Room list and room view without waiting for the address book (1, 2, 21).
2. `fetchHasOlderMessages` out of the first paint; empty-window paging in
   the background (13, 14).
3. `presence: false` and `'link-preview': false` in `FOLLOWS_SYNC` (17, 20).
4. The Matrix SDK out of the page bundle (3).
5. `ready` without waiting for the Twake SSO; Sentry in parallel (5, 9).
6. woff2 font, pre-compressed assets (10, 11).
7. Drop the unread list cache write, or read it greyed (4).

Larger work (M):

8. Notifications per room and per kind; readers in one pass (15, 16, 18).
9. Lazy screens (12); room list windowing and avatar sizes (22, 23).
10. Room-only state in the room subscription (7); media cache in the service
    worker (24).
11. A mark on opening a room and Web Vitals in analytics, so that each of
    these is measured before and after.
