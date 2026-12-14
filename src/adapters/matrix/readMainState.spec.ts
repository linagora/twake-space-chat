import {
  createClient,
  EventType,
  MatrixEvent,
  ReceiptType,
  Room,
  RoomMember
} from 'matrix-js-sdk'

import { readMainState } from './readMainState'
import { makeRoom as makeThreadedRoom } from './testing'

const ME = '@me:twake.app'
const ALICE = '@alice:twake.app'
const ROOM_ID = '!room:twake.app'

const makeMessage = (
  eventId: string,
  sender: string,
  extra: Record<string, unknown> = {}
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type: EventType.RoomMessage,
    origin_server_ts: 1,
    content: { msgtype: 'm.text', body: 'hello', ...extra }
  })

const makeReceipt = (eventId: string): MatrixEvent =>
  new MatrixEvent({
    type: EventType.Receipt,
    room_id: ROOM_ID,
    content: { [eventId]: { [ReceiptType.Read]: { [ME]: { ts: 2 } } } }
  })

const makeRoom = async (events: MatrixEvent[]): Promise<Room> => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  const room = new Room(ROOM_ID, client, ME)
  await room.addLiveEvents(events, { addToState: false })
  return room
}

const makeStateEvent = (
  eventId: string,
  sender: string,
  type: string,
  content: Record<string, unknown>,
  ts: number
): MatrixEvent =>
  new MatrixEvent({
    event_id: eventId,
    room_id: ROOM_ID,
    sender,
    type,
    state_key: sender,
    origin_server_ts: ts,
    content
  })

const makeRoomWithState = async (events: MatrixEvent[]): Promise<Room> => {
  const client = createClient({
    baseUrl: 'https://matrix.twake.app',
    userId: ME
  })
  const room = new Room(ROOM_ID, client, ME)
  await room.addLiveEvents(events, { addToState: true })
  return room
}

const request = makeStateEvent(
  '$req',
  ALICE,
  'app.twake.chat.assistant_request',
  { assistant_id: '@bot_alice:twake.app', requested: true },
  5
)

describe('readMainState and a request to bring an assistant in (D268)', () => {
  it('counts a request waiting for the user like a mention', async () => {
    const room = await makeRoomWithState([request])

    expect(readMainState(room, ME)).toEqual({
      unreadCount: 1,
      mentionCount: 1,
      latestEventId: '$req',
      requestCount: 1
    })
  })

  it('stops counting once the user answered it', async () => {
    const answer = makeStateEvent(
      '$ans',
      ME,
      'app.twake.chat.assistant_consent',
      { answers: { '@bot_alice:twake.app': { accepted: true } } },
      6
    )
    const room = await makeRoomWithState([request, answer])

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })

  it('stops counting once the room is read up to it', async () => {
    const room = await makeRoomWithState([request])
    room.addReceipt(makeReceipt('$req'))

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })

  it('counts nothing for a request the user sent', async () => {
    const own = makeStateEvent(
      '$own',
      ME,
      'app.twake.chat.assistant_request',
      { assistant_id: '@bot_me:twake.app', requested: true },
      5
    )
    const room = await makeRoomWithState([own])

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })
})

describe('readMainState', () => {
  it('counts every message of others when the user never read the room', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ALICE)
    ])

    expect(readMainState(room, ME)).toEqual({
      unreadCount: 2,
      mentionCount: 0,
      latestEventId: '$2'
    })
  })

  it('counts only the messages after the read receipt', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ALICE),
      makeMessage('$3', ALICE)
    ])
    room.addReceipt(makeReceipt('$1'))

    expect(readMainState(room, ME).unreadCount).toBe(2)
  })

  it('counts the private receipt of the user', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ALICE)
    ])
    room.addReceipt(
      new MatrixEvent({
        type: EventType.Receipt,
        room_id: ROOM_ID,
        content: { $2: { [ReceiptType.ReadPrivate]: { [ME]: { ts: 3 } } } }
      })
    )

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })

  it('reads up to the furthest receipt, not the latest sent (D510)', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ALICE)
    ])
    room.addReceipt(
      new MatrixEvent({
        type: EventType.Receipt,
        room_id: ROOM_ID,
        content: {
          $1: { [ReceiptType.Read]: { [ME]: { ts: 10 } } },
          $2: { [ReceiptType.ReadPrivate]: { [ME]: { ts: 5 } } }
        }
      })
    )

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })

  // Thread membership is the m.thread relation (spec): a plain reply to the
  // root of a thread is a message of the main timeline, unread like any other
  it('counts a plain reply to the root of a thread as unread', async () => {
    const room = makeThreadedRoom()
    const root = makeMessage('$A', ALICE)
    await room.addLiveEvents([root], { addToState: false })
    room.createThread('$A', root, [], false).addEvents(
      [
        makeMessage('$inThread', ALICE, {
          'm.relates_to': { rel_type: 'm.thread', event_id: '$A' }
        })
      ],
      false
    )
    room.addReceipt(makeReceipt('$A'))
    await room.addLiveEvents(
      [
        makeMessage('$B', ALICE, {
          'm.relates_to': { 'm.in_reply_to': { event_id: '$A' } }
        })
      ],
      { addToState: false }
    )

    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 1,
      latestEventId: '$B'
    })
  })

  it('counts nothing once the receipt reaches the last message', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ALICE)
    ])
    room.addReceipt(makeReceipt('$2'))

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })

  it('does not count the edit of a message already read', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$edit', ALICE, {
        'm.new_content': { msgtype: 'm.text', body: 'hello!' },
        'm.relates_to': { rel_type: 'm.replace', event_id: '$1' }
      })
    ])
    room.addReceipt(makeReceipt('$1'))

    expect(readMainState(room, ME).unreadCount).toBe(0)
  })

  it('follows a receipt another client put on a reaction', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE, { 'm.mentions': { user_ids: [ME] } }),
      new MatrixEvent({
        event_id: '$like',
        room_id: ROOM_ID,
        sender: ALICE,
        type: EventType.Reaction,
        origin_server_ts: 1,
        content: {
          'm.relates_to': {
            rel_type: 'm.annotation',
            event_id: '$1',
            key: '👍'
          }
        }
      }),
      makeMessage('$2', ALICE)
    ])
    room.addReceipt(makeReceipt('$like'))

    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 1,
      mentionCount: 0
    })
  })

  describe('a receipt another client put on a reaction in a thread', () => {
    const at = (eventId: string, ts: number, extra = {}): MatrixEvent => {
      const event = makeMessage(eventId, ALICE, extra)
      event.event.origin_server_ts = ts
      return event
    }

    const readAfter = async (later: MatrixEvent[]): Promise<number> => {
      const room = makeThreadedRoom()
      const root = at('$A', 10)
      await room.addLiveEvents([at('$1', 5), root], { addToState: false })
      room.createThread('$A', root, [], false).addEvents(
        [
          at('$T', 20, {
            'm.relates_to': { rel_type: 'm.thread', event_id: '$A' }
          })
        ],
        false
      )
      await room.addLiveEvents(
        [
          new MatrixEvent({
            event_id: '$like',
            room_id: ROOM_ID,
            sender: ALICE,
            type: EventType.Reaction,
            origin_server_ts: 30,
            content: {
              'm.relates_to': {
                rel_type: 'm.annotation',
                event_id: '$T',
                key: '👍'
              }
            }
          }),
          ...later
        ],
        { addToState: false }
      )
      room.addReceipt(makeReceipt('$like'))
      return readMainState(room, ME).unreadCount
    }

    it('reads the main timeline up to the time of that reaction', async () => {
      expect(await readAfter([at('$2', 40)])).toBe(1)
    })

    it('counts a message sent after it, even before a slow-clock one', async () => {
      expect(await readAfter([at('$2', 40), at('$slow', 25)])).toBe(2)
    })
  })

  it('considers everything before the own last message as read', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ME),
      makeMessage('$3', ALICE)
    ])

    expect(readMainState(room, ME).unreadCount).toBe(1)
  })

  it('keeps the unread messages when the user links the room to a space', async () => {
    const room = await makeRoomWithState([
      makeMessage('$1', ALICE),
      makeStateEvent('$link', ME, 'm.space.parent', { via: ['twake.app'] }, 3)
    ])

    expect(readMainState(room, ME).unreadCount).toBe(1)
  })

  it('counts a message that names the user, or the room, as a mention', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE, { 'm.mentions': { user_ids: [ME] } }),
      makeMessage('$2', ALICE, { 'm.mentions': { room: true } }),
      makeMessage('$3', ALICE, { 'm.mentions': { user_ids: ['@bob:t'] } })
    ])

    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 3,
      mentionCount: 2
    })
  })

  it('reads mentions from the push rules once the sync brought them', async () => {
    const highlight = [
      'notify',
      { set_tweak: 'highlight' as const, value: true }
    ]
    const room = await makeRoom([
      makeMessage('$1', ALICE, { 'm.mentions': { user_ids: [ME] } }),
      // Alice may not notify the whole room (power levels by default)
      makeMessage('$2', ALICE, { 'm.mentions': { room: true } }),
      // A client or a bridge without m.mentions, naming the user
      makeMessage('$3', ALICE, { body: 'ping me please' }),
      makeMessage('$4', ALICE, { body: 'me again' })
    ])
    room.client.setPushRules({
      global: {
        override: [
          {
            rule_id: '.m.rule.is_user_mention',
            default: true,
            enabled: true,
            conditions: [
              {
                kind: 'event_property_contains',
                key: 'content.m\\.mentions.user_ids',
                value: ME
              }
            ],
            actions: highlight
          },
          {
            rule_id: '.m.rule.is_room_mention',
            default: true,
            enabled: true,
            conditions: [
              {
                kind: 'event_property_is',
                key: 'content.m\\.mentions.room',
                value: true
              },
              { kind: 'sender_notification_permission', key: 'room' }
            ],
            actions: highlight
          }
        ],
        content: [
          {
            rule_id: '.m.rule.contains_user_name',
            default: true,
            enabled: true,
            pattern: 'me',
            actions: highlight
          }
        ]
      }
    } as never)

    // $1, $3 and $4, never the @room of Alice
    expect(readMainState(room, ME)).toMatchObject({
      unreadCount: 4,
      mentionCount: 3
    })
  })

  it('counts what this device just read, even when the SDK kept an older receipt', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ALICE, { 'm.mentions': { user_ids: [ME] } }),
      makeMessage('$3', ALICE)
    ])

    expect(readMainState(room, ME, '$2')).toMatchObject({
      unreadCount: 1,
      mentionCount: 0
    })
    expect(readMainState(room, ME, '$3').unreadCount).toBe(0)
  })

  it('counts nothing of an ignored person', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', '@bob:twake.app')
    ])

    expect(readMainState(room, ME, null, id => id === ALICE).unreadCount).toBe(
      1
    )
  })

  it('has nothing unread nor a latest event in an empty room', async () => {
    expect(readMainState(await makeRoom([]), ME)).toEqual({
      unreadCount: 0,
      mentionCount: 0,
      latestEventId: null
    })
  })

  describe('the receipt the SDK invents at the join of the user (D235)', () => {
    const joinedRoom = async (isDirect: boolean): Promise<Room> => {
      const room = await makeRoom([
        makeMessage('$1', ALICE),
        makeMessage('$2', ALICE)
      ])
      jest
        .spyOn(room, 'getReadReceiptForUserId')
        .mockImplementation((_user, ignoreSynthesized, type) =>
          type !== undefined || ignoreSynthesized === true
            ? null
            : { eventId: '$2', data: { ts: 1 } }
        )
      jest.spyOn(room.client, 'getAccountData').mockReturnValue(
        new MatrixEvent({
          type: EventType.Direct,
          content: isDirect ? { [ALICE]: [ROOM_ID] } : {}
        })
      )
      return room
    }

    it('counts what came before the join in an auto-accepted direct room', async () => {
      expect(readMainState(await joinedRoom(true), ME).unreadCount).toBe(2)
    })

    it('reads what came before the join as read in any other room', async () => {
      expect(readMainState(await joinedRoom(false), ME).unreadCount).toBe(0)
    })

    it('counts what came before the join in a group joined from an invitation (D248)', async () => {
      const room = await joinedRoom(false)
      const member = new RoomMember(ROOM_ID, ME)
      member.events.member = new MatrixEvent({
        type: EventType.RoomMember,
        content: { membership: 'join' },
        unsigned: { prev_content: { membership: 'invite' } }
      })
      jest.spyOn(room, 'getMember').mockReturnValue(member)
      expect(readMainState(room, ME).unreadCount).toBe(2)
    })
  })

  describe('with a missed call', () => {
    const makeRing = (eventId: string): MatrixEvent =>
      new MatrixEvent({
        event_id: eventId,
        room_id: ROOM_ID,
        sender: ALICE,
        type: EventType.RTCNotification,
        origin_server_ts: 1,
        content: {
          notification_type: 'ring',
          sender_ts: 1,
          lifetime: 1000,
          'm.mentions': { room: true }
        }
      })

    it('counts it like a mention, as what the room reads last', async () => {
      const room = await makeRoom([makeMessage('$m', ME), makeRing('$ring')])
      expect(readMainState(room, ME)).toEqual({
        unreadCount: 1,
        mentionCount: 1,
        latestEventId: '$ring'
      })
    })

    it('stops counting it once read', async () => {
      const room = await makeRoom([makeMessage('$m', ME), makeRing('$ring')])
      room.addReceipt(makeReceipt('$ring'))
      expect(readMainState(room, ME).mentionCount).toBe(0)
    })

    it('leaves a call the user answered out', async () => {
      const room = await makeRoomWithState([
        makeRing('$ring'),
        makeStateEvent('$in', ME, EventType.GroupCallMemberPrefix, {}, 2)
      ])
      expect(readMainState(room, ME).unreadCount).toBe(0)
    })
  })
})

describe('readMainState and the unread mentions to jump to', () => {
  const naming = (eventId: string, ts: number): MatrixEvent =>
    new MatrixEvent({
      event_id: eventId,
      room_id: ROOM_ID,
      sender: ALICE,
      type: EventType.RoomMessage,
      origin_server_ts: ts,
      content: {
        msgtype: 'm.text',
        body: 'me, look',
        'm.mentions': { user_ids: [ME] }
      }
    })

  it('lists each unread mention with its time, other messages left out', async () => {
    const room = await makeRoom([
      naming('$1', 10),
      makeMessage('$2', ALICE),
      naming('$3', 30)
    ])

    expect(readMainState(room, ME).mentions).toEqual([
      { eventId: '$1', at: 10 },
      { eventId: '$3', at: 30 }
    ])
  })

  it('lists an « @room » as a mention', async () => {
    const room = await makeRoom([
      makeMessage('$all', ALICE, { 'm.mentions': { room: true } })
    ])

    expect(readMainState(room, ME).mentions).toEqual([
      { eventId: '$all', at: 1 }
    ])
  })

  it('no longer lists a mention that is read', async () => {
    const room = await makeRoom([naming('$1', 10), naming('$2', 20)])
    room.addReceipt(makeReceipt('$1'))

    expect(readMainState(room, ME).mentions).toEqual([
      { eventId: '$2', at: 20 }
    ])
  })

  it('lists no mention of an ignored person', async () => {
    const room = await makeRoom([
      naming('$ignored', 10),
      makeMessage('$bob', '@bob:twake.app', {
        'm.mentions': { user_ids: [ME] }
      })
    ])

    expect(readMainState(room, ME, null, id => id === ALICE).mentions).toEqual([
      { eventId: '$bob', at: 1 }
    ])
  })

  // Out of scope: they count in the badge, the button ignores them
  it('counts a request of an assistant but does not list it', async () => {
    const room = await makeRoomWithState([request, naming('$named', 10)])
    const state = readMainState(room, ME)

    expect(state.mentionCount).toBe(2)
    expect(state.mentions).toEqual([{ eventId: '$named', at: 10 }])
  })

  it('counts a missed call but does not list it', async () => {
    const ring = new MatrixEvent({
      event_id: '$ring',
      room_id: ROOM_ID,
      sender: ALICE,
      type: EventType.RTCNotification,
      origin_server_ts: 5,
      content: {
        notification_type: 'ring',
        sender_ts: 5,
        lifetime: 90_000,
        'm.mentions': { room: true }
      }
    })
    const room = await makeRoomWithState([ring, naming('$named', 10)])
    const state = readMainState(room, ME)

    expect(state.mentionCount).toBe(2)
    expect(state.mentions).toEqual([{ eventId: '$named', at: 10 }])
  })
})
