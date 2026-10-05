import { type ReceiptTarget, type RoomReadState } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type ThreadSummary } from '@/domain/thread'

export type SaveReadReceiptsError = 'event_not_found' | 'request_failed'

export interface ChatRepository {
  /** The rooms and sub-spaces that are direct children of the space. */
  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]>
  fetchRoomReadState(roomId: string): Promise<RoomReadState | null>
  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]>
  saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>>
}
