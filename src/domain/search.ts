import { type Message } from './message'

/** Lower case, without accents: « Réunion » matches « reunion ». */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/** What the local search index keeps of a message: never sent anywhere. */
export interface IndexedMessage {
  roomId: string
  messageId: string
  senderId: string
  senderName: string
  /** The text, or the caption and the name of the file. */
  text: string
  sentAt: number
  hasFile: boolean
}

export interface SearchFilter {
  /** Words that must all be in the text; empty: any text. */
  query: string
  senderId: string | null
  /** Epoch milliseconds; null: no bound. */
  since: number | null
  hasFile: boolean
}

export function toIndexedMessage(
  roomId: string,
  message: Message
): IndexedMessage | null {
  // Nothing to find in what cannot be read
  if (message.undecryptable) return null
  // A message not on the server yet is indexed under its temporary id, then
  // again under the real one: wait for the real one
  if (message.sendStatus !== 'sent') return null
  return {
    roomId,
    messageId: message.id,
    senderId: message.senderId,
    senderName: message.senderName,
    text: `${message.text} ${message.attachment?.name ?? ''}`.trim(),
    sentAt: message.sentAt,
    hasFile: message.attachment !== null
  }
}

/** The temporary id of a local echo; entries sealed before the fix keep it. */
export function isLocalEchoId(messageId: string): boolean {
  return messageId.startsWith('~')
}

/** A filter that asks for nothing finds nothing: it would list the room. */
export function isEmptyFilter(filter: SearchFilter): boolean {
  return (
    filter.query.trim() === '' &&
    filter.senderId === null &&
    filter.since === null &&
    !filter.hasFile
  )
}

export function matchesFilter(
  entry: IndexedMessage,
  filter: SearchFilter
): boolean {
  if (filter.senderId !== null && entry.senderId !== filter.senderId) {
    return false
  }
  if (filter.since !== null && entry.sentAt < filter.since) return false
  if (filter.hasFile && !entry.hasFile) return false
  const words = normalizeForSearch(filter.query).split(/\s+/).filter(Boolean)
  const haystack = normalizeForSearch(entry.text)
  return words.every(word => haystack.includes(word))
}
