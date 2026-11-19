// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
//
// D692: a reply in a thread the user takes part in (wrote in it, or wrote
// its root) folds the window of the thread, with its unread count, wherever
// the user is. Report of Clément (ng, 0.13.7, 2026-11-19): threads with new
// replies whose window did not open.
//
// The screen reads `fetchUnreadThreads` when it mounts, then again after
// every change the app tells it, except `sync` and `typing`. So what counts
// is the LAST such read, never a polled one: a state that becomes right
// without a change told after it leaves the screen wrong.
import { EventType, MsgType, RelationType } from 'matrix-js-sdk'
import { type RoomMessageEventContent } from 'matrix-js-sdk/lib/@types/events'

import { wait } from '@/adapters/http'
import { type Change } from '@/application/ports/ChatRepository'
import { MAIN_TIMELINE } from '@/domain/readState'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

/** More than the 20 events of a room the sync brings to a new client. */
const BURYING_COUNT = 25
/** Time left to the client to learn, fetch and tell, after the last act. */
const SETTLE_MS = 10_000
/** Time left to a new client for its first syncs, before the live reply. */
const START_MS = 4_000
const TEST_TIMEOUT_MS = 240_000

let serial = 0
const uniqueName = (prefix: string): string => {
  serial += 1
  return `${prefix}${String(Date.now())}x${String(serial)}`
}

type Client = ChatUser['chat']['client']

async function replyInThread(
  client: Client,
  roomId: string,
  rootId: string,
  body: string
): Promise<string> {
  const sent = await client.sendEvent(roomId, EventType.RoomMessage, {
    msgtype: MsgType.Text,
    body,
    'm.relates_to': {
      rel_type: RelationType.Thread,
      event_id: rootId,
      is_falling_back: true,
      'm.in_reply_to': { event_id: rootId }
    }
  } as RoomMessageEventContent)
  return sent.event_id
}

/** Main timeline messages: what pushes a thread out of the next first sync. */
async function bury(client: Client, roomId: string): Promise<void> {
  for (let i = 0; i < BURYING_COUNT; i += 1) {
    await client.sendTextMessage(roomId, `later ${String(i)}`)
  }
}

async function sees(
  user: ChatUser,
  roomId: string,
  eventId: string
): Promise<void> {
  await waitFor(() =>
    Promise.resolve(user.chat.client.getRoom(roomId)?.findEventById(eventId))
  )
}

interface Pair {
  /** The user whose screen is watched. */
  name: string
  me: ChatUser
  other: ChatUser
  roomId: string
}

async function makePair(isEncrypted = false): Promise<Pair> {
  const name = uniqueName('thme')
  const me = await startUser(name)
  const other = await startUser(uniqueName('thother'))
  return {
    name,
    me,
    other,
    roomId: await makeSharedRoom(other, me, isEncrypted)
  }
}

/**
 * The user on a new client that never opens the room: no chat view, no
 * subscription beyond the room list.
 */
async function startAgain(pair: Pair): Promise<ChatUser> {
  pair.me.chat.stop()
  return startUser(pair.name, { isNewDevice: true })
}

async function listsRoom(user: ChatUser, roomId: string): Promise<void> {
  await waitFor(async () =>
    (await user.app.rooms.fetchRoomList()).some(item => item.room.id === roomId)
  )
}

/** What a read says of the thread; `offered` is what the screen gets. */
interface Seen {
  roomLevel: string | null
  isKnown: boolean
  isParticipating: boolean | null
  isMuted: boolean
  unreadCount: number | null
  offered: number | null
}

interface Read {
  atMs: number
  kinds: string
  /** A read the screen makes: at mount, or after a change told to it. */
  isOfScreen: boolean
  seen: Seen | null
  /** Unread messages of the main timeline: the badge of the room, for the journal. */
  mainUnread?: number | null
}

async function readThread(
  user: ChatUser,
  roomId: string,
  threadId: string
): Promise<{ seen: Seen; mainUnread: number | null }> {
  const [rooms, unread] = await Promise.all([
    user.chat.roomList.fetchRoomReadStates(),
    user.app.threads.fetchUnreadThreads()
  ])
  const room = rooms.find(entry => entry.roomId === roomId)
  const thread = room?.state?.threads.find(t => t.threadId === threadId)
  const seen = {
    roomLevel: room?.flags.notificationLevel ?? null,
    isKnown: thread !== undefined,
    isParticipating: thread?.isParticipating ?? null,
    isMuted: thread?.isMuted ?? false,
    unreadCount: thread?.unreadCount ?? null,
    offered:
      unread.find(t => t.roomId === roomId && t.threadId === threadId)
        ?.unreadCount ?? null
  }
  return { seen, mainUnread: room?.state?.main.unreadCount ?? null }
}

/** As `refreshChanges` for the unread threads: every change but these. */
const movesTheScreen = (changes: readonly Change[]): boolean =>
  changes.some(change => change.kind !== 'sync' && change.kind !== 'typing')

/**
 * Lives as the screen does: one read at mount, one after each batch of
 * changes that moves it. Batches that do not move it are read too, for the
 * journal only: they tell when the state became right.
 */
function watchThread(
  user: ChatUser,
  roomId: string,
  threadId: string
): {
  mark: () => void
  settle: () => Promise<{ told: Seen | string; direct: Seen }>
} {
  const startedAt = Date.now()
  const reads: Read[] = []
  const pending: Promise<void>[] = []
  let markedAt = 0
  const read = (kinds: string, isOfScreen: boolean): void => {
    const entry: Read = {
      atMs: Date.now() - startedAt,
      kinds,
      isOfScreen,
      seen: null
    }
    reads.push(entry)
    pending.push(
      (async () => {
        Object.assign(entry, await readThread(user, roomId, threadId))
      })()
    )
  }
  read('mount', true)
  const stop = user.app.subscribe(changes => {
    read(
      [...new Set(changes.map(change => change.kind))].join('+'),
      movesTheScreen(changes)
    )
  })
  return {
    mark: () => {
      markedAt = Date.now() - startedAt
      reads.push({
        atMs: markedAt,
        kinds: '--- the reply is sent ---',
        isOfScreen: false,
        seen: null
      })
    },
    settle: async () => {
      await wait(SETTLE_MS)
      stop()
      await Promise.all(pending)
      const { seen: direct, mainUnread } = await readThread(
        user,
        roomId,
        threadId
      )
      const last = reads.findLast(
        entry => entry.isOfScreen && entry.atMs >= markedAt && entry.seen
      )
      // The journal of the run: the report needs the order and the timings
      console.info(
        [
          expect.getState().currentTestName,
          ...reads.map(
            entry =>
              `${String(entry.atMs).padStart(6)} ms ${entry.isOfScreen ? 'SCREEN' : 'silent'} ${entry.kinds} ${JSON.stringify(entry.seen)} main ${String(entry.mainUnread)}`
          ),
          `direct read after ${String(SETTLE_MS)} ms: ${JSON.stringify(direct)} main ${String(mainUnread)}`
        ].join('\n')
      )
      return {
        told: last?.seen ?? 'no change told to the screen after the reply',
        direct
      }
    }
  }
}

/** The thread, taken part in, with one unread reply, offered to the screen. */
const ONE_UNREAD: Seen = {
  roomLevel: 'all',
  isKnown: true,
  isParticipating: true,
  isMuted: false,
  unreadCount: 1,
  offered: 1
}

describe('a reply in a thread the user takes part in, room never opened (D692)', () => {
  const users: ChatUser[] = []
  afterEach(() => {
    for (const user of users.splice(0)) user.chat.stop()
  })

  /** A new client of the user, then a reply of the other while it runs. */
  async function replyLive(
    pair: Pair,
    rootId: string
  ): Promise<{ told: Seen | string; direct: Seen }> {
    const again = await startAgain(pair)
    users.push(again, pair.other)
    await listsRoom(again, pair.roomId)
    const watch = watchThread(again, pair.roomId, rootId)
    await wait(START_MS)
    watch.mark()
    await replyInThread(pair.other.chat.client, pair.roomId, rootId, 'live')
    return watch.settle()
  }

  it.each([
    { isBuried: false, where: 'among the last events of the room' },
    { isBuried: true, where: 'older than what the sync brings' }
  ])(
    'the user replied in it from another client, the thread $where: a live reply is told to the screen',
    async ({ isBuried }) => {
      const pair = await makePair()
      const rootId = (
        await pair.other.chat.client.sendTextMessage(pair.roomId, 'root')
      ).event_id
      await sees(pair.me, pair.roomId, rootId)
      await replyInThread(pair.me.chat.client, pair.roomId, rootId, 'I am in')
      if (isBuried) await bury(pair.other.chat.client, pair.roomId)

      const { told, direct } = await replyLive(pair, rootId)

      expect({ direct, told }).toEqual({ direct: ONE_UNREAD, told: ONE_UNREAD })
    },
    TEST_TIMEOUT_MS
  )

  it(
    'the own reply of the user is older than the last 30 replies, all read: a live reply is told to the screen',
    async () => {
      const pair = await makePair()
      const rootId = (
        await pair.other.chat.client.sendTextMessage(pair.roomId, 'root')
      ).event_id
      await sees(pair.me, pair.roomId, rootId)
      await replyInThread(pair.me.chat.client, pair.roomId, rootId, 'I am in')
      let lastId = ''
      for (let i = 0; i < 30; i += 1) {
        lastId = await replyInThread(
          pair.other.chat.client,
          pair.roomId,
          rootId,
          `reply ${String(i)}`
        )
      }
      // The user read them all in the window of the thread, without writing
      const last = await waitFor(() =>
        Promise.resolve(
          pair.me.chat.client.getRoom(pair.roomId)?.findEventById(lastId)
        )
      )
      await pair.me.chat.client.sendReadReceipt(last)

      const { told, direct } = await replyLive(pair, rootId)

      expect({ direct, told }).toEqual({ direct: ONE_UNREAD, told: ONE_UNREAD })
    },
    TEST_TIMEOUT_MS
  )

  it.each([
    { isBuried: false, where: 'among the last events of the room' },
    { isBuried: true, where: 'older than what the sync brings' }
  ])(
    'the user wrote the root and never replied, the root $where: a live reply is told to the screen',
    async ({ isBuried }) => {
      const pair = await makePair()
      const rootId = (
        await pair.me.chat.client.sendTextMessage(pair.roomId, 'my root')
      ).event_id
      if (isBuried) await bury(pair.other.chat.client, pair.roomId)

      const { told, direct } = await replyLive(pair, rootId)

      expect({ direct, told }).toEqual({ direct: ONE_UNREAD, told: ONE_UNREAD })
    },
    TEST_TIMEOUT_MS
  )

  it.each([
    { buried: 'nothing', where: 'the thread among the last events' },
    { buried: 'thread', where: 'the root and the own reply out of the sync' },
    { buried: 'reply', where: 'the new reply out of the sync too' }
  ] as const)(
    'the reply came while no client ran, $where: the screen holds it once the client has started',
    async ({ buried }) => {
      const pair = await makePair()
      const { client } = pair.other.chat
      const rootId = (await client.sendTextMessage(pair.roomId, 'root'))
        .event_id
      await sees(pair.me, pair.roomId, rootId)
      await replyInThread(pair.me.chat.client, pair.roomId, rootId, 'I am in')
      pair.me.chat.stop()
      if (buried === 'thread') await bury(client, pair.roomId)
      await replyInThread(client, pair.roomId, rootId, 'while away')
      if (buried === 'reply') await bury(client, pair.roomId)

      const again = await startAgain(pair)
      users.push(again, pair.other)
      // The screen mounts as soon as the client is there, before its room
      // list: it depends on being told
      const watch = watchThread(again, pair.roomId, rootId)
      await listsRoom(again, pair.roomId)
      const { told, direct } = await watch.settle()

      expect({ direct, told }).toEqual({ direct: ONE_UNREAD, told: ONE_UNREAD })
    },
    TEST_TIMEOUT_MS
  )

  it(
    'an encrypted room, the user replied in the thread from another client: a live reply is told to the screen',
    async () => {
      const pair = await makePair(true)
      const rootId = (
        await pair.other.chat.client.sendTextMessage(pair.roomId, 'root')
      ).event_id
      await sees(pair.me, pair.roomId, rootId)
      await replyInThread(pair.me.chat.client, pair.roomId, rootId, 'I am in')

      const { told, direct } = await replyLive(pair, rootId)

      expect({ direct, told }).toEqual({ direct: ONE_UNREAD, told: ONE_UNREAD })
    },
    TEST_TIMEOUT_MS
  )
})

// ---------------------------------------------------------------------------
// The thread out of what the sync brings (more than 20 events after it): the
// client has to learn it some other way, and what it learns must stay true to
// what the user read, and cheap.

/** The list of the threads of a room, never the replies of one thread. */
const THREAD_LIST = /\/rooms\/[^/]+\/threads(\?|$)/

interface WireCall {
  url: string
  token: string
  body: string
  /** The answer, once there, of a sync only. */
  json: unknown
}

interface Wire {
  calls: WireCall[]
  /** The network of this session is lost: what is in flight fails too. */
  cut: (token: string) => void
  restore: () => void
  stop: () => void
}

/** What goes on the wire, by session: the users share the process. */
function watchWire(): Wire {
  const realFetch = globalThis.fetch
  const calls: WireCall[] = []
  const flights = new Set<{ token: string; fail: (error: Error) => void }>()
  let cutToken: string | null = null
  const lost = (): Error => new TypeError('fetch failed: cut by the test')
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString()
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    )
    const token = headers.get('Authorization')?.replace('Bearer ', '') ?? ''
    if (token !== '' && token === cutToken) throw lost()
    const call: WireCall = {
      url,
      token,
      body: typeof init?.body === 'string' ? init.body : '',
      json: undefined
    }
    calls.push(call)
    const flight = { token, fail: (_error: Error): void => undefined }
    const cut = new Promise<never>((_resolve, reject) => {
      flight.fail = reject
    })
    flights.add(flight)
    try {
      const response = await Promise.race([realFetch(input, init), cut])
      // Read aside: the answer is not held back from the client
      if (url.includes('/sync')) {
        void response
          .clone()
          .json()
          .then(
            (json: unknown) => (call.json = json),
            () => undefined
          )
      }
      return response
    } finally {
      flights.delete(flight)
    }
  }
  return {
    calls,
    cut: token => {
      cutToken = token
      for (const flight of flights) {
        if (flight.token === token) flight.fail(lost())
      }
    },
    restore: () => {
      cutToken = null
    },
    stop: () => {
      globalThis.fetch = realFetch
    }
  }
}

const tokenOf = (user: ChatUser): string =>
  user.chat.client.getAccessToken() ?? ''

const threadListCount = (wire: Wire, user: ChatUser): number =>
  wire.calls.filter(
    call => call.token === tokenOf(user) && THREAD_LIST.test(call.url)
  ).length

/** For the report: what the sync asked and brought about the receipts. */
function journalSync(wire: Wire, user: ChatUser, roomId: string): void {
  const syncs = wire.calls.filter(
    call => call.token === tokenOf(user) && call.url.includes('/sync')
  )
  const lines = syncs.flatMap((call, index) => {
    const asked = (call.body ? JSON.parse(call.body) : {}) as {
      extensions?: { receipts?: unknown }
    }
    const answer = (call.json ?? {}) as {
      rooms?: Record<
        string,
        { timeline?: unknown[]; required_state?: unknown[] }
      >
      extensions?: { receipts?: { rooms?: Record<string, unknown> } }
    }
    const room = answer.rooms?.[roomId]
    const receipts = answer.extensions?.receipts?.rooms?.[roomId]
    if (!room && !receipts && index > 0) return []
    return [
      `sync ${String(index)} asked receipts ${JSON.stringify(asked.extensions?.receipts)} room ${JSON.stringify(room && { ...room, timeline: room.timeline?.length, required_state: room.required_state?.length })} receipts ${JSON.stringify(receipts)}`
    ]
  })
  console.info(
    [
      expect.getState().currentTestName,
      `user ${user.chat.client.getUserId() ?? ''}`,
      ...lines,
      `thread list requests: ${String(threadListCount(wire, user))}`
    ].join('\n')
  )
}

/**
 * The highest count ever offered to the screen, at mount or after a change
 * told to it: a window folded by a count that is corrected later was opened.
 */
function watchOffers(
  user: ChatUser,
  roomId: string,
  threadId: string
): () => Promise<number> {
  const reads: Promise<number>[] = []
  const read = (): void => {
    reads.push(
      user.app.threads
        .fetchUnreadThreads()
        .then(
          threads =>
            threads.find(t => t.roomId === roomId && t.threadId === threadId)
              ?.unreadCount ?? 0
        )
    )
  }
  read()
  const stop = user.app.subscribe(changes => {
    if (movesTheScreen(changes)) read()
  })
  return async () => {
    stop()
    return Math.max(...(await Promise.all(reads)))
  }
}

describe('a thread the user takes part in, older than what the sync brings (D692)', () => {
  const users: ChatUser[] = []
  // Watched once the thread is made: the wire stays out of the sends before
  let wire: Wire
  afterEach(() => {
    ;(wire as Wire | undefined)?.stop()
    for (const user of users.splice(0)) user.chat.stop()
  })

  /** The other wrote the root, the user replied: the user takes part. */
  async function makeThread(): Promise<{ pair: Pair; rootId: string }> {
    const pair = await makePair()
    users.push(pair.me, pair.other)
    const rootId = (
      await pair.other.chat.client.sendTextMessage(pair.roomId, 'root')
    ).event_id
    await sees(pair.me, pair.roomId, rootId)
    await replyInThread(pair.me.chat.client, pair.roomId, rootId, 'I am in')
    wire = watchWire()
    return { pair, rootId }
  }

  /** The other replies, the user reads it as the app does, in the thread. */
  async function replyThenRead(pair: Pair, rootId: string): Promise<void> {
    const replyId = await replyInThread(
      pair.other.chat.client,
      pair.roomId,
      rootId,
      'read reply'
    )
    await sees(pair.me, pair.roomId, replyId)
    expect(
      await pair.me.chat.repository.saveReadReceipts(pair.roomId, [
        { threadId: rootId, eventId: replyId }
      ])
    ).toEqual({ ok: true })
    // The client that read holds nothing unread in the thread: the start
    await waitFor(async () => {
      const { seen } = await readThread(pair.me, pair.roomId, rootId)
      return seen.unreadCount === 0
    })
  }

  /** A new client of the user, watched from its start until it has settled. */
  async function startAndSettle(
    pair: Pair,
    rootId: string
  ): Promise<{
    again: ChatUser
    told: Seen | string
    direct: Seen
    highestOffer: number
  }> {
    const again = await startAgain(pair)
    users.push(again)
    const watch = watchThread(again, pair.roomId, rootId)
    const highestOffer = watchOffers(again, pair.roomId, rootId)
    await listsRoom(again, pair.roomId)
    const { told, direct } = await watch.settle()
    journalSync(wire, again, pair.roomId)
    return { again, told, direct, highestOffer: await highestOffer() }
  }

  it(
    'the user read the last reply, then the thread got buried: a new client never offers it',
    async () => {
      const { pair, rootId } = await makeThread()
      await replyThenRead(pair, rootId)
      await bury(pair.other.chat.client, pair.roomId)

      const { told, direct, highestOffer } = await startAndSettle(pair, rootId)

      expect({
        highestOffer,
        told: typeof told === 'string' ? told : told.offered,
        direct: direct.offered,
        unreadTold: typeof told === 'string' ? told : (told.unreadCount ?? 0),
        unreadDirect: direct.unreadCount ?? 0
      }).toEqual({
        highestOffer: 0,
        told: null,
        direct: null,
        unreadTold: 0,
        unreadDirect: 0
      })
    },
    TEST_TIMEOUT_MS
  )

  it(
    'the user read the first reply, two more came, then the thread got buried: a new client offers it with 2',
    async () => {
      const { pair, rootId } = await makeThread()
      await replyThenRead(pair, rootId)
      const { client } = pair.other.chat
      await replyInThread(client, pair.roomId, rootId, 'second')
      await replyInThread(client, pair.roomId, rootId, 'third')
      await bury(client, pair.roomId)

      const { told, direct } = await startAndSettle(pair, rootId)

      const twoUnread = { ...ONE_UNREAD, unreadCount: 2, offered: 2 }
      expect({ direct, told }).toEqual({ direct: twoUnread, told: twoUnread })
    },
    TEST_TIMEOUT_MS
  )

  it(
    'the client stayed open without network while a reply came and got buried: back online, the screen holds it',
    async () => {
      const { pair, rootId } = await makeThread()
      // The running client holds the thread, read to its end
      await replyThenRead(pair, rootId)
      const { client } = pair.other.chat
      const pagesOfThread = `/relations/${encodeURIComponent(rootId)}`
      const pagesAsked = (): number =>
        wire.calls.filter(
          call =>
            call.token === tokenOf(pair.me) && call.url.includes(pagesOfThread)
        ).length
      const pagesAtCut = pagesAsked()
      wire.cut(tokenOf(pair.me))
      const replyId = await replyInThread(
        client,
        pair.roomId,
        rootId,
        'while asleep'
      )
      await bury(client, pair.roomId)
      const lastId = (await client.sendTextMessage(pair.roomId, 'last'))
        .event_id
      // The cut is real: nothing came through
      const room = pair.me.chat.client.getRoom(pair.roomId)
      expect(room?.findEventById(replyId)).toBeUndefined()
      expect(room?.findEventById(lastId)).toBeUndefined()

      const watch = watchThread(pair.me, pair.roomId, rootId)
      watch.mark()
      wire.restore()
      // The sync is back once the client holds the newest message
      await sees(pair.me, pair.roomId, lastId)
      const { told, direct } = await watch.settle()
      journalSync(wire, pair.me, pair.roomId)
      // For the journal only: a page never asked, or asked and not back yet,
      // tells a slow run from a wrong state
      const held = pair.me.chat.client.getRoom(pair.roomId)?.getThread(rootId)
      console.info(
        `pages of the thread asked since the cut: ${String(pagesAsked() - pagesAtCut)}, first fetch done: ${String(held?.initialEventsFetched)}, events held: ${String(held?.events.length)}`
      )

      expect({ direct, told }).toEqual({ direct: ONE_UNREAD, told: ONE_UNREAD })
    },
    TEST_TIMEOUT_MS
  )

  it(
    'a room read to its end, its read thread buried: a new client asks for no list of threads',
    async () => {
      const { pair, rootId } = await makeThread()
      await replyThenRead(pair, rootId)
      await bury(pair.other.chat.client, pair.roomId)
      const lastId = (
        await pair.other.chat.client.sendTextMessage(pair.roomId, 'last')
      ).event_id
      await sees(pair.me, pair.roomId, lastId)
      expect(
        await pair.me.chat.repository.saveReadReceipts(pair.roomId, [
          { threadId: MAIN_TIMELINE, eventId: lastId }
        ])
      ).toEqual({ ok: true })

      const { again, direct } = await startAndSettle(pair, rootId)

      expect({
        requests: threadListCount(wire, again),
        offered: direct.offered
      }).toEqual({ requests: 0, offered: null })
    },
    TEST_TIMEOUT_MS
  )

  it(
    'an unread reply buried: learning it costs a few requests, and none once learnt',
    async () => {
      const { pair, rootId } = await makeThread()
      const { client } = pair.other.chat
      await replyInThread(client, pair.roomId, rootId, 'while away')
      await bury(client, pair.roomId)

      const { again, direct } = await startAndSettle(pair, rootId)
      const atSettle = threadListCount(wire, again)
      await wait(SETTLE_MS)
      const later = threadListCount(wire, again)
      console.info(
        `thread list requests: ${String(atSettle)} then ${String(later)}`
      )

      // Learnt, or the cost of nothing is measured
      expect(direct.offered).toBe(1)
      // One page of the list holds a thread this young: two leaves a margin
      expect(atSettle).toBeLessThanOrEqual(2)
      expect(later).toBe(atSettle)
    },
    TEST_TIMEOUT_MS
  )
})

// ---------------------------------------------------------------------------
// D750, « Cost »: one list of threads per room with a gap and something
// unread, « plus the requests of the threads that may be unread only (for a
// new one its root, which the SDK asks twice, and a page; a page for a stale
// one), never those of a thread already read ». Counted on
// the wire, every request of the new client, from its start until settled.

const FAMILIES = [
  ['sync', /\/sync(\?|$)/],
  ['threads', THREAD_LIST],
  ['relations', /\/rooms\/[^/]+\/relations\//],
  ['event', /\/rooms\/[^/]+\/event\//],
  ['messages', /\/rooms\/[^/]+\/messages(\?|$)/]
] as const

type Family = (typeof FAMILIES)[number][0] | 'others'

const familyOf = (url: string): Family =>
  FAMILIES.find(([, pattern]) => pattern.test(url))?.[0] ?? 'others'

/** Every request of the session, by family, with the urls of each. */
function requestsOf(wire: Wire, user: ChatUser): Record<Family, string[]> {
  const byFamily: Record<Family, string[]> = {
    sync: [],
    threads: [],
    relations: [],
    event: [],
    messages: [],
    others: []
  }
  for (const call of wire.calls) {
    if (call.token === tokenOf(user))
      byFamily[familyOf(call.url)].push(call.url)
  }
  return byFamily
}

describe('the cost of a start in a room with unread messages and buried threads (D750)', () => {
  // Five buried threads the user takes part in, the latest reply of each of
  // the other: four read by the user, the fifth not
  const users: ChatUser[] = []
  let wire: Wire | undefined
  let requests: Record<Family, string[]>
  let offered: { thread: number; unreadCount: number }[]
  let mainUnread: number | undefined
  let ofUnreadThread: (url: string) => boolean
  /** The receipts of the scene the server took: checked in a test. */
  let threadsRead = 0

  beforeAll(async () => {
    const pair = await makePair()
    users.push(pair.me, pair.other)
    const { client } = pair.other.chat
    const rootIds: string[] = []
    for (let i = 0; i < 5; i += 1) {
      const rootId = (
        await client.sendTextMessage(pair.roomId, `root ${String(i)}`)
      ).event_id
      rootIds.push(rootId)
      await sees(pair.me, pair.roomId, rootId)
      await replyInThread(pair.me.chat.client, pair.roomId, rootId, 'I am in')
      // Only the receipt of the user tells a read thread from an unread one
      const replyId = await replyInThread(client, pair.roomId, rootId, 'reply')
      if (i === 4) continue
      await sees(pair.me, pair.roomId, replyId)
      const read = await pair.me.chat.repository.saveReadReceipts(pair.roomId, [
        { threadId: rootId, eventId: replyId }
      ])
      if (read.ok) threadsRead += 1
    }
    const unreadRootId = rootIds[4] ?? ''
    ofUnreadThread = url => url.includes(encodeURIComponent(unreadRootId))
    await bury(client, pair.roomId)

    wire = watchWire()
    const again = await startAgain(pair)
    users.push(again)
    await listsRoom(again, pair.roomId)
    await wait(SETTLE_MS)

    requests = requestsOf(wire, again)
    offered = (await again.app.threads.fetchUnreadThreads())
      .filter(thread => thread.roomId === pair.roomId)
      .map(thread => ({
        thread: rootIds.indexOf(thread.threadId),
        unreadCount: thread.unreadCount
      }))
    mainUnread = (await again.chat.roomList.fetchRoomReadStates()).find(
      entry => entry.roomId === pair.roomId
    )?.state?.main.unreadCount
    // The numbers of the run: the report compares them with those of the
    // commit before
    console.info(
      [
        'the cost of a start (D750)',
        `main unread ${String(mainUnread)}, offered ${JSON.stringify(offered)}`,
        ...Object.entries(requests).map(
          ([family, urls]) => `${family}: ${String(urls.length)}`
        ),
        `relations of the unread thread: ${String(requests.relations.filter(ofUnreadThread).length)}`,
        `event of the unread thread: ${String(requests.event.filter(ofUnreadThread).length)}`,
        ...[...requests.relations, ...requests.event, ...requests.messages]
      ].join('\n')
    )
  }, TEST_TIMEOUT_MS)

  afterAll(() => {
    wire?.stop()
    for (const user of users.splice(0)) user.chat.stop()
  })

  it('asks one list of threads, offers the unread thread alone, and asks nothing of the four read ones', () => {
    expect({
      // The scene: four threads read, more unread messages than the sync brings
      threadsRead,
      isBuried: (mainUnread ?? 0) >= 20,
      offered,
      threads: requests.threads.length,
      ofReadThreads: [...requests.relations, ...requests.event].filter(
        url => !ofUnreadThread(url)
      )
    }).toEqual({
      threadsRead: 4,
      isBuried: true,
      offered: [{ thread: 4, unreadCount: 1 }],
      threads: 1,
      ofReadThreads: []
    })
  })

  it('asks of the unread thread its root, twice at most, and one page (« its root, which the SDK asks twice, and a page »)', () => {
    const roots = requests.event.filter(ofUnreadThread).length
    expect({
      // Every root and every page asked is of the unread thread
      otherRoots: requests.event.length - roots,
      pages: requests.relations.filter(ofUnreadThread).length,
      allPages: requests.relations.length
    }).toEqual({ otherRoots: 0, pages: 1, allPages: 1 })
    expect(roots).toBeGreaterThanOrEqual(1)
    expect(roots).toBeLessThanOrEqual(2)
  })
})

// ---------------------------------------------------------------------------
// The flake of « the reply came while no client ran, the root and the own
// reply out of the sync » (red about 1 run in 3), with the order of the
// answers held: the SDK empties a thread it just made while it loads its
// first page, and the list of the threads answers at that moment.

describe('a thread the sync brings by its newest reply, loaded by the SDK while the list of the threads answers (D750)', () => {
  const users: ChatUser[] = []
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
    for (const user of users.splice(0)) user.chat.stop()
  })

  const HOLD_MS = 5_000
  const gate = (): { open: () => void; opened: Promise<void> } => {
    let open: () => void = () => undefined
    const opened = new Promise<void>(resolve => {
      open = resolve
    })
    return { open, opened }
  }
  /** Never holds an answer for good: a gate nobody opens gives up. */
  const until = (opened: Promise<void>): Promise<void> =>
    Promise.race([opened, wait(HOLD_MS)])

  it(
    'the first page of the thread comes back before any other: the screen holds the unread reply',
    async () => {
      const pair = await makePair()
      const { client } = pair.other.chat
      const rootId = (await client.sendTextMessage(pair.roomId, 'root'))
        .event_id
      await sees(pair.me, pair.roomId, rootId)
      await replyInThread(pair.me.chat.client, pair.roomId, rootId, 'I am in')
      pair.me.chat.stop()
      await bury(client, pair.roomId)
      await replyInThread(client, pair.roomId, rootId, 'while away')

      // The order of the answers, as the red runs had it: the list of the
      // threads once the first page of the thread is asked, that first page
      // before any later one
      const firstPageAsked = gate()
      const firstPageBack = gate()
      let pages = 0
      const pagesOfThread = `/relations/${encodeURIComponent(rootId)}`
      globalThis.fetch = async (input, init) => {
        const url = input instanceof Request ? input.url : input.toString()
        if (THREAD_LIST.test(url)) {
          const response = await realFetch(input, init)
          await until(firstPageAsked.opened)
          return response
        }
        if (!url.includes(pagesOfThread)) return realFetch(input, init)
        pages += 1
        if (pages > 1) {
          const response = await realFetch(input, init)
          await until(firstPageBack.opened)
          return response
        }
        firstPageAsked.open()
        try {
          return await realFetch(input, init)
        } finally {
          setTimeout(firstPageBack.open, 100)
        }
      }

      const again = await startAgain(pair)
      users.push(again, pair.other)
      const watch = watchThread(again, pair.roomId, rootId)
      await listsRoom(again, pair.roomId)
      const { told, direct } = await watch.settle()
      console.info(`pages of the thread asked: ${String(pages)}`)

      expect({ direct, told }).toEqual({ direct: ONE_UNREAD, told: ONE_UNREAD })
    },
    TEST_TIMEOUT_MS
  )
})
