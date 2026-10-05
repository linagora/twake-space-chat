import {
  createClient,
  EventType,
  MatrixEvent,
  Room,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'

import { computeRoomUnread, isUnread } from '@/domain/readState'

import { MatrixChatRepository } from './MatrixChatRepository'

const SPACE_ID = '!space:twake.app'
const ROOM_ID = '!room:twake.app'

interface Setup {
  addThreadReply: (roomId: string) => void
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
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const makeEvent = (eventId: string, sender: string): MatrixEvent =>
    new MatrixEvent({
      event_id: eventId,
      sender,
      type: EventType.RoomMessage,
      origin_server_ts: 1,
      content: {
        msgtype: 'm.text',
        body: 'hello',
        ...(eventId !== '$root' && {
          'm.relates_to': { rel_type: 'm.thread', event_id: '$root' }
        })
      }
    })
  return {
    addThreadReply: roomId => {
      const room = new Room(roomId, client, '@alice:twake.app')
      const thread = room.createThread(
        '$root',
        makeEvent('$root', '@alice:twake.app'),
        [],
        false
      )
      thread.addEvents([makeEvent('$reply', '@bob:twake.app')], false)
      client.store.storeRoom(room)
    },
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
        isSpace: false,
        postPowerLevel: 0,
        parentSpaceIds: [SPACE_ID]
      }
    ])
    expect(readState?.main.unreadCount).toBe(2)
  })

  it('makes the room unread when a thread the user follows gets a reply', async () => {
    const { repository, receive, addThreadReply } = setup()
    receive(ROOM_ID, {
      name: 'General',
      required_state: [stateEvent('m.room.create', {})],
      timeline: [],
      notification_count: 0
    })
    addThreadReply(ROOM_ID)

    const readState = await repository.fetchRoomReadState(ROOM_ID)

    expect(readState?.main.unreadCount).toBe(0)
    expect(readState && isUnread(computeRoomUnread(readState))).toBe(true)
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
