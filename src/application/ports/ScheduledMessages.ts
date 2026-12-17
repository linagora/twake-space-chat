import { type Result } from '@/domain/result'
import { type ScheduledMessage } from '@/domain/scheduledMessage'

import { type OutgoingMessageOptions } from './ChatRepository'

export type ScheduleMessageError =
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

export type ScheduledMessageError = 'not_found' | 'request_failed'

export interface ScheduledMessages {
  fetchCanSchedule(): Promise<boolean>
  saveScheduledMessage(
    roomId: string,
    text: string,
    sendAt: number,
    options?: OutgoingMessageOptions
  ): Promise<ScheduleMessageResult>
  fetchScheduledMessages(): Promise<readonly ScheduledMessage[]>
  cancelScheduledMessage(id: string): Promise<Result<ScheduledMessageError>>
  sendScheduledMessageNow(id: string): Promise<Result<ScheduledMessageError>>
}
