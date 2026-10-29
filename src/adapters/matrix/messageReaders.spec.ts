import {
  EventType,
  MatrixEvent,
  ReceiptType,
  type Room,
  type RoomMember
} from 'matrix-js-sdk'

import { lastReadersOf, readersOf } from './messageReaders'
import { makeEvent, makeRoom, ME } from './testing'

const PIERRE = '@pierre:twake.app'
const ALICE = '@alice:twake.app'

const receipt = (room: Room, eventId: string, userId: string): void => {
  room.addReceipt(
    new MatrixEvent({
      type: EventType.Receipt,
      room_id: room.roomId,
      content: { [eventId]: { [ReceiptType.Read]: { [userId]: { ts: 5 } } } }
    })
  )
}

const event = (room: Room, id: string): MatrixEvent => {
  const found = room.findEventById(id)
  if (!found) throw new Error(id)
  return found
}

const setup = async (): Promise<Room> => {
  const room = makeRoom()
  await room.addLiveEvents(
    [
      makeEvent('$1', ME, 'one', undefined, 1),
      makeEvent('$2', ME, 'two', undefined, 2),
      makeEvent('$3', PIERRE, 'three', undefined, 3)
    ],
    { addToState: false }
  )
  jest
    .spyOn(room, 'getJoinedMembers')
    .mockReturnValue(
      [ME, PIERRE, ALICE].map(userId => ({ userId }) as RoomMember)
    )
  return room
}

describe('readersOf', () => {
  it('counts a receipt placed on a later event', async () => {
    const room = await setup()
    receipt(room, '$3', ALICE)

    expect(readersOf(room, event(room, '$1'), ME)).toEqual([PIERRE, ALICE])
  })

  it('leaves out the user and the sender, and a receipt on an earlier event', async () => {
    const room = await setup()
    receipt(room, '$1', ALICE)
    receipt(room, '$3', PIERRE)

    expect(readersOf(room, event(room, '$3'), ME)).toEqual([])
    expect(readersOf(room, event(room, '$2'), ME)).toEqual([PIERRE])
  })
})

describe('lastReadersOf', () => {
  const messages = (room: Room, ids: string[]): MatrixEvent[] =>
    ids.map(id => event(room, id))

  it('puts each reader under the newest message they read, never under their own', async () => {
    const room = await setup()
    receipt(room, '$2', ALICE)

    expect(lastReadersOf(room, messages(room, ['$1', '$2', '$3']), ME)).toEqual(
      new Map([['$2', [ALICE]]])
    )
  })

  it('stops a receipt on an event that is no message at the message before it', async () => {
    const room = await setup()
    receipt(room, '$3', ALICE)

    expect(lastReadersOf(room, messages(room, ['$1', '$2']), ME)).toEqual(
      new Map([['$2', [PIERRE, ALICE]]])
    )
  })

  it('stops an unthreaded receipt on an older thread reply at its root', async () => {
    const room = await setup()
    await room.addLiveEvents([makeEvent('$r', ME, 'reply', '$1', 1)], {
      addToState: false
    })
    receipt(room, '$r', ALICE)

    expect(lastReadersOf(room, messages(room, ['$1', '$2', '$3']), ME)).toEqual(
      new Map([['$1', [ALICE]]])
    )
  })

  it('leaves out an ignored member', async () => {
    const room = await setup()
    receipt(room, '$2', ALICE)

    expect(
      lastReadersOf(
        room,
        messages(room, ['$1', '$2', '$3']),
        ME,
        id => id === ALICE
      )
    ).toEqual(new Map())
  })
})
