import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import { makeMoveToSpace } from './moveToSpace'

// app.rooms.moveToSpace(roomId, spaceId | null, input): « Move to a Space »
// puts an existing room in a space; null takes it out of its space

const setup = (): {
  roomManagement: InMemoryRoomManagement
  analytics: InMemoryAnalytics
} => ({
  roomManagement: new InMemoryRoomManagement(),
  analytics: new InMemoryAnalytics()
})

describe('moveToSpace', () => {
  it('puts the room in the chosen space and tracks it', async () => {
    const deps = setup()

    const result = await makeMoveToSpace(deps)('!r', '!s', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(deps.roomManagement.moves).toEqual([{ roomId: '!r', spaceId: '!s' }])
    expect(deps.analytics.events).toEqual([
      {
        name: 'room_moved_to_space',
        roomId: '!r',
        isInSpace: true,
        input: 'pointer'
      }
    ])
  })

  it('takes the room out of its space on null (« No space »)', async () => {
    const deps = setup()

    await makeMoveToSpace(deps)('!r', null, 'keyboard')

    expect(deps.roomManagement.moves).toEqual([{ roomId: '!r', spaceId: null }])
    expect(deps.analytics.events).toEqual([
      {
        name: 'room_moved_to_space',
        roomId: '!r',
        isInSpace: false,
        input: 'keyboard'
      }
    ])
  })

  it('returns the refusal and tracks the failure, not a move', async () => {
    const deps = setup()
    deps.roomManagement.failWith('forbidden')

    const result = await makeMoveToSpace(deps)('!r', '!s', 'pointer')

    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(deps.roomManagement.moves).toEqual([])
    expect(deps.analytics.events).toEqual([
      { name: 'room_move_failed', roomId: '!r', errorCode: 'forbidden' }
    ])
  })

  it('refuses a room moved into itself', async () => {
    const deps = setup()

    const result = await makeMoveToSpace(deps)('!r', '!r', 'pointer')

    expect(result.ok).toBe(false)
    expect(deps.roomManagement.moves).toEqual([])
  })
})
