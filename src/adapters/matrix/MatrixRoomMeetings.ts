import {
  EventType,
  MatrixEventEvent,
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import {
  type RoomRequestError,
  type SendMessageError
} from '@/application/ports/ChatRepository'
import { MEETING_KEY, type MeetingContent } from '@/domain/extensions'
import {
  type AnnouncedMeeting,
  meetingMessageText,
  readMeetingContent,
  toMeetingContent
} from '@/domain/meeting'
import { randomId } from '@/domain/randomId'
import { type Result } from '@/domain/result'
import { type RoomMeeting, type RoomMeetings } from '@/domain/roomMeetings'

import { type MatrixMessageSender } from './MatrixMessageSender'
import { liveState } from './liveState'
import { withMeetingLevel } from './meetingLevel'
import { isRoomEncrypted } from './roomEncryption'
import { RoomEventFinder } from './roomEventFinder'
import { readDirectRooms } from './roomFlags'

/**
 * The meetings associated with a room (lot 3 of Meetings in Chat): one
 * state event `app.twake.chat.meeting` per meeting, under an opaque random
 * state key. In a room in the clear its content is the meeting itself; in
 * an encrypted room `{ event_id }`, the encrypted card that holds it, read
 * as first sent (an edit is ignored). Removed: an empty content. Only who
 * may send that state changes them, as the pins.
 */
export class MatrixRoomMeetings {
  readonly #client: MatrixClient
  readonly #sender: MatrixMessageSender
  readonly #notify: () => void
  readonly #events: RoomEventFinder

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

  /**
   * The contents written here, by room then key, with the id of the state
   * event they replace: shown until the sync brings any newer one for that
   * key. Its content is no proof: the server may give the keys in another
   * order than they were sent.
   */
  readonly #written = new Map<string, Map<string, Written>>()

  /** Every state key of the type and its content, those written here first. */
  #contents(room: ClientRoom): Map<string, unknown> {
    const events = liveState(room)?.getStateEvents(MEETING_KEY) ?? []
    const contents = new Map<string, unknown>(
      events.map(event => [event.getStateKey() ?? '', event.getContent()])
    )
    const written = this.#written.get(room.roomId) ?? new Map<string, Written>()
    for (const [key, { content, replaces }] of written) {
      const synced = events.find(event => event.getStateKey() === key)
      if (synced?.getId() === replaces) contents.set(key, content)
      else written.delete(key)
    }
    return contents
  }

  async fetchRoomMeetings(roomId: string): Promise<RoomMeetings> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return { meetings: [], canChange: false }
    const entries = await Promise.all(
      [...this.#contents(room)].map(([id, content]) =>
        this.#entryOf(roomId, id, content)
      )
    )
    return {
      meetings: entries.filter(entry => entry !== null),
      canChange:
        liveState(room)?.maySendStateEvent(MEETING_KEY, userId) ?? false
    }
  }

  /** A meeting of the state; null for none (removed, or no meeting). */
  async #entryOf(
    roomId: string,
    id: string,
    content: unknown
  ): Promise<RoomMeeting | null> {
    const pointer = pointerOf(content)
    if (pointer === null) {
      const meeting = readMeetingContent(content)
      return meeting && { id, meeting }
    }
    const event = await this.#events.find(roomId, pointer)
    const meeting = event && meetingOf(event)
    if (event && !meeting) this.#readAgainWhenDecrypted(event)
    return { id, meeting }
  }

  /** The events whose decryption is awaited: each tells once. */
  readonly #awaited = new WeakSet<MatrixEvent>()

  /**
   * A card not decrypted yet is decrypted again by the SDK once its keys
   * arrive: the screens then read its meeting.
   */
  #readAgainWhenDecrypted(event: MatrixEvent): void {
    if (!event.isEncrypted() || this.#awaited.has(event)) return
    this.#awaited.add(event)
    event.once(MatrixEventEvent.Decrypted, () => {
      this.#awaited.delete(event)
      this.#notify()
    })
  }

  /** Writes of the meetings run one after the other. */
  #queue: Promise<unknown> = Promise.resolve()

  /**
   * A write, queued after the others, in a room the client knows: every
   * write refuses an unknown room here, before it sends anything.
   */
  #queuedIn<E extends string>(
    roomId: string,
    run: (room: ClientRoom) => Promise<Result<E>>
  ): Promise<Result<E | 'room_not_found'>> {
    const result = this.#queue.then(
      async (): Promise<Result<E | 'room_not_found'>> => {
        const room = this.#client.getRoom(roomId)
        return room ? run(room) : { ok: false, error: 'room_not_found' }
      }
    )
    this.#queue = result
    return result
  }

  /** Associates a card already in the room, without a new message. */
  saveRoomMeeting(
    roomId: string,
    messageId: string
  ): Promise<Result<RoomRequestError>> {
    return this.#queuedIn(roomId, async () => {
      const eventId = await this.#sender
        .sentEventId(roomId, messageId)
        // eslint-disable-next-line no-restricted-syntax -- expected: a card never sent has no meeting to associate, refused below
        .catch(() => null)
      const event = eventId && (await this.#events.find(roomId, eventId))
      const meeting = event && meetingOf(event)
      if (!eventId || !meeting) return { ok: false, error: 'request_failed' }
      return this.#write(
        roomId,
        randomId(),
        stateOf(await isRoomEncrypted(this.#client, roomId), meeting, eventId)
      )
    })
  }

  /** Sends a new meeting to the room as its card, then associates it. */
  saveNewRoomMeeting(
    roomId: string,
    text: string,
    meeting: AnnouncedMeeting
  ): Promise<Result<SendMessageError>> {
    return this.#queuedIn(roomId, async () => {
      const sent = await this.#sender.saveMessageWithId(roomId, text, {
        meeting
      })
      if (!sent.ok) return sent
      return this.#write(
        roomId,
        randomId(),
        stateOf(
          await isRoomEncrypted(this.#client, roomId),
          meeting,
          sent.eventId
        )
      )
    })
  }

  /**
   * « Share in the room »: the card again, as the user who shares it writes
   * it; in an encrypted room the key then points to it, so that a member who
   * could not read the first one reads this one.
   */
  saveMeetingShared(
    roomId: string,
    id: string
  ): Promise<Result<SendMessageError>> {
    return this.#queuedIn(roomId, async room => {
      const entry = await this.#entryOf(
        roomId,
        id,
        this.#contents(room).get(id)
      )
      if (!entry?.meeting) return { ok: false, error: 'request_failed' }
      // The language and zone of this device, where the shared worker runs
      const { locale, timeZone } = Intl.DateTimeFormat().resolvedOptions()
      const sent = await this.#sender.saveMessageWithId(
        roomId,
        meetingMessageText(entry.meeting, locale, timeZone),
        { meeting: entry.meeting }
      )
      if (!sent.ok) return sent
      return (await isRoomEncrypted(this.#client, roomId))
        ? this.#write(roomId, id, { event_id: sent.eventId })
        : { ok: true }
    })
  }

  /** Takes a meeting out of the room: its state emptied. */
  saveMeetingRemoved(
    roomId: string,
    id: string
  ): Promise<Result<RoomRequestError>> {
    return this.#queuedIn(roomId, () => this.#write(roomId, id, {}))
  }

  /**
   * Opens the meetings state to who works in the room (`withMeetingLevel`),
   * once and only when the user may change the power levels. Best effort:
   * never fails.
   */
  async saveMeetingLevel(roomId: string): Promise<void> {
    const state = liveState(this.#client.getRoom(roomId))
    const userId = this.#client.getUserId()
    const levels = state?.getStateEvents(EventType.RoomPowerLevels, '')
    if (!state || !userId || !levels) return
    const isDirect = Object.values(readDirectRooms(this.#client)).some(rooms =>
      rooms.includes(roomId)
    )
    const content = withMeetingLevel(levels.getContent(), isDirect)
    if (!content || !state.maySendStateEvent(EventType.RoomPowerLevels, userId))
      return
    await this.#client
      .sendStateEvent(roomId, EventType.RoomPowerLevels, content, '')
      // eslint-disable-next-line no-restricted-syntax -- expected: best effort, the room works without it
      .catch(() => undefined)
  }

  async #write(
    roomId: string,
    stateKey: string,
    content: MeetingState
  ): Promise<Result<RoomRequestError>> {
    const replaces = liveState(this.#client.getRoom(roomId))
      ?.getStateEvents(MEETING_KEY, stateKey)
      ?.getId()
    try {
      await this.#client.sendStateEvent(roomId, MEETING_KEY, content, stateKey)
      // eslint-disable-next-line no-restricted-syntax -- expected: the result tells the user it was not saved
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    const written = this.#written.get(roomId) ?? new Map<string, Written>()
    written.set(stateKey, { content, replaces })
    this.#written.set(roomId, written)
    this.#notify()
    return { ok: true }
  }
}

/** The content of the state of a meeting; empty once removed. */
type MeetingState =
  MeetingContent | { event_id: string } | Record<string, never>

/** A content written here, and the id of the state event it replaces. */
interface Written {
  content: MeetingState
  replaces: string | undefined
}

/** What the state holds of a meeting: the meeting, or a pointer to its card. */
function stateOf(
  isEncrypted: boolean,
  meeting: AnnouncedMeeting,
  eventId: string
): MeetingState {
  return isEncrypted ? { event_id: eventId } : toMeetingContent(meeting)
}

/** The id of the card a content points to; null when it points to none. */
function pointerOf(content: unknown): string | null {
  const eventId =
    typeof content === 'object' && content !== null
      ? (content as { event_id?: unknown }).event_id
      : null
  return typeof eventId === 'string' ? eventId : null
}

/**
 * The meeting of a card, as first sent: matrix-js-sdk applies an edit to
 * `getContent()`, never to `getOriginalContent()`. None once redacted.
 */
function meetingOf(event: MatrixEvent): AnnouncedMeeting | null {
  return event.isRedacted()
    ? null
    : readMeetingContent(event.getOriginalContent()[MEETING_KEY])
}
