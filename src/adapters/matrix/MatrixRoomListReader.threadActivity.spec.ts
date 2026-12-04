// Need of 2026-12-04 (a user): « when we receive new messages, the most
// recent ones don't always go to the top, even with the recent order chosen;
// sometimes I have to scroll a lot to find the message ». A reply in a thread
// is activity of the room (the unread count already includes it): the room
// ranks by the time of that reply when it is newer than its last message of
// the main timeline. Read through the list the screen gets; only the network
// is absent.
import {
  createClient,
  EventType,
  type MatrixClient,
  MatrixEvent,
  Room,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import {
  SlidingSync,
  type MSC3575RoomData
} from 'matrix-js-sdk/lib/sliding-sync'

import { makeFetchRoomList } from '@/application/useCases/fetchRoomList'

import { MatrixChatRepository } from './MatrixChatRepository'

const ME = '@alice:twake.app'
const BOB = '@bob:twake.app'
const A = '!a:twake.app'
const B = '!b:twake.app'

const message = (
  roomId: string,
  id: string,
  ts: number,
  threadRootId?: string
): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: roomId,
    sender: BOB,
    type: EventType.RoomMessage,
    origin_server_ts: ts,
    content: {
      msgtype: 'm.text',
      body: id,
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

const state = (
  roomId: string,
  type: string,
  key: string,
  content: object
): MatrixEvent =>
  new MatrixEvent({
    type,
    state_key: key,
    sender: ME,
    event_id: `$${type}${key}${roomId}`,
    room_id: roomId,
    content
  })

async function roomListWith(
  rooms: Record<string, MatrixEvent[]>
): Promise<{ id: string; lastActivityAt: number }[]> {
  const client: MatrixClient = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const slidingSync = new SlidingSync(
    'https://matrix.twake.app',
    new Map(),
    {},
    client,
    30_000
  )
  const repository = new MatrixChatRepository(client, slidingSync)
  for (const [roomId, events] of Object.entries(rooms)) {
    const room = new Room(roomId, client, ME)
    room.updateMyMembership('join')
    room
      .getLiveTimeline()
      .initialiseState([
        state(roomId, EventType.RoomCreate, '', { creator: ME }),
        state(roomId, EventType.RoomName, '', { name: roomId }),
        state(roomId, EventType.RoomMember, ME, { membership: 'join' }),
        state(roomId, EventType.RoomMember, BOB, { membership: 'join' })
      ])
    await room.addLiveEvents(events, { addToState: false })
    client.store.storeRoom(room)
    const data: Partial<MSC3575RoomData> = {
      required_state: [
        {
          type: EventType.RoomCreate,
          state_key: '',
          content: {},
          sender: ME,
          event_id: `$create${roomId}`,
          origin_server_ts: 0
        }
      ],
      timeline: []
    }
    slidingSync.emit(SlidingSyncEvent.RoomData, roomId, data as MSC3575RoomData)
  }
  const list = await makeFetchRoomList({
    chatRepository: { fetchSyncState: () => Promise.resolve('ready') },
    roomList: repository.roomList,
    accountPrefs: repository.accountPrefs
  })()
  return list.map(entry => ({
    id: entry.room.id,
    lastActivityAt: entry.lastActivityAt
  }))
}

describe('the room list dates a room by its latest activity, threads included', () => {
  it('dates a room by a reply in a thread newer than its last message of the main timeline, so it ranks above a room whose message came in between', async () => {
    const list = await roomListWith({
      // Older main message, then a newer reply in a thread
      [A]: [message(A, '$a1', 1000), message(A, '$a2', 3000, '$a1')],
      [B]: [message(B, '$b1', 2000)]
    })

    const at = (id: string): number =>
      list.find(entry => entry.id === id)?.lastActivityAt ?? -1
    expect(at(A)).toBe(3000)
    expect(at(A)).toBeGreaterThan(at(B))
  })

  it('keeps the last message of the main timeline when it is newer than the replies of its threads', async () => {
    const list = await roomListWith({
      [A]: [
        message(A, '$a1', 1000),
        message(A, '$a2', 2000, '$a1'),
        message(A, '$a3', 4000)
      ]
    })

    expect(list.find(entry => entry.id === A)?.lastActivityAt).toBe(4000)
  })
})
