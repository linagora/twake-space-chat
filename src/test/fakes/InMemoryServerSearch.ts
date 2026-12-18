import { type ServerSearch } from '@/application/ports/ServerSearch'
import { matchesFilter, type IndexedMessage } from '@/domain/search'

export class InMemoryServerSearch implements ServerSearch {
  readonly entries: IndexedMessage[] = []
  readonly calls: { roomId: string; query: string }[] = []
  error: Error | null = null

  fetchMatches(
    roomId: string,
    query: string
  ): Promise<readonly IndexedMessage[]> {
    this.calls.push({ roomId, query })
    if (this.error) return Promise.reject(this.error)
    const filter = { query, senderId: null, since: null, hasFile: false }
    return Promise.resolve(
      this.entries
        .filter(
          entry => entry.roomId === roomId && matchesFilter(entry, filter)
        )
        .sort((a, b) => b.sentAt - a.sentAt)
    )
  }
}
