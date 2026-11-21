import { type Message } from './message'

/**
 * « Move to thread »: a sent, readable, plain reply of the user whose quoted
 * message still stands, with no thread of its own. Where it is (main
 * timeline, may post) is the screen's to say.
 */
export function canMoveToThread(message: Message): boolean {
  return (
    message.isOwn &&
    message.replyTo !== null &&
    !message.replyTo.isDeleted &&
    message.sendStatus === 'sent' &&
    message.undecryptable === null &&
    message.notice === null &&
    !message.poll &&
    message.thread === null
  )
}
