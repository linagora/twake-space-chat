import { type Message, type RoomInfo } from '@/domain/message'
import { type ReceiptTarget, type RoomReadState } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type ThreadSummary } from '@/domain/thread'

export type SaveReadReceiptsError = 'event_not_found' | 'request_failed'

/** `room_not_ready`: the state of the room (encryption) has not arrived yet. */
export type SendMessageError =
  'room_not_found' | 'room_not_ready' | 'request_failed'

export interface ChatRepository {
  /**
   * Calls the listener after any change of what the repository serves (new
   * message, read state, thread, room). The listener refetches what it shows.
   * Returns the function that stops listening.
   */
  subscribe(listener: () => void): () => void
  /** The messages of the main timeline, oldest first. */
  fetchRoomMessages(roomId: string): Promise<readonly Message[]>
  fetchRoomInfo(roomId: string): Promise<RoomInfo | null>
  saveMessage(roomId: string, text: string): Promise<Result<SendMessageError>>
  /** The rooms and sub-spaces that are direct children of the space. */
  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]>
  fetchRoomReadState(roomId: string): Promise<RoomReadState | null>
  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]>
  saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>>
}
