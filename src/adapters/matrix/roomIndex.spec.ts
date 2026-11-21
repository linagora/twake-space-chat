import { createClient, SlidingSyncEvent } from 'matrix-js-sdk'
import {
  SlidingSync,
  SlidingSyncState,
  type MSC3575SlidingSyncRequest,
  type MSC3575SlidingSyncResponse
} from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'
import { ROOM_LIST } from './MatrixRoomListReader'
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

// Performance, lead, 2026-11-21: the index asked with the first response
// showed the list of an account of 486 rooms 140 ms later. It is not asked
// with the first response (nothing before the floor), it is asked by the
// ceiling by itself, and a search, a click or a read asks it at once.
const INDEX_NOT_BEFORE_MS = 1_000
const INDEX_BY_MS = 5_000

describe('catching up the rooms of the last messages (D503)', () => {
  let widenTo: (end: number) => void = () => undefined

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

  const setup = (
    index: Record<string, number>,
    windowEnd = 99
  ): {
    askIndex: jest.SpyInstance
    subscribe: jest.SpyInstance<void, [Set<string>]>
    repository: MatrixChatRepository
    complete: (count: number) => void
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
    const askIndex = jest.spyOn(client, 'slidingSync').mockResolvedValue({
      ...response(0),
      rooms: Object.fromEntries(
        Object.entries(index).map(([id, bump]) => [
          id,
          { bump_stamp: bump, name: id }
        ])
      )
    } as MSC3575SlidingSyncResponse)
    const subscribe = jest
      .spyOn(slidingSync, 'modifyRoomSubscriptions')
      .mockImplementation(() => undefined)
    const repository = new MatrixChatRepository(client, slidingSync)
    widenTo = (end: number): void => {
      slidingSync.setListRanges(ROOM_LIST, [[0, end]])
    }
    const complete = (count: number): void => {
      slidingSync.emit(
        SlidingSyncEvent.Lifecycle,
        SlidingSyncState.Complete,
        response(count)
      )
    }
    return { askIndex, subscribe, repository, complete }
  }

  /** Lets the time pass until the index was asked by itself. */
  const flush = (): Promise<void> => jest.advanceTimersByTimeAsync(INDEX_BY_MS)

  it('subscribes to a recent room the window of the sync left out', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 })
    complete(151)
    await flush()
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm']))
  })

  // PR #1379: the conversation with a person is found by the index, on every
  // account, shortly after the start; only the catch-up waits for the window
  it('asks the index, and subscribes to nothing, while every room fits in the window', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 })
    complete(80)
    await flush()
    expect(askIndex).toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('waits for the list to pass its small first window before it catches rooms up', async () => {
    const { subscribe, complete } = setup({ '!dm': 9 }, 29)
    complete(151)
    await flush()
    expect(subscribe).not.toHaveBeenCalled()
    widenTo(129)
    complete(151)
    await flush()
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm']))
  })

  it('asks the index, and subscribes to nothing, when every room fits in the small first window', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 }, 29)
    complete(12)
    await flush()
    expect(askIndex).toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('asks once, not at each response', async () => {
    const { askIndex, complete } = setup({ '!dm': 9 })
    complete(151)
    complete(151)
    await flush()
    expect(askIndex).toHaveBeenCalledTimes(1)
  })

  it('does not ask the index with the first response, though the window leaves rooms out; asks it by the ceiling and catches them up', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 })
    complete(151)
    await jest.advanceTimersByTimeAsync(INDEX_NOT_BEFORE_MS - 100)
    expect(askIndex).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()

    await jest.advanceTimersByTimeAsync(INDEX_BY_MS - INDEX_NOT_BEFORE_MS)
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm']))
  })

  // The measured account: its small first window widens at the next response
  it('does not ask the index when the window widens in the response after the first, before the floor', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 }, 29)
    complete(151)
    await jest.advanceTimersByTimeAsync(300)
    widenTo(129)
    complete(151)
    await jest.advanceTimersByTimeAsync(300)
    expect(askIndex).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()

    await flush()
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm']))
  })

  it('asks the index at once for a search of the list made before the delay, and finds the room past the window', async () => {
    const recent = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`!r${String(i)}`, 100 + i])
    )
    const { askIndex, subscribe, repository, complete } = setup({
      ...recent,
      '!far': 1
    })
    complete(151)
    await jest.advanceTimersByTimeAsync(100)
    expect(askIndex).not.toHaveBeenCalled()

    await repository.saveRoomSearch('far')
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe.mock.lastCall?.[0]).toContain('!far')
    // The delay asks nothing more once the search asked
    await flush()
    expect(askIndex).toHaveBeenCalledTimes(1)
  })

  // Guard: who waited for the first response is not held a delay more
  it('asks the index as soon as the first response comes for a read made before it', async () => {
    const { askIndex, repository, complete } = setup({ '!dm': 9 })
    const waiting = repository.fetchIndex()
    await jest.advanceTimersByTimeAsync(2_000)
    expect(askIndex).not.toHaveBeenCalled()

    complete(151)
    await jest.advanceTimersByTimeAsync(100)
    expect(askIndex).toHaveBeenCalledTimes(1)
    await expect(waiting).resolves.toHaveProperty('size', 1)
  })

  it('subscribes to the rooms a search finds past the first 100, and lets them go', async () => {
    // 100 recent rooms are caught up; the search alone brings the 101st
    const recent = Object.fromEntries(
      Array.from({ length: 100 }, (_, i) => [`!r${String(i)}`, 100 + i])
    )
    const { subscribe, repository, complete } = setup({ ...recent, '!far': 1 })
    complete(151)
    await flush()
    await repository.saveRoomSearch('far')
    expect(subscribe.mock.lastCall?.[0]).toContain('!far')
    await repository.saveRoomSearch('')
    expect(subscribe.mock.lastCall?.[0]).not.toContain('!far')
  })

  // Lead, 2026-11-21 (PR #1379): fetchIndex waits for the first response of
  // the sync, then for the index request; neither wait lasts past 30 s
  describe('fetchIndex is bounded', () => {
    beforeEach(() => {
      jest.useFakeTimers({
        doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate']
      })
    })
    afterEach(() => {
      jest.useRealTimers()
    })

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

      complete(151)
      await expect(repository.fetchIndex()).resolves.toHaveProperty('size', 1)
    })

    it('fails within the bound when the index request hangs, and asks again', async () => {
      const { askIndex, repository, complete } = setup({ '!dm': 9 })
      askIndex.mockReturnValueOnce(new Promise(() => undefined))
      complete(151)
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
    const { subscribe, repository, complete } = setup({ '!dm': 9 })
    complete(151)
    await flush()
    await repository.saveOpenRoom('!open')
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm', '!open']))
  })
})
