import { type IndexedMessage } from '@/domain/search'

export interface ServerSearch {
  fetchMatches(
    roomId: string,
    query: string
  ): Promise<readonly IndexedMessage[]>
}
