import {
  createClient,
  EventType,
  MatrixEvent,
  ReceiptType,
  Room,
  RoomMember
} from 'matrix-js-sdk'

import { readMainState } from './readMainState'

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

  it('considers everything before the own last message as read', async () => {
    const room = await makeRoom([
      makeMessage('$1', ALICE),
      makeMessage('$2', ME),
      makeMessage('$3', ALICE)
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
})
