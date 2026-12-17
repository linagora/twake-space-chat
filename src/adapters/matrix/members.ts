import { type MatrixEvent, type Room, type RoomMember } from 'matrix-js-sdk'

import { stripBidi } from '@/domain/text'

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

export function withAvatar(mxcUrl: string | null | undefined): {
  senderAvatarUrl?: string
} {
  return mxcUrl ? { senderAvatarUrl: mxcUrl } : {}
}

export function displayNameOf(room: Room, userId: string): string {
  return room.getMember(userId)?.name ?? userId
}

export function authorOf(room: Room, event: MatrixEvent): RoomMember | null {
  return room.getMember(event.getSender() ?? '') ?? event.sender
}

export function roomLabel(room: {
  name?: string
  canonical_alias?: string
  room_id: string
}): string {
  return room.name ?? room.canonical_alias ?? room.room_id
}
