import { createClient, SlidingSyncEvent } from 'matrix-js-sdk'
import {
  SlidingSync,
  SlidingSyncState,
  type MSC3575SlidingSyncResponse
} from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'
import { ROOM_LIST } from './MatrixRoomListReader'
import { pickCatchUpRooms } from './roomIndex'

describe('pickCatchUpRooms', () => {
  it('keeps the rooms of the last messages the sync has not brought', () => {
    const index = new Map([
      ['!old', 1],
      ['!dm', 9],
      ['!known', 8],
      ['!group', 5]
    ])
    expect(pickCatchUpRooms(index, id => id === '!known', 3)).toEqual([
      '!dm',
      '!group'
    ])
  })
})

describe('catching up the rooms of the last messages (D503)', () => {
  const response = (count: number): MSC3575SlidingSyncResponse => ({
    pos: '1',
    lists: { [ROOM_LIST]: { count } },
    rooms: {},
    extensions: {}
  })

  const setup = (
    index: Record<string, number>
  ): {
    askIndex: jest.SpyInstance
    subscribe: jest.SpyInstance
    repository: MatrixChatRepository
    complete: (count: number) => void
  } => {
    const client = createClient({
      baseUrl: 'https://matrix.twake.app',
      userId: '@alice:twake.app'
    })
    const slidingSync = new SlidingSync(
      'https://matrix.twake.app',
      new Map([[ROOM_LIST, { ranges: [[0, 99]] }]]),
      {},
      client,
      30_000
    )
    const askIndex = jest.spyOn(client, 'slidingSync').mockResolvedValue({
      ...response(0),
      rooms: Object.fromEntries(
        Object.entries(index).map(([id, bump]) => [id, { bump_stamp: bump }])
      )
    } as MSC3575SlidingSyncResponse)
    const subscribe = jest
      .spyOn(slidingSync, 'modifyRoomSubscriptions')
      .mockImplementation(() => undefined)
    const repository = new MatrixChatRepository(client, slidingSync)
    const complete = (count: number): void => {
      slidingSync.emit(
        SlidingSyncEvent.Lifecycle,
        SlidingSyncState.Complete,
        response(count)
      )
    }
    return { askIndex, subscribe, repository, complete }
  }

  const flush = (): Promise<void> =>
    new Promise(resolve => setTimeout(resolve, 0))

  it('subscribes to a recent room the window of the sync left out', async () => {
    const { askIndex, subscribe, complete } = setup({ '!dm': 9 })
    complete(151)
    await flush()
    expect(askIndex).toHaveBeenCalledTimes(1)
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm']))
  })

  it('asks nothing while every room fits in the window', async () => {
    const { askIndex, complete } = setup({ '!dm': 9 })
    complete(80)
    await flush()
    expect(askIndex).not.toHaveBeenCalled()
  })

  it('asks once, not at each response', async () => {
    const { askIndex, complete } = setup({ '!dm': 9 })
    complete(151)
    complete(151)
    await flush()
    expect(askIndex).toHaveBeenCalledTimes(1)
  })

  it('keeps the rooms caught up when a room opens', async () => {
    const { subscribe, repository, complete } = setup({ '!dm': 9 })
    complete(151)
    await flush()
    await repository.saveOpenRoom('!open')
    expect(subscribe).toHaveBeenLastCalledWith(new Set(['!dm', '!open']))
  })
})
