import {
  MatrixEventEvent,
  RelationType,
  RoomEvent,
  type MatrixClient,
  type MatrixEvent
} from 'matrix-js-sdk'

import { type SearchIndex } from '@/application/ports/SearchIndex'
import { toIndexedMessage } from '@/domain/search'

import { isShownMessage } from './isShownMessage'
import { toMessage } from './readMessages'

/** Feeds the search index with every message the client reads. */
export function feedSearchIndex(
  client: MatrixClient,
  searchIndex: SearchIndex
): void {
  const index = (event: MatrixEvent): void => {
    const room = client.getRoom(event.getRoomId())
    const userId = client.getUserId()
    if (!room || !userId) return
    // An edit changes the text of the message it replaces
    const target = event.isRelation(RelationType.Replace)
      ? room.findEventById(event.relationEventId ?? '')
      : event
    if (
      !target ||
      !isShownMessage(target) ||
      target.shouldAttemptDecryption() ||
      target.isBeingDecrypted() ||
      target.isDecryptionFailure()
    ) {
      return
    }
    const entry = toIndexedMessage(
      room.roomId,
      toMessage(target, room, userId, null)
    )
    if (entry) searchIndex.saveEntries([entry]).catch(() => undefined)
  }
  client.on(RoomEvent.Timeline, index)
  // A message sent from here is indexed once the server gave its real id
  client.on(RoomEvent.LocalEchoUpdated, index)
  // An encrypted message is indexed once readable
  client.on(MatrixEventEvent.Decrypted, index)
  // An edit is applied to its message after it arrives
  client.on(MatrixEventEvent.Replaced, index)
  client.on(RoomEvent.Redaction, event => {
    const redacted: unknown = event.event.redacts ?? event.getContent().redacts
    if (typeof redacted === 'string') {
      searchIndex.deleteEntry(redacted).catch(() => undefined)
    }
  })
}
