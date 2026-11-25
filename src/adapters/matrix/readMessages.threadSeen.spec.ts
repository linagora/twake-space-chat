// Clément, 2026-11-25: the window of a thread showed no « Seen » avatars. As
// in the main timeline (D470), each joined member other than the user, and
// not ignored, shows under the newest reply of the thread they have read (a
// receipt of the thread, or their own reply after it), never under a reply
// they wrote, never on the root: the root is the main timeline's.
import {
  EventType,
  MatrixEvent,
  ReceiptType,
  type Room,
  type RoomMember
} from 'matrix-js-sdk'

import { type Message } from '@/domain/message'

import { readThreadMessages } from './readMessages'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const PIERRE = '@pierre:twake.app'
const ALICE = '@alice:twake.app'
const BOB = '@bob:twake.app'

/** A read receipt of `userId` on `eventId`, in `threadId` (`main`: the room). */
const receipt = (
  room: Room,
  eventId: string,
  userId: string,
  threadId: string
): void => {
  room.addReceipt(
    new MatrixEvent({
      type: EventType.Receipt,
      room_id: ROOM_ID,
      content: {
        [eventId]: {
          [ReceiptType.Read]: { [userId]: { ts: 5, thread_id: threadId } }
        }
      }
    })
  )
}

/**
 * The user asked in the room (`$root`); in its thread Pierre answered
 * (`$r1`), then the user (`$r2`), then Bob (`$r3`). Alice wrote nothing.
 */
async function threadRoom(): Promise<Room> {
  const room = makeRoom()
  const root = makeEvent('$root', ME, 'who brings the cake?', undefined, 1)
  await room.addLiveEvents([root], { addToState: false })
  room.createThread('$root', root, [], false)
  const thread = room.getThread('$root')
  for (const reply of [
    makeEvent('$r1', PIERRE, 'not me', '$root', 2),
    makeEvent('$r2', ME, 'I can', '$root', 3),
    makeEvent('$r3', BOB, 'chocolate please', '$root', 4)
  ]) {
    thread?.addEvent(reply, false)
  }
  jest
    .spyOn(room, 'getJoinedMembers')
    .mockReturnValue(
      [ME, PIERRE, ALICE, BOB].map(userId => ({ userId }) as RoomMember)
    )
  return room
}

/** Who shows under each message of the thread window, by message id. */
const seenUnder = (
  messages: readonly Message[] | null
): Record<string, string[]> =>
  Object.fromEntries(
    (messages ?? []).map(message => [
      message.id,
      (message.lastReadBy ?? []).map(reader => reader.userId)
    ])
  )

afterEach(() => {
  jest.restoreAllMocks()
})

describe('readThreadMessages, who has seen the replies', () => {
  it('shows a member under the newest reply they have read in the thread', async () => {
    const room = await threadRoom()
    receipt(room, '$r3', ALICE, '$root')

    expect(seenUnder(readThreadMessages(room, '$root', ME))).toMatchObject({
      $r3: [ALICE]
    })
  })

  it('shows them once, under that reply only, not under the older ones', async () => {
    const room = await threadRoom()
    receipt(room, '$r2', ALICE, '$root')

    expect(seenUnder(readThreadMessages(room, '$root', ME))).toEqual({
      $root: [],
      $r1: [],
      $r2: [ALICE],
      $r3: []
    })
  })

  it('never shows a member under a reply they wrote: their reply says they were there', async () => {
    const room = await threadRoom()
    // Pierre read up to his own reply; Bob wrote the newest one
    receipt(room, '$r1', PIERRE, '$root')

    const seen = seenUnder(readThreadMessages(room, '$root', ME))

    expect(Object.values(seen).flat()).not.toContain(PIERRE)
    expect(Object.values(seen).flat()).not.toContain(BOB)
  })

  it('never shows the user', async () => {
    const room = await threadRoom()
    receipt(room, '$r3', ME, '$root')

    expect(
      Object.values(seenUnder(readThreadMessages(room, '$root', ME))).flat()
    ).not.toContain(ME)
  })

  it('leaves out an ignored member', async () => {
    const room = await threadRoom()
    receipt(room, '$r3', ALICE, '$root')

    expect(
      Object.values(
        seenUnder(readThreadMessages(room, '$root', ME, id => id === ALICE))
      ).flat()
    ).not.toContain(ALICE)
  })

  it('shows nobody on the root: a member who read the room only is not in the thread', async () => {
    const room = await threadRoom()
    receipt(room, '$root', ALICE, 'main')

    expect(seenUnder(readThreadMessages(room, '$root', ME))).toEqual({
      $root: [],
      $r1: [],
      $r2: [],
      $r3: []
    })
  })

  it('names each reader as the main timeline does', async () => {
    const room = await threadRoom()
    receipt(room, '$r3', ALICE, '$root')

    const newest = readThreadMessages(room, '$root', ME)?.at(-1)

    expect(newest?.lastReadBy?.map(reader => reader.userId)).toEqual([ALICE])
    expect(typeof newest?.lastReadBy?.[0]?.name).toBe('string')
  })
})

describe('readThreadMessages, a reply that answers another one (D88 reversed)', () => {
  it('shows the quote of a thread reply that is a real reply, not a fallback', async () => {
    const room = await threadRoom()
    room.getThread('$root')?.addEvent(
      new MatrixEvent({
        event_id: '$r4',
        room_id: ROOM_ID,
        sender: ALICE,
        type: EventType.RoomMessage,
        origin_server_ts: 5,
        content: {
          msgtype: 'm.text',
          body: 'then I bring candles',
          'm.relates_to': {
            rel_type: 'm.thread',
            event_id: '$root',
            is_falling_back: false,
            'm.in_reply_to': { event_id: '$r2' }
          }
        }
      }),
      false
    )

    const thread = readThreadMessages(room, '$root', ME) ?? []

    expect(thread.find(message => message.id === '$r4')?.replyTo).toMatchObject(
      { messageId: '$r2', senderId: ME, text: 'I can' }
    )
    // The fallback of a reply that answers nothing is no quote
    expect(thread.find(message => message.id === '$r3')?.replyTo).toBeNull()
  })
})
