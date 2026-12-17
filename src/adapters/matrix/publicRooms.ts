import {
  JoinRule,
  KnownMembership,
  MatrixError,
  RoomType,
  type MatrixClient,
  type RoomSummary
} from 'matrix-js-sdk'

import { ignoreExpected } from '@/domain/expected'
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

const UNDESCRIBED = new Set([403, 404])

const PUBLIC_ROOMS_LIMIT = 20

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
        room_types: [PAGE_ROOM_TYPE as never]
      }
    })
    return chunk
      .filter(room => String(room.room_type) === PAGE_ROOM_TYPE)
      .map(room => ({
        ...toPublicRoom(room),
        avatarUrl: room.avatar_url ?? null
      }))
  } catch (error) {
    ignoreExpected(error, 'a directory that cannot be read lists nothing')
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
  } catch (error) {
    ignoreExpected(error, 'a hierarchy that cannot be read lists no channel')
    return []
  }
}

export async function readPublicRooms(
  client: MatrixClient,
  term: string
): Promise<PublicRoom[]> {
  try {
    const { chunk } = await client.publicRooms({
      limit: PUBLIC_ROOMS_LIMIT,
      filter: { generic_search_term: term }
    })
    return chunk.map(toPublicRoom)
  } catch (error) {
    ignoreExpected(error, 'a directory that cannot be read lists nothing')
    return []
  }
}

export async function readRoomPreview(
  client: MatrixClient,
  roomIdOrAlias: string,
  via: readonly string[]
): Promise<RoomPreview | null> {
  try {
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
    do {
      const page = await client.publicRooms({
        limit: BROWSE_PAGE_SIZE,
        ...(since ? { since } : {})
      })
      rooms.push(...page.chunk.map(toPublicRoom))
      since = page.next_batch
    } while (since && rooms.length < BROWSE_LIMIT)
  } catch (error) {
    ignoreExpected(error, 'the pages read so far are shown')
    // The pages read so far
  }
  return rooms.slice(0, BROWSE_LIMIT)
}
