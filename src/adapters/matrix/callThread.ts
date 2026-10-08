import { type MatrixEvent } from 'matrix-js-sdk'

/** Marks the message that opens the thread of a call in a channel (D105). */
export const CALL_THREAD_KEY = 'app.twake.chat.call_thread'

/** The message opens the thread of a call. */
export function isCallThreadRoot(event: MatrixEvent): boolean {
  return event.getContent()[CALL_THREAD_KEY] !== undefined
}
