import { type MatrixEvent, type Room, type RoomMember } from 'matrix-js-sdk'

import { stripBidi } from '@/domain/text'

/** The part of a member every list shows. */
export function toPerson(member: RoomMember): {
  userId: string
  name: string
  avatarUrl: string | null
} {
  return {
    userId: member.userId,
    name: stripBidi(member.name),
    avatarUrl: member.getMxcAvatarUrl() ?? null
  }
}

/** The `senderAvatarUrl` of a picture, nothing when there is none. */
export function withAvatar(mxcUrl: string | null | undefined): {
  senderAvatarUrl?: string
} {
  return mxcUrl ? { senderAvatarUrl: mxcUrl } : {}
}

/** The name a member goes by in the room; the Matrix id for a stranger. */
export function displayNameOf(room: Room, userId: string): string {
  return room.getMember(userId)?.name ?? userId
}

/**
 * The author of an event as they are now in the room, so that a picture or
 * a name set after the message shows on it; as they were when they wrote
 * for one no longer known to the room.
 */
export function authorOf(room: Room, event: MatrixEvent): RoomMember | null {
  return room.getMember(event.getSender() ?? '') ?? event.sender
}

/** A room of a directory or hierarchy: its name, else its alias, else its id. */
export function roomLabel(room: {
  name?: string
  canonical_alias?: string
  room_id: string
}): string {
  return room.name ?? room.canonical_alias ?? room.room_id
}
