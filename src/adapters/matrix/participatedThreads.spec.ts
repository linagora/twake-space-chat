import {
  createClient,
  EventType,
  MatrixEvent,
  ReceiptType,
  Room,
  ThreadFilterType,
  type IEvent,
  type MatrixClient,
  type Thread
} from 'matrix-js-sdk'

import {
  shouldReloadThread,
  watchParticipatedThreads
} from './participatedThreads'

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const ROOM_ID = '!room:twake.app'

type Raw = Partial<IEvent>

const rawMessage = (
  eventId: string,
  sender: string,
  threadRootId?: string
): Raw => ({
  event_id: eventId,
  room_id: ROOM_ID,
  sender,
  type: EventType.RoomMessage,
  origin_server_ts: 1,
  content: {
    msgtype: 'm.text',
    body: 'hello',
    ...(threadRootId && {
      'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
    })
  }
})

/** A thread root as `/threads` sends it: its latest reply bundled, or not. */
const rawRoot = (
  rootId: string,
  latest?: { eventId: string; sender: string }
): Raw => ({
  ...rawMessage(rootId, ALICE),
  ...(latest && {
    unsigned: {
      'm.relations': {
        'm.thread': {
          latest_event: rawMessage(latest.eventId, latest.sender, rootId),
          count: 1,
          current_user_participated: true
        }
      }
    }
  })
})

const makeReceipt = (eventId: string, threadId?: string): MatrixEvent =>
  new MatrixEvent({
    type: EventType.Receipt,
    room_id: ROOM_ID,
    content: {
      [eventId]: {
        [ReceiptType.Read]: {
          [ME]: { ts: 2, ...(threadId && { thread_id: threadId }) }
        }
      }
    }
  })

/** `flush` waits for nothing: lets the requests it started come back. */
const settle = (): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, 0)
  })

const defer = <T>(): {
  promise: Promise<T>
  resolve: (value: T) => void
} => {
  let settleWith: (value: T) => void = () => undefined
  const promise = new Promise<T>(resolve => {
    settleWith = resolve
  })
  return { promise, resolve: settleWith }
}

type Page = Awaited<ReturnType<MatrixClient['createThreadListMessagesRequest']>>
const page = (...roots: Raw[]): Page => ({ chunk: roots as IEvent[] })

const makeClient = (): MatrixClient => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  return client
}

/**
 * A room the client knows, with one message of Alice not read in its main
 * timeline unless `main` says otherwise, the server answering `roots`.
 */
interface Scene {
  room: Room
  request: jest.SpiedFunction<MatrixClient['createThreadListMessagesRequest']>
  paginate: jest.SpiedFunction<MatrixClient['paginateEventTimeline']>
  processThreadRoots: jest.SpiedFunction<Room['processThreadRoots']>
  onLoaded: jest.Mock<undefined, [string]>
  watch: ReturnType<typeof watchParticipatedThreads>
  gap: () => Promise<void>
}

const setup = async (
  roots: Raw[] = [rawRoot('$root')],
  main: MatrixEvent[] = [new MatrixEvent(rawMessage('$m1', ALICE))]
): Promise<Scene> => {
  const client = makeClient()
  const room = new Room(ROOM_ID, client, ME)
  await room.addLiveEvents(main, { addToState: false })
  jest
    .spyOn(client, 'getRoom')
    .mockImplementation(roomId => (roomId === ROOM_ID ? room : null))
  const request = jest
    .spyOn(client, 'createThreadListMessagesRequest')
    .mockResolvedValue(page(...roots))
  const paginate = jest
    .spyOn(client, 'paginateEventTimeline')
    .mockResolvedValue(true)
  const processThreadRoots = jest.spyOn(room, 'processThreadRoots')
  const onLoaded = jest.fn<undefined, [string]>()
  const watch = watchParticipatedThreads(client, onLoaded)
  const gap = async (): Promise<void> => {
    watch.noteRoomData(ROOM_ID, { limited: true })
    watch.flush()
    await settle()
  }
  return {
    room,
    request,
    paginate,
    processThreadRoots,
    onLoaded,
    watch,
    gap
  }
}

/** A thread the room holds, with one reply of Alice, `$held`. */
const holdThread = (room: Room, rootId = '$root'): Thread => {
  const thread = room.createThread(
    rootId,
    new MatrixEvent(rawMessage(rootId, ALICE)),
    [],
    false
  )
  thread.addEvents([new MatrixEvent(rawMessage('$held', ALICE, rootId))], false)
  return thread
}

describe('the threads the user takes part in, after a gap of the sync', () => {
  it('asks the server once, gives the roots to the room, then says the room is loaded', async () => {
    const { request, processThreadRoots, onLoaded, gap } = await setup()

    await gap()

    expect(request).toHaveBeenCalledTimes(1)
    const [roomId, , limit, , filter] = request.mock.calls[0] ?? []
    expect(roomId).toBe(ROOM_ID)
    expect(limit).toBe(10)
    expect(filter).toBe(ThreadFilterType.My)
    expect(processThreadRoots).toHaveBeenCalledTimes(1)
    expect(
      processThreadRoots.mock.calls[0]?.[0].map(root => root.getId())
    ).toEqual(['$root'])
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
    const [asked] = request.mock.invocationCallOrder
    const [given] = processThreadRoots.mock.invocationCallOrder
    const [loaded] = onLoaded.mock.invocationCallOrder
    expect(asked).toBeLessThan(given ?? 0)
    expect(given).toBeLessThan(loaded ?? 0)
  })

  it.each([
    ['says there is none', { limited: false }],
    ['says nothing of one', {}]
  ])('asks nothing when the room data %s', async (_label, data) => {
    const { request, onLoaded, watch } = await setup()

    watch.noteRoomData(ROOM_ID, data)
    watch.flush()
    await settle()

    expect(request).not.toHaveBeenCalled()
    expect(onLoaded).not.toHaveBeenCalled()
  })

  it('asks nothing for a gap in a room with nothing unread', async () => {
    const { request, room, onLoaded, gap } = await setup(undefined, [
      new MatrixEvent(rawMessage('$m1', ALICE))
    ])
    room.addReceipt(makeReceipt('$m1'))

    await gap()

    expect(request).not.toHaveBeenCalled()
    expect(onLoaded).not.toHaveBeenCalled()
  })

  it('asks nothing, and does not throw, for a room the client does not know yet', async () => {
    const { request, onLoaded, watch } = await setup()

    watch.noteRoomData('!unknown:twake.app', { limited: true })
    expect(() => {
      watch.flush()
    }).not.toThrow()
    await settle()

    expect(request).not.toHaveBeenCalled()
    expect(onLoaded).not.toHaveBeenCalled()
  })

  it('asks once for a gap: a second flush without new room data asks nothing', async () => {
    const { request, onLoaded, watch, gap } = await setup()
    await gap()

    watch.flush()
    await settle()

    expect(request).toHaveBeenCalledTimes(1)
    expect(onLoaded).toHaveBeenCalledTimes(1)
  })

  it('asks again at the next gap', async () => {
    const { request, onLoaded, gap } = await setup()
    await gap()

    await gap()

    expect(request).toHaveBeenCalledTimes(2)
    expect(onLoaded).toHaveBeenCalledTimes(2)
  })

  it('keeps one request in flight for a room whose gap is noted again meanwhile', async () => {
    const { request, onLoaded, gap } = await setup()
    const pending = defer<Page>()
    request.mockReturnValueOnce(pending.promise)
    await gap()

    await gap()

    expect(request).toHaveBeenCalledTimes(1)
    expect(onLoaded).not.toHaveBeenCalled()
    pending.resolve(page(rawRoot('$root')))
    await settle()
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('does not throw nor say loaded when the request fails, and asks again at the next gap', async () => {
    const { request, processThreadRoots, onLoaded, gap } = await setup()
    request.mockRejectedValueOnce(new Error('M_LIMIT_EXCEEDED'))

    await gap()

    expect(request).toHaveBeenCalledTimes(1)
    expect(processThreadRoots).not.toHaveBeenCalled()
    expect(onLoaded).not.toHaveBeenCalled()

    await gap()

    expect(request).toHaveBeenCalledTimes(2)
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })
})

describe('a thread the room held, emptied by the gap', () => {
  const latestOfAlice = { eventId: '$latest', sender: ALICE }

  it('loads its newest page again, before the room is said loaded, when its latest reply is gone', async () => {
    const { room, paginate, onLoaded, gap } = await setup([
      rawRoot('$root', latestOfAlice)
    ])
    const thread = holdThread(room)
    const before = thread.liveTimeline
    const page1 = defer<boolean>()
    paginate.mockReturnValueOnce(page1.promise)

    await gap()

    expect(paginate).toHaveBeenCalledTimes(1)
    const [timeline, options] = paginate.mock.calls[0] ?? []
    // A new live timeline: the old one was reset
    expect(timeline).toBe(thread.liveTimeline)
    expect(timeline).not.toBe(before)
    expect(thread.findEventById('$held')).toBeUndefined()
    expect(options).toEqual({ backwards: true })
    expect(onLoaded).not.toHaveBeenCalled()

    page1.resolve(true)
    await settle()

    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('is left alone when it holds the latest reply', async () => {
    const { room, paginate, onLoaded, gap } = await setup([
      rawRoot('$root', { eventId: '$held', sender: ALICE })
    ])
    const thread = holdThread(room)
    const before = thread.liveTimeline

    await gap()

    expect(paginate).not.toHaveBeenCalled()
    expect(thread.liveTimeline).toBe(before)
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('is left alone when the latest reply is the one of the user', async () => {
    const { room, paginate, onLoaded, gap } = await setup([
      rawRoot('$root', { eventId: '$latest', sender: ME })
    ])
    const thread = holdThread(room)
    const before = thread.liveTimeline

    await gap()

    expect(paginate).not.toHaveBeenCalled()
    expect(thread.liveTimeline).toBe(before)
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('is left alone when the latest reply is the event of the receipt of the user', async () => {
    const { room, paginate, onLoaded, gap } = await setup([
      rawRoot('$root', latestOfAlice)
    ])
    const thread = holdThread(room)
    room.addReceipt(makeReceipt('$latest', '$root'))
    expect(thread.getReadReceiptForUserId(ME)?.eventId).toBe('$latest')
    const before = thread.liveTimeline

    await gap()

    expect(paginate).not.toHaveBeenCalled()
    expect(thread.liveTimeline).toBe(before)
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('is reloaded when the receipt of the user is on an older reply', async () => {
    const { room, paginate, gap } = await setup([
      rawRoot('$root', latestOfAlice)
    ])
    const thread = holdThread(room)
    room.addReceipt(makeReceipt('$held', '$root'))
    expect(thread.getReadReceiptForUserId(ME)?.eventId).toBe('$held')

    await gap()

    expect(paginate).toHaveBeenCalledTimes(1)
  })

  it('is left alone when its root comes with no bundled reply', async () => {
    const { room, paginate, onLoaded, gap } = await setup([rawRoot('$root')])
    const thread = holdThread(room)
    const before = thread.liveTimeline

    await gap()

    expect(paginate).not.toHaveBeenCalled()
    expect(thread.liveTimeline).toBe(before)
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('does not reload a thread the room did not hold before: the SDK loads a new thread itself', async () => {
    const { room, paginate, onLoaded, gap } = await setup([
      rawRoot('$new', { eventId: '$newLatest', sender: ALICE })
    ])

    await gap()

    expect(room.getThread('$new')).not.toBeNull()
    expect(paginate).not.toHaveBeenCalled()
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('reloads only the held thread of a page that also brings a new one', async () => {
    const { room, paginate, onLoaded, gap } = await setup([
      rawRoot('$new', { eventId: '$newLatest', sender: ALICE }),
      rawRoot('$root', latestOfAlice)
    ])
    const held = holdThread(room)

    await gap()

    expect(room.getThread('$new')).not.toBeNull()
    expect(paginate.mock.calls.map(([timeline]) => timeline)).toEqual([
      held.liveTimeline
    ])
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })
})

describe('shouldReloadThread', () => {
  const latest = { event_id: '$latest', sender: ALICE }

  it.each([
    ['gone, of someone else, never read', latest, false, undefined, true],
    ['gone, of someone else, read up to before', latest, false, '$old', true],
    ['absent from the root', undefined, false, undefined, false],
    ['still held', latest, true, undefined, false],
    [
      'the one of the user',
      { event_id: '$latest', sender: ME },
      false,
      undefined,
      false
    ],
    ['the event of the receipt of the user', latest, false, '$latest', false]
  ])(
    'the latest reply is %s',
    (_label, bundled, isHeld, readEventId, expected) => {
      expect(shouldReloadThread(bundled, isHeld, ME, readEventId)).toBe(
        expected
      )
    }
  )
})
