import { EventType, RoomType, type MatrixClient } from 'matrix-js-sdk'
import {
  type MSC3575RoomData,
  type MSC3575SlidingSyncRequest
} from 'matrix-js-sdk/lib/sliding-sync'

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

const SPACE_CHILD: string = EventType.SpaceChild

/** What the index tells of the people of a room (PR #1379). */
export interface IndexedRoomPeople extends IndexedRoom {
  /** The user ids of its heroes: the people of a room with no name. */
  heroes: readonly string[]
  /** Joined and invited: a room of two counts 2. */
  people: number
  /** The room has a name of its own. */
  isNamed: boolean
  /** The rooms its `m.space.child` links list (a space; else none). */
  children: readonly string[]
}

/**
 * Every room of the account with its `bump_stamp`: the last message, which
 * the server does not sort by (MSC4186 « Activity ordering »), its people and
 * the children of every space, held by the client or not (PR #1379). No
 * timeline: none of these rooms is shown from here. An invitation is no room.
 */
export async function fetchRoomIndex(
  client: Pick<MatrixClient, 'slidingSync'>,
  count: number
): Promise<ReadonlyMap<string, IndexedRoomPeople>> {
  const range: [number, number][] = [[0, count - 1]]
  const request: MSC3575SlidingSyncRequest & { conn_id: string } = {
    conn_id: ROOM_INDEX_CONNECTION,
    lists: {
      index: { ranges: range, timeline_limit: 0, required_state: [] },
      // A space has at most as many rooms as the account
      spaces: {
        ranges: range,
        timeline_limit: 0,
        filters: { room_types: [RoomType.Space] },
        required_state: [[EventType.SpaceChild, '*']]
      }
    }
  }
  const response = await client.slidingSync(request)
  const index = new Map<string, IndexedRoomPeople>()
  for (const [roomId, room] of Object.entries(response.rooms)) {
    const indexed = readIndexedRoom(room)
    if (indexed) index.set(roomId, indexed)
  }
  return index
}

function readIndexedRoom(room: MSC3575RoomData): IndexedRoomPeople | null {
  if (room.bump_stamp === undefined || room.invite_state) return null
  // The server leaves the state out of a room it has none to send
  const state: typeof room.required_state | undefined = room.required_state
  const heroes = room.heroes ?? []
  const names = heroes.flatMap(hero =>
    hero.displayname ? [hero.displayname] : []
  )
  return {
    bumpStamp: room.bump_stamp,
    names: room.name ? [room.name] : names,
    heroes: heroes.map(hero => hero.user_id),
    people: (room.joined_count ?? 0) + (room.invited_count ?? 0),
    isNamed: !!room.name,
    children: childrenOf(state ?? [])
  }
}

/** A removed link has an empty content. */
function childrenOf(state: MSC3575RoomData['required_state']): string[] {
  return state
    .filter(
      event =>
        event.type === SPACE_CHILD && Object.keys(event.content).length > 0
    )
    .map(event => event.state_key)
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
