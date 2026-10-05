import {
  Direction,
  EventTimeline,
  type MatrixClient,
  type Room as ClientRoom,
  RoomEvent,
  SlidingSyncEvent
} from 'matrix-js-sdk'
import { type SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import {
  type ChatRepository,
  type FetchOlderMessagesError,
  type SaveReadReceiptsError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { type Message, type RoomInfo } from '@/domain/message'
import { type ReceiptTarget, type RoomReadState } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type ThreadSummary } from '@/domain/thread'

import {
  getSpaceRooms,
  normalizeSlidingSyncRoom,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { readMainState } from './readMainState'
import { readMessages, readRoomInfo } from './readMessages'
import { readThreadStates } from './readThreadStates'
import { readThreadSummaries } from './readThreadSummaries'

const HISTORY_PAGE_SIZE = 30

/**
 * Chat data read from a Simplified Sliding Sync connection of matrix-js-sdk.
 * It only listens: starting the client and the sync belongs to the
 * composition root.
 */
export class MatrixChatRepository implements ChatRepository {
  readonly #client: MatrixClient
  readonly #snapshots = new Map<string, SlidingSyncRoomSnapshot>()
  readonly #listeners = new Set<() => void>()
  #isNotifyScheduled = false

  constructor(client: MatrixClient, slidingSync: SlidingSync) {
    this.#client = client
    // What the client holds changes outside the sliding sync room data too:
    // timelines (thread replies too) and receipts
    const notify = (): void => {
      this.#scheduleNotify()
    }
    client.on(RoomEvent.Timeline, notify)
    client.on(RoomEvent.Receipt, notify)
    slidingSync.on(SlidingSyncEvent.RoomData, (roomId, roomData) => {
      this.#snapshots.set(
        roomId,
        normalizeSlidingSyncRoom(roomId, roomData, this.#snapshots.get(roomId))
      )
      this.#scheduleNotify()
    })
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** One notification for a burst of events: listeners refetch once. */
  #scheduleNotify(): void {
    if (this.#isNotifyScheduled) return
    this.#isNotifyScheduled = true
    queueMicrotask(() => {
      this.#isNotifyScheduled = false
      this.#listeners.forEach(listener => {
        listener()
      })
    })
  }

  fetchRoomMessages(roomId: string): Promise<readonly Message[]> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    return Promise.resolve(room && userId ? readMessages(room, userId) : [])
  }

  fetchHasOlderMessages(roomId: string): Promise<boolean> {
    const timeline = this.#client.getRoom(roomId)?.getLiveTimeline()
    return Promise.resolve(
      timeline?.getPaginationToken(Direction.Backward) !== null &&
        timeline?.getPaginationToken(Direction.Backward) !== undefined
    )
  }

  async saveOlderMessages(
    roomId: string
  ): Promise<Result<FetchOlderMessagesError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    try {
      await this.#client.paginateEventTimeline(room.getLiveTimeline(), {
        backwards: true,
        limit: HISTORY_PAGE_SIZE
      })
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  fetchRoomInfo(roomId: string): Promise<RoomInfo | null> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(room ? readRoomInfo(room) : null)
  }

  #isStateLoaded(room: ClientRoom): boolean {
    const create = room
      .getLiveTimeline()
      .getState(EventTimeline.FORWARDS)
      ?.getStateEvents('m.room.create', '')
    return create !== null && create !== undefined
  }

  async saveMessage(
    roomId: string,
    text: string
  ): Promise<Result<SendMessageError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    // A room appears before its state: sending now would go out in clear text
    // in a room that turns out to be encrypted
    if (!room.hasEncryptionStateEvent() && !this.#isStateLoaded(room)) {
      return { ok: false, error: 'room_not_ready' }
    }
    try {
      await this.#client.sendTextMessage(roomId, text)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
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
        ? {
            ...readState,
            main: readMainState(room, userId),
            threads: readThreadStates(room, userId)
          }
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
