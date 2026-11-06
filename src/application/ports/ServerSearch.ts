import { type IndexedMessage } from '@/domain/search'

/**
 * The search of the homeserver (Server Side Search, issue #881): it holds the
 * whole history of a room, which this device may not have read. It reads
 * only what the server can read, so never an encrypted room (D21).
 */
export interface ServerSearch {
  /** Messages of the room that hold the words, newest first. Rejects on failure. */
  fetchMatches(
    roomId: string,
    query: string
  ): Promise<readonly IndexedMessage[]>
}
