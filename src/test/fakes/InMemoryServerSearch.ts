import { type ServerSearch } from '@/application/ports/ServerSearch'
import { matchesFilter, type IndexedMessage } from '@/domain/search'

const PAGE_SIZE = 50

export class InMemoryServerSearch implements ServerSearch {
  readonly entries: IndexedMessage[] = []
  readonly calls: {
    query: string
    roomIds: readonly string[]
    after?: string
  }[] = []
  error: Error | null = null

  fetchMatches({
    query,
    roomIds,
    after
  }: {
    query: string
    roomIds: readonly string[]
    after?: string
  }): Promise<{
    messages: readonly IndexedMessage[]
    next: string | null
  }> {
    this.calls.push({ query, roomIds, ...(after !== undefined && { after }) })
    if (this.error) return Promise.reject(this.error)
    const filter = { query, senderId: null, since: null, hasFile: false }
    const found = this.entries
      .filter(
        entry => roomIds.includes(entry.roomId) && matchesFilter(entry, filter)
      )
      .sort((a, b) => b.sentAt - a.sentAt)
    const from = Number(after ?? 0)
    const to = from + PAGE_SIZE
    return Promise.resolve({
      messages: found.slice(from, to),
      next: to < found.length ? String(to) : null
    })
  }
}
