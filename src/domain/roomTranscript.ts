import { type Message } from './message'
import { type Room } from './room'

export const TRANSCRIPT_MAX_CHARS = 40_000

export const NEW_MESSAGES_MARK = '--- New messages since the last visit ---'

export interface Transcript {
  text: string
  hasNew: boolean
}

export function offersAssistantPanel(room: Room): boolean {
  return room.isEncrypted !== true && !room.isSpace
}

const pad = (value: number): string => String(value).padStart(2, '0')

function stamp(at: number): string {
  const date = new Date(at)
  const day = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('-')
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function wordsOf(message: Message): string {
  const isReadable =
    message.undecryptable === null &&
    message.notice === null &&
    message.sendStatus === 'sent'
  if (!isReadable) return ''
  const file = message.attachment ? `[file: ${message.attachment.name}]` : ''
  return [file, message.text.trim()].filter(Boolean).join(' ')
}

export function makeTranscript(
  messages: readonly Message[],
  newSinceId: string | null,
  maxChars = TRANSCRIPT_MAX_CHARS
): Transcript {
  const newFrom = messages.findIndex(message => message.id === newSinceId)
  const lines = messages.flatMap((message, index) => {
    const words = wordsOf(message)
    if (!words) return []
    const line = `${stamp(message.sentAt)} ${message.senderName}: ${words}`
    return [{ line, isNew: newFrom >= 0 && index >= newFrom }]
  })
  let size = 0
  const firstKept = lines.findLastIndex(({ line }) => {
    size += line.length + 1
    return size > maxChars
  })
  const kept = lines.slice(Math.min(firstKept + 1, lines.length - 1))
  const firstNew = kept.findIndex(({ isNew }) => isNew)
  const texts = kept.map(({ line }) => line.slice(0, maxChars))
  if (firstNew >= 0) texts.splice(firstNew, 0, NEW_MESSAGES_MARK)
  return { text: texts.join('\n'), hasNew: firstNew >= 0 }
}
