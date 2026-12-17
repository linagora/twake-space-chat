import { type IndexedMessage, type SearchFilter } from '@/domain/search'

export interface SearchIndex {
  saveEntries(entries: readonly IndexedMessage[]): Promise<void>
  deleteEntry(messageId: string): Promise<void>
  fetchMatches(
    roomId: string | null,
    filter: SearchFilter
  ): Promise<readonly IndexedMessage[]>
}
