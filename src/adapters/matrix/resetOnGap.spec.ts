import {
  createClient,
  Direction,
  EventStatus,
  EventTimeline,
  MatrixEvent,
  type MatrixClient,
  type Room,
  RoomEvent,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import { type Logger } from 'matrix-js-sdk/lib/logger'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'
import { SlidingSyncSdk } from 'matrix-js-sdk/lib/sliding-sync-sdk'

import { eventsOf, mainEventsOf } from './mainTimeline'
import { resetOnGap } from './resetOnGap'
import { TimelineChains } from './timelineChain'

// The sync of a client that lost its connection for a while: the server
// answers `limited` with its latest events only, and the ones in between
// are never sent. The timeline must show what the server has, in its order.
const ME = '@me:twake.app'
const OTHER = '@other:twake.app'
const ROOM_ID = '!gap:twake.app'

const quiet: Logger = {
  trace: () => undefined,
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  getChild: () => quiet
}

type Raw = MSC3575RoomData['timeline'][number]

const message = (n: number): Raw => ({
  type: 'm.room.message',
  sender: OTHER,
  event_id: `$${String(n)}`,
  origin_server_ts: n,
  content: { msgtype: 'm.text', body: String(n) }
})
const range = (from: number, to: number): Raw[] =>
  Array.from({ length: to - from + 1 }, (_, i) => message(from + i))
const reply = (id: string, ts: number): Raw => ({
  type: 'm.room.message',
  sender: OTHER,
  event_id: id,
  origin_server_ts: ts,
  content: {
    msgtype: 'm.text',
    body: id,
    'm.relates_to': { rel_type: 'm.thread', event_id: '$30' }
  }
})
const state = (
  type: string,
  key: string,
  content: object
): MSC3575RoomData['required_state'][number] => ({
  type,
  state_key: key,
  sender: OTHER,
  event_id: `$state-${type}-${key}`,
  origin_server_ts: 0,
  content
})
const ROOM_STATE = [
  state('m.room.create', '', { creator: OTHER }),
  state('m.room.name', '', { name: 'Gap room' }),
  state('m.room.member', ME, { membership: 'join' }),
  state('m.room.member', OTHER, { membership: 'join' })
]

const bodiesOf = (room: Room): string[] =>
  mainEventsOf(room)
    .filter(event => event.getType() === 'm.room.message')
    .map(event => String(event.getContent().body))
const numbers = (from: number, to: number): string[] =>
  range(from, to).map(event => String(event.content.body))

interface Setup {
  client: MatrixClient
  room: Room
  fetchFn: jest.Mock
  createMessagesRequest: jest.Mock
  /** One room data of the sliding sync, as the server sends it. */
  receive: (data: Partial<MSC3575RoomData>, roomId?: string) => Promise<void>
}

/** A room the first sync brought: events 21 to 40, as `limited` window. */
async function syncedRoom(first: Raw[] = range(21, 40)): Promise<Setup> {
  const fetchFn = jest.fn(() => Promise.reject(new Error('no network')))
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME,
    timelineSupport: true,
    fetchFn
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const createMessagesRequest = jest.fn()
  client.createMessagesRequest = createMessagesRequest as never
  const slidingSync = new SlidingSync(
    'https://matrix.twake.app',
    new Map(),
    {},
    client,
    30_000
  )
  // Before the SDK listens, as the app does
  resetOnGap(client, slidingSync)
  new SlidingSyncSdk(slidingSync, client, {}, { logger: quiet })
  const receive = (
    data: Partial<MSC3575RoomData>,
    roomId = ROOM_ID
  ): Promise<void> =>
    slidingSync
      .emitPromised(SlidingSyncEvent.RoomData, roomId, {
        initial: false,
        required_state: [],
        joined_count: 2,
        ...data
      } as MSC3575RoomData)
      .then(() => undefined)
  await receive({
    initial: true,
    limited: true,
    prev_batch: 'p20',
    required_state: ROOM_STATE,
    timeline: first
  })
  const room = client.getRoom(ROOM_ID)
  if (!room) throw new Error('the first sync made no room')
  fetchFn.mockClear()
  return { client, room, fetchFn, createMessagesRequest, receive }
}

/** A message the user sent, as the client holds it while it goes out. */
function localEcho(
  room: Room,
  txnId: string,
  status: EventStatus,
  eventId?: string
): MatrixEvent {
  const echo = new MatrixEvent({
    type: 'm.room.message',
    sender: ME,
    room_id: ROOM_ID,
    event_id: `~${ROOM_ID}:${txnId}`,
    content: { msgtype: 'm.text', body: txnId }
  })
  echo.setTxnId(txnId)
  echo.setStatus(EventStatus.SENDING)
  room.addPendingEvent(echo, txnId)
  if (status !== EventStatus.SENDING)
    room.updatePendingEvent(echo, status, eventId)
  return echo
}

const echoOf = (txnId: string, eventId: string, ts: number): Raw => ({
  type: 'm.room.message',
  sender: ME,
  event_id: eventId,
  origin_server_ts: ts,
  content: { msgtype: 'm.text', body: txnId },
  unsigned: { transaction_id: txnId }
})

/** What the server answers to a page back: the newest event first. */
const olderPage = (
  from: number,
  to: number,
  end: string
): { start: string; end: string; chunk: Raw[] } => ({
  start: 'p-start',
  end,
  chunk: range(from, to).reverse()
})

describe('a gap left by the server in the main timeline', () => {
  it('holds only the events the server sent, never the ones before the gap', async () => {
    const { room, receive } = await syncedRoom()

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: range(46, 65)
    })

    expect(bodiesOf(room)).toEqual(numbers(46, 65))
  })

  it('pages back from the new token', async () => {
    const { room, receive } = await syncedRoom()

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: range(46, 65)
    })

    expect(room.getLiveTimeline().getPaginationToken(Direction.Backward)).toBe(
      'p45'
    )
  })

  it('puts an older page above the received events, in the order of the server', async () => {
    const { client, room, receive, createMessagesRequest } = await syncedRoom()
    createMessagesRequest.mockResolvedValue(olderPage(41, 45, 'p40'))

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: range(46, 65)
    })
    await client.paginateEventTimeline(room.getLiveTimeline(), {
      backwards: true,
      limit: 5
    })

    expect(createMessagesRequest).toHaveBeenCalledWith(
      ROOM_ID,
      'p45',
      5,
      Direction.Backward,
      undefined
    )
    expect(bodiesOf(room)).toEqual(numbers(41, 65))
  })

  it('keeps the name and the members of the room', async () => {
    const { room, receive } = await syncedRoom()

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: range(46, 65)
    })

    expect(bodiesOf(room)).toEqual(numbers(46, 65))
    expect(room.name).toBe('Gap room')
    expect(room.getMember(OTHER)?.membership).toBe('join')
    expect(room.getMember(ME)?.membership).toBe('join')
  })

  it('keeps the state of the room on its live timeline', async () => {
    const { room, receive } = await syncedRoom()

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: range(46, 65)
    })

    expect(bodiesOf(room)).toEqual(numbers(46, 65))
    // The SDK and the app read the state of the room by `currentState`
    // oxlint-disable-next-line typescript/no-deprecated -- the identity with the state of the live timeline is the point
    const current = room.currentState
    const live = room.getLiveTimeline().getState(EventTimeline.FORWARDS)
    expect(current).toBe(live)
    expect(live?.getStateEvents('m.room.name', '')?.getContent().name).toBe(
      'Gap room'
    )
  })
})

describe('a limited answer that leaves no gap', () => {
  it('adds the events of an answer that is not limited', async () => {
    const { room, receive } = await syncedRoom()

    await receive({ limited: false, timeline: range(41, 45) })

    expect(bodiesOf(room)).toEqual(numbers(21, 45))
  })

  it('keeps the history when the answer repeats an event it holds', async () => {
    const { room, receive } = await syncedRoom()

    await receive({
      limited: true,
      prev_batch: 'p35',
      timeline: range(36, 55)
    })

    expect(bodiesOf(room)).toEqual(numbers(21, 55))
  })

  it('keeps the history when an answer of an initial sync repeats the same window', async () => {
    const { room, receive } = await syncedRoom()

    await receive({
      initial: true,
      limited: true,
      prev_batch: 'p20',
      timeline: range(21, 40)
    })

    expect(bodiesOf(room)).toEqual(numbers(21, 40))
  })

  it('keeps the history when the only event it repeats is held in a thread', async () => {
    // The last thing the client saw was a reply of a thread
    const { room, receive } = await syncedRoom([
      ...range(21, 40),
      reply('$t1', 41)
    ])

    await receive({
      limited: true,
      prev_batch: 'p41',
      timeline: [reply('$t1', 41), ...range(42, 60)]
    })

    expect(bodiesOf(room).filter(body => body !== '$t1')).toEqual(
      numbers(21, 60).filter(body => body !== '41')
    )
  })

  it('shows a first sync of an unknown room as before', async () => {
    const { client, receive } = await syncedRoom()
    const other = '!other:twake.app'

    await receive(
      {
        initial: true,
        limited: true,
        prev_batch: 'p10',
        timeline: range(11, 30)
      },
      other
    )
    const room = client.getRoom(other)

    expect(room && bodiesOf(room)).toEqual(numbers(11, 30))
    expect(room?.getLiveTimeline().getPaginationToken(Direction.Backward)).toBe(
      'p10'
    )
  })
})

describe('a message of the user while the gap is left', () => {
  const GAP = { limited: true, prev_batch: 'p45', timeline: range(46, 65) }

  it('keeps a message still sending, once, after the received events', async () => {
    const { room, receive } = await syncedRoom()
    localEcho(room, 'sending', EventStatus.SENDING)

    await receive(GAP)

    expect(bodiesOf(room)).toEqual([...numbers(46, 65), 'sending'])
  })

  it('keeps a message that failed to send, once, after the received events', async () => {
    const { room, receive } = await syncedRoom()
    localEcho(room, 'failed', EventStatus.NOT_SENT)

    await receive(GAP)

    expect(bodiesOf(room)).toEqual([...numbers(46, 65), 'failed'])
  })

  it('keeps both in the order they were written', async () => {
    const { room, receive } = await syncedRoom()
    localEcho(room, 'failed', EventStatus.NOT_SENT)
    localEcho(room, 'sending', EventStatus.SENDING)

    await receive(GAP)

    expect(bodiesOf(room)).toEqual([...numbers(46, 65), 'failed', 'sending'])
  })

  it('does not double a message still sending once the server confirms it', async () => {
    const { room, receive } = await syncedRoom()
    localEcho(room, 'sending', EventStatus.SENDING)
    await receive(GAP)

    await receive({
      limited: false,
      timeline: [echoOf('sending', '$sending', 70)]
    })

    expect(bodiesOf(room)).toEqual([...numbers(46, 65), 'sending'])
    const sent = mainEventsOf(room).find(
      event => event.getContent().body === 'sending'
    )
    expect(sent?.getId()).toBe('$sending')
    expect(sent?.status).toBeNull()
  })

  it('handles the gap when the only event it repeats is a message sent but not yet echoed', async () => {
    const { room, receive } = await syncedRoom()
    localEcho(room, 'mine', EventStatus.SENT, '$mine')

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: [
        ...range(46, 50),
        echoOf('mine', '$mine', 50.5),
        ...range(51, 65)
      ]
    })

    expect(bodiesOf(room)).toEqual([
      ...numbers(46, 50),
      'mine',
      ...numbers(51, 65)
    ])
  })
})

describe('a gap in a room with threads', () => {
  const withThread = (): Promise<Setup> =>
    syncedRoom([...range(21, 40), reply('$t1', 41), reply('$t2', 42)])
  const repliesOf = (room: Room): string[] =>
    (room.getThread('$30')?.events ?? [])
      .map(event => event.getId() ?? '')
      .filter(id => id.startsWith('$t'))

  it('sends no request', async () => {
    const { receive, fetchFn, createMessagesRequest } = await withThread()

    await receive({
      limited: true,
      prev_batch: 'p60',
      timeline: range(61, 80)
    })
    await new Promise(resolve => setTimeout(resolve, 20))

    expect(fetchFn).not.toHaveBeenCalled()
    expect(createMessagesRequest).not.toHaveBeenCalled()
  })

  it('keeps the events of the threads and the main timeline of the server', async () => {
    const { room, receive } = await withThread()
    expect(repliesOf(room)).toEqual(['$t1', '$t2'])

    await receive({
      limited: true,
      prev_batch: 'p60',
      timeline: range(61, 80)
    })

    expect(repliesOf(room)).toEqual(['$t1', '$t2'])
    expect(bodiesOf(room)).toEqual(numbers(61, 80))
  })
})

describe('a page asked before the gap and answered after it', () => {
  interface Page {
    start: string
    end?: string
    chunk: Raw[]
  }
  /** A page of /messages: the newest first going back, the oldest first going down. */
  const pageOf = (
    from: number,
    to: number,
    end: string | undefined,
    backwards = true
  ): Page => ({
    start: 'p-start',
    ...(end && { end }),
    chunk: backwards ? range(from, to).reverse() : range(from, to)
  })
  /** The server, by token: the answer to a page, held back when `gate` says so. */
  function serve(
    createMessagesRequest: jest.Mock,
    pages: Record<string, Page>,
    gate: { token: string; until: Promise<void> }
  ): void {
    createMessagesRequest.mockImplementation(
      async (_roomId: string, token: string) => {
        if (token === gate.token) await gate.until
        const page = pages[token]
        if (!page) throw new Error(`no page for ${token}`)
        return page
      }
    )
  }
  const hold = (): { until: Promise<void>; release: () => void } => {
    let release = (): void => undefined
    const until = new Promise<void>(resolve => {
      release = resolve
    })
    return { until, release }
  }
  const GAP = { limited: true, prev_batch: 'p45', timeline: range(46, 65) }
  const BACK: Record<string, Page> = {
    p45: pageOf(41, 45, 'p40'),
    p40: pageOf(21, 40, 'p20'),
    p20: pageOf(11, 20, 'p10'),
    p10: pageOf(1, 10, undefined)
  }
  /**
   * The server as it pages, by token and size: `p<n>` goes back from the
   * event n, `f<n>` goes down from it, the latest being 65. The answer to
   * `gated` waits for `until`.
   */
  function serveBySize(
    createMessagesRequest: jest.Mock,
    gated: { token: string; until: Promise<void> }
  ): void {
    const LATEST = 65
    createMessagesRequest.mockImplementation(
      async (_roomId: string, token: string, limit: number) => {
        if (token === gated.token) await gated.until
        const at = Number(token.slice(1))
        if (token.startsWith('p')) {
          const from = Math.max(1, at - limit + 1)
          return pageOf(from, at, from > 1 ? `p${String(from - 1)}` : undefined)
        }
        const to = Math.min(LATEST, at + limit)
        return pageOf(
          at + 1,
          to,
          to < LATEST ? `f${String(to)}` : undefined,
          false
        )
      }
    )
  }
  /** The messages in order, once each, from the first to the last one shown. */
  const expectNothingMissing = (bodies: string[], last: number): void => {
    expect(bodies).toEqual(numbers(Number(bodies[0]), last))
  }
  const bodiesOfEvents = (events: MatrixEvent[]): string[] =>
    events
      .filter(event => event.getType() === 'm.room.message')
      .map(event => String(event.getContent().body))

  it('holds every message once, in the order of the server, after the reader paged up from the latest', async () => {
    const { client, room, receive, createMessagesRequest } = await syncedRoom()
    const { until, release } = hold()
    serve(createMessagesRequest, BACK, { token: 'p20', until })
    const inFlight = client.paginateEventTimeline(room.getLiveTimeline(), {
      backwards: true,
      limit: 10
    })

    await receive(GAP)
    release()
    await inFlight
    const chains = new TimelineChains(client)
    for (let page = 0; page < 8; page += 1)
      await chains.paginate(room, undefined, true)

    expect(bodiesOf(room)).toEqual(numbers(1, 65))
  })

  describe('in a timeline reached by a jump', () => {
    /** A message far back: one /context brings 8 to 12, as in the app. */
    async function jumped(): Promise<
      Setup & { chains: TimelineChains; jump: EventTimeline }
    > {
      const setup = await syncedRoom()
      Object.assign(setup.client.http, {
        authedRequest: jest.fn((_method: string, path: string) =>
          path.includes('/context/')
            ? Promise.resolve({
                start: 'p7',
                end: 'f12',
                events_before: [message(9), message(8)],
                event: message(10),
                events_after: [message(11), message(12)],
                state: []
              })
            : Promise.reject(new Error('no network'))
        )
      })
      const chains = new TimelineChains(setup.client)
      const jump = (await chains.of(setup.room, '$10'))[0]
      if (!jump) throw new Error('the jump made no timeline')
      return { ...setup, chains, jump }
    }
    const viewFrom = async (
      chains: TimelineChains,
      room: Room
    ): Promise<string[]> =>
      bodiesOfEvents(eventsOf(await chains.of(room, '$10')))

    it('shows every message once, in order, when the jump is already joined to the latest messages and a page back is in flight', async () => {
      const { client, room, receive, createMessagesRequest, chains, jump } =
        await jumped()
      // The reader came down from the jump to the latest messages: joined
      createMessagesRequest.mockResolvedValueOnce(pageOf(13, 21, 'f21', false))
      await client.paginateEventTimeline(jump, { backwards: false, limit: 10 })
      expect(
        room.getLiveTimeline().getNeighbouringTimeline(Direction.Backward)
      ).toBe(jump)
      const { until, release } = hold()
      serve(
        createMessagesRequest,
        { ...BACK, p7: pageOf(1, 7, undefined) },
        {
          token: 'p7',
          until
        }
      )
      const inFlight = client.paginateEventTimeline(jump, {
        backwards: true,
        limit: 10
      })

      await receive(GAP)
      release()
      await inFlight
      for (let page = 0; page < 8; page += 1)
        await chains.paginate(room, undefined, true)

      expect(bodiesOf(room)).toEqual(numbers(1, 65))
    })

    it('shows no message twice, and in order, when the jump is not joined yet and the reader pages down', async () => {
      const { client, room, receive, createMessagesRequest, chains, jump } =
        await jumped()
      const { until, release } = hold()
      serve(
        createMessagesRequest,
        {
          f12: pageOf(13, 20, 'f20', false),
          f20: pageOf(21, 40, 'f40', false),
          f40: pageOf(41, 60, 'f60', false),
          f60: pageOf(61, 65, undefined, false)
        },
        { token: 'f12', until }
      )
      const inFlight = client.paginateEventTimeline(jump, {
        backwards: false,
        limit: 10
      })

      await receive(GAP)
      release()
      await inFlight
      for (let page = 0; page < 8; page += 1)
        await chains.paginate(room, '$10', false)

      expect(await viewFrom(chains, room)).toEqual(numbers(8, 65))
    })

    it('shows every message once, in order, when a page down of a jump not joined is in flight and the reader pages up from the latest', async () => {
      const { client, room, receive, createMessagesRequest, chains, jump } =
        await jumped()
      const { until, release } = hold()
      serveBySize(createMessagesRequest, { token: 'f12', until })
      const inFlight = client.paginateEventTimeline(jump, {
        backwards: false,
        limit: 10
      })

      await receive(GAP)
      release()
      await inFlight
      for (let page = 0; page < 8; page += 1)
        await chains.paginate(room, undefined, true)

      expect(bodiesOf(room)).toEqual(numbers(1, 65))
    })

    it('shows every message once, in order, when a page back of a jump not joined is in flight and the reader pages down from the anchored view', async () => {
      const { client, room, receive, createMessagesRequest, chains, jump } =
        await jumped()
      const { until, release } = hold()
      serveBySize(createMessagesRequest, { token: 'p7', until })
      const inFlight = client.paginateEventTimeline(jump, {
        backwards: true,
        limit: 4
      })

      await receive(GAP)
      release()
      await inFlight
      // The reader opens a message of that page: $5, a jump of the server if need be
      Object.assign(client.http, {
        authedRequest: jest.fn(() =>
          Promise.resolve({
            start: 'p2',
            end: 'f7',
            events_before: [message(4), message(3)],
            event: message(5),
            events_after: [message(6), message(7)],
            state: []
          })
        )
      })
      for (let page = 0; page < 8; page += 1)
        await chains.paginate(room, '$5', false)

      const view = bodiesOfEvents(eventsOf(await chains.of(room, '$5')))
      expect(Number(view[0])).toBeLessThanOrEqual(5)
      expectNothingMissing(view, 65)
    })
  })
})

describe('a live timeline that holds a single event before the gap', () => {
  it('holds only the events the server sent', async () => {
    const { room, receive } = await syncedRoom([message(40)])

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: range(46, 65)
    })

    expect(bodiesOf(room)).toEqual(numbers(46, 65))
  })
})

describe('a message not sent yet that comes back after the gap', () => {
  it('is not announced as a new live event', async () => {
    const { room, receive } = await syncedRoom()
    const echo = localEcho(room, 'sending', EventStatus.SENDING)
    const announced: boolean[] = []
    room.on(RoomEvent.Timeline, (event, _room, _toStart, _removed, data) => {
      if (event === echo) announced.push(data.liveEvent === true)
    })

    await receive({
      limited: true,
      prev_batch: 'p45',
      timeline: range(46, 65)
    })

    expect(bodiesOf(room)).toEqual([...numbers(46, 65), 'sending'])
    // It came back, and quietly: it neither notifies nor counts as incoming
    expect(announced).toEqual([false])
  })
})
