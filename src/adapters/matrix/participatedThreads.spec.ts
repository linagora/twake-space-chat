import {
  createClient,
  EventType,
  FeatureSupport,
  MatrixEvent,
  MatrixEventEvent,
  ReceiptType,
  Room,
  Thread,
  ThreadFilterType,
  type IEvent,
  type MatrixClient
} from 'matrix-js-sdk'

import {
  mayHaveUnreadReply,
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

const makeReceipt = (
  eventId: string,
  threadId?: string,
  userId = ME
): MatrixEvent =>
  new MatrixEvent({
    type: EventType.Receipt,
    room_id: ROOM_ID,
    content: {
      [eventId]: {
        [ReceiptType.Read]: {
          [userId]: { ts: 2, ...(threadId && { thread_id: threadId }) }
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
  reject: (reason: Error) => void
} => {
  let settleWith: (value: T) => void = () => undefined
  let failWith: (reason: Error) => void = () => undefined
  const promise = new Promise<T>((resolve, reject) => {
    settleWith = resolve
    failWith = reject
  })
  return { promise, resolve: settleWith, reject: failWith }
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

/** The latest reply of a thread, of Alice, that the client never had. */
const LATEST_OF_ALICE = { eventId: '$latest', sender: ALICE }

/**
 * A room the client knows, with one message of Alice not read in its main
 * timeline unless `main` says otherwise, the server answering `roots`: one
 * thread with a reply of Alice unless told otherwise.
 */
interface Scene {
  room: Room
  getRoom: jest.SpiedFunction<MatrixClient['getRoom']>
  request: jest.SpiedFunction<MatrixClient['createThreadListMessagesRequest']>
  paginate: jest.SpiedFunction<MatrixClient['paginateEventTimeline']>
  processThreadRoots: jest.SpiedFunction<Room['processThreadRoots']>
  onLoaded: jest.Mock<undefined, [string]>
  watch: ReturnType<typeof watchParticipatedThreads>
  gap: () => Promise<void>
}

const setup = async (
  roots: Raw[] = [rawRoot('$root', LATEST_OF_ALICE)],
  main: MatrixEvent[] = [new MatrixEvent(rawMessage('$m1', ALICE))],
  hasUnread?: (room: Room) => boolean
): Promise<Scene> => {
  const client = makeClient()
  const room = new Room(ROOM_ID, client, ME)
  await room.addLiveEvents(main, { addToState: false })
  const getRoom = jest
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
  const watch = hasUnread
    ? watchParticipatedThreads(client, onLoaded, hasUnread)
    : watchParticipatedThreads(client, onLoaded)
  const gap = async (): Promise<void> => {
    watch.noteRoomData(ROOM_ID, { limited: true })
    watch.flush()
    await settle()
  }
  return {
    room,
    getRoom,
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

/** `flush` returns nothing: a failure it lets out shows here only. */
const unhandled = jest.fn()
beforeAll(() => {
  process.on('unhandledRejection', unhandled)
})
afterAll(() => {
  process.off('unhandledRejection', unhandled)
})
beforeEach(() => {
  unhandled.mockClear()
})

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

  it('keeps one request in flight for a room, and asks for a gap noted meanwhile at the next flush after it ends, once', async () => {
    const { request, onLoaded, watch, gap } = await setup()
    const pending = defer<Page>()
    request.mockReturnValueOnce(pending.promise)
    await gap()

    await gap()

    expect(request).toHaveBeenCalledTimes(1)
    expect(onLoaded).not.toHaveBeenCalled()
    pending.resolve(page(rawRoot('$root', LATEST_OF_ALICE)))
    await settle()
    // The end of the request asks nothing by itself
    expect(request).toHaveBeenCalledTimes(1)
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])

    watch.flush()
    await settle()
    expect(request).toHaveBeenCalledTimes(2)

    watch.flush()
    await settle()
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('asks at the next flush for a gap noted, not flushed, while the request was in flight', async () => {
    const { request, watch, gap } = await setup()
    const pending = defer<Page>()
    request.mockReturnValueOnce(pending.promise)
    await gap()
    watch.noteRoomData(ROOM_ID, { limited: true })
    pending.resolve(page())
    await settle()
    expect(request).toHaveBeenCalledTimes(1)

    watch.flush()
    await settle()

    expect(request).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['nothing is unread for it, in a room with an unread message', false, 0],
    ['something is unread for it, in a room read to its end', true, 1]
  ])(
    'lets the caller say what is unread: %s',
    async (_label, isUnread, requests) => {
      const { room, request, gap } = await setup(
        undefined,
        undefined,
        () => isUnread
      )
      if (isUnread) room.addReceipt(makeReceipt('$m1'))

      await gap()

      expect(request).toHaveBeenCalledTimes(requests)
    }
  )

  it('gives the room to the caller that says what is unread', async () => {
    const hasUnread = jest.fn(() => true)
    const { room, gap } = await setup(undefined, undefined, hasUnread)

    await gap()

    expect(hasUnread.mock.calls).toEqual([[room]])
  })

  it('says nothing, and does not throw, when the room is gone once the list is there', async () => {
    const { request, getRoom, onLoaded, gap } = await setup()
    const pending = defer<Page>()
    request.mockReturnValueOnce(pending.promise)
    await gap()

    getRoom.mockReturnValue(null)
    pending.resolve(page(rawRoot('$root', LATEST_OF_ALICE)))
    await settle()

    expect(onLoaded).not.toHaveBeenCalled()
    expect(unhandled).not.toHaveBeenCalled()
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

// A thread left unknown costs nothing: the SDK only asks for the root and the
// replies of a thread it made. The requests themselves are counted on a real
// Synapse (unreadThreadWindow.integration.spec.ts): without a server the SDK
// asks nothing for a thread, made or not.
describe('a thread the room does not hold', () => {
  it('is made when its latest reply is of someone else and not read', async () => {
    const { room, onLoaded, gap } = await setup()

    await gap()

    expect(room.getThread('$root')).not.toBeNull()
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('is made when the user read an older reply, though someone else read the latest', async () => {
    const { room, gap } = await setup()
    room.addReceipt(makeReceipt('$old', '$root'))
    room.addReceipt(makeReceipt('$latest', '$root', ALICE))

    await gap()

    expect(room.getThread('$root')).not.toBeNull()
  })

  it('is made when only someone else has a receipt in it', async () => {
    const { room, onLoaded, gap } = await setup()
    room.addReceipt(makeReceipt('$latest', '$root', ALICE))

    await gap()

    expect(room.getThread('$root')).not.toBeNull()
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
  })

  it('is left unknown when its latest reply is the event of the last receipt of the user', async () => {
    const { room, request, gap } = await setup()
    // As the sync brings them for a thread the room does not hold
    room.addReceipt(makeReceipt('$old', '$root'))
    room.addReceipt(makeReceipt('$latest', '$root'))
    room.addReceipt(makeReceipt('$other', '$root', ALICE))
    expect(room.cachedThreadReadReceipts.get('$root')).toHaveLength(3)

    await gap()

    expect(request).toHaveBeenCalledTimes(1)
    expect(room.getThread('$root')).toBeNull()
  })

  it('is made when the latest reply is the event of an earlier receipt of the user only', async () => {
    const { room, gap } = await setup()
    room.addReceipt(makeReceipt('$latest', '$root'))
    room.addReceipt(makeReceipt('$newer', '$root'))

    await gap()

    expect(room.getThread('$root')).not.toBeNull()
  })

  it('is left unknown when its latest reply is the one of the user', async () => {
    const { room, gap } = await setup([
      rawRoot('$root', { eventId: '$latest', sender: ME })
    ])

    await gap()

    expect(room.getThread('$root')).toBeNull()
  })

  it('is left unknown when its root comes with no bundled reply', async () => {
    const { room, gap } = await setup([rawRoot('$root')])

    await gap()

    expect(room.getThread('$root')).toBeNull()
  })

  it('is the only one made of a page that also brings threads already read', async () => {
    const { room, gap } = await setup([
      rawRoot('$mine', { eventId: '$mineLatest', sender: ME }),
      rawRoot('$unread', { eventId: '$unreadLatest', sender: ALICE }),
      rawRoot('$read', { eventId: '$readLatest', sender: ALICE })
    ])
    room.addReceipt(makeReceipt('$readLatest', '$read'))

    await gap()

    expect(
      ['$mine', '$unread', '$read'].filter(id => room.getThread(id))
    ).toEqual(['$unread'])
  })
})

describe('a thread the room held, emptied by the gap', () => {
  const latestOfAlice = LATEST_OF_ALICE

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

  // D750, « Risk »: a thread the SDK is loading for the first time is left
  // to it, since a second page beside the SDK's own left its timeline empty:
  // its first fetch is waited for, 10 s at most, and the thread is loaded by
  // us only if it still misses its latest reply then (the SDK never tries a
  // failed first fetch again).
  describe('while the SDK loads it for the first time', () => {
    // A server that has threads: the SDK loads the first page of a thread
    beforeAll(() => {
      Thread.hasServerSideSupport = FeatureSupport.Stable
    })
    afterAll(() => {
      Thread.hasServerSideSupport = FeatureSupport.None
    })
    afterEach(() => {
      jest.useRealTimers()
    })

    /**
     * A thread the room holds, the SDK in its first fetch of it: its timeline
     * reset and its first page asked, not back until `firstPage` is settled.
     */
    const holdThreadInFirstFetch = async (
      room: Room,
      paginate: Scene['paginate'],
      rootId = '$root'
    ): Promise<{
      thread: Thread
      firstPage: ReturnType<typeof defer<boolean>>
    }> => {
      const firstPage = defer<boolean>()
      paginate.mockReturnValueOnce(firstPage.promise)
      // The root with its reply bundled, as a server that has threads sends
      // it: the SDK asks the root again, then the first page
      const root = rawRoot(rootId, { eventId: '$held', sender: ALICE })
      jest.spyOn(room.client, 'fetchRoomEvent').mockResolvedValue(root)
      // Made without `room.createThread`, whose second wait for the first
      // fetch is outside the `try` of the SDK: a failed fetch would come out
      // of it as an unhandled rejection, which fails a test whatever we do
      const thread = new Thread(rootId, new MatrixEvent(root), {
        room,
        client: room.client
      })
      const held = room.getThread.bind(room)
      jest
        .spyOn(room, 'getThread')
        .mockImplementation(id => (id === rootId ? thread : held(id)))
      await settle()
      expect(thread.initialEventsFetched).toBe(false)
      expect(paginate).toHaveBeenCalledTimes(1)
      expect(paginate.mock.calls[0]?.[0]).toBe(thread.liveTimeline)
      return { thread, firstPage }
    }

    /** The page of the SDK comes back, with these replies of Alice. */
    const firstPageBack = async (
      thread: Thread,
      firstPage: { resolve: (ok: boolean) => void },
      ...replyIds: string[]
    ): Promise<void> => {
      thread.timelineSet.addEventsToTimeline(
        replyIds.map(id => new MatrixEvent(rawMessage(id, ALICE, thread.id))),
        true,
        false,
        thread.liveTimeline,
        null
      )
      firstPage.resolve(true)
      await settle()
    }

    it('gets no reset and no page of ours while the page of the SDK is not back, and the room is not said loaded yet', async () => {
      const { room, paginate, onLoaded, gap } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      const ofTheSdk = thread.liveTimeline

      await gap()

      // The page of the SDK alone, on the timeline it is awaited for
      expect(paginate).toHaveBeenCalledTimes(1)
      expect(thread.liveTimeline).toBe(ofTheSdk)
      expect(onLoaded).not.toHaveBeenCalled()

      await firstPageBack(thread, firstPage, '$latest')
    })

    it('gets no page of ours at all when the page of the SDK brings its latest reply, and the room is then said loaded', async () => {
      const { room, paginate, onLoaded, gap } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      const ofTheSdk = thread.liveTimeline
      await gap()

      await firstPageBack(thread, firstPage, '$latest')

      expect(thread.initialEventsFetched).toBe(true)
      expect(paginate).toHaveBeenCalledTimes(1)
      expect(thread.liveTimeline).toBe(ofTheSdk)
      expect(thread.findEventById('$latest')).toBeDefined()
      expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
    })

    it('is loaded by us, one page, when the page of the SDK came back without its latest reply', async () => {
      const { room, paginate, onLoaded, gap } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      const ofTheSdk = thread.liveTimeline
      await gap()

      await firstPageBack(thread, firstPage, '$older')

      expect(paginate).toHaveBeenCalledTimes(2)
      const [timeline, options] = paginate.mock.calls[1] ?? []
      expect(timeline).toBe(thread.liveTimeline)
      expect(timeline).not.toBe(ofTheSdk)
      expect(options).toEqual({ backwards: true })
      expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
    })

    // A failed first fetch says nothing the client can read: the delay ends
    // the wait
    it('gets no page of ours before 10 s when the first fetch of the SDK fails, one page at 10 s, and the room is then said loaded', async () => {
      const { room, paginate, onLoaded, watch } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      const ofTheSdk = thread.liveTimeline
      jest.useFakeTimers()
      watch.noteRoomData(ROOM_ID, { limited: true })
      watch.flush()
      await jest.advanceTimersByTimeAsync(0)

      firstPage.reject(new Error('network cut'))
      await jest.advanceTimersByTimeAsync(9_999)

      expect(paginate).toHaveBeenCalledTimes(1)
      expect(thread.liveTimeline).toBe(ofTheSdk)
      expect(onLoaded).not.toHaveBeenCalled()

      await jest.advanceTimersByTimeAsync(1)

      // The SDK does not try again: the second page is ours
      expect(paginate).toHaveBeenCalledTimes(2)
      const [timeline, options] = paginate.mock.calls[1] ?? []
      expect(timeline).toBe(thread.liveTimeline)
      expect(timeline).not.toBe(ofTheSdk)
      expect(options).toEqual({ backwards: true })
      expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
      expect(unhandled).not.toHaveBeenCalled()
    })

    it('is loaded at once, without 10 s more, at the next gap that finds it stale, once we loaded it after a failed first fetch', async () => {
      const { room, paginate, onLoaded, watch, gap } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      firstPage.reject(new Error('network cut'))
      await settle()
      jest.useFakeTimers()
      watch.noteRoomData(ROOM_ID, { limited: true })
      watch.flush()
      await jest.advanceTimersByTimeAsync(10_000)
      jest.useRealTimers()
      expect(paginate).toHaveBeenCalledTimes(2)

      await gap()

      expect(paginate).toHaveBeenCalledTimes(3)
      expect(paginate.mock.calls[2]?.[0]).toBe(thread.liveTimeline)
      expect(onLoaded).toHaveBeenCalledTimes(2)
    })

    it('is loaded by us after 10 s, not before, when the SDK never says its first fetch ended', async () => {
      const { room, paginate, onLoaded, watch } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      const ofTheSdk = thread.liveTimeline
      jest.useFakeTimers()
      watch.noteRoomData(ROOM_ID, { limited: true })
      watch.flush()

      await jest.advanceTimersByTimeAsync(9_999)

      expect(paginate).toHaveBeenCalledTimes(1)
      expect(thread.liveTimeline).toBe(ofTheSdk)
      expect(onLoaded).not.toHaveBeenCalled()

      await jest.advanceTimersByTimeAsync(1)

      expect(paginate).toHaveBeenCalledTimes(2)
      expect(paginate.mock.calls[1]?.[0]).toBe(thread.liveTimeline)
      expect(thread.liveTimeline).not.toBe(ofTheSdk)
      expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])

      firstPage.resolve(true)
    })

    it('is loaded by us within 10 s when the first fetch of the SDK had failed before the gap', async () => {
      const { room, paginate, onLoaded, watch } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      firstPage.reject(new Error('network cut'))
      await settle()
      expect(thread.initialEventsFetched).toBe(false)
      jest.useFakeTimers()
      watch.noteRoomData(ROOM_ID, { limited: true })
      watch.flush()

      await jest.advanceTimersByTimeAsync(10_000)

      expect(paginate).toHaveBeenCalledTimes(2)
      expect(paginate.mock.calls[1]?.[0]).toBe(thread.liveTimeline)
      expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
    })

    // The thread says it changed for other reasons than the end of its first
    // fetch: a reply redacted is one
    it('gets no page of ours when a reply of it is redacted while the page of the SDK is not back', async () => {
      const { room, paginate, gap } = await setup([
        rawRoot('$root', latestOfAlice)
      ])
      const { thread, firstPage } = await holdThreadInFirstFetch(room, paginate)
      const ofTheSdk = thread.liveTimeline
      await gap()

      room.emit(
        MatrixEventEvent.BeforeRedaction,
        new MatrixEvent(rawMessage('$redacted', ALICE, '$root')),
        new MatrixEvent({
          type: EventType.RoomRedaction,
          room_id: ROOM_ID,
          sender: ALICE,
          redacts: '$redacted'
        })
      )
      await settle()

      expect(paginate).toHaveBeenCalledTimes(1)
      expect(thread.liveTimeline).toBe(ofTheSdk)

      await firstPageBack(thread, firstPage, '$latest')
    })

    it('does not hold back the other held thread of the same page, loaded again at once', async () => {
      const { room, paginate, gap } = await setup([
        rawRoot('$loading', { eventId: '$loadingLatest', sender: ALICE }),
        rawRoot('$root', latestOfAlice)
      ])
      const { thread: loading, firstPage } = await holdThreadInFirstFetch(
        room,
        paginate,
        '$loading'
      )
      const ofTheSdk = loading.liveTimeline
      const done = holdThread(room)
      await settle()
      expect(done.initialEventsFetched).toBe(true)
      expect(paginate).toHaveBeenCalledTimes(2)

      await gap()

      expect(paginate).toHaveBeenCalledTimes(3)
      expect(paginate.mock.calls[2]?.[0]).toBe(done.liveTimeline)
      expect(loading.liveTimeline).toBe(ofTheSdk)

      await firstPageBack(loading, firstPage, '$loadingLatest')
    })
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

  it('says the room loaded, without throwing, when loading it again fails: the new threads of the page are to be read', async () => {
    const { room, paginate, onLoaded, gap } = await setup([
      rawRoot('$new', { eventId: '$newLatest', sender: ALICE }),
      rawRoot('$root', latestOfAlice)
    ])
    holdThread(room)
    paginate.mockRejectedValueOnce(new Error('M_LIMIT_EXCEEDED'))

    await gap()

    expect(paginate).toHaveBeenCalledTimes(1)
    expect(room.getThread('$new')).not.toBeNull()
    expect(onLoaded.mock.calls).toEqual([[ROOM_ID]])
    expect(unhandled).not.toHaveBeenCalled()
  })
})

describe('mayHaveUnreadReply', () => {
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
      expect(mayHaveUnreadReply(bundled, isHeld, ME, readEventId)).toBe(
        expected
      )
    }
  )
})

/**
 * `count` rooms with something unread, each with a gap in the same response
 * of the sync. The server answers a request only when the spec says so, with
 * an empty page: no thread to make or load, the requests alone are counted.
 */
const crowd = (
  count: number
): {
  ids: string[]
  watch: ReturnType<typeof watchParticipatedThreads>
  onLoaded: jest.Mock<undefined, [string]>
  /** The rooms asked so far, one entry per request. */
  asked: () => string[]
  /** The rooms whose request has not come back. */
  inFlight: () => string[]
  /** The most requests the server had at once. */
  mostAtOnce: () => number
  gaps: (roomIds: string[]) => Promise<void>
  answer: (roomId: string) => Promise<void>
  fail: (roomId: string) => Promise<void>
  /** Answers every request, those it lets leave too, until none is left. */
  answerAll: () => Promise<void>
} => {
  const client = makeClient()
  const ids = Array.from(
    { length: count },
    (_, i) => `!room${String(i)}:twake.app`
  )
  const rooms = new Map(ids.map(id => [id, new Room(id, client, ME)]))
  jest
    .spyOn(client, 'getRoom')
    .mockImplementation(roomId => rooms.get(roomId ?? '') ?? null)
  const pending: { roomId: string; answer: ReturnType<typeof defer<Page>> }[] =
    []
  let most = 0
  const request = jest
    .spyOn(client, 'createThreadListMessagesRequest')
    .mockImplementation(roomId => {
      const answer = defer<Page>()
      pending.push({ roomId, answer })
      most = Math.max(most, pending.length)
      return answer.promise
    })
  const onLoaded = jest.fn<undefined, [string]>()
  const watch = watchParticipatedThreads(client, onLoaded, () => true)
  const take = (roomId: string): ReturnType<typeof defer<Page>> => {
    const at = pending.findIndex(entry => entry.roomId === roomId)
    const [entry] = pending.splice(at, at < 0 ? 0 : 1)
    if (!entry) throw new Error(`No request in flight for ${roomId}`)
    return entry.answer
  }
  const answer = async (roomId: string): Promise<void> => {
    take(roomId).resolve(page())
    await settle()
  }
  return {
    ids,
    watch,
    onLoaded,
    asked: () => request.mock.calls.map(([roomId]) => roomId),
    inFlight: () => pending.map(entry => entry.roomId),
    mostAtOnce: () => most,
    gaps: async roomIds => {
      for (const roomId of roomIds)
        watch.noteRoomData(roomId, { limited: true })
      watch.flush()
      await settle()
    },
    answer,
    fail: async roomId => {
      take(roomId).reject(new Error('M_LIMIT_EXCEEDED'))
      await settle()
    },
    answerAll: async () => {
      for (let i = 0; i < 50 && pending[0]; i += 1) {
        await answer(pending[0].roomId)
      }
    }
  }
}

const times = (roomId: string, asked: string[]): number =>
  asked.filter(id => id === roomId).length

describe('many rooms with a gap at once, as at a start-up', () => {
  it('sends two requests, the other rooms waiting their turn', async () => {
    const { ids, asked, inFlight, gaps, answerAll } = crowd(5)

    await gaps(ids)

    expect(asked()).toHaveLength(2)
    expect(inFlight()).toHaveLength(2)
    await answerAll()
  })

  it('asks a room that waited as soon as a request comes back, without another response of the sync', async () => {
    const { ids, asked, inFlight, gaps, answer, answerAll } = crowd(5)
    await gaps(ids)
    const [first = ''] = inFlight()

    await answer(first)

    expect(asked()).toHaveLength(3)
    expect(inFlight()).toHaveLength(2)
    await answerAll()
  })

  it('asks every room once in the end, never more than two at once, and says each one loaded', async () => {
    const { ids, asked, mostAtOnce, onLoaded, gaps, answerAll } = crowd(7)
    await gaps(ids)

    await answerAll()

    expect(asked().toSorted()).toEqual(ids.toSorted())
    expect(onLoaded.mock.calls.map(([roomId]) => roomId).toSorted()).toEqual(
      ids.toSorted()
    )
    expect(mostAtOnce()).toBe(2)
  })

  it('counts the requests of an earlier response still in flight', async () => {
    const { ids, asked, gaps, answer, answerAll } = crowd(3)
    const [first = '', second = '', third = ''] = ids
    await gaps([first, second])

    await gaps([third])

    expect(asked()).not.toContain(third)
    await answer(first)
    expect(times(third, asked())).toBe(1)
    await answerAll()
  })

  it('asks once for a room whose gap comes again while it waits its turn', async () => {
    const { ids, asked, inFlight, gaps, answer, answerAll } = crowd(3)
    await gaps(ids)
    const [flying = ''] = inFlight()
    const waiting = ids.find(id => !asked().includes(id)) ?? ''
    expect(waiting).not.toBe('')

    await gaps([waiting])

    expect(times(waiting, asked())).toBe(0)
    await answer(flying)
    expect(times(waiting, asked())).toBe(1)
    await answerAll()
    expect(times(waiting, asked())).toBe(1)
  })

  it('gives the turn of a request that fails to the next room, and asks the failed room again at its next gap only', async () => {
    const { ids, asked, inFlight, onLoaded, gaps, fail, answerAll } = crowd(3)
    await gaps(ids)
    // One room waits behind the two requests
    expect(asked()).toHaveLength(2)
    const [failed = ''] = inFlight()

    await fail(failed)

    expect(asked().toSorted()).toEqual(ids.toSorted())
    expect(unhandled).not.toHaveBeenCalled()
    await answerAll()
    expect(times(failed, asked())).toBe(1)
    expect(onLoaded.mock.calls.map(([roomId]) => roomId)).not.toContain(failed)

    await gaps([failed])
    expect(times(failed, asked())).toBe(2)
    await answerAll()
    expect(onLoaded.mock.calls.map(([roomId]) => roomId)).toContain(failed)
  })
})
