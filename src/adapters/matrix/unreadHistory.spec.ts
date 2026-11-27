import {
  Direction,
  EventType,
  MatrixEvent,
  ReceiptType,
  type Room
} from 'matrix-js-sdk'

import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'
import { TimelineChains } from './timelineChain'
import { loadUnreadHistory } from './unreadHistory'

// A room opens: its history is paged back until it holds where the user
// stopped (a read receipt or their own last message), the start of the room
// or about 300 messages, 30 to 100 events per request (Dxxx, 2026-11-27)

const ALICE = '@alice:twake.app'

const theirs = (id: string): MatrixEvent => makeEvent(id, ALICE, 'hello')
const mine = (id: string): MatrixEvent => makeEvent(id, ME, 'hello')
const run = (name: string, count: number): MatrixEvent[] =>
  Array.from({ length: count }, (_, i) => theirs(`$${name}${String(i)}`))
const other = (id: string, type: string, sender = ALICE): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type,
    origin_server_ts: 1,
    content: {}
  })

interface Setup {
  /** The sizes asked, in order. */
  asked: number[]
  notify: jest.Mock
  held: () => number
  load: () => ReturnType<typeof loadUnreadHistory>
}

/**
 * A room holding `latest`, and a server that answers each request with the
 * next of `pages` (the nearest first), up to the size asked.
 */
async function open({
  latest = run('latest', 20),
  older = () => [],
  prepare
}: {
  latest?: MatrixEvent[]
  /** The events of the page `index`, oldest first; null: the request fails. */
  older?: (index: number, size: number) => MatrixEvent[] | null
  prepare?: (room: Room) => void
} = {}): Promise<Setup> {
  const room = makeRoom()
  const { client } = room
  const live = room.getLiveTimeline()
  await room.addLiveEvents(latest, { addToState: false })
  live.setPaginationToken('more', Direction.Backward)
  prepare?.(room)
  const asked: number[] = []
  jest
    .spyOn(client, 'paginateEventTimeline')
    .mockImplementation((timeline, options) => {
      const size = options.limit ?? 0
      const page = older(asked.length, size)
      asked.push(size)
      if (!page) return Promise.reject(new Error('offline'))
      room.addEventsToTimeline(
        [...page].reverse(),
        true,
        false,
        timeline,
        'more'
      )
      return Promise.resolve(true)
    })
  const notify = jest.fn()
  return {
    asked,
    notify,
    held: () => live.getEvents().length,
    load: () =>
      loadUnreadHistory(client, new TimelineChains(client), room, notify)
  }
}

const receiptOn = (room: Room, eventId: string, type: ReceiptType): void => {
  room.addReceipt(
    new MatrixEvent({
      type: EventType.Receipt,
      room_id: ROOM_ID,
      content: { [eventId]: { [type]: { [ME]: { ts: 2 } } } }
    })
  )
}

/** Pages of `size` messages of others, with `last` in the page `at`. */
const until =
  (at: number, last: MatrixEvent) =>
  (index: number, size: number): MatrixEvent[] =>
    index === at
      ? [last, ...run(`p${String(index)}n`, size - 1)]
      : run(`p${String(index)}n`, size)

describe('loadUnreadHistory', () => {
  it.each([
    ['a public read receipt', ReceiptType.Read],
    ['a private read receipt', ReceiptType.ReadPrivate]
  ])('asks nothing when %s is held', async (_what, type) => {
    const room = await open({
      prepare: held => {
        receiptOn(held, '$latest3', type)
      }
    })

    expect(await room.load()).toEqual({ ok: true })
    expect(room.asked).toEqual([])
    expect(room.notify).not.toHaveBeenCalled()
  })

  it('asks nothing when an own message is held', async () => {
    const room = await open({ latest: [mine('$mine'), ...run('latest', 5)] })

    await room.load()

    expect(room.asked).toEqual([])
  })

  it('asks nothing when the room is held from its start', async () => {
    const room = await open({
      latest: [other('$create', EventType.RoomCreate), ...run('latest', 5)]
    })

    await room.load()

    expect(room.asked).toEqual([])
  })

  it.each([
    ['their read receipt', null],
    ['their own last message', mine('$stop')]
  ])('pages back to %s, no further', async (_what, own) => {
    const room = await open({
      older: until(2, own ?? theirs('$stop')),
      prepare: held => {
        // On an event the room does not hold yet
        if (!own) receiptOn(held, '$stop', ReceiptType.Read)
      }
    })

    expect(await room.load()).toEqual({ ok: true })
    expect(room.asked).toHaveLength(3)
    expect(room.notify).toHaveBeenCalled()
  })

  it('stops at the start of the room', async () => {
    const room = await open({
      older: index =>
        index === 1
          ? [other('$create', EventType.RoomCreate), ...run('first', 3)]
          : run(`p${String(index)}n`, 30)
    })

    await room.load()

    expect(room.asked).toHaveLength(2)
  })

  it('goes past an own reaction, which is no message of theirs', async () => {
    const room = await open({
      latest: [other('$react', EventType.Reaction, ME), ...run('latest', 5)],
      older: until(0, mine('$stop'))
    })

    await room.load()

    expect(room.asked).toHaveLength(1)
  })

  it('stops at about 300 messages, 30 to 100 events a request, then asks nothing', async () => {
    const room = await open({
      older: (index, size) => run(`p${String(index)}n`, size)
    })

    await room.load()

    expect(room.held()).toBeGreaterThanOrEqual(300)
    expect(room.held()).toBeLessThanOrEqual(330)
    expect(Math.min(...room.asked)).toBeGreaterThanOrEqual(30)
    expect(Math.max(...room.asked)).toBeLessThanOrEqual(100)
    // Large pages: few requests
    expect(room.asked.length).toBeLessThanOrEqual(4)

    const requests = room.asked.length
    await room.load()

    expect(room.asked).toHaveLength(requests)
  })

  it.each([
    ['of nothing but states', 5],
    ['that come back empty', 0]
  ])('ends within 20 requests on pages %s', async (_what, count) => {
    const room = await open({
      older: index =>
        Array.from({ length: count }, (_, i) =>
          other(`$s${String(index)}x${String(i)}`, EventType.RoomTopic)
        )
    })

    expect(await room.load()).toEqual({ ok: true })
    expect(room.asked.length).toBeGreaterThan(1)
    expect(room.asked.length).toBeLessThanOrEqual(20)
  })

  it('stops at a request that fails, says so, and keeps what it read', async () => {
    const room = await open({
      older: index => (index === 0 ? run('p', 30) : null)
    })

    expect(await room.load()).toEqual({ ok: false, error: 'request_failed' })
    expect(room.asked).toHaveLength(2)
    expect(room.held()).toBe(50)
    expect(room.notify).toHaveBeenCalled()
  })
})
