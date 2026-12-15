import {
  THREAD_RELATION_TYPE,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'

/**
 * `threadId`, the root of the thread the event answers in, to spread on what
 * is read from it; nothing for the main timeline or the root itself. Used by:
 * MatrixPins, readActivity (a pin or an Activity row opens the thread, D3).
 */
export function threadOfReply(event: MatrixEvent): { threadId?: string } {
  const threadId = event.threadRootId
  return threadId && threadId !== event.getId() ? { threadId } : {}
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
    } catch (error) {
      ignoreExpected(
        error,
        'no such event, the result tells the user it cannot move'
      )
      return null
    }
  }
  const relation = quoted.getWireContent()['m.relates_to']
  const type: unknown = relation?.rel_type
  if (type !== undefined && type !== THREAD_RELATION_TYPE.name) return null
  return quoted.threadRootId ?? quotedId
}
