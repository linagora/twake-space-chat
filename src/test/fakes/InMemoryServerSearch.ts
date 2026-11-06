import { type ServerSearch } from '@/application/ports/ServerSearch'
import { matchesFilter, type IndexedMessage } from '@/domain/search'

/**
 * The search of the homeserver (`POST /search`, issue #881), as a fake: it
 * finds the entries of the room that hold the words. Shaped as the
 * `ServerSearch` port (`src/application/ports/ServerSearch.ts`).
 */
export class InMemoryServerSearch implements ServerSearch {
  /** What the server holds. */
  readonly entries: IndexedMessage[] = []
  /** Every question the server was asked. */
  readonly calls: { roomId: string; query: string }[] = []
  /** Set: the server answers with this error. */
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
