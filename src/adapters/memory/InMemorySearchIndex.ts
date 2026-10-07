import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  matchesFilter,
  type IndexedMessage,
  type SearchFilter
} from '@/domain/search'

export class InMemorySearchIndex implements SearchIndex {
  readonly entries = new Map<string, IndexedMessage>()

  saveEntries(entries: readonly IndexedMessage[]): Promise<void> {
    entries.forEach(entry => this.entries.set(entry.messageId, entry))
    return Promise.resolve()
  }

  deleteEntry(messageId: string): Promise<void> {
    this.entries.delete(messageId)
    return Promise.resolve()
  }

  fetchMatches(
    roomId: string | null,
    filter: SearchFilter
  ): Promise<readonly IndexedMessage[]> {
    return Promise.resolve(
      [...this.entries.values()]
        .filter(
          entry =>
            (roomId === null || entry.roomId === roomId) &&
            matchesFilter(entry, filter)
        )
        .sort((a, b) => b.sentAt - a.sentAt)
    )
  }
}
