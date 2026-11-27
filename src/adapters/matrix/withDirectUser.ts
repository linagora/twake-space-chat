import { type Room as ClientRoom } from 'matrix-js-sdk'

import { type RoomInfo } from '@/domain/message'

import { liveState } from './liveState'

/**
 * The info of a direct room with the other person, and whether the room has a
 * name of its own; the info as it is for any other room.
 *
 * Used by: MatrixTimelines (`fetchRoomInfo`).
 */
export function withDirectUser(
  info: RoomInfo,
  userId: string | undefined,
  room: ClientRoom
): RoomInfo {
  if (!userId) return info
  const name: unknown = liveState(room)
    ?.getStateEvents('m.room.name', '')
    ?.getContent().name
  return {
    ...info,
    directUserId: userId,
    ...(typeof name === 'string' && name !== '' ? { hasName: true } : {})
  }
}
