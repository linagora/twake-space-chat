import { type MatrixClient } from 'matrix-js-sdk'
import { type MSC3575SlidingSyncRequest } from 'matrix-js-sdk/lib/sliding-sync'

import { holdsWord, normalizeForSearch } from '@/domain/search'

/**
 * A connection of its own: a list on the sync of the client would make the
 * SDK build a whole room for every room of the account. Without extensions,
 * it takes no to-device message from the sync of the client.
 */
export const ROOM_INDEX_CONNECTION = 'room-index'

/** How many rooms, by last message, the list must hold (D503). */
export const CATCH_UP_SIZE = 100

/** How many rooms a search of the list brings from the index (D504). */
export const SEARCH_SIZE = 20

export interface IndexedRoom {
  /** The last message, opaque: it orders, it is no time. */
  bumpStamp: number
  /** The name of the room, else the names of its people (a direct chat). */
  names: readonly string[]
}

/**
 * Every room of the account with its `bump_stamp`: the last message, which
 * the server does not sort by (MSC4186 « Activity ordering »). No timeline,
 * no state: none of these rooms is shown from here.
 */
export async function fetchRoomIndex(
  client: Pick<MatrixClient, 'slidingSync'>,
  count: number
): Promise<ReadonlyMap<string, IndexedRoom>> {
  const request: MSC3575SlidingSyncRequest & { conn_id: string } = {
    conn_id: ROOM_INDEX_CONNECTION,
    lists: {
      index: { ranges: [[0, count - 1]], timeline_limit: 0, required_state: [] }
    }
  }
  const response = await client.slidingSync(request)
  const index = new Map<string, IndexedRoom>()
  for (const [roomId, room] of Object.entries(response.rooms)) {
    if (room.bump_stamp === undefined) continue
    const people = (room.heroes ?? []).flatMap(hero =>
      hero.displayname ? [hero.displayname] : []
    )
    index.set(roomId, {
      bumpStamp: room.bump_stamp,
      names: room.name ? [room.name] : people
    })
  }
  return index
}

/** Most recent message first. */
function byLastMessage(
  index: ReadonlyMap<string, IndexedRoom>
): [string, IndexedRoom][] {
  return [...index].sort(([, a], [, b]) => b.bumpStamp - a.bumpStamp)
}

/**
 * The rooms of the first `size` by last message that the sync of the client
 * has not brought: the server keeps the rooms of the last event, of any type,
 * and a bot renamed in many rooms pushes a recent chat out of its window.
 */
export function pickCatchUpRooms(
  index: ReadonlyMap<string, IndexedRoom>,
  known: (roomId: string) => boolean,
  size = CATCH_UP_SIZE
): string[] {
  return byLastMessage(index)
    .slice(0, size)
    .map(([roomId]) => roomId)
    .filter(roomId => !known(roomId))
}

/**
 * The rooms the sync has not brought whose name holds `query`, most recent
 * first: the search of the list finds them too (D504).
 */
export function findIndexedRooms(
  index: ReadonlyMap<string, IndexedRoom>,
  query: string,
  known: (roomId: string) => boolean,
  size = SEARCH_SIZE
): string[] {
  const needle = normalizeForSearch(query.trim())
  if (needle === '') return []
  return byLastMessage(index)
    .filter(
      ([roomId, room]) =>
        !known(roomId) &&
        room.names.some(name =>
          holdsWord(normalizeForSearch(name), needle, false)
        )
    )
    .slice(0, size)
    .map(([roomId]) => roomId)
}
