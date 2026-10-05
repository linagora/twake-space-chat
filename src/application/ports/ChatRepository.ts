import { type ReceiptTarget, type RoomReadState } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'

export type SaveReadReceiptsError = 'event_not_found' | 'request_failed'

export interface ChatRepository {
  /** The rooms and sub-spaces that are direct children of the space. */
  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]>
  fetchRoomReadState(roomId: string): Promise<RoomReadState | null>
  saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>>
}
