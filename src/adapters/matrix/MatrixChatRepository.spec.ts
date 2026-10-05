import { createClient, SlidingSyncEvent } from 'matrix-js-sdk'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'

const SPACE_ID = '!space:twake.app'
const ROOM_ID = '!room:twake.app'

interface Setup {
  repository: MatrixChatRepository
  receive: (roomId: string, data: Partial<MSC3575RoomData>) => void
}

/** The real client and the real sliding sync object: only the network is absent. */
const setup = (): Setup => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: '@alice:twake.app'
  })
  const slidingSync = new SlidingSync(
    'https://matrix.twake.app',
    new Map(),
    {},
    client,
    30_000
  )
  return {
    repository: new MatrixChatRepository(client, slidingSync),
    receive: (roomId, data) =>
      slidingSync.emit(
        SlidingSyncEvent.RoomData,
        roomId,
        data as MSC3575RoomData
      )
  }
}

const stateEvent = (
  type: string,
  content: Record<string, unknown>,
  stateKey = ''
): MSC3575RoomData['required_state'][number] => ({
  type,
  content,
  state_key: stateKey,
  event_id: `$${type}${stateKey}`,
  sender: '@alice:twake.app',
  origin_server_ts: 0
})

describe('MatrixChatRepository', () => {
  it('lists the rooms of a space from the sliding sync responses', async () => {
    const { repository, receive } = setup()

    receive(SPACE_ID, {
      name: 'Twake',
      required_state: [
        stateEvent('m.room.create', { type: 'm.space' }),
        stateEvent('m.space.child', { via: ['twake.app'] }, ROOM_ID)
      ],
      timeline: []
    })
    receive(ROOM_ID, {
      name: 'General',
      required_state: [stateEvent('m.room.create', {})],
      timeline: [],
      notification_count: 2
    })

    const rooms = await repository.fetchSpaceRooms(SPACE_ID)
    const readState = await repository.fetchRoomReadState(ROOM_ID)

    expect(rooms).toEqual([
      {
        id: ROOM_ID,
        name: 'General',
        kind: 'discussion',
        postPowerLevel: 0,
        parentSpaceIds: [SPACE_ID]
      }
    ])
    expect(readState?.main.unreadCount).toBe(2)
  })

  it('knows nothing of a room the sync did not send', async () => {
    const { repository } = setup()

    expect(await repository.fetchRoomReadState(ROOM_ID)).toBeNull()
    expect(await repository.fetchSpaceRooms(SPACE_ID)).toEqual([])
  })

  it('cannot send a receipt for an event the client does not have', async () => {
    const { repository } = setup()

    const result = await repository.saveReadReceipts(ROOM_ID, [
      { threadId: 'main', eventId: '$unknown' }
    ])

    expect(result).toEqual({ ok: false, error: 'event_not_found' })
  })
})
