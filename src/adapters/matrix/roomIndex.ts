import { EventType, RoomType, type MatrixClient } from 'matrix-js-sdk'
import {
  type MSC3575RoomData,
  type MSC3575SlidingSyncRequest
} from 'matrix-js-sdk/lib/sliding-sync'

import { holdsWord, normalizeForSearch } from '@/domain/search'

export const ROOM_INDEX_CONNECTION = 'room-index'

export const CATCH_UP_SIZE = 100

export const SEARCH_SIZE = 20

export interface IndexedRoom {
  bumpStamp: number
  names: readonly string[]
}

const SPACE_CHILD: string = EventType.SpaceChild

export interface IndexedRoomPeople extends IndexedRoom {
  heroes: readonly string[]
  people: number
  isNamed: boolean
  children: readonly string[]
}

export async function fetchRoomIndex(
  client: Pick<MatrixClient, 'slidingSync'>,
  count: number
): Promise<ReadonlyMap<string, IndexedRoomPeople>> {
  const range: [number, number][] = [[0, count - 1]]
  const request: MSC3575SlidingSyncRequest & { conn_id: string } = {
    conn_id: ROOM_INDEX_CONNECTION,
    lists: {
      index: { ranges: range, timeline_limit: 0, required_state: [] },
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
    children: childrenOf(room.required_state)
  }
}

function childrenOf(
  state: MSC3575RoomData['required_state'] | undefined
): string[] {
  return (state ?? [])
    .filter(
      event =>
        event.type === SPACE_CHILD && Object.keys(event.content).length > 0
    )
    .map(event => event.state_key)
}

function byLastMessage(
  index: ReadonlyMap<string, IndexedRoom>
): [string, IndexedRoom][] {
  return [...index].sort(([, a], [, b]) => b.bumpStamp - a.bumpStamp)
}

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
