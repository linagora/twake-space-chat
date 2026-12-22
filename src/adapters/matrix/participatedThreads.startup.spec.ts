import {
  createClient,
  EventType,
  type MatrixClient,
  MatrixEvent,
  Room,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import {
  type Extension,
  SlidingSync,
  SlidingSyncState,
  type MSC3575SlidingSyncResponse
} from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'
import { ROOM_LIST } from './MatrixRoomListReader'

const HOMESERVER = 'https://matrix.twake.app'
const ME = '@alice:twake.app'
const ROOM_A = '!a:twake.app'
const ROOM_B = '!b:twake.app'
const ROOM_C = '!c:twake.app'
const PAST_THE_PAUSE_MS = 1_000

type Page = Awaited<ReturnType<MatrixClient['createThreadListMessagesRequest']>>

interface Account {
  repository: MatrixChatRepository
  asked: () => string[]
  answerOne: () => Promise<void>
  gap: (roomId: string) => void
  complete: () => Promise<void>
  isWidening: () => Promise<boolean>
  settleList: () => Promise<void>
}

async function account(total: number, unread: string[]): Promise<Account> {
  const client = createClient({
    baseUrl: HOMESERVER,
    userId: ME,
    fetchFn: () => Promise.reject(new Error('not faked'))
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  for (const roomId of unread) {
    const room = new Room(roomId, client, ME)
    await room.addLiveEvents(
      [
        new MatrixEvent({
          event_id: `$unread${roomId}`,
          room_id: roomId,
          sender: '@bob:twake.app',
          type: EventType.RoomMessage,
          origin_server_ts: 1,
          content: { msgtype: 'm.text', body: 'hello' }
        })
      ],
      { addToState: false }
    )
    client.store.storeRoom(room)
  }
  const waiting: ((page: Page) => void)[] = []
  const threadList = jest
    .spyOn(client, 'createThreadListMessagesRequest')
    .mockImplementation(
      () =>
        new Promise<Page>(resolve => {
          waiting.push(resolve)
        })
    )
  jest
    .spyOn(client, 'slidingSync')
    .mockImplementation(() => new Promise(() => undefined))
  const slidingSync = new SlidingSync(
    HOMESERVER,
    new Map([[ROOM_LIST, { ranges: [[0, 29]] }]]),
    {},
    client,
    30_000
  )
  jest
    .spyOn(slidingSync, 'getListData')
    .mockImplementation(() => ({ joinedCount: total, roomIndexToRoomId: {} }))
  jest.spyOn(slidingSync, 'modifyRoomSubscriptions').mockReturnValue(undefined)
  const extensions: Extension<object, object>[] = []
  jest.spyOn(slidingSync, 'registerExtension').mockImplementation(extension => {
    extensions.push(extension as Extension<object, object>)
  })
  const repository = new MatrixChatRepository(client, slidingSync)
  repository.watchResponses()
  let pos = 0
  const complete = async (): Promise<void> => {
    const response: MSC3575SlidingSyncResponse = {
      pos: String((pos += 1)),
      lists: { [ROOM_LIST]: { count: total } },
      rooms: {},
      extensions: {}
    }
    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.RequestFinished,
      response
    )
    slidingSync.emit(
      SlidingSyncEvent.Lifecycle,
      SlidingSyncState.Complete,
      response
    )
    for (const extension of extensions) await extension.onResponseComplete?.()
    await jest.advanceTimersByTimeAsync(0)
  }
  const isWidening = async (): Promise<boolean> =>
    (await repository.roomList.fetchRoomListProgress()).isLoadingMore
  return {
    repository,
    asked: () => threadList.mock.calls.map(([roomId]) => roomId),
    answerOne: async () => {
      waiting.shift()?.({ chunk: [] })
      await jest.advanceTimersByTimeAsync(0)
    },
    gap: roomId => {
      slidingSync.emit(SlidingSyncEvent.RoomData, roomId, {
        name: roomId,
        limited: true,
        required_state: [],
        timeline: [],
        notification_count: 0,
        highlight_count: 0,
        joined_count: 2,
        invited_count: 0,
        initial: true
      })
    },
    complete,
    isWidening,
    settleList: async () => {
      for (let i = 0; i < 20; i += 1) {
        if (!(await isWidening())) return
        await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
        await complete()
      }
      throw new Error('The list never stopped widening')
    }
  }
}

describe('the threads the user takes part in, while the room list still widens at start-up', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('asks nothing while the list widens, then asks for the gap once the list settled, with no new gap', async () => {
    const { asked, gap, complete, isWidening, settleList } = await account(
      300,
      [ROOM_A]
    )
    gap(ROOM_A)
    await complete()
    expect(await isWidening()).toBe(true)
    expect(asked()).toEqual([])

    await settleList()

    expect(await isWidening()).toBe(false)
    expect(asked()).toEqual([ROOM_A])
  })

  it('asks at once when the list has nothing more to load', async () => {
    const { asked, gap, complete, isWidening } = await account(20, [ROOM_A])
    gap(ROOM_A)

    await complete()

    expect(await isWidening()).toBe(false)
    expect(asked()).toEqual([ROOM_A])
  })

  it('asks at once for the room the user has open, and for that one alone, while the list widens', async () => {
    const { repository, asked, gap, complete, isWidening } = await account(
      300,
      [ROOM_A, ROOM_B]
    )
    await repository.saveOpenRoom(ROOM_A)
    gap(ROOM_A)
    gap(ROOM_B)

    await complete()

    expect(await isWidening()).toBe(true)
    expect(asked()).toEqual([ROOM_A])
  })

  it('asks for a room the user opens while its gap waits for the list, at the next response of the sync', async () => {
    const { repository, asked, gap, complete, isWidening } = await account(
      300,
      [ROOM_A, ROOM_B]
    )
    gap(ROOM_A)
    gap(ROOM_B)
    await complete()

    await repository.saveOpenRoom(ROOM_A)
    await complete()

    expect(await isWidening()).toBe(true)
    expect(asked()).toEqual([ROOM_A])
  })

  it('lets the rooms that waited for the list leave two at a time once it settled, none lost', async () => {
    const { asked, answerOne, gap, complete, settleList } = await account(300, [
      ROOM_A,
      ROOM_B,
      ROOM_C
    ])
    gap(ROOM_A)
    gap(ROOM_B)
    gap(ROOM_C)
    await complete()

    await settleList()

    expect(asked()).toHaveLength(2)
    await answerOne()
    expect(asked().toSorted()).toEqual([ROOM_A, ROOM_B, ROOM_C])
  })
})
