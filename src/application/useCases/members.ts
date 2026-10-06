import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type RoomMember } from '@/domain/mention'

/** The members of a room, for the « @ » completion of the composer. */
export type FetchRoomMembers = (
  roomId: string
) => Promise<readonly RoomMember[]>

export function makeFetchRoomMembers(deps: {
  chatRepository: ChatRepository
}): FetchRoomMembers {
  return roomId => deps.chatRepository.fetchRoomMembers(roomId)
}
