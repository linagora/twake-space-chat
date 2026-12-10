import {
  createClient,
  type MatrixClient,
  type MatrixEvent,
  type Room,
  RoomEvent
} from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'
import {
  SlidingSync,
  SlidingSyncState,
  SlidingSyncEvent
} from 'matrix-js-sdk/lib/sliding-sync'
import { SlidingSyncSdk } from 'matrix-js-sdk/lib/sliding-sync-sdk'

import { prefetchRelationParents } from './prefetchRelationParents'

/*
 * When the list starts, the parents of the relations (reactions, edits, poll
 * answers) whose message is not loaded are asked to the server IN PARALLEL as
 * soon as a sliding sync response arrives, not one by one: the SDK awaits
 * each one in turn (Room.addLiveEvents), and with 80 ms per request 35 of
 * them held the first row of the list back by 5.6 s (perf audit, 2026-12-03).
 * Nothing else changes for the user: a relation lands where it landed before.
 *
 * Driven on the real client, SlidingSync and SlidingSyncSdk of the SDK; the
 * network is one `fetchFn` that plays the server: the sliding sync answers
 * once, `/rooms/{id}/event/{id}` answers from a table, when the test opens it.
 */

const ME = '@me:hs.test'
const BASE = 'https://hs.test'
const ROOM_A = '!a:hs.test'
const ROOM_B = '!b:hs.test'
const ROOM_C = '!c:hs.test'

const quiet: Logger = {
  trace: () => undefined,
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  getChild: () => quiet
}

interface Wire {
  event_id: string
  type: string
  sender: string
  origin_server_ts: number
  content: Record<string, unknown>
  room_id?: string
  [key: string]: unknown
}

let clock = 1000
const wire = (
  id: string,
  type: string,
  content: Record<string, unknown>,
  extra: Record<string, unknown> = {}
): Wire => ({
  event_id: id,
  type,
  sender: '@bob:hs.test',
  origin_server_ts: (clock += 10),
  content,
  ...extra
})

const message = (id: string, extra: Record<string, unknown> = {}): Wire =>
  wire(id, 'm.room.message', { msgtype: 'm.text', body: id }, extra)

const reply = (id: string, rootId: string): Wire =>
  wire(id, 'm.room.message', {
    msgtype: 'm.text',
    body: id,
    'm.relates_to': { rel_type: 'm.thread', event_id: rootId }
  })

const relation = (
  id: string,
  type: string,
  relType: string,
  // unknown: the wire carries what anyone sends
  parentId: unknown,
  extra: Record<string, unknown> = {}
): Wire =>
  wire(id, type, {
    'm.relates_to': { rel_type: relType, event_id: parentId, key: '👍' },
    ...extra
  })

const reaction = (id: string, parentId: string): Wire =>
  relation(id, 'm.reaction', 'm.annotation', parentId)

const edit = (id: string, parentId: string): Wire =>
  relation(id, 'm.room.message', 'm.replace', parentId, {
    msgtype: 'm.text',
    body: '* edited',
    'm.new_content': { msgtype: 'm.text', body: 'edited' }
  })

const pollAnswer = (id: string, pollId: string): Wire =>
  relation(id, 'org.matrix.msc3381.poll.response', 'm.reference', pollId, {
    'org.matrix.msc3381.poll.response': { answers: ['a'] }
  })

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })

interface Harness {
  client: MatrixClient
  /** Ids of the events asked to the server, in the order of the requests. */
  asked: string[]
  /** Ids the server answered. */
  answered: string[]
  /** The server knows these events (what `/event/` answers). */
  known: Map<string, Wire>
  /** Ids that fail with a 500 on their first `n` requests. */
  failures: Map<string, number>
  /** Lets the server answer the `/event/` requests it holds. */
  open: () => void
  /** A response of the sliding sync, then the end of the processing of it. */
  respond: (rooms: Record<string, Wire[] | undefined>) => Promise<void>
  stop: () => void
}

/** A `/event/` request of `fetchFn`, its event id and room. */
const EVENT_URL = /\/rooms\/([^/]+)\/event\/([^/?]+)/

function harness(
  { prefetch = true, holdEvents = false } = {},
  setUp?: (client: MatrixClient, sync: SlidingSync) => void
): Harness {
  const asked: string[] = []
  const answered: string[] = []
  const known = new Map<string, Wire>()
  const failures = new Map<string, number>()
  let opened = !holdEvents
  const waiting: (() => void)[] = []
  let nextResponse: ((body: unknown) => void) | undefined
  let syncCount = 0

  const fetchFn = (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const url = input instanceof Request ? input.url : input.toString()
    const target = EVENT_URL.exec(url)
    if (target && (init?.method ?? 'GET') === 'GET') {
      const id = decodeURIComponent(target[2] ?? '')
      asked.push(id)
      const answer = async (): Promise<Response> => {
        if (!opened) await new Promise<void>(resolve => waiting.push(resolve))
        const left = failures.get(id) ?? 0
        if (left > 0) {
          failures.set(id, left - 1)
          return json(500, { errcode: 'M_UNKNOWN', error: 'boom' })
        }
        answered.push(id)
        const event = known.get(id)
        return event
          ? json(200, event)
          : json(404, { errcode: 'M_NOT_FOUND', error: 'no' })
      }
      return answer()
    }
    if (url.includes('/sync')) {
      syncCount += 1
      return new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('aborted', 'AbortError'))
        })
        nextResponse = body => {
          resolve(json(200, body))
        }
      })
    }
    return Promise.resolve(json(200, {}))
  }

  const client = createClient({
    baseUrl: BASE,
    userId: ME,
    accessToken: 'token',
    fetchFn
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const sync = new SlidingSync(
    BASE,
    new Map([['rooms', { ranges: [[0, 9]] }]]),
    {},
    client,
    30_000
  )
  new SlidingSyncSdk(sync, client, {}, { logger: quiet })
  if (prefetch) prefetchRelationParents(client, sync)
  setUp?.(client, sync)

  let completed: (() => void)[] = []
  sync.on(SlidingSyncEvent.Lifecycle, state => {
    if (state === SlidingSyncState.Complete) {
      completed.forEach(done => {
        done()
      })
      completed = []
    }
  })
  sync.start().catch(() => undefined)

  const respond = async (
    rooms: Record<string, Wire[] | undefined>
  ): Promise<void> => {
    const until = syncCount
    // the loop has sent its request for this response
    await poll(() => nextResponse !== undefined && syncCount >= until)
    const done = new Promise<void>(resolve => completed.push(resolve))
    const body = {
      pos: String(syncCount),
      lists: {},
      extensions: {},
      rooms: Object.fromEntries(
        Object.entries(rooms).map(([roomId, timeline]) => [
          roomId,
          {
            initial: true,
            required_state: [],
            joined_count: 1,
            // undefined: a room the server has no timeline to send for
            timeline: timeline?.map(event => ({ ...event }))
          }
        ])
      )
    }
    nextResponse?.(body)
    nextResponse = undefined
    await done
  }

  return {
    client,
    asked,
    answered,
    known,
    failures,
    open: () => {
      opened = true
      waiting.splice(0).forEach(go => {
        go()
      })
    },
    respond,
    stop: () => {
      sync.stop()
    }
  }
}

async function poll(check: () => boolean, ms = 400): Promise<boolean> {
  for (let waited = 0; waited < ms && !check(); waited += 2)
    await new Promise(resolve => setTimeout(resolve, 2))
  return check()
}

const idsOf = (events: MatrixEvent[]): string[] =>
  events.map(event => event.getId() ?? '')

let current: Harness | undefined
let unhandled: unknown[] = []
const onUnhandled = (reason: unknown): void => {
  unhandled.push(reason)
}

// The SDK sets a timer for the timeout of each request (40 s on the sliding
// sync, `timeoutSignal` of its http-api) and never clears it: left alone, the
// timers keep Jest from exiting. Those long ones do not hold the process.
const realSetTimeout = global.setTimeout
beforeAll(() => {
  global.setTimeout = ((fn: () => void, ms?: number): NodeJS.Timeout => {
    const timer = realSetTimeout(fn, ms)
    if ((ms ?? 0) >= 10_000) timer.unref()
    return timer
  }) as typeof setTimeout
})
afterAll(() => {
  global.setTimeout = realSetTimeout
})

beforeEach(() => {
  // The SDK logs every request and every ignored event on the console
  jest.spyOn(console, 'debug').mockImplementation(() => undefined)
  jest.spyOn(console, 'warn').mockImplementation(() => undefined)
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  unhandled = []
  process.on('unhandledRejection', onUnhandled)
})
afterEach(() => {
  current?.open()
  current?.stop()
  current = undefined
  process.off('unhandledRejection', onUnhandled)
})

function start(options?: Parameters<typeof harness>[0]): Harness {
  current = harness(options)
  return current
}

const aggregated = (
  room: Room | null,
  parentId: string,
  relType: string,
  eventType: string
): string[] =>
  idsOf(
    room?.relations
      .getChildEventsForEvent(parentId, relType, eventType)
      ?.getRelations() ?? []
  )

const liveIds = (h: Harness, roomId: string): string[] =>
  idsOf(h.client.getRoom(roomId)?.getLiveTimeline().getEvents() ?? [])

describe('the parents of the relations asked in parallel', () => {
  it('asks every missing parent of the response before the first answer, rooms and relations together', async () => {
    const h = start({ holdEvents: true })
    for (const id of ['$a1', '$a2', '$b1', '$b2', '$c1'])
      h.known.set(id, message(id))
    const response = h.respond({
      [ROOM_A]: [reaction('$ra1', '$a1'), edit('$ea2', '$a2')],
      [ROOM_B]: [reaction('$rb1', '$b1'), pollAnswer('$pb2', '$b2')],
      [ROOM_C]: [reaction('$rc1', '$c1')]
    })

    // The server has answered nothing yet: a serial client has asked one
    await poll(() => h.asked.length >= 5)
    expect(h.answered).toEqual([])
    expect([...h.asked].sort()).toEqual(['$a1', '$a2', '$b1', '$b2', '$c1'])

    h.open()
    await response
  })

  it('asks one parent once when two relations point at it', async () => {
    const h = start({ holdEvents: true })
    h.known.set('$p', message('$p'))
    const response = h.respond({
      [ROOM_A]: [reaction('$r1', '$p'), edit('$e1', '$p')]
    })

    await poll(() => h.asked.length >= 1)
    h.open()
    await response

    expect(h.asked).toEqual(['$p'])
  })
})

describe('where a relation lands, as without the prefetch', () => {
  it('puts a reaction on an out-of-window thread reply in that thread', async () => {
    const h = start()
    h.known.set('$reply', reply('$reply', '$root'))
    await h.respond({
      [ROOM_A]: [message('$root'), reaction('$r', '$reply')]
    })

    const room = h.client.getRoom(ROOM_A)
    expect(liveIds(h, ROOM_A)).not.toContain('$r')
    const thread = room?.getThread('$root')
    expect(thread).toBeTruthy()
    const reactions = thread?.timelineSet.relations.getChildEventsForEvent(
      '$reply',
      'm.annotation',
      'm.reaction'
    )
    expect(idsOf(reactions?.getRelations() ?? [])).toEqual(['$r'])
  })

  it('puts an edit on an out-of-window thread reply in that thread', async () => {
    const h = start()
    h.known.set('$reply', reply('$reply', '$root'))
    await h.respond({
      [ROOM_A]: [message('$root'), edit('$e', '$reply')]
    })

    expect(liveIds(h, ROOM_A)).not.toContain('$e')
    const thread = h.client.getRoom(ROOM_A)?.getThread('$root')
    expect(thread).toBeTruthy()
    const edits = thread?.timelineSet.relations.getChildEventsForEvent(
      '$reply',
      'm.replace',
      'm.room.message'
    )
    expect(idsOf(edits?.getRelations() ?? [])).toEqual(['$e'])
  })

  it('aggregates a reaction and an edit on an out-of-window main-timeline message under it', async () => {
    const h = start()
    h.known.set('$old', message('$old'))
    await h.respond({
      [ROOM_A]: [message('$m1'), reaction('$r', '$old'), edit('$e', '$old')],
      [ROOM_B]: [message('$m2')]
    })

    // The SDK keeps such a relation in the aggregates of the room, not in
    // its live timeline (canContain), with the prefetch as without it
    const room = h.client.getRoom(ROOM_A)
    expect(liveIds(h, ROOM_A)).toEqual(['$m1'])
    expect(aggregated(room, '$old', 'm.annotation', 'm.reaction')).toEqual([
      '$r'
    ])
    expect(aggregated(room, '$old', 'm.replace', 'm.room.message')).toEqual([
      '$e'
    ])
  })

  it('aggregates a poll answer whose poll is out of the window under the poll', async () => {
    const h = start()
    h.known.set('$poll', wire('$poll', 'org.matrix.msc3381.poll.start', {}))
    await h.respond({
      [ROOM_A]: [message('$m1'), pollAnswer('$ans', '$poll')]
    })

    expect(
      aggregated(
        h.client.getRoom(ROOM_A),
        '$poll',
        'm.reference',
        'org.matrix.msc3381.poll.response'
      )
    ).toEqual(['$ans'])
  })

  it('treats a live redaction of such a reaction as it does without the prefetch', async () => {
    // Today the SDK cannot find that reaction in a timeline, so the
    // redaction leaves it aggregated: the need says "removes it", see the
    // report; this pins that the prefetch changes nothing about it
    const outcome = async (prefetch: boolean): Promise<string[]> => {
      const h = harness({ prefetch })
      current = h
      h.known.set('$old', message('$old'))
      await h.respond({ [ROOM_A]: [message('$m1'), reaction('$r', '$old')] })
      await h.respond({
        [ROOM_A]: [
          wire(
            '$redaction',
            'm.room.redaction',
            { redacts: '$r' },
            {
              redacts: '$r'
            }
          )
        ]
      })
      const left = aggregated(
        h.client.getRoom(ROOM_A),
        '$old',
        'm.annotation',
        'm.reaction'
      )
      h.stop()
      return left
    }

    expect(await outcome(true)).toEqual(await outcome(false))
  })

  it('counts a relation in the clear on an encrypted event: its parent is asked with the others', async () => {
    // The wire content of an encrypted event keeps `m.relates_to` in the clear
    const h = start({ holdEvents: true })
    h.known.set('$a1', message('$a1'))
    h.known.set('$old', message('$old'))
    const encrypted = wire('$enc', 'm.room.encrypted', {
      algorithm: 'm.megolm.v1.aes-sha2',
      ciphertext: 'x',
      session_id: 's',
      sender_key: 'k',
      'm.relates_to': { rel_type: 'm.annotation', event_id: '$old', key: '👍' }
    })
    const response = h.respond({
      [ROOM_A]: [reaction('$ra1', '$a1')],
      [ROOM_B]: [message('$m1'), encrypted]
    })

    await poll(() => h.asked.length >= 2)
    expect(h.answered).toEqual([])
    expect([...h.asked].sort()).toEqual(['$a1', '$old'])

    h.open()
    await response
  })
})

describe('what the screens read: the timelines and the incoming notice', () => {
  // The unread count (readState) reads the events of the live timeline and of
  // the threads; the notice of an incoming message (subscribeToIncoming)
  // reads RoomEvent.Timeline. Same events, same order, with and without the
  // prefetch: same count, same notice.
  const outcome = async (prefetch: boolean): Promise<unknown> => {
    const seen: string[] = []
    const h = harness({ prefetch }, client => {
      client.on(RoomEvent.Timeline, (event, room) => {
        seen.push(`${room?.roomId ?? ''} ${event.getId() ?? ''}`)
      })
    })
    current = h
    h.known.set('$old', message('$old'))
    h.known.set('$reply', reply('$reply', '$root'))
    await h.respond({
      [ROOM_A]: [
        message('$m1'),
        reaction('$r1', '$old'),
        edit('$e1', '$reply'),
        message('$root'),
        reaction('$r2', '$reply'),
        message('$m2')
      ],
      [ROOM_B]: [message('$m3'), reaction('$r3', '$old')]
    })
    const room = h.client.getRoom(ROOM_A)
    const result = {
      seen,
      live: [liveIds(h, ROOM_A), liveIds(h, ROOM_B)],
      thread: idsOf(room?.getThread('$root')?.events ?? [])
    }
    h.stop()
    return result
  }

  it('shows the same events in the same order with the prefetch as without it', async () => {
    const without = await outcome(false)
    const withPrefetch = await outcome(true)

    expect(withPrefetch).toEqual(without)
    expect((withPrefetch as { seen: string[] }).seen.length).toBeGreaterThan(0)
  })
})

describe('a parent request that fails', () => {
  it('goes on with the sync, keeps the relation aggregated and asks again once at most', async () => {
    const h = start()
    h.failures.set('$old', 5)
    h.known.set('$old', message('$old'))

    await h.respond({
      [ROOM_A]: [message('$m1'), reaction('$r', '$old')],
      [ROOM_B]: [message('$m2')]
    })

    // The sync went on: the other room is there, the relation is not lost
    expect(liveIds(h, ROOM_B)).toContain('$m2')
    expect(liveIds(h, ROOM_A)).toContain('$m1')
    const room = h.client.getRoom(ROOM_A)
    const found = room?.relations.getChildEventsForEvent(
      '$old',
      'm.annotation',
      'm.reaction'
    )
    expect(idsOf(found?.getRelations() ?? [])).toEqual(['$r'])
    expect(h.asked.filter(id => id === '$old').length).toBeLessThanOrEqual(2)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(unhandled).toEqual([])
  })
})

describe('what is not asked', () => {
  it('asks nothing for a parent in the batch, a thread root of the batch, a plain reply or a thread reply', async () => {
    const h = start()
    await h.respond({
      [ROOM_A]: [
        message('$p'),
        reaction('$r1', '$p'), // parent in the batch
        message('$root'),
        reply('$t1', '$root'), // thread reply, root in the batch
        reaction('$r2', '$root'), // reaction on the thread root of the batch
        wire('$plain', 'm.room.message', {
          msgtype: 'm.text',
          body: 'plain',
          'm.relates_to': { 'm.in_reply_to': { event_id: '$gone' } }
        })
      ]
    })

    expect(h.asked).toEqual([])
  })

  it('does not start the request of a state event that carries a relation to a missing parent', async () => {
    // The SDK asks that parent itself, later; the prefetch starts only the
    // parents of real relations, so while the server holds its answers only
    // the one of the first room is asked (the SDK waits on it)
    const h = start({ holdEvents: true })
    h.known.set('$p', message('$p'))
    const response = h.respond({
      [ROOM_A]: [reaction('$r', '$p')],
      [ROOM_B]: [
        wire(
          '$state',
          'm.room.topic',
          {
            topic: 'x',
            'm.relates_to': {
              rel_type: 'm.annotation',
              event_id: '$gone',
              key: 'k'
            }
          },
          { state_key: '' }
        )
      ]
    })

    await poll(() => h.asked.length >= 1)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(h.asked).toEqual(['$p'])

    h.open()
    await response
  })

  it('asks nothing for an m.relates_to that names an event_id without rel_type', async () => {
    const h = start()
    await h.respond({
      [ROOM_A]: [
        message('$m1'),
        wire('$norel', 'm.room.message', {
          msgtype: 'm.text',
          body: 'x',
          'm.relates_to': { event_id: '$gone' }
        })
      ]
    })

    expect(h.asked).toEqual([])
  })

  it('asks nothing for a parent the room already holds', async () => {
    const h = start()
    await h.respond({ [ROOM_A]: [message('$held')] })
    await h.respond({ [ROOM_A]: [reaction('$late', '$held')] })

    expect(h.asked).toEqual([])
    expect(liveIds(h, ROOM_A)).toContain('$late')
  })
})

describe('a response the prefetch must not choke on', () => {
  it('goes on with the sync when a room has no timeline: the other rooms are still prefetched', async () => {
    const h = start({ holdEvents: true })
    h.known.set('$b1', message('$b1'))
    h.known.set('$b2', message('$b2'))
    const response = h.respond({
      [ROOM_A]: undefined,
      [ROOM_B]: [reaction('$r1', '$b1'), reaction('$r2', '$b2')]
    })

    // Both parents asked before the first answer: a serial client asks one
    await poll(() => h.asked.length >= 2)
    expect([...h.asked].sort()).toEqual(['$b1', '$b2'])

    h.open()
    await response
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(unhandled).toEqual([])
  })

  it('does not start a request for a relation whose event_id is no string, and the sync goes on', async () => {
    const h = start({ holdEvents: true })
    h.known.set('$p', message('$p'))
    const response = h.respond({
      [ROOM_A]: [reaction('$r', '$p')],
      [ROOM_B]: [
        message('$m2'),
        relation('$odd', 'm.reaction', 'm.annotation', 42)
      ]
    })

    await poll(() => h.asked.length >= 1)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(h.asked).toEqual(['$p'])

    h.open()
    await response
    expect(liveIds(h, ROOM_B)).toContain('$m2')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(unhandled).toEqual([])
  })
})

describe('a read of an event by someone else', () => {
  it('goes to the server each time, never to what the prefetch kept', async () => {
    const h = start({ holdEvents: true })
    h.known.set('$old', message('$old'))
    const response = h.respond({
      [ROOM_A]: [message('$m1'), reaction('$r', '$old')]
    })
    await poll(() => h.asked.length >= 1)
    h.open()
    await response
    const before = h.asked.filter(id => id === '$old').length

    // The thread root of a thread is read later, edited since
    h.known.set('$old', message('$old', { edited: true }))
    const read = await h.client.fetchRoomEvent(ROOM_A, '$old')
    const again = await h.client.fetchRoomEvent(ROOM_A, '$old')

    expect(read).toMatchObject({ edited: true })
    expect(again).toMatchObject({ edited: true })
    expect(h.asked.filter(id => id === '$old').length).toBe(before + 2)
  })
})

describe('a prefetched parent nobody takes', () => {
  it('is dropped once the response is processed: a later read of it goes to the server', async () => {
    // The SDK learns the thread root from the reply it asked first, and no
    // more asks the root itself: the prefetch had started it, nobody takes it
    const h = start()
    h.known.set('$reply', reply('$reply', '$root'))
    h.known.set('$root', message('$root'))
    await h.respond({
      [ROOM_A]: [reaction('$r1', '$reply'), reaction('$r2', '$root')]
    })
    expect(h.asked.filter(id => id === '$root')).toEqual(['$root'])

    await h.client.fetchRoomEvent(ROOM_A, '$root')

    expect(h.asked.filter(id => id === '$root')).toEqual(['$root', '$root'])
  })
})
