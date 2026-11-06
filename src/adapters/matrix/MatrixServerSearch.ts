import { SearchOrderBy, type MatrixClient } from 'matrix-js-sdk'

import { type ServerSearch } from '@/application/ports/ServerSearch'
import { toIndexedMessage, type IndexedMessage } from '@/domain/search'

import { isShownMessage } from './isShownMessage'
import { toMessage } from './readMessages'

/** `POST /search` of the homeserver, for one room (issue #881). */
export class MatrixServerSearch implements ServerSearch {
  readonly #client: MatrixClient

  constructor(client: MatrixClient) {
    this.#client = client
  }

  async fetchMatches(
    roomId: string,
    query: string
  ): Promise<readonly IndexedMessage[]> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return []
    const response = await this.#client.search({
      body: {
        search_categories: {
          room_events: {
            search_term: query,
            filter: { rooms: [roomId] },
            order_by: SearchOrderBy.Recent
          }
        }
      }
    })
    // ponytail: one page; next_batch is not followed
    const results = response.search_categories.room_events.results ?? []
    const mapper = this.#client.getEventMapper()
    return results
      .map(({ result }) => mapper(result))
      .filter(isShownMessage)
      .map(event =>
        toIndexedMessage(roomId, toMessage(event, room, userId, null))
      )
      .filter(entry => entry !== null)
  }
}
