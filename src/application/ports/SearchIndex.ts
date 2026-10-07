import { type IndexedMessage, type SearchFilter } from '@/domain/search'

/**
 * The messages this device has read, kept on the device so that encrypted
 * rooms can be searched: the server cannot read them.
 */
export interface SearchIndex {
  /** Adds or replaces (an edit) these messages. */
  saveEntries(entries: readonly IndexedMessage[]): Promise<void>
  /** Takes a deleted message out. */
  deleteEntry(messageId: string): Promise<void>
  /** Matches of the room, or of every room when null, newest first. */
  fetchMatches(
    roomId: string | null,
    filter: SearchFilter
  ): Promise<readonly IndexedMessage[]>
}
