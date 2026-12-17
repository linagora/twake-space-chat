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
import { expected, ignoreExpected } from '@/domain/expected'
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

  readonly #written = new Map<string, Map<string, Written>>()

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

  readonly #awaited = new WeakSet<MatrixEvent>()

  #readAgainWhenDecrypted(event: MatrixEvent): void {
    if (!event.isEncrypted() || this.#awaited.has(event)) return
    this.#awaited.add(event)
    event.once(MatrixEventEvent.Decrypted, () => {
      this.#awaited.delete(event)
      this.#notify()
    })
  }

  #queue: Promise<unknown> = Promise.resolve()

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

  saveRoomMeeting(
    roomId: string,
    messageId: string
  ): Promise<Result<RoomRequestError>> {
    return this.#queuedIn(roomId, async () => {
      const eventId = await this.#sender
        .sentEventId(roomId, messageId)
        .catch(
          expected(
            'a card never sent has no meeting to associate, refused below',
            null
          )
        )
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

  saveMeetingRemoved(
    roomId: string,
    id: string
  ): Promise<Result<RoomRequestError>> {
    return this.#queuedIn(roomId, () => this.#write(roomId, id, {}))
  }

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
      .catch(expected('best effort, the room works without it'))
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
    } catch (error) {
      ignoreExpected(error, 'the result tells the user it was not saved')
      return { ok: false, error: 'request_failed' }
    }
    const written = this.#written.get(roomId) ?? new Map<string, Written>()
    written.set(stateKey, { content, replaces })
    this.#written.set(roomId, written)
    this.#notify()
    return { ok: true }
  }
}

type MeetingState =
  MeetingContent | { event_id: string } | Record<string, never>

interface Written {
  content: MeetingState
  replaces: string | undefined
}

function stateOf(
  isEncrypted: boolean,
  meeting: AnnouncedMeeting,
  eventId: string
): MeetingState {
  return isEncrypted ? { event_id: eventId } : toMeetingContent(meeting)
}

function pointerOf(content: unknown): string | null {
  const eventId =
    typeof content === 'object' && content !== null
      ? (content as { event_id?: unknown }).event_id
      : null
  return typeof eventId === 'string' ? eventId : null
}

function meetingOf(event: MatrixEvent): AnnouncedMeeting | null {
  return event.isRedacted()
    ? null
    : readMeetingContent(event.getOriginalContent()[MEETING_KEY])
}
