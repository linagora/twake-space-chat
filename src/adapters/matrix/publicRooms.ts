import {
  JoinRule,
  KnownMembership,
  MatrixError,
  RoomType,
  type MatrixClient,
  type RoomSummary
} from 'matrix-js-sdk'

import { PAGE_ROOM_TYPE } from '@/domain/room'
import {
  type PublicPage,
  type PublicRoom,
  type RoomPreview,
  type SpaceChild
} from '@/domain/roomManagement'

import { roomLabel } from './members'
import { viaFor } from './roomManagementSupport'
import { orderSpaceChildren } from './spaceChildrenOrder'

/** What the homeserver answers for a room it cannot describe. */
const UNDESCRIBED = new Set([403, 404])

/** Rooms of the public directory shown for one search. */
const PUBLIC_ROOMS_LIMIT = 20

/** Rooms of the public directory asked per page, and at most, to browse it. */
const BROWSE_PAGE_SIZE = 100
const BROWSE_LIMIT = 1000

type DirectoryRoom = Awaited<
  ReturnType<MatrixClient['publicRooms']>
>['chunk'][number]

function toPublicRoom(room: DirectoryRoom | RoomSummary): PublicRoom {
  return {
    roomId: room.room_id,
    alias: room.canonical_alias ?? null,
    name: roomLabel(room),
    topic: room.topic ?? null,
    memberCount: room.num_joined_members,
    access: room.join_rule === JoinRule.Knock ? 'approval' : 'open',
    kind:
      room.room_type === RoomType.Space
        ? 'space'
        : String(room.room_type) === PAGE_ROOM_TYPE
          ? 'broadcast'
          : 'channel'
  }
}

export async function readPublicPages(
  client: MatrixClient,
  term: string
): Promise<PublicPage[]> {
  try {
    const { chunk } = await client.publicRooms({
      limit: PUBLIC_ROOMS_LIMIT,
      filter: {
        generic_search_term: term,
        // A type of the app: not one of the SDK
        room_types: [PAGE_ROOM_TYPE as never]
      }
    })
    return chunk
      .filter(room => String(room.room_type) === PAGE_ROOM_TYPE)
      .map(room => ({
        ...toPublicRoom(room),
        avatarUrl: room.avatar_url ?? null
      }))
    // eslint-disable-next-line no-restricted-syntax -- expected: a directory that cannot be read lists nothing
  } catch {
    return []
  }
}

export async function readSpaceChildren(
  client: MatrixClient,
  spaceId: string
): Promise<SpaceChild[]> {
  try {
    const { rooms } = await client.getRoomHierarchy(spaceId, 100, 1)
    return orderSpaceChildren(rooms, spaceId).map(room => ({
      roomId: room.room_id,
      name: roomLabel(room),
      topic: room.topic ?? null,
      avatarUrl: room.avatar_url ?? null,
      memberCount: room.num_joined_members,
      isSpace: room.room_type === RoomType.Space,
      isJoined: client.getRoom(room.room_id)?.getMyMembership() === 'join',
      isJoinable: [JoinRule.Public, JoinRule.Restricted].includes(
        room.join_rule as JoinRule
      )
    }))
    // eslint-disable-next-line no-restricted-syntax -- expected: a hierarchy that cannot be read lists no channel
  } catch {
    return []
  }
}

export async function readPublicRooms(
  client: MatrixClient,
  term: string
): Promise<PublicRoom[]> {
  try {
    // The directory of the homeserver alone, never of other servers (D42)
    const { chunk } = await client.publicRooms({
      limit: PUBLIC_ROOMS_LIMIT,
      filter: { generic_search_term: term }
    })
    return chunk.map(toPublicRoom)
    // eslint-disable-next-line no-restricted-syntax -- expected: a directory that cannot be read lists nothing
  } catch {
    return []
  }
}

export async function readRoomPreview(
  client: MatrixClient,
  roomIdOrAlias: string,
  via: readonly string[]
): Promise<RoomPreview | null> {
  try {
    // MSC3266, stable since Matrix 1.15: the homeserver asks the servers
    // of the link for a room it is not in
    const summary = await client.getRoomSummary(
      roomIdOrAlias,
      viaFor(roomIdOrAlias, client.getDomain(), via)
    )
    return {
      ...toPublicRoom(summary),
      avatarUrl: summary.avatar_url ?? null,
      isJoined: summary.membership === KnownMembership.Join,
      ...(summary.membership === KnownMembership.Knock
        ? { hasAsked: true }
        : {})
    }
  } catch (error) {
    // A room the homeserver cannot describe (unknown, private): no preview
    if (error instanceof MatrixError && UNDESCRIBED.has(error.httpStatus ?? 0))
      return null
    throw error
  }
}

export async function readAllPublicRooms(
  client: MatrixClient
): Promise<PublicRoom[]> {
  const rooms: PublicRoom[] = []
  let since: string | undefined
  try {
    // ponytail: whole directory up to BROWSE_LIMIT rooms; page it on
    // scroll when a homeserver lists more
    do {
      const page = await client.publicRooms({
        limit: BROWSE_PAGE_SIZE,
        ...(since ? { since } : {})
      })
      rooms.push(...page.chunk.map(toPublicRoom))
      since = page.next_batch
    } while (since && rooms.length < BROWSE_LIMIT)
    // eslint-disable-next-line no-restricted-syntax -- expected: the pages read so far are shown
  } catch {
    // The pages read so far
  }
  return rooms.slice(0, BROWSE_LIMIT)
}
