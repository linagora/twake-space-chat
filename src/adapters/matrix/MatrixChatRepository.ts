import { type MatrixClient, SlidingSyncEvent } from 'matrix-js-sdk'
import { type SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import {
  type ChatRepository,
  type SaveReadReceiptsError
} from '@/application/ports/ChatRepository'
import { type ReceiptTarget, type RoomReadState } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type ThreadSummary } from '@/domain/thread'

import {
  getSpaceRooms,
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { readThreadStates } from './readThreadStates'
import { readThreadSummaries } from './readThreadSummaries'

/**
 * Chat data read from a Simplified Sliding Sync connection of matrix-js-sdk.
 * It only listens: starting the client and the sync belongs to the
 * composition root.
 */
export class MatrixChatRepository implements ChatRepository {
  readonly #client: MatrixClient
  readonly #snapshots = new Map<string, SlidingSyncRoomSnapshot>()

  constructor(client: MatrixClient, slidingSync: SlidingSync) {
    this.#client = client
    slidingSync.on(SlidingSyncEvent.RoomData, (roomId, roomData) => {
      this.#snapshots.set(
        roomId,
        normalizeSlidingSyncRoom(roomId, roomData, this.#snapshots.get(roomId))
      )
    })
  }

  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]> {
    return Promise.resolve(getSpaceRooms(this.#snapshots, spaceId))
  }

  fetchRoomReadState(roomId: string): Promise<RoomReadState | null> {
    const readState = this.#snapshots.get(roomId)?.readState
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!readState) return Promise.resolve(null)
    return Promise.resolve(
      room && userId
        ? { ...readState, threads: readThreadStates(room, userId) }
        : readState
    )
  }

  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    return Promise.resolve(
      room && userId ? readThreadSummaries(room, userId) : []
    )
  }

  async saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>> {
    const room = this.#client.getRoom(roomId)
    try {
      for (const target of targets) {
        // The SDK derives the thread of the receipt from the event itself
        const event = room?.findEventById(target.eventId)
        if (!event) return { ok: false, error: 'event_not_found' }
        await this.#client.sendReadReceipt(event)
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }
}
