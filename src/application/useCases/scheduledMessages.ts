import {
  type AnalyticsEvent,
  type InputMethod
} from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type ScheduledMessageError,
  type ScheduledMessages,
  type ScheduleMessageError
} from '@/application/ports/ScheduledMessages'
import { prepareOutgoing, type BotCommand } from '@/domain/botCommand'
import { type Mention } from '@/domain/mention'
import { type Result } from '@/domain/result'
import { type ScheduledMessage } from '@/domain/scheduledMessage'

export type ScheduleMessageUseCaseError =
  'empty_message' | 'unknown_command' | 'not_in_future' | ScheduleMessageError

/** `maxDelayMs`: the longest delay the server takes, when it says. */
export type ScheduleMessageUseCaseResult =
  | { ok: true; id: string }
  | {
      ok: false
      error: ScheduleMessageUseCaseError
      maxDelayMs?: number
    }

/** Changing a message also cancels the old one, which may be gone: `not_found`. */
export type ChangeScheduledMessageResult =
  | { ok: true; id: string }
  | {
      ok: false
      error: ScheduleMessageUseCaseError | ScheduledMessageError
      maxDelayMs?: number
    }

export interface ScheduleMessageOptions {
  input: InputMethod
  replyToId?: string | null
  /** The people picked while writing; only those the text still names are notified. */
  mentions?: readonly Mention[]
  /** Those of the bots of the room, as for a message sent now. */
  commands?: readonly BotCommand[]
}

type Target = Pick<ScheduledMessage, 'id' | 'roomId'>

/** « Schedule message » (#1185): the homeserver keeps the message and sends it later. */
export function makeScheduledMessages(deps: {
  scheduledMessages: ScheduledMessages
  analytics: Analytics
}): {
  canSchedule: () => Promise<boolean>
  scheduleMessage: (
    roomId: string,
    text: string,
    sendAt: number,
    options: ScheduleMessageOptions
  ) => Promise<ScheduleMessageUseCaseResult>
  fetchScheduledMessages: (
    roomId: string
  ) => Promise<readonly ScheduledMessage[]>
  cancelScheduledMessage: (
    message: Target,
    input: InputMethod
  ) => Promise<Result<ScheduledMessageError>>
  sendScheduledMessageNow: (
    message: Target,
    input: InputMethod
  ) => Promise<Result<ScheduledMessageError>>
  editScheduledMessage: (
    message: ScheduledMessage,
    text: string,
    input: InputMethod
  ) => Promise<ChangeScheduledMessageResult>
  rescheduleMessage: (
    message: ScheduledMessage,
    sendAt: number,
    input: InputMethod
  ) => Promise<ChangeScheduledMessageResult>
} {
  const { scheduledMessages: port, analytics } = deps

  async function schedule(
    roomId: string,
    text: string,
    sendAt: number,
    {
      replyToId = null,
      mentions = [],
      commands = []
    }: Partial<ScheduleMessageOptions>
  ): Promise<ScheduleMessageUseCaseResult> {
    const outgoing = prepareOutgoing(text, mentions, commands)
    if (outgoing.error) return { ok: false, error: outgoing.error }
    if (sendAt <= Date.now()) return { ok: false, error: 'not_in_future' }
    return port.saveScheduledMessage(roomId, outgoing.text, sendAt, {
      replyToId,
      mentions: outgoing.mentions,
      command: outgoing.command,
      isEmote: outgoing.isEmote
    })
  }

  /** Tracks the outcome; never the words of the message. */
  async function tracked<R extends { ok: boolean }>(
    roomId: string,
    run: () => Promise<R>,
    done: AnalyticsEvent
  ): Promise<R> {
    const result = await run()
    analytics.track(
      result.ok
        ? done
        : {
            name: 'message_schedule_failed',
            roomId,
            errorCode: 'error' in result ? String(result.error) : 'unknown'
          }
    )
    return result
  }

  /** The new message first, then the old one goes: a failure never loses it. */
  async function replace(
    message: ScheduledMessage,
    text: string,
    sendAt: number
  ): Promise<ChangeScheduledMessageResult> {
    const created = await schedule(message.roomId, text, sendAt, {
      replyToId: message.replyToId,
      mentions: message.mentions
    })
    if (!created.ok) return created
    const cancelled = await port.cancelScheduledMessage(message.id)
    if (cancelled.ok) return created
    // Back to what it was; if that fails too both stay, the user cancels one
    await port.cancelScheduledMessage(created.id)
    return cancelled
  }

  const act =
    (
      run: (id: string) => Promise<Result<ScheduledMessageError>>,
      name: 'scheduled_message_cancelled' | 'scheduled_message_sent_now'
    ) =>
    async (
      { id, roomId }: Target,
      input: InputMethod
    ): Promise<Result<ScheduledMessageError>> => {
      const result = await run(id)
      if (result.ok) analytics.track({ name, roomId, input })
      return result
    }

  return {
    canSchedule: () => port.fetchCanSchedule(),
    scheduleMessage: (roomId, text, sendAt, options) =>
      tracked(roomId, () => schedule(roomId, text, sendAt, options), {
        name: 'message_scheduled',
        roomId,
        input: options.input
      }),
    async fetchScheduledMessages(roomId) {
      return (await port.fetchScheduledMessages())
        .filter(message => message.roomId === roomId)
        .sort((a, b) => a.sendAt - b.sendAt)
    },
    cancelScheduledMessage: act(
      id => port.cancelScheduledMessage(id),
      'scheduled_message_cancelled'
    ),
    sendScheduledMessageNow: act(
      id => port.sendScheduledMessageNow(id),
      'scheduled_message_sent_now'
    ),
    editScheduledMessage: (message, text, input) =>
      tracked(message.roomId, () => replace(message, text, message.sendAt), {
        name: 'scheduled_message_edited',
        roomId: message.roomId,
        input
      }),
    rescheduleMessage: (message, sendAt, input) =>
      tracked(message.roomId, () => replace(message, message.text, sendAt), {
        name: 'scheduled_message_rescheduled',
        roomId: message.roomId,
        input
      })
  }
}
