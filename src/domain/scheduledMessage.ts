import { type Mention } from './mention'

/**
 * A text message the homeserver holds and sends at its time (a delayed
 * event, MSC4140, issue #1185). It is never edited in place: a new text or
 * a new time is another scheduled message.
 */
export interface ScheduledMessage {
  /** The `delay_id` of the server. */
  id: string
  roomId: string
  /** As the user typed it; `/me` kept for an action of the sender. */
  text: string
  /** Epoch milliseconds the server sends it at. */
  sendAt: number
  replyToId: string | null
  mentions: readonly Mention[]
}
