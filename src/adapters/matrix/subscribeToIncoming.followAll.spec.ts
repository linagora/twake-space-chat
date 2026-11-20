import {
  createClient,
  EventType,
  MatrixEvent,
  RoomEvent,
  Room
} from 'matrix-js-sdk'

import { type IncomingNotice } from '@/domain/notifications'
import { type ThreadPref } from '@/domain/threadFollow'

import { subscribeToIncoming } from './subscribeToIncoming'

// « Follow every thread » of a room (Clément, 2026-11-20): a reply in any
// thread of the room rings as one of a followed thread (D752: a reply notifies
// as its unread counts), even when the user never wrote in it. A choice in
// `app.twake.chat.thread_prefs` still wins (D60). The last argument of
// `subscribeToIncoming` says, by room, whether it follows every thread.

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const BOB = '@bob:twake.app'
const ROOM_ID = '!room:twake.app'
const OTHER_ID = '!other:twake.app'
const ROOT = '$root'

const message = (
  roomId: string,
  eventId: string,
  sender: string,
  threadRootId?: string
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: roomId,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: Date.now(),
    content: {
      msgtype: 'm.text',
      body: 'hello',
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

/** Two rooms; only ROOM_ID follows every thread. */
const setup = (
  prefs: ReadonlyMap<string, ThreadPref> = new Map()
): {
  arrive: (room: string, ...events: MatrixEvent[]) => Promise<void>
  noticesOf: (eventId: string) => IncomingNotice[]
} => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const rooms = new Map(
    [ROOM_ID, OTHER_ID].map(id => [id, new Room(id, client, ME)])
  )
  for (const room of rooms.values()) {
    client.reEmitter.reEmit(room, [RoomEvent.Timeline])
  }
  const notices: IncomingNotice[] = []
  subscribeToIncoming(
    client,
    () => new Set<string>(),
    notice => notices.push(notice),
    (roomId: string) => new Map(roomId === ROOM_ID ? prefs : []),
    (roomId: string) => roomId === ROOM_ID
  )
  return {
    arrive: async (roomId, ...events) => {
      for (const event of events) {
        await rooms.get(roomId)?.addLiveEvents([event], { addToState: false })
      }
    },
    noticesOf: eventId => notices.filter(notice => notice.messageId === eventId)
  }
}

describe('subscribeToIncoming, in a room that follows every thread', () => {
  it('marks a reply in a thread the user never wrote in as followed', async () => {
    const { arrive, noticesOf } = setup()

    await arrive(
      ROOM_ID,
      message(ROOM_ID, ROOT, ALICE),
      message(ROOM_ID, '$reply', BOB, ROOT)
    )

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: false }
      })
    ])
  })

  it('marks a reply in a thread the user unfollowed as not followed', async () => {
    const { arrive, noticesOf } = setup(new Map([[ROOT, 'unfollow']]))

    await arrive(
      ROOM_ID,
      message(ROOM_ID, ROOT, ALICE),
      message(ROOM_ID, '$reply', BOB, ROOT)
    )

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })

  it('marks a reply in a thread the user muted as muted', async () => {
    const { arrive, noticesOf } = setup(new Map([[ROOT, 'mute']]))

    await arrive(
      ROOM_ID,
      message(ROOM_ID, ROOT, ALICE),
      message(ROOM_ID, '$reply', BOB, ROOT)
    )

    expect(noticesOf('$reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: true, isMuted: true }
      })
    ])
  })
})

describe('subscribeToIncoming, in a room that does not follow every thread', () => {
  it('marks a reply in a thread the user never wrote in as not followed, as before', async () => {
    const { arrive, noticesOf } = setup()

    await arrive(
      OTHER_ID,
      message(OTHER_ID, '$other-root', ALICE),
      message(OTHER_ID, '$other-reply', BOB, '$other-root')
    )

    expect(noticesOf('$other-reply')).toEqual([
      expect.objectContaining({
        thread: { isFollowing: false, isMuted: false }
      })
    ])
  })
})
