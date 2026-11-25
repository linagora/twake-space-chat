import { type Message } from './message'

/**
 * « Move to thread »: a sent, readable, plain message of the user, a reply or
 * not, with no thread of its own. Where it is (main timeline, may post, may
 * delete) and which thread it goes to are the screen's to say.
 */
export function canMoveToThread(message: Message): boolean {
  return (
    message.isOwn &&
    message.sendStatus === 'sent' &&
    message.undecryptable === null &&
    message.notice === null &&
    !message.poll &&
    message.thread === null
  )
}

/**
 * Whether the message goes at once into the thread of the message it quotes
 * (D771): a reply whose quoted message still stands. Any other movable
 * message waits for the user to choose a thread.
 */
export function movesWithItsQuote(message: Message): boolean {
  return message.replyTo !== null && !message.replyTo.isDeleted
}
