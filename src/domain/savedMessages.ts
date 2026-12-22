import { type Message } from './message'

export interface SavedRef {
  roomId: string
  eventId: string
  savedAt: number
}

export interface SavedMessage extends SavedRef {
  roomName: string
  message: Message | null
}

export const MAX_SAVED = 200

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
