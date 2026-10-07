import { type Message } from './message'

/** A message the user saved: ids only, the text is looked up on the device. */
export interface SavedRef {
  roomId: string
  eventId: string
  savedAt: number
}

/** A saved message with what the history held on this device (D59). */
export interface SavedMessage extends SavedRef {
  roomName: string
  /** Null when the message is not in the history loaded here. */
  message: Message | null
}

/** The oldest are dropped past this. */
export const MAX_SAVED = 200

/** What the account data holds, whatever a client wrote there. */
export function readSavedRefs(content: unknown): SavedRef[] {
  const list = (content as { messages?: unknown } | undefined)?.messages
  if (!Array.isArray(list)) return []
  return list.filter(
    (entry): entry is SavedRef =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as SavedRef).roomId === 'string' &&
      typeof (entry as SavedRef).eventId === 'string' &&
      typeof (entry as SavedRef).savedAt === 'number'
  )
}

/** Saves or forgets one message; the newest come first. */
export function withSaved(
  refs: readonly SavedRef[],
  roomId: string,
  eventId: string,
  isSaved: boolean,
  now: number
): SavedRef[] {
  const others = refs.filter(
    ref => ref.roomId !== roomId || ref.eventId !== eventId
  )
  return (
    isSaved ? [{ roomId, eventId, savedAt: now }, ...others] : others
  ).slice(0, MAX_SAVED)
}
