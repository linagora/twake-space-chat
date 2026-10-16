import { type Room, type RoomMember } from 'matrix-js-sdk'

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

/** The name a member goes by in the room; the Matrix id for a stranger. */
export function displayNameOf(room: Room, userId: string): string {
  return room.getMember(userId)?.name ?? userId
}

/** A room of a directory or hierarchy: its name, else its alias, else its id. */
export function roomLabel(room: {
  name?: string
  canonical_alias?: string
  room_id: string
}): string {
  return room.name ?? room.canonical_alias ?? room.room_id
}
