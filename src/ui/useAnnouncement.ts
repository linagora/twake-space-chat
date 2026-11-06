import { useEffect, useRef, useState } from 'react'

import { type Message } from '@/domain/message'

/**
 * What a screen reader says of the conversation: a new last message of
 * someone else, never the room as it opens nor a page of older ones (they
 * come before it); nothing once that message is deleted.
 *
 * How it works: an Effect runs when the last message changes and compares
 * its id with the one seen before (a ref), so the first one, and the same
 * one read again, say nothing. A second Effect clears the text when the last
 * message is deleted: its text must no longer be exposed.
 *
 * Used by: ChatPane (the live region of the Timeline).
 */
export function useAnnouncement(messages: readonly Message[]): string {
  const [announcement, setAnnouncement] = useState('')
  const announcedId = useRef<string | null>(null)
  const last = messages.at(-1)
  // On a new last message only: the same one read again is the same id
  useEffect(() => {
    if (!last) return
    if (announcedId.current !== null && announcedId.current !== last.id) {
      if (!last.isOwn) setAnnouncement(`${last.senderName}: ${last.text}`)
    }
    announcedId.current = last.id
  }, [last])
  // Deleted: its text must no longer be exposed
  const lastId = last?.id ?? ''
  const isLastDeleted = last?.notice === 'deleted'
  useEffect(() => {
    if (isLastDeleted) setAnnouncement('')
  }, [isLastDeleted, lastId])
  return announcement
}
