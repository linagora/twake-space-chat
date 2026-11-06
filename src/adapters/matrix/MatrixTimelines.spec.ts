// A message far back in the history (a pin, a link) is shown by one jump
// (`GET /rooms/{roomId}/context/{eventId}`), never by paging the latest
// messages back to it (Clément, 2026-11-06). The real client and the real
// room; only the homeserver is played here, so that every request counts.
import {
  createClient,
  Direction,
  EventType,
  type MatrixClient,
  MatrixError,
  MatrixEvent,
  Room
} from 'matrix-js-sdk'

import { MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixNotificationSettings } from './MatrixNotificationSettings'
import { MatrixTimelines } from './MatrixTimelines'

const ROOM_ID = '!room:twake.app'
const ME = '@alice:twake.app'
/** Events of the room on the server: the creation, then messages. */
const HISTORY = 200
/** What the sync brought: the latest messages only. */
const SYNCED = 20
const FAR = '$e10'
const LATEST = `$e${String(HISTORY - 1)}`

const eventAt = (index: number): Record<string, unknown> =>
  index === 0
    ? {
        event_id: '$e0',
        room_id: ROOM_ID,
        sender: ME,
        type: EventType.RoomCreate,
        state_key: '',
        origin_server_ts: 0,
        content: { creator: ME, room_version: '10' }
      }
    : {
        event_id: `$e${String(index)}`,
        room_id: ROOM_ID,
        sender: '@bob:twake.app',
        type: EventType.RoomMessage,
        origin_server_ts: index * 1000,
        content: { msgtype: 'm.text', body: `message ${String(index)}` }
      }

/** A token sits between two events: `t12` is just before `$e12`. */
const token = (index: number): string => `t${String(index)}`
const indexOf = (value: string): number => Number(value.slice(1))

interface Request {
  path: string
  params: Record<string, string>
}

interface Homeserver {
  timelines: MatrixTimelines
  /** Every request sent, in order. */
  requests: Request[]
  /** The requests sent whose path holds this part. */
  sent: (part: '/context/' | '/messages') => Request[]
  /** The next requests fail, as a network down would. */
  goOffline: () => void
}

/**
 * The room as the sync left it (the latest messages, a token to page back),
 * and a homeserver that serves its whole history.
 */
async function setup(
  extraEvents: Record<string, Record<string, unknown>> = {}
): Promise<Homeserver> {
  const client: MatrixClient = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME,
    // What startMatrixChat must give the client for a jump to exist
    timelineSupport: true
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const requests: Request[] = []
  let isOffline = false
  const answer = (path: string, params: Record<string, string>): unknown => {
    const context = /\/context\/([^/]+)$/.exec(path)
    if (context) {
      const eventId = decodeURIComponent(context[1] ?? '')
      const extra = extraEvents[eventId]
      if (extra) {
        return { event: extra, events_before: [], events_after: [], state: [] }
      }
      const index = indexOf(eventId.slice(1))
      if (!eventId.startsWith('$e') || !(index >= 0 && index < HISTORY)) {
        throw new MatrixError({ errcode: 'M_NOT_FOUND' }, 404)
      }
      // limit=0, as the client asks: the event alone, and its tokens
      return {
        event: eventAt(index),
        events_before: [],
        events_after: [],
        state: [eventAt(0)],
        start: token(index),
        end: token(index + 1)
      }
    }
    if (path.endsWith('/messages')) {
      const from = indexOf(params.from ?? token(HISTORY))
      const limit = Number(params.limit ?? '30')
      if (params.dir === Direction.Backward) {
        const to = Math.max(0, from - limit)
        const chunk = []
        for (let i = from - 1; i >= to; i -= 1) chunk.push(eventAt(i))
        return {
          chunk,
          start: token(from),
          ...(to > 0 && { end: token(to) }),
          state: []
        }
      }
      const to = Math.min(HISTORY, from + limit)
      const chunk = []
      for (let i = from; i < to; i += 1) chunk.push(eventAt(i))
      return { chunk, start: token(from), end: token(to), state: [] }
    }
    throw new Error(`Not served here: ${path}`)
  }
  jest
    .spyOn(client.http, 'authedRequest')
    .mockImplementation((_method, path, params) => {
      const query = Object.fromEntries(
        Object.entries(params ?? {}).map(([key, value]) => [key, String(value)])
      )
      requests.push({ path, params: query })
      if (isOffline) return Promise.reject(new Error('offline'))
      // A path the server does not serve rejects with the error answer throws
      return Promise.resolve().then(() => answer(path, query) as never)
    })

  const room = new Room(ROOM_ID, client, ME, { timelineSupport: true })
  const live = room.getLiveTimeline()
  live.initialiseState([new MatrixEvent(eventAt(0))])
  live.setPaginationToken(token(HISTORY - SYNCED), Direction.Backward)
  const synced = []
  for (let i = HISTORY - SYNCED; i < HISTORY; i += 1) {
    synced.push(new MatrixEvent(eventAt(i)))
  }
  await room.addLiveEvents(synced, { addToState: false })
  client.store.storeRoom(room)

  const prefs = new MatrixAccountPrefs(client, () => undefined)
  return {
    timelines: new MatrixTimelines(
      client,
      prefs,
      new MatrixNotificationSettings(client),
      () => undefined
    ),
    requests,
    sent: part => requests.filter(request => request.path.includes(part)),
    goOffline: () => {
      isOffline = true
    }
  }
}

const idsOf = (messages: readonly { id: string }[]): string[] =>
  messages.map(message => message.id)

/** Pages forward from the message until the view reaches the latest. */
async function readDownToLatest(
  timelines: MatrixTimelines,
  anchor: string
): Promise<void> {
  for (
    let page = 0;
    page < 20 && (await timelines.fetchHasNewerMessages(ROOM_ID, anchor));
    page += 1
  ) {
    expect(await timelines.saveNewerMessages(ROOM_ID, anchor)).toEqual({
      ok: true
    })
  }
}

describe('MatrixTimelines, a message far back', () => {
  it('shows a message far back from a single request for its context', async () => {
    const { timelines, sent } = await setup()

    const messages = await timelines.fetchRoomMessages(ROOM_ID, FAR)

    expect(idsOf(messages)).toContain(FAR)
    expect(sent('/context/')).toHaveLength(1)
    expect(sent('/messages')).toHaveLength(0)
  })

  it('asks nothing again for a message it already went to', async () => {
    const { timelines, sent } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)

    await timelines.fetchRoomMessages(ROOM_ID, FAR)
    await timelines.fetchHasNewerMessages(ROOM_ID, FAR)
    await timelines.fetchHasOlderMessages(ROOM_ID, FAR)
    await timelines.fetchRoomEvents(ROOM_ID, FAR)

    expect(sent('/context/')).toHaveLength(1)
  })

  it('says newer messages lie between a message far back and the latest', async () => {
    const { timelines } = await setup()

    const messages = await timelines.fetchRoomMessages(ROOM_ID, FAR)

    expect(idsOf(messages)).not.toContain(LATEST)
    expect(await timelines.fetchHasNewerMessages(ROOM_ID, FAR)).toBe(true)
    expect(await timelines.fetchHasOlderMessages(ROOM_ID, FAR)).toBe(true)
  })

  it('leaves the latest messages as they were while the reader is far back', async () => {
    const { timelines } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)

    const latest = await timelines.fetchRoomMessages(ROOM_ID)

    expect(idsOf(latest)).toContain(LATEST)
    expect(idsOf(latest)).not.toContain(FAR)
    expect(await timelines.fetchHasNewerMessages(ROOM_ID)).toBe(false)
  })

  it('brings the page above a message far back, around it', async () => {
    const { timelines } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)

    expect(await timelines.saveOlderMessages(ROOM_ID, FAR)).toEqual({
      ok: true
    })

    const messages = idsOf(await timelines.fetchRoomMessages(ROOM_ID, FAR))
    expect(messages).toContain('$e9')
    expect(messages).toContain(FAR)
    expect(messages).not.toContain(LATEST)
  })

  it('has nothing older once the page above a message far back reaches the creation', async () => {
    const { timelines } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)
    await timelines.saveOlderMessages(ROOM_ID, FAR)

    expect(idsOf(await timelines.fetchRoomMessages(ROOM_ID, FAR))).toContain(
      '$e1'
    )
    expect(await timelines.fetchHasOlderMessages(ROOM_ID, FAR)).toBe(false)
  })

  it('brings the page below a message far back', async () => {
    const { timelines } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)

    expect(await timelines.saveNewerMessages(ROOM_ID, FAR)).toEqual({
      ok: true
    })

    const messages = idsOf(await timelines.fetchRoomMessages(ROOM_ID, FAR))
    expect(messages).toContain(FAR)
    expect(messages).toContain('$e11')
  })

  it('reaches the latest messages by newer pages, then has nothing newer', async () => {
    const { timelines, sent } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)

    await readDownToLatest(timelines, FAR)

    expect(await timelines.fetchHasNewerMessages(ROOM_ID, FAR)).toBe(false)
    // One window from the message to the latest, as the room shows it
    const latest = idsOf(await timelines.fetchRoomMessages(ROOM_ID))
    expect(latest).toContain(FAR)
    expect(latest).toContain(LATEST)
    // 180 events between them, 30 a page
    expect(sent('/messages').length).toBeLessThanOrEqual(7)
  })

  it('still brings older messages once the jump has reached the latest', async () => {
    const { timelines, sent } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)
    await readDownToLatest(timelines, FAR)
    const before = sent('/messages').length

    expect(await timelines.fetchHasOlderMessages(ROOM_ID)).toBe(true)
    expect(await timelines.saveOlderMessages(ROOM_ID)).toEqual({ ok: true })

    // The page above the oldest message shown, in one request
    const latest = idsOf(await timelines.fetchRoomMessages(ROOM_ID))
    expect(latest).toContain('$e9')
    expect(sent('/messages')).toHaveLength(before + 1)
  })

  it('shows the latest messages for a message the server does not know', async () => {
    const { timelines } = await setup()

    const messages = await timelines.fetchRoomMessages(ROOM_ID, '$gone')

    expect(idsOf(messages)).toContain(LATEST)
    expect(await timelines.fetchHasNewerMessages(ROOM_ID, '$gone')).toBe(false)
  })

  it('shows the latest messages for a reply inside a thread', async () => {
    const { timelines } = await setup({
      $reply: {
        event_id: '$reply',
        room_id: ROOM_ID,
        sender: '@bob:twake.app',
        type: EventType.RoomMessage,
        origin_server_ts: 5_500,
        content: {
          msgtype: 'm.text',
          body: 'in the thread',
          'm.relates_to': { rel_type: 'm.thread', event_id: '$e5' }
        }
      }
    })

    const messages = await timelines.fetchRoomMessages(ROOM_ID, '$reply')

    expect(idsOf(messages)).toContain(LATEST)
    expect(await timelines.fetchHasNewerMessages(ROOM_ID, '$reply')).toBe(false)
  })

  it('asks the server nothing for a message already among the latest', async () => {
    const { timelines, requests } = await setup()

    const messages = await timelines.fetchRoomMessages(ROOM_ID, LATEST)

    expect(idsOf(messages)).toContain(LATEST)
    expect(await timelines.fetchHasNewerMessages(ROOM_ID, LATEST)).toBe(false)
    expect(requests).toHaveLength(0)
  })

  it('asks the server nothing without a message to go to', async () => {
    const { timelines, requests } = await setup()

    await timelines.fetchRoomMessages(ROOM_ID)
    await timelines.fetchHasOlderMessages(ROOM_ID)
    await timelines.fetchHasNewerMessages(ROOM_ID)

    expect(requests).toHaveLength(0)
  })

  it('says a newer page could not be loaded', async () => {
    const { timelines, goOffline } = await setup()
    await timelines.fetchRoomMessages(ROOM_ID, FAR)
    goOffline()

    expect(await timelines.saveNewerMessages(ROOM_ID, FAR)).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(await timelines.fetchHasNewerMessages(ROOM_ID, FAR)).toBe(true)
  })

  it('shows nothing of a room the account is not in, and asks nothing', async () => {
    const { timelines, requests } = await setup()
    const other = '!other:twake.app'

    expect(await timelines.fetchRoomMessages(other, FAR)).toEqual([])
    expect(await timelines.fetchRoomEvents(other, FAR)).toEqual([])
    expect(await timelines.fetchHasOlderMessages(other, FAR)).toBe(false)
    expect(await timelines.fetchHasNewerMessages(other, FAR)).toBe(false)
    expect(await timelines.saveNewerMessages(other, FAR)).toEqual({
      ok: false,
      error: 'room_not_found'
    })
    expect(requests).toEqual([])
  })
})
