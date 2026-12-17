import { EventStatus, EventType, MatrixEvent, type Room } from 'matrix-js-sdk'

import { readMessages } from './readMessages'
import { makeEvent, makeRoom, ME, ROOM_ID } from './testing'

const BOB = '@bob:twake.app'
const CAROL = '@carol:twake.app'
const VS16 = '️'

const react = (
  id: string,
  sender: string,
  key: string,
  ts: number
): MatrixEvent =>
  new MatrixEvent({
    event_id: id,
    room_id: ROOM_ID,
    sender,
    type: EventType.Reaction,
    origin_server_ts: ts,
    content: {
      'm.relates_to': { rel_type: 'm.annotation', event_id: '$1', key }
    }
  })

const bare = (key: string): string => key.replaceAll(VS16, '')

describe('readMessages, one emoji spelled two ways', () => {
  it('gives one reaction for « 👍 » by Bob and « 👍️ » by the user: count 2, the user’s own, both senders', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', BOB, 'hello'),
        react('$bob', BOB, '👍', 3),
        react('$mine', ME, `👍${VS16}`, 4)
      ],
      { addToState: false }
    )

    const reactions = readMessages(room, ME)[0]?.reactions ?? []
    expect(reactions).toHaveLength(1)
    const [thumb] = reactions
    expect(bare(thumb?.key ?? '')).toBe('👍')
    expect(thumb?.count).toBe(2)
    expect(thumb?.ownReactionId).toBe('$mine')
    expect(thumb?.senders.map(sender => sender.userId)).toEqual([BOB, ME])
  })

  it('finds the user’s own when it is the spelling without U+FE0F and Bob’s is the other', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', BOB, 'hello'),
        react('$bob', BOB, `❤${VS16}`, 3),
        react('$mine', ME, '❤', 4)
      ],
      { addToState: false }
    )

    const reactions = readMessages(room, ME)[0]?.reactions ?? []
    expect(reactions).toHaveLength(1)
    expect(reactions[0]?.count).toBe(2)
    expect(reactions[0]?.ownReactionId).toBe('$mine')
  })

  it('keeps two different emojis apart', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', BOB, 'hello'),
        react('$bob', BOB, '👍', 3),
        react('$mine', ME, '🎉', 4)
      ],
      { addToState: false }
    )

    const reactions = readMessages(room, ME)[0]?.reactions ?? []
    expect(reactions.map(reaction => reaction.key)).toEqual(['👍', '🎉'])
  })
  it('shows no reaction for an emoji given only by ignored people, next to one given by Bob', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', BOB, 'hello'),
        react('$bob', BOB, '👍', 3),
        react('$carol', CAROL, '🎉', 4)
      ],
      { addToState: false }
    )

    const reactions =
      readMessages(room, ME, undefined, id => id === CAROL)[0]?.reactions ?? []
    expect(reactions.map(reaction => reaction.key)).toEqual(['👍'])
  })

  it('lists the senders of both spellings oldest first, whichever spelling arrived first', async () => {
    const room = makeRoom()
    await room.addLiveEvents(
      [
        makeEvent('$1', BOB, 'hello'),
        react('$bob', BOB, '👍', 2),
        react('$mine', ME, `👍${VS16}`, 1)
      ],
      { addToState: false }
    )

    const [thumb] = readMessages(room, ME)[0]?.reactions ?? []
    expect(thumb?.senders.map(sender => sender.userId)).toEqual([ME, BOB])
  })
})

const pendingRedaction = (
  room: Room,
  txnId: string,
  redacts: string
): MatrixEvent => {
  const redaction = new MatrixEvent({
    event_id: `~${ROOM_ID}:${txnId}`,
    room_id: ROOM_ID,
    sender: ME,
    type: EventType.RoomRedaction,
    origin_server_ts: 10,
    redacts,
    content: { redacts }
  })
  redaction.setStatus(EventStatus.SENDING)
  room.addPendingEvent(redaction, txnId)
  return redaction
}

const pendingReaction = (
  room: Room,
  txnId: string,
  key: string
): MatrixEvent => {
  const reaction = new MatrixEvent({
    event_id: `~${ROOM_ID}:${txnId}`,
    room_id: ROOM_ID,
    sender: ME,
    type: EventType.Reaction,
    origin_server_ts: 10,
    content: {
      'm.relates_to': { rel_type: 'm.annotation', event_id: '$1', key }
    }
  })
  reaction.setStatus(EventStatus.SENDING)
  room.addPendingEvent(reaction, txnId)
  return reaction
}

const roomWith = async (...events: MatrixEvent[]): Promise<Room> => {
  const room = makeRoom()
  await room.addLiveEvents([makeEvent('$1', BOB, 'hello'), ...events], {
    addToState: false
  })
  return room
}

describe('readMessages, a reaction the user is taking back', () => {
  it('no longer shows the user’s only reaction while its removal is sending', async () => {
    const room = await roomWith(react('$mine', ME, '👍', 3))
    pendingRedaction(room, 'txn1', '$mine')

    expect(readMessages(room, ME)[0]?.reactions).toEqual([])
  })

  it('no longer shows it once the removal is sent, before the sync brings it back', async () => {
    const room = await roomWith(react('$mine', ME, '👍', 3))
    const redaction = pendingRedaction(room, 'txn1', '$mine')
    room.updatePendingEvent(redaction, EventStatus.SENT, '$redaction')

    expect(readMessages(room, ME)[0]?.reactions).toEqual([])
  })

  it.each([EventStatus.QUEUED, EventStatus.ENCRYPTING])(
    'no longer shows it while its removal is %s',
    async status => {
      const room = await roomWith(react('$mine', ME, '👍', 3))
      const redaction = pendingRedaction(room, 'txn1', '$mine')
      room.updatePendingEvent(redaction, status)

      expect(readMessages(room, ME)[0]?.reactions).toEqual([])
    }
  )

  it('counts one less and is no longer the user’s when Bob gave the same emoji', async () => {
    const room = await roomWith(
      react('$bob', BOB, '👍', 3),
      react('$mine', ME, '👍', 4)
    )
    pendingRedaction(room, 'txn1', '$mine')

    const [thumb] = readMessages(room, ME)[0]?.reactions ?? []
    expect(thumb?.count).toBe(1)
    expect(thumb?.ownReactionId).toBeNull()
    expect(thumb?.senders.map(sender => sender.userId)).toEqual([BOB])
  })

  it('shows the reaction again when its removal failed to send', async () => {
    const room = await roomWith(react('$mine', ME, '👍', 3))
    const redaction = pendingRedaction(room, 'txn1', '$mine')
    room.updatePendingEvent(redaction, EventStatus.NOT_SENT)

    const [thumb] = readMessages(room, ME)[0]?.reactions ?? []
    expect(thumb?.count).toBe(1)
    expect(thumb?.ownReactionId).toBe('$mine')
  })

  it('shows the reaction again when its removal was cancelled', async () => {
    const room = await roomWith(react('$mine', ME, '👍', 3))
    const redaction = pendingRedaction(room, 'txn1', '$mine')
    room.updatePendingEvent(redaction, EventStatus.NOT_SENT)
    room.updatePendingEvent(redaction, EventStatus.CANCELLED)

    const [thumb] = readMessages(room, ME)[0]?.reactions ?? []
    expect(thumb?.count).toBe(1)
    expect(thumb?.ownReactionId).toBe('$mine')
  })
})

describe('readMessages, a reaction of the user that failed to send', () => {
  it('is not shown when the user alone gave it', async () => {
    const room = await roomWith()
    const reaction = pendingReaction(room, 'txn2', '👍')
    room.updatePendingEvent(reaction, EventStatus.NOT_SENT)

    expect(readMessages(room, ME)[0]?.reactions).toEqual([])
  })

  it('is not counted next to Bob’s, and the emoji is not the user’s', async () => {
    const room = await roomWith(react('$bob', BOB, '👍', 3))
    const reaction = pendingReaction(room, 'txn2', '👍')
    room.updatePendingEvent(reaction, EventStatus.NOT_SENT)

    const [thumb] = readMessages(room, ME)[0]?.reactions ?? []
    expect(thumb?.count).toBe(1)
    expect(thumb?.ownReactionId).toBeNull()
    expect(thumb?.senders.map(sender => sender.userId)).toEqual([BOB])
  })

  it('is shown while it is still sending: the user sees it at once', async () => {
    const room = await roomWith()
    pendingReaction(room, 'txn2', '👍')

    const [thumb] = readMessages(room, ME)[0]?.reactions ?? []
    expect(thumb?.count).toBe(1)
    expect(thumb?.ownReactionId).toBe(`~${ROOM_ID}:txn2`)
  })
})
