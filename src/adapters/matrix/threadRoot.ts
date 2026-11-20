import {
  THREAD_RELATION_TYPE,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

/** The id of the message a reply quotes (`m.in_reply_to`), as it was sent. */
export function quotedIdOf(event: MatrixEvent): string | null {
  const relation = event.getOriginalContent()['m.relates_to']
  const id: unknown = relation?.['m.in_reply_to']?.event_id
  return typeof id === 'string' ? id : null
}

/**
 * The root of the thread a reply to the message `quotedId` belongs in: that
 * message, or the root of its own thread. Null when it cannot be found (it is
 * fetched once when not loaded) or carries another relation: the server
 * refuses a thread on it.
 */
export async function threadRootFor(
  client: MatrixClient,
  room: Room,
  quotedId: string
): Promise<string | null> {
  let quoted = room.findEventById(quotedId)
  if (!quoted) {
    try {
      quoted = client.getEventMapper()(
        await client.fetchRoomEvent(room.roomId, quotedId)
      )
      // eslint-disable-next-line no-restricted-syntax -- expected: no such event, the result tells the user it cannot move
    } catch {
      return null
    }
  }
  const relation = quoted.getWireContent()['m.relates_to']
  const type: unknown = relation?.rel_type
  if (type !== undefined && type !== THREAD_RELATION_TYPE.name) return null
  return quoted.threadRootId ?? quotedId
}
