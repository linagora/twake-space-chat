import {
  EventType,
  PushRuleActionName,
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
  type AttachmentContentResult,
  type FetchOlderMessagesError,
  type RoomListItem,
  type SendAttachmentError,
  type SaveReadReceiptsError,
  type SaveRoomMuteError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { type AttachmentUpload } from '@/domain/attachment'
import { type Message, type RoomInfo } from '@/domain/message'
import { type ReceiptTarget, type RoomReadState } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type ThreadSummary } from '@/domain/thread'

import { downloadAttachment, sendAttachment } from './matrixAttachments'
import {
  getParentSpaceIds,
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
  #pushRulesLoaded: Promise<void> | null = null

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

  /**
   * Sliding sync does not bring the notification rules: they are fetched the
   * first time a room needs its mute state. Loaded at the start of the client
   * they broke the verification of the device (see DECISION.md).
   */
  #ensurePushRules(): Promise<void> {
    this.#pushRulesLoaded ??= this.#loadPushRules()
    return this.#pushRulesLoaded
  }

  async #loadPushRules(): Promise<void> {
    try {
      this.#client.setPushRules(await this.#client.getPushRules())
    } catch {
      // Without rules no room shows as muted; try again next time
      this.#pushRulesLoaded = null
    }
  }

  /** A rule of the user for this room that notifies nothing. */
  #isMuted(roomId: string): boolean {
    const rule = this.#client.getRoomPushRule('global', roomId)
    return (
      rule !== undefined &&
      rule.enabled &&
      (rule.actions.length === 0 ||
        rule.actions.includes(PushRuleActionName.DontNotify))
    )
  }

  async saveRoomMute(
    roomId: string,
    isMuted: boolean
  ): Promise<Result<SaveRoomMuteError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    await this.#ensurePushRules()
    try {
      // Undefined when the push rules could not be loaded
      const request = this.#client.setRoomMutePushRule(
        'global',
        roomId,
        isMuted
      )
      if (!request) return { ok: false, error: 'request_failed' }
      await request
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#scheduleNotify()
    return { ok: true }
  }

  async saveAttachment(
    roomId: string,
    file: AttachmentUpload
  ): Promise<Result<SendAttachmentError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    if (!room.hasEncryptionStateEvent() && !this.#isStateLoaded(room)) {
      return { ok: false, error: 'room_not_ready' }
    }
    try {
      await sendAttachment(
        this.#client,
        roomId,
        file,
        room.hasEncryptionStateEvent()
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  async fetchAttachmentContent(
    roomId: string,
    messageId: string
  ): Promise<AttachmentContentResult> {
    const event = this.#client.getRoom(roomId)?.findEventById(messageId)
    if (!event) return { ok: false, error: 'not_found' }
    try {
      const data = await downloadAttachment(this.#client, event)
      return data ? { ok: true, data } : { ok: false, error: 'not_found' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async fetchRoomInfo(roomId: string): Promise<RoomInfo | null> {
    const room = this.#client.getRoom(roomId)
    if (!room) return null
    await this.#ensurePushRules()
    return readRoomInfo(room, this.#isMuted(roomId))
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

  fetchRoomList(): Promise<readonly RoomListItem[]> {
    return Promise.resolve(
      [...this.#snapshots.entries()].map(([roomId, snapshot]) => ({
        room: {
          ...snapshot.room,
          // m.direct, the account data every Matrix client writes for a DM
          kind: this.#directRoomIds().has(roomId)
            ? 'direct'
            : snapshot.room.kind,
          parentSpaceIds: getParentSpaceIds(this.#snapshots, roomId)
        },
        lastActivityAt:
          this.#client.getRoom(roomId)?.getLastActiveTimestamp() ?? 0
      }))
    )
  }

  #directRoomIds(): Set<string> {
    const content: unknown = this.#client
      .getAccountData(EventType.Direct)
      ?.getContent()
    return new Set(
      typeof content === 'object' && content !== null
        ? Object.values(content)
            .flat()
            .filter((id): id is string => typeof id === 'string')
        : []
    )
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
