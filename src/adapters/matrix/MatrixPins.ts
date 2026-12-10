import {
  EventType,
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type LinkedMessage, type RoomPins } from '@/domain/message'
import { type Result } from '@/domain/result'

import { type MatrixMessageSender } from './MatrixMessageSender'
import { liveState } from './liveState'
import { localEcho, sameJson } from './localEcho'
import { readPinnedIds, readRoomName, toMessage } from './readMessages'
import { RoomEventFinder } from './roomEventFinder'
import { threadOfReply } from './threadRoot'

/** The pinned messages of a room, and the events fetched out of the timeline. */
export class MatrixPins {
  readonly #client: MatrixClient
  readonly #sender: MatrixMessageSender
  readonly #notify: () => void

  constructor(
    client: MatrixClient,
    sender: MatrixMessageSender,
    notify: () => void
  ) {
    this.#client = client
    this.#sender = sender
    this.#notify = notify
    this.#events = new RoomEventFinder(client)
  }

  readonly #events: RoomEventFinder

  /** A pinned or quoted event, from the timeline or fetched once. */
  findEvent(roomId: string, eventId: string): Promise<MatrixEvent | null> {
    return this.#events.find(roomId, eventId)
  }

  /** The pins written here, until the sync brings the same list back. */
  readonly #pins = new Map<string, readonly string[]>()

  #pinnedIds(room: ClientRoom): readonly string[] {
    const synced = readPinnedIds(
      liveState(room)
        ?.getStateEvents(EventType.RoomPinnedEvents, '')
        ?.getContent()
    )
    const { value, isEchoed } = localEcho<readonly string[]>(
      this.#pins.get(room.roomId),
      synced,
      sameJson
    )
    if (isEchoed) this.#pins.delete(room.roomId)
    return value
  }

  async fetchPins(roomId: string): Promise<RoomPins> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return { messages: [], canChange: false }
    const state = liveState(room)
    const ids = this.#pinnedIds(room)
    // The last pinned is the last of the list (as Element writes it)
    const events = await Promise.all(
      ids.toReversed().map(id => this.findEvent(room.roomId, id))
    )
    return {
      messages: events
        .filter(
          (event): event is MatrixEvent => event !== null && !event.isRedacted()
        )
        // A reply in a thread opens in the window of its thread
        .map(event => ({
          ...toMessage(event, room, userId, null),
          ...threadOfReply(event)
        })),
      canChange:
        state?.maySendStateEvent(EventType.RoomPinnedEvents, userId) ?? false
    }
  }

  /** The message a link points at; null when the reader cannot read it. */
  async fetchLinkedMessage(
    roomId: string,
    eventId: string
  ): Promise<LinkedMessage | null> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return null
    const event = await this.findEvent(roomId, eventId)
    if (!event) return null
    const message = toMessage(event, room, userId, null)
    if (message.undecryptable) return null
    return {
      roomId,
      eventId,
      roomName: readRoomName(room, room.name),
      senderId: message.senderId,
      senderName: message.senderName,
      senderAvatarUrl: message.senderAvatarUrl,
      sentAt: event.getTs(),
      text: message.text,
      isDeleted: message.notice === 'deleted',
      attachment: message.attachment
    }
  }

  /** Pin changes of a room run one after the other, each from the last list. */
  #queue: Promise<unknown> = Promise.resolve()

  savePinned(
    roomId: string,
    messageIds: readonly string[],
    isPinned: boolean
  ): Promise<Result<RoomRequestError>> {
    const result = this.#queue.then(() =>
      this.#savePinned(roomId, messageIds, isPinned)
    )
    this.#queue = result
    return result
  }

  async #savePinned(
    roomId: string,
    messageIds: readonly string[],
    isPinned: boolean
  ): Promise<Result<RoomRequestError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    try {
      const ids = await Promise.all(
        messageIds.map(id => this.#sender.sentEventId(roomId, id))
      )
      // Two pins at once: the second waits for the first and starts from it,
      // not from a state the sync has not brought back yet
      const others = this.#pinnedIds(room).filter(
        pinned => !ids.includes(pinned)
      )
      const pinned = isPinned ? [...others, ...ids] : others
      await this.#client.sendStateEvent(
        roomId,
        EventType.RoomPinnedEvents,
        { pinned },
        ''
      )
      this.#pins.set(roomId, pinned)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#notify()
    return { ok: true }
  }
}
