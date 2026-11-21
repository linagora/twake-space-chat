import { createClient, SlidingSyncEvent } from 'matrix-js-sdk'
import {
  type Extension,
  SlidingSync,
  SlidingSyncState,
  type MSC3575SlidingSyncRequest,
  type MSC3575SlidingSyncResponse
} from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'
import { ROOM_LIST, ROOM_LIST_AUTO_MAX } from './MatrixRoomListReader'
import { fetchRoomIndex, findIndexedRooms, pickCatchUpRooms } from './roomIndex'

const index = new Map([
  ['!old', { bumpStamp: 1, names: ['Old'] }],
  ['!dm', { bumpStamp: 9, names: ['Lân Chi Nguyen'] }],
  ['!known', { bumpStamp: 8, names: ['Product team'] }],
  ['!group', { bumpStamp: 5, names: ['Design team'] }]
])

describe('pickCatchUpRooms', () => {
  it('keeps the rooms of the last messages the sync has not brought', () => {
    expect(pickCatchUpRooms(index, id => id === '!known', 3)).toEqual([
      '!dm',
      '!group'
    ])
  })
})

describe('findIndexedRooms', () => {
  it('finds a room the sync has not brought by its name or its people', () => {
    expect(findIndexedRooms(index, 'lan chi', () => false)).toEqual(['!dm'])
    expect(findIndexedRooms(index, 'TEAM', () => false)).toEqual([
      '!known',
      '!group'
    ])
    expect(findIndexedRooms(index, 'team', id => id === '!known')).toEqual([
      '!group'
    ])
  })

  it('finds nothing for an empty search', () => {
    expect(findIndexedRooms(index, '  ', () => false)).toEqual([])
  })
})

describe('fetchRoomIndex', () => {
  type Ask = jest.Mock<
    Promise<MSC3575SlidingSyncResponse>,
    [MSC3575SlidingSyncRequest]
  >

  const ask = (
    rooms: MSC3575SlidingSyncResponse['rooms'],
    count = 3
  ): { slidingSync: Ask; index: ReturnType<typeof fetchRoomIndex> } => {
    const slidingSync: Ask = jest
      .fn()
      .mockResolvedValue({ pos: '1', lists: {}, rooms, extensions: {} })
    return { slidingSync, index: fetchRoomIndex({ slidingSync }, count) }
  }

  it('asks every room the list counts, and no message of any (D503)', async () => {
    const { slidingSync, index } = ask({}, 151)
    await index
    const request = slidingSync.mock.lastCall?.[0]
    for (const list of Object.values(request?.lists ?? {})) {
      expect(list.ranges).toEqual([[0, 150]])
      expect(list.timeline_limit).toBe(0)
    }
    expect(Object.keys(request?.lists ?? {})).toHaveLength(2)
  })

  // MSC4186 makes both counts optional
  it('counts a room of two when the server leaves out a count of zero', async () => {
    const { index } = ask({
      '!dm:t': {
        bump_stamp: 9,
        heroes: [{ user_id: '@bob:t' }],
        joined_count: 2
      } as MSC3575SlidingSyncResponse['rooms'][string]
    })
    expect((await index).get('!dm:t')?.people).toBe(2)
  })
})

// Performance, lead, 2026-11-21 (perf e2e, 3 alternated pairs vs main): the
// index asked 2 s after the first response landed while the list of a
// 300-room account was still widening, and slowed it. The background index
// never competes with the widening: it is asked once the list stopped
// widening (min(total, ROOM_LIST_AUTO_MAX) rooms held, no step in flight), or
// with the first response when every room fits in the first window, never
// while a step is in flight; a search, a click or a read asks it at once.

/** How soon after the response that ended the widening the index is asked. */
const INDEX_AFTER_STOP_MS = 100
/** Past the short pause the list takes before each of its steps. */
const PAST_THE_PAUSE_MS = 1_000
/** A server slow to answer a step, well past any delay after the start. */
const SLOW_STEP_MS = 10_000
/** An account the list never holds whole: rooms stay past its window. */
const LARGE = 2_000

describe('catching up the rooms of the last messages (D503)', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate']
    })
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  const response = (count: number): MSC3575SlidingSyncResponse => ({
    pos: '1',
    lists: { [ROOM_LIST]: { count } },
    rooms: {},
    extensions: {}
  })

  /**
   * The repository on a sliding sync whose list starts at `windowEnd` and
   * widens by itself, each step answered by the next `complete`. `asks`: for
   * each index request, whether a step was in flight and the window then.
   */
  const setup = (
    index: Record<string, number>,
    windowEnd = 99
  ): {
    askIndex: jest.SpyInstance
    asks: { isStepInFlight: boolean; windowEnd: number }[]
    subscribe: jest.SpyInstance<void, [Set<string>]>
    repository: MatrixChatRepository
    complete: (count: number) => Promise<void>
    isStepInFlight: () => boolean
    answerSteps: (count: number) => Promise<void>
  } => {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:twake.app'
    })
    const slidingSync = new SlidingSync(
      'https://matrix.twake.app',
      new Map([[ROOM_LIST, { ranges: [[0, windowEnd]] }]]),
      {},
      client,
      30_000
    )
    let isStepInFlight = false
    const asks: { isStepInFlight: boolean; windowEnd: number }[] = []
    const answer = {
      ...response(0),
      rooms: Object.fromEntries(
        Object.entries(index).map(([id, bump]) => [
          id,
          { bump_stamp: bump, name: id }
        ])
      )
    } as MSC3575SlidingSyncResponse
    const askIndex = jest
      .spyOn(client, 'slidingSync')
      .mockImplementation(() => {
        asks.push({
          isStepInFlight,
          windowEnd: slidingSync.getListParams(ROOM_LIST)?.ranges[0]?.[1] ?? 0
        })
        return Promise.resolve(answer)
      })
    const subscribe = jest
      .spyOn(slidingSync, 'modifyRoomSubscriptions')
      .mockImplementation(() => undefined)
    // The SDK counts the rooms of the list from its responses
    let count: number | null = null
    jest
      .spyOn(slidingSync, 'getListData')
      .mockImplementation(() =>
        count === null ? null : { joinedCount: count, roomIndexToRoomId: {} }
      )
    const extensions: Extension<object, object>[] = []
    jest
      .spyOn(slidingSync, 'registerExtension')
      .mockImplementation(extension => {
        extensions.push(extension as Extension<object, object>)
      })
    const setRanges = slidingSync.setListRanges.bind(slidingSync)
    jest
      .spyOn(slidingSync, 'setListRanges')
      .mockImplementation((key, ranges) => {
        isStepInFlight = true
        setRanges(key, ranges)
      })
    const repository = new MatrixChatRepository(client, slidingSync)
    repository.watchResponses()
    /** A response of the sync, read whole: it answers the step in flight. */
    const complete = async (rooms: number): Promise<void> => {
      count = rooms
      isStepInFlight = false
      slidingSync.emit(
        SlidingSyncEvent.Lifecycle,
        SlidingSyncState.Complete,
        response(rooms)
      )
      for (const extension of extensions) await extension.onResponseComplete?.()
    }
    /** Answers each step until the list stopped widening; returns then. */
    const answerSteps = async (rooms: number): Promise<void> => {
      for (let i = 0; i < 20; i += 1) {
        const progress = await repository.roomList.fetchRoomListProgress()
        if (!progress.isLoadingMore) return
        await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
        await complete(rooms)
      }
      throw new Error('The list never stopped widening')
    }
    return {
      askIndex,
      asks,
      subscribe,
      repository,
      complete,
      isStepInFlight: () => isStepInFlight,
      answerSteps
    }
  }

  it('subscribes to a recent room the window of the sync left out', async () => {
    const { askIndex, subscribe, complete, answerSteps } = setup({ '!dm': 9 })
    await complete(LARGE)
    await answerSteps(LARGE)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm']))
  })

  // PR #1379: the conversation with a person is found by the index, on every
  // account; only the catch-up waits for the window
  it('asks the index with the first response, and subscribes to nothing, when every room fits in the window', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 })
    await complete(80)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('waits for the list to pass its small first window before it catches rooms up', async () => {
    const { subscribe, complete, answerSteps } = setup({ '!dm': 9 }, 29)
    await complete(LARGE)
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    expect(subscribe).not.toHaveBeenCalled()

    await answerSteps(LARGE)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm']))
  })

  it('asks the index with the first response, and subscribes to nothing, when every room fits in the small first window', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 }, 29)
    await complete(12)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('asks once, not at each response', async () => {
    const { askIndex, complete, answerSteps } = setup({ '!dm': 9 })
    await complete(LARGE)
    await answerSteps(LARGE)
    await complete(LARGE)
    await complete(LARGE)
    await jest.advanceTimersByTimeAsync(SLOW_STEP_MS)
    expect(askIndex).toHaveBeenCalledTimes(1)
  })

  it('does not ask the index while a step of the list is in flight, however late the server answers it', async () => {
    const { askIndex, subscribe, complete, isStepInFlight } = setup(
      { '!dm': 9 },
      29
    )
    await complete(300)
    await jest.advanceTimersByTimeAsync(SLOW_STEP_MS)
    expect(isStepInFlight()).toBe(true)
    expect(askIndex).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
  })

  // The measured account: 300 rooms, a first window of 30 widened step by step
  it('asks the index once the list of 300 rooms stopped widening, never during one of its steps', async () => {
    const { asks, complete, answerSteps } = setup({ '!dm': 9 }, 29)
    await complete(300)
    await answerSteps(300)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)

    // One request, no step of the list in flight then
    expect(asks.map(ask => ask.isStepInFlight)).toEqual([false])
    expect((asks[0]?.windowEnd ?? 0) + 1).toBeGreaterThanOrEqual(300)
  })

  it('asks the index once the list stopped at its automatic maximum, the account holding more rooms', async () => {
    const { asks, repository, complete, answerSteps } = setup({ '!dm': 9 }, 29)
    await complete(LARGE)
    await answerSteps(LARGE)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)

    // One request, no step of the list in flight then
    expect(asks.map(ask => ask.isStepInFlight)).toEqual([false])
    expect((asks[0]?.windowEnd ?? 0) + 1).toBeGreaterThanOrEqual(
      ROOM_LIST_AUTO_MAX
    )
    expect(await repository.roomList.fetchRoomListProgress()).toMatchObject({
      total: LARGE,
      isLoadingMore: false
    })
  })

  it('asks the index at once for a search of the list made while the list widens, and finds the room past the window', async () => {
    const recent = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`!r${String(i)}`, 100 + i])
    )
    const { askIndex, subscribe, repository, complete, answerSteps } = setup({
      ...recent,
      '!far': 1
    })
    await complete(LARGE)
    await jest.advanceTimersByTimeAsync(PAST_THE_PAUSE_MS)
    expect(askIndex).not.toHaveBeenCalled()

    await repository.saveRoomSearch('far')
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe.mock.lastCall?.[0]).toContain('!far')
    // The end of the widening asks nothing more once the search asked
    await answerSteps(LARGE)
    await jest.advanceTimersByTimeAsync(SLOW_STEP_MS)
    expect(askIndex).toHaveBeenCalledTimes(1)
  })

  // Guard: who waited for the first response is not held a delay more
  it('asks the index as soon as the first response comes for a read made before it', async () => {
    const { askIndex, repository, complete } = setup({ '!dm': 9 })
    const waiting = repository.fetchIndex()
    await jest.advanceTimersByTimeAsync(2_000)
    expect(askIndex).not.toHaveBeenCalled()

    await complete(LARGE)
    await jest.advanceTimersByTimeAsync(100)
    expect(askIndex).toHaveBeenCalledTimes(1)
    await expect(waiting).resolves.toHaveProperty('size', 1)
  })

  it('subscribes to the rooms a search finds past the first 100, and lets them go', async () => {
    // 100 recent rooms are caught up; the search alone brings the 101st
    const recent = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`!r${String(i)}`, 100 + i])
    )
    const { subscribe, repository, complete, answerSteps } = setup({
      ...recent,
      '!far': 1
    })
    await complete(LARGE)
    await answerSteps(LARGE)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    await repository.saveRoomSearch('far')
    expect(subscribe.mock.lastCall?.[0]).toContain('!far')
    await repository.saveRoomSearch('')
    expect(subscribe.mock.lastCall?.[0]).not.toContain('!far')
  })

  // Lead, 2026-11-21 (PR #1379): fetchIndex waits for the first response of
  // the sync, then for the index request; neither wait lasts past 30 s
  describe('fetchIndex is bounded', () => {
    const BOUND_MS = 30_000

    const settles = <T>(promise: Promise<T>): (() => boolean) => {
      let isDone = false
      const settled = (): void => {
        isDone = true
      }
      promise.then(settled, settled).catch(settled)
      return () => isDone
    }

    it('fails within the bound while the sync sends no first response, and answers once it came', async () => {
      const { repository, complete } = setup({ '!dm': 9 })
      const waiting = repository.fetchIndex()
      const isDone = settles(waiting)
      await jest.advanceTimersByTimeAsync(BOUND_MS)
      expect(isDone()).toBe(true)
      await expect(waiting).rejects.toThrow()

      await complete(151)
      await expect(repository.fetchIndex()).resolves.toHaveProperty('size', 1)
    })

    it('fails within the bound when the index request hangs, and asks again', async () => {
      const { askIndex, repository, complete } = setup({ '!dm': 9 })
      askIndex.mockReturnValueOnce(new Promise(() => undefined))
      await complete(151)
      const waiting = repository.fetchIndex()
      const isDone = settles(waiting)
      await jest.advanceTimersByTimeAsync(BOUND_MS)
      expect(isDone()).toBe(true)
      await expect(waiting).rejects.toThrow()

      await expect(repository.fetchIndex()).resolves.toHaveProperty('size', 1)
      expect(askIndex.mock.calls.length).toBeGreaterThan(1)
    })
  })

  it('keeps the rooms caught up when a room opens', async () => {
    const { subscribe, repository, complete, answerSteps } = setup({
      '!dm': 9
    })
    await complete(LARGE)
    await answerSteps(LARGE)
    await jest.advanceTimersByTimeAsync(INDEX_AFTER_STOP_MS)
    await repository.saveOpenRoom('!open')
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm', '!open']))
  })
})
