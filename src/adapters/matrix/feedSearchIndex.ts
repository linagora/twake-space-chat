import {
  MatrixEventEvent,
  RelationType,
  RoomEvent,
  type MatrixClient,
  type MatrixEvent
} from 'matrix-js-sdk'

import { type SearchIndex } from '@/application/ports/SearchIndex'
import { toIndexedMessage, type IndexedMessage } from '@/domain/search'

import { isShownMessage } from './isShownMessage'
import { toMessage } from './readMessages'

/** Entries wait this long to be saved together: one transaction, not many. */
const SAVE_DELAY_MS = 100

/** Feeds the search index with every message the client reads. */
export function feedSearchIndex(
  client: MatrixClient,
  searchIndex: SearchIndex
): void {
  // By message id: an edit within the delay replaces the text it waits with
  const waiting = new Map<string, IndexedMessage>()
  let timer: ReturnType<typeof setTimeout> | null = null
  // The writes go one after the other, a deletion after the save before it
  let writing: Promise<unknown> = Promise.resolve()
  const flush = (): void => {
    timer = null
    const entries = [...waiting.values()]
    waiting.clear()
    writing = writing
      .then(() => searchIndex.saveEntries(entries))
      .catch(() => undefined)
  }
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
    if (!entry) return
    waiting.set(entry.messageId, entry)
    timer ??= setTimeout(flush, SAVE_DELAY_MS)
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
      waiting.delete(redacted)
      writing = writing
        .then(() => searchIndex.deleteEntry(redacted))
        .catch(() => undefined)
    }
  })
  // The server refused a deletion shown at once: the message is searchable again
  client.on(RoomEvent.RedactionCancelled, (echo, room) => {
    const target = room.findEventById(echo.event.redacts ?? '')
    if (target) index(target)
  })
}
