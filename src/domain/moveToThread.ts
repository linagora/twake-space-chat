import { type Message } from './message'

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

export function movesWithItsQuote(message: Message): boolean {
  return message.replyTo !== null && !message.replyTo.isDeleted
}
