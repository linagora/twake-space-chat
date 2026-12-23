import { type IndexedMessage } from '@/domain/search'

export interface ServerSearchPage {
  messages: readonly IndexedMessage[]
  next: string | null
}

export interface ServerSearch {
  fetchMatches(search: {
    query: string
    roomIds: readonly string[]
    after?: string
  }): Promise<ServerSearchPage>
}
