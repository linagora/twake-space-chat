import {
  type ChatRepository,
  type SaveReadReceiptsError
} from '@/application/ports/ChatRepository'
import {
  makeReadRoomState,
  type ReceiptTarget,
  type RoomReadState
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type ThreadSummary } from '@/domain/thread'

export interface SavedReadReceipts {
  roomId: string
  targets: readonly ReceiptTarget[]
}

export class InMemoryChatRepository implements ChatRepository {
  readonly savedReadReceipts: SavedReadReceipts[] = []
  readonly #rooms: readonly Room[]
  readonly #readStates = new Map<string, RoomReadState>()
  readonly #threads: Readonly<Record<string, readonly ThreadSummary[]>>
  #saveError: SaveReadReceiptsError | null = null

  constructor(seed: {
    rooms?: readonly Room[]
    readStates?: readonly RoomReadState[]
    threads?: Readonly<Record<string, readonly ThreadSummary[]>>
  }) {
    this.#threads = seed.threads ?? {}
    this.#rooms = seed.rooms ?? []
    for (const readState of seed.readStates ?? []) {
      this.#readStates.set(readState.roomId, readState)
    }
  }

  /** Makes every following `saveReadReceipts` fail with this error. */
  failSavingWith(error: SaveReadReceiptsError): void {
    this.#saveError = error
  }

  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]> {
    return Promise.resolve(
      this.#rooms.filter(room => room.parentSpaceIds.includes(spaceId))
    )
  }

  fetchRoomReadState(roomId: string): Promise<RoomReadState | null> {
    return Promise.resolve(this.#readStates.get(roomId) ?? null)
  }

  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]> {
    return Promise.resolve(this.#threads[roomId] ?? [])
  }

  saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>> {
    if (this.#saveError) {
      return Promise.resolve({ ok: false, error: this.#saveError })
    }
    this.savedReadReceipts.push({ roomId, targets })
    const readState = this.#readStates.get(roomId)
    if (readState) this.#readStates.set(roomId, makeReadRoomState(readState))
    return Promise.resolve({ ok: true })
  }
}
