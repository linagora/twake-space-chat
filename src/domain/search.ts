import { type Message } from './message'

export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

export const isClosedQuery = (query: string): boolean => /\s$/.test(query)

export function holdsWord(
  haystack: string,
  word: string,
  whole: boolean
): boolean {
  if (!whole) return haystack.includes(word)
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    'u'
  ).test(haystack)
}

export interface IndexedMessage {
  roomId: string
  messageId: string
  senderId: string
  senderName: string
  text: string
  sentAt: number
  hasFile: boolean
}

export interface SearchFilter {
  query: string
  senderId: string | null
  since: number | null
  hasFile: boolean
}

export function toIndexedMessage(
  roomId: string,
  message: Message
): IndexedMessage | null {
  if (message.undecryptable) return null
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

export function isLocalEchoId(messageId: string): boolean {
  return messageId.startsWith('~')
}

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
  const closed = isClosedQuery(filter.query)
  return words.every((word, i) =>
    holdsWord(haystack, word, closed && i === words.length - 1)
  )
}
