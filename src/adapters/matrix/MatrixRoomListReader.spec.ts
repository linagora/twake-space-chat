import {
  MatrixRoomListReader,
  ROOM_LIST,
  ROOM_LIST_AUTO_MAX
} from './MatrixRoomListReader'

/** A sliding sync with a list of `total` rooms: records the widenings. */
function setUp(
  total: number,
  isRoomOpening = (): boolean => false
): {
  reader: MatrixRoomListReader
  widened: number[]
  answer: () => void
} {
  let end = 99
  const widened: number[] = []
  const snapshots = new Map<string, never>()
  const slidingSync = {
    getListParams: () => ({ ranges: [[0, end]] }),
    getListData: () => ({ joinedCount: total }),
    setListRanges: (_list: string, ranges: number[][]) => {
      end = ranges[0]?.[1] ?? 0
      widened.push(end)
    }
  }
  const reader = new MatrixRoomListReader(
    {} as never,
    slidingSync as never,
    snapshots,
    {} as never,
    new Map(),
    () => new Map(),
    () => false,
    jest.fn(),
    isRoomOpening
  )
  /** The server answers the window asked: rooms up to its end are held. */
  const answer = (): void => {
    for (let i = snapshots.size; i <= Math.min(end, total - 1); i += 1)
      snapshots.set(`!r${String(i)}`, undefined as never)
    reader.continueFilling()
  }
  return { reader, widened, answer }
}

describe('MatrixRoomListReader progress and background completion', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  it('widens by 100 after each response, never two steps in flight, until every room is in', async () => {
    const { reader, widened, answer } = setUp(250)
    expect(ROOM_LIST).toBe('all')

    answer() // first response: 100 rooms
    expect(await reader.fetchRoomListProgress()).toEqual({
      shown: 100,
      total: 250,
      isLoadingMore: true,
      isSynced: true
    })
    // The step waits for its pause, and nothing doubles it
    await jest.advanceTimersByTimeAsync(1000)
    expect(widened).toEqual([199])

    answer() // the response of the step
    await jest.advanceTimersByTimeAsync(1000)
    expect(widened).toEqual([199, 299])

    answer()
    expect(await reader.fetchRoomListProgress()).toEqual({
      shown: 250,
      total: 250,
      isLoadingMore: false,
      isSynced: true
    })
    await jest.advanceTimersByTimeAsync(1000)
    expect(widened).toEqual([199, 299])
  })

  it('says the list is not synced before the first response, and synced after it', async () => {
    // An empty account: total 0 is unknown before the sync, empty after it
    const { reader, answer } = setUp(0)
    expect(await reader.fetchRoomListProgress()).toEqual({
      shown: 0,
      total: 0,
      isLoadingMore: false,
      isSynced: false
    })

    answer()
    expect(await reader.fetchRoomListProgress()).toEqual({
      shown: 0,
      total: 0,
      isLoadingMore: false,
      isSynced: true
    })
  })

  it('stops at the automatic cap, and scrolling goes on from there', async () => {
    const { reader, widened, answer } = setUp(2000)
    for (let i = 0; i < 10; i += 1) {
      answer()
      await jest.advanceTimersByTimeAsync(1000)
    }
    expect(Math.max(...widened) + 1).toBe(ROOM_LIST_AUTO_MAX)
    expect(await reader.fetchRoomListProgress()).toMatchObject({
      isLoadingMore: false
    })

    expect(await reader.saveMoreRooms()).toBe(true)
    await jest.advanceTimersByTimeAsync(10)
    expect(Math.max(...widened) + 1).toBe(ROOM_LIST_AUTO_MAX + 100)
    // A second press while it loads adds nothing
    await reader.saveMoreRooms()
    await jest.advanceTimersByTimeAsync(1000)
    expect(Math.max(...widened) + 1).toBe(ROOM_LIST_AUTO_MAX + 100)
  })

  it('waits for the room being opened before sending a step', async () => {
    let isOpening = true
    const { widened, answer } = setUp(250, () => isOpening)
    answer()
    await jest.advanceTimersByTimeAsync(2000)
    expect(widened).toEqual([])
    isOpening = false
    await jest.advanceTimersByTimeAsync(300)
    expect(widened).toEqual([199])
  })
})
