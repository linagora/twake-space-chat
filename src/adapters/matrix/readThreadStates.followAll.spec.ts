import { createClient, EventType, MatrixEvent, Room } from 'matrix-js-sdk'

import {
  computeRoomUnread,
  NO_FLAGS,
  type ThreadReadState
} from '@/domain/readState'
import { type ThreadPref } from '@/domain/threadFollow'

import { readThreadStates } from './readThreadStates'

// « Follow every thread » of a room (Clément, 2026-11-20): every thread of the
// room counts as followed, even one the user never wrote in, so its replies
// count in the unread of the room, its window folds (D692) and it is listed in
// Activity › Replies. A choice in `app.twake.chat.thread_prefs` still wins
// (D60). The last argument of `readThreadStates` says the room follows every
// thread.

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const ROOM_ID = '!room:twake.app'

const makeEvent = (
  eventId: string,
  sender: string,
  threadRootId?: string
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: 1,
    content: {
      msgtype: 'm.text',
      body: 'hello',
      ...(threadRootId && {
        'm.relates_to': { rel_type: 'm.thread', event_id: threadRootId }
      })
    }
  })

/** A thread of Alice with two replies of hers: the user never wrote in it. */
const aliensThread = (): Room => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  // What startClient({ threadSupport: true }) sets, without a network
  Object.assign(client, { clientOpts: { threadSupport: true } })
  const room = new Room(ROOM_ID, client, ME)
  room.createThread('$root', makeEvent('$root', ALICE), [], false)
  room
    .getThread('$root')
    ?.addEvents(
      [makeEvent('$r0', ALICE, '$root'), makeEvent('$r1', ALICE, '$root')],
      false
    )
  return room
}

const read = (
  room: Room,
  followsAllThreads: boolean,
  prefs: ReadonlyMap<string, ThreadPref> = new Map()
): ThreadReadState | undefined =>
  readThreadStates(
    room,
    ME,
    new Map(),
    prefs,
    () => false,
    followsAllThreads
  )[0]

describe('readThreadStates in a room that follows every thread', () => {
  it('follows a thread the user never wrote in, and counts its replies', () => {
    expect(read(aliensThread(), true)).toMatchObject({
      isParticipating: true,
      isMuted: false,
      unreadCount: 2
    })
  })

  it('puts its replies in the unread count of the room', () => {
    const room = aliensThread()

    const unread = computeRoomUnread(
      {
        roomId: ROOM_ID,
        main: { unreadCount: 0, mentionCount: 0, latestEventId: null },
        threads: readThreadStates(
          room,
          ME,
          new Map(),
          new Map(),
          () => false,
          true
        )
      },
      NO_FLAGS
    )

    expect(unread.unreadCount).toBe(2)
  })

  it('leaves a thread the user unfollowed out', () => {
    expect(
      read(aliensThread(), true, new Map([['$root', 'unfollow']]))
    ).toMatchObject({ isParticipating: false })
  })

  it('keeps a muted thread silent', () => {
    expect(
      read(aliensThread(), true, new Map([['$root', 'mute']]))
    ).toMatchObject({ isMuted: true, unreadCount: 0, mentionCount: 0 })
  })
})

describe('readThreadStates in a room that does not follow every thread', () => {
  it('leaves a thread the user never wrote in unfollowed, as before', () => {
    expect(read(aliensThread(), false)).toMatchObject({
      isParticipating: false
    })
  })
})
