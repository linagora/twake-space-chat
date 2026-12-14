import { type Message } from './message'
import { type Room } from './room'

/**
 * The most text given to the assistant, in characters: about 12,000 tokens
 * of the 32,000 its model reads, so that its instructions, its answers and a
 * few more requests fit too.
 */
export const TRANSCRIPT_MAX_CHARS = 40_000

/** The line above the first message the user had not read. */
export const NEW_MESSAGES_MARK = '--- New messages since the last visit ---'

export interface Transcript {
  /** One line per message, oldest first; empty with nothing to read. */
  text: string
  /** The text holds `NEW_MESSAGES_MARK`. */
  hasNew: boolean
}

/**
 * The assistant of the side panel is given the messages of the room, in the
 * clear, and the stack of the workplace keeps them with its conversation:
 * never those of an encrypted room. The switch of the Scribe (D215) does not
 * allow it: it promises one text at a time. A space has no messages.
 */
export function offersAssistantPanel(room: Room): boolean {
  return room.isEncrypted !== true && !room.isSpace
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** `2026-12-14 09:05`, in the time zone of the user. */
function stamp(at: number): string {
  const date = new Date(at)
  const day = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join('-')
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** What a message says; empty for one with nothing to read or not sent. */
function wordsOf(message: Message): string {
  const isReadable =
    message.undecryptable === null &&
    message.notice === null &&
    message.sendStatus === 'sent'
  if (!isReadable) return ''
  const file = message.attachment ? `[file: ${message.attachment.name}]` : ''
  return [file, message.text.trim()].filter(Boolean).join(' ')
}

/**
 * The messages as the text the assistant works on: who said what, and when.
 * Past `maxChars` the oldest are left out; a single message longer than that
 * is cut. `newSinceId` is the first message the user had not read.
 *
 * Used by: makeOpenAssistantPanel.
 */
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
  // The last message is always kept, cut when it is too long alone
  const kept = lines.slice(Math.min(firstKept + 1, lines.length - 1))
  const firstNew = kept.findIndex(({ isNew }) => isNew)
  const texts = kept.map(({ line }) => line.slice(0, maxChars))
  if (firstNew >= 0) texts.splice(firstNew, 0, NEW_MESSAGES_MARK)
  return { text: texts.join('\n'), hasNew: firstNew >= 0 }
}
