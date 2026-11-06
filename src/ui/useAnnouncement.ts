import { useEffect, useRef, useState } from 'react'

import { type Message } from '@/domain/message'

/**
 * What a screen reader says of the conversation: a new last message of
 * someone else, never the room as it opens nor a page of older ones (they
 * come before it); nothing once that message is deleted. A room that opened
 * empty announces its first message.
 *
 * How it works: an Effect runs when the last message changes and compares
 * its id with the one seen before (a ref), so the first one, and the same
 * one read again, say nothing. The ref is `undefined` until the view is read
 * (`isWaiting` false): the history that comes before is the room as it
 * opens, while `null` is a room read and empty, whose first message is
 * new. A second Effect clears the text when the last message is deleted: its
 * text must no longer be exposed.
 *
 * Used by: ChatPane (the live region of the Timeline).
 *
 * @param isWaiting - the view of the room is not read yet: no view, or the
 *   room or its messages have not come (`useConversationRoom`); nothing seen
 *   then counts as read.
 */
export function useAnnouncement(
  messages: readonly Message[],
  isWaiting: boolean
): string {
  const [announcement, setAnnouncement] = useState('')
  // undefined: the view is not read yet; null: read, and empty
  const seenId = useRef<string | null | undefined>(undefined)
  const last = messages.at(-1)
  // On a new last message only: the same one read again is the same id
  useEffect(() => {
    if (isWaiting) return
    if (isNewOfOther(seenId.current, last)) {
      setAnnouncement(`${last.senderName}: ${last.text}`)
    }
    seenId.current = last?.id ?? null
  }, [last, isWaiting])
  // Deleted: its text must no longer be exposed
  const lastId = last?.id ?? ''
  const isLastDeleted = last?.notice === 'deleted'
  useEffect(() => {
    if (isLastDeleted) setAnnouncement('')
  }, [isLastDeleted, lastId])
  return announcement
}

/** A last message of someone else, other than the one seen in a read view. */
function isNewOfOther(
  seenId: string | null | undefined,
  last: Message | undefined
): last is Message {
  if (seenId === undefined || !last) return false
  return seenId !== last.id && !last.isOwn
}
