import { SearchOrderBy, type MatrixClient } from 'matrix-js-sdk'

import {
  type ServerSearch,
  type ServerSearchPage
} from '@/application/ports/ServerSearch'
import { toIndexedMessage } from '@/domain/search'

import { isShownMessage } from './isShownMessage'
import { toMessage } from './readMessages'

const PAGE_SIZE = 50

export class MatrixServerSearch implements ServerSearch {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  async fetchMatches({
    query,
    roomIds,
    after
  }: Parameters<ServerSearch['fetchMatches']>[0]): Promise<ServerSearchPage> {
    const userId = this.#client.getUserId()
    if (!userId || roomIds.length === 0) return { messages: [], next: null }
    const response = await this.#client.search({
      body: {
        search_categories: {
          room_events: {
            search_term: query,
            filter: { rooms: [...roomIds], limit: PAGE_SIZE },
            order_by: SearchOrderBy.Recent
          }
        }
      },
      ...(after !== undefined && { next_batch: after })
    })
    const page = response.search_categories.room_events
    const mapper = this.#client.getEventMapper()
    const messages = (page.results ?? [])
      .map(({ result }) => mapper(result))
      .filter(isShownMessage)
      .map(event => {
        const room = this.#client.getRoom(event.getRoomId())
        return (
          room &&
          toIndexedMessage(room.roomId, toMessage(event, room, userId, null))
        )
      })
      .filter(entry => entry !== null)
    return { messages, next: page.next_batch ?? null }
  }
}
