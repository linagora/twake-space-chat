import {
  EventType,
  MatrixError,
  type IContent,
  type MatrixClient
} from 'matrix-js-sdk'
import { UnsupportedDelayedEventsEndpointError } from 'matrix-js-sdk/lib/errors'

import { type OutgoingMessageOptions } from '@/application/ports/ChatRepository'
import {
  type ScheduledMessageError,
  type ScheduledMessages,
  type ScheduleMessageResult
} from '@/application/ports/ScheduledMessages'
import { DELAYED_EVENTS_FLAG } from '@/domain/extensions'
import { type Mention } from '@/domain/mention'
import { type Result } from '@/domain/result'
import { type ScheduledMessage } from '@/domain/scheduledMessage'

import { liveState } from './liveState'
import { mentionsOfContent } from './mentionContent'
import { buildOutgoingContent } from './outgoingContent'
import { isRoomEncrypted } from './roomEncryption'
import { markedSentByOwner } from './sentByOwner'

const MSC4140 = DELAYED_EVENTS_FLAG
const TOO_LARGE = ['M_DELAY_TOO_LARGE', 'ORG.MATRIX.MSC4140_DELAY_TOO_LARGE']

/**
 * A delayed event as Synapse lists it (`delay_ms`, `delayed_since_ts`) or as
 * the SDK types and the former MSC name it (`delay`, `running_since`).
 */
interface DelayedEvent {
  delay_id: string
  room_id: string
  type: string
  state_key?: string
  delay_ms?: number
  delay?: number
  delayed_since_ts?: number
  running_since?: number
  content: IContent
}

/** The delayed events the SDK listed, under either name of the list. */
function listed(response: unknown): DelayedEvent[] {
  const { delayed_events, scheduled } = response as {
    delayed_events?: DelayedEvent[]
    scheduled?: DelayedEvent[]
  }
  return delayed_events ?? scheduled ?? []
}

/** Only a text message without a state key: MatrixRTC delays state events. */
function isScheduledMessage(event: DelayedEvent): boolean {
  const { msgtype, body } = event.content
  return (
    event.type === 'm.room.message' &&
    event.state_key === undefined &&
    (msgtype === 'm.text' || msgtype === 'm.emote') &&
    typeof body === 'string'
  )
}

/** The people the content names: by link with their name, else by `m.mentions`. */
function mentionsRead(content: IContent): Mention[] {
  const mentions = mentionsOfContent(content)
  const ids = content['m.mentions']?.user_ids
  for (const userId of ids ?? []) {
    if (!mentions.some(mention => mention.userId === userId)) {
      mentions.push({ userId, name: userId })
    }
  }
  return mentions
}

/** When the server sends it: the moment its delay started plus the delay. */
const sendAtOf = (event: DelayedEvent): number =>
  (event.delayed_since_ts ?? event.running_since ?? 0) +
  (event.delay_ms ?? event.delay ?? 0)

function toScheduled(event: DelayedEvent): ScheduledMessage {
  const body = event.content.body as string
  const isEmote = event.content.msgtype === 'm.emote'
  return {
    id: event.delay_id,
    roomId: event.room_id,
    // « /me » goes back through the same preparation when it is scheduled again
    text: isEmote ? `/me ${body}` : body,
    sendAt: sendAtOf(event),
    replyToId:
      event.content['m.relates_to']?.['m.in_reply_to']?.event_id ?? null,
    mentions: mentionsRead(event.content)
  }
}

function failureOf(error: unknown): ScheduleMessageResult & { ok: false } {
  if (error instanceof UnsupportedDelayedEventsEndpointError) {
    return { ok: false, error: 'unsupported' }
  }
  if (error instanceof MatrixError) {
    const data = error.data as Record<string, unknown>
    const maxDelay = data[`${MSC4140}.max_delay`]
    if (
      TOO_LARGE.includes(error.errcode ?? '') ||
      data[`${MSC4140}.errcode`] === 'M_MAX_DELAY_EXCEEDED'
    ) {
      return {
        ok: false,
        error: 'delay_too_long',
        ...(typeof maxDelay === 'number' ? { maxDelayMs: maxDelay } : {})
      }
    }
    if (error.httpStatus === 429 && error.errcode === 'M_LIMIT_EXCEEDED') {
      return { ok: false, error: 'too_many' }
    }
  }
  return { ok: false, error: 'request_failed' }
}

/** The messages the user scheduled: delayed events of the homeserver (MSC4140, #1185). */
export class MatrixScheduledMessages implements ScheduledMessages {
  readonly #client: MatrixClient

  readonly #isSupervised: boolean

  constructor(client: MatrixClient, options: { isSupervised?: boolean } = {}) {
    this.#client = client
    this.#isSupervised = options.isSupervised === true
  }

  fetchCanSchedule(): Promise<boolean> {
    return this.#client.doesServerSupportUnstableFeature(MSC4140)
  }

  async saveScheduledMessage(
    roomId: string,
    text: string,
    sendAt: number,
    options: OutgoingMessageOptions = {}
  ): Promise<ScheduleMessageResult> {
    if (!(await this.fetchCanSchedule())) {
      return { ok: false, error: 'unsupported' }
    }
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    // The SDK does not encrypt a delayed event: it would go out in the clear
    if (await isRoomEncrypted(this.#client, roomId)) {
      return { ok: false, error: 'encrypted_room' }
    }
    if (!liveState(room)?.getStateEvents('m.room.create', '')) {
      return { ok: false, error: 'room_not_ready' }
    }
    try {
      const { delay_id: id } = await this.#client._unstable_sendDelayedEvent(
        roomId,
        { delay: sendAt - Date.now() },
        null,
        EventType.RoomMessage,
        markedSentByOwner(
          buildOutgoingContent(this.#client, roomId, text, options),
          this.#isSupervised
        ) as never
      )
      return { ok: true, id }
    } catch (error) {
      return failureOf(error)
    }
  }

  async fetchScheduledMessages(): Promise<readonly ScheduledMessage[]> {
    const response = await this.#client._unstable_getDelayedEvents('scheduled')
    return listed(response).filter(isScheduledMessage).map(toScheduled)
  }

  cancelScheduledMessage(id: string): Promise<Result<ScheduledMessageError>> {
    return this.#update(() =>
      this.#client._unstable_cancelScheduledDelayedEvent(id)
    )
  }

  sendScheduledMessageNow(id: string): Promise<Result<ScheduledMessageError>> {
    return this.#update(() =>
      this.#client._unstable_sendScheduledDelayedEvent(id)
    )
  }

  async #update(
    run: () => Promise<unknown>
  ): Promise<Result<ScheduledMessageError>> {
    try {
      await run()
      return { ok: true }
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof MatrixError &&
          (error.httpStatus === 404 || error.errcode === 'M_NOT_FOUND')
            ? 'not_found'
            : 'request_failed'
      }
    }
  }
}
