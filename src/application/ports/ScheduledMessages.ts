import { type Result } from '@/domain/result'
import { type ScheduledMessage } from '@/domain/scheduledMessage'

import { type OutgoingMessageOptions } from './ChatRepository'

export type ScheduleMessageError =
  /** The homeserver has no delayed events. */
  | 'unsupported'
  /** A delayed event is not encrypted: never scheduled in an encrypted room. */
  | 'encrypted_room'
  /** Past the longest delay of the server (`maxDelayMs` when it says). */
  | 'delay_too_long'
  /** The server holds as many scheduled events as it allows (100 in Synapse). */
  | 'too_many'
  | 'room_not_found'
  | 'room_not_ready'
  | 'request_failed'

export type ScheduleMessageResult =
  | { ok: true; id: string }
  | { ok: false; error: ScheduleMessageError; maxDelayMs?: number }

/** `not_found`: already sent or cancelled. */
export type ScheduledMessageError = 'not_found' | 'request_failed'

/** The messages the user scheduled, kept by the homeserver (MSC4140, #1185). */
export interface ScheduledMessages {
  fetchCanSchedule(): Promise<boolean>
  /** Built as `MessageSender.saveMessage` builds it, sent at `sendAt`. */
  saveScheduledMessage(
    roomId: string,
    text: string,
    sendAt: number,
    options?: OutgoingMessageOptions
  ): Promise<ScheduleMessageResult>
  /** Read from the server every time: every room of the account. */
  fetchScheduledMessages(): Promise<readonly ScheduledMessage[]>
  cancelScheduledMessage(id: string): Promise<Result<ScheduledMessageError>>
  sendScheduledMessageNow(id: string): Promise<Result<ScheduledMessageError>>
}
