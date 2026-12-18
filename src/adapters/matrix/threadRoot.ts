import {
  THREAD_RELATION_TYPE,
  type MatrixClient,
  type MatrixEvent,
  type Room
} from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'

export function threadOfReply(event: MatrixEvent): { threadId?: string } {
  const threadId = event.threadRootId
  return threadId && threadId !== event.getId() ? { threadId } : {}
}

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
