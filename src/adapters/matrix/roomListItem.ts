import {
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import {
  type RoomListItem,
  type TypingPerson
} from '@/application/ports/ChatRepository'
import { type Room } from '@/domain/room'

import { decryptShown } from './decryptShown'
import { isKnownEmpty } from './knownEmpty'
import { type SlidingSyncRoomSnapshot } from './normalizeSlidingSyncRoom'
import {
  findLastActivityTs,
  findLastMessage,
  findLastReactionToMe,
  readFormerMember,
  readReplacementRoom,
  readRoomAvatar,
  readRoomName,
  readRoomPreview
} from './readMessages'
import { directPeerGuess } from './roomFlags'

export interface RoomListItemContext {
  client: MatrixClient
  isIgnored: (userId: string) => boolean
  isDirect: boolean
  knownPeer: string | undefined
  parentSpaceIds: string[]
  lastMessageBeyondSync: (room: ClientRoom) => MatrixEvent | undefined
}

export function readRoomListItem(
  room: ClientRoom | null,
  snapshot: SlidingSyncRoomSnapshot,
  context: RoomListItemContext
): RoomListItem {
  const unsynced = {
    room: readRoom(room, snapshot, context),
    lastActivityAt: snapshot.room.createdAt ?? 0,
    lastMessage: null,
    lastReaction: null,
    typing: []
  }
  return room
    ? { ...unsynced, ...readActivity(room, snapshot, context) }
    : unsynced
}

function readActivity(
  room: ClientRoom,
  snapshot: SlidingSyncRoomSnapshot,
  context: RoomListItemContext
): Partial<RoomListItem> {
  const { client, isIgnored, isDirect } = context
  const userId = client.getUserId() ?? ''
  const lastEvent =
    findLastMessage(room, isIgnored) ??
    (snapshot.room.isSpace ? undefined : context.lastMessageBeyondSync(room))
  if (lastEvent) decryptShown(client, [lastEvent])
  const lastActivityAt = findLastActivityTs(room, lastEvent, isIgnored)
  return {
    ...(lastActivityAt === undefined ? {} : { lastActivityAt }),
    lastMessage: lastEvent ? readRoomPreview(lastEvent, room, userId) : null,
    lastReaction: findLastReactionToMe(room, userId, lastEvent, isIgnored),
    ...(isDirect && !lastEvent && isKnownEmpty(room)
      ? { isKnownEmpty: true }
      : {}),
    typing: readTyping(room, userId)
  }
}

const readTyping = (room: ClientRoom, userId: string): TypingPerson[] =>
  room
    .getMembers()
    .filter(member => member.typing && member.userId !== userId)
    .map(member => ({ userId: member.userId, name: member.name }))

function readRoom(
  room: ClientRoom | null,
  snapshot: SlidingSyncRoomSnapshot,
  context: RoomListItemContext
): Room {
  const replacedBy = room ? readReplacementRoom(room) : null
  return {
    ...snapshot.room,
    name: room ? readRoomName(room, snapshot.room.name) : snapshot.room.name,
    ...(context.isDirect ? readPeer(room, snapshot, context) : {}),
    ...(snapshot.hasName ? { hasName: true } : {}),
    avatarUrl: room ? readRoomAvatar(room) : null,
    ...(replacedBy ? { replacedBy } : {}),
    parentSpaceIds: context.parentSpaceIds
  }
}

function readPeer(
  room: ClientRoom | null,
  snapshot: SlidingSyncRoomSnapshot,
  { client, knownPeer }: RoomListItemContext
): Pick<Room, 'kind' | 'directUserId' | 'isPeerGone'> {
  const peer = knownPeer ?? directPeerGuess(room, client.getUserId() ?? '')
  const isPeerGone =
    snapshot.isEmpty === true || (room !== null && !!readFormerMember(room))
  return {
    kind: 'direct',
    ...(peer ? { directUserId: peer } : {}),
    ...(isPeerGone ? { isPeerGone } : {})
  }
}
