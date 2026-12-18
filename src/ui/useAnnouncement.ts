import { useEffect, useRef, useState } from 'react'

import { type Message } from '@/domain/message'

export function useAnnouncement(
  messages: readonly Message[],
  isWaiting: boolean
): string {
  const [announcement, setAnnouncement] = useState('')
  const seenId = useRef<string | null | undefined>(undefined)
  const emptySince = useRef(0)
  const last = messages.at(-1)
  const lastId = last?.id ?? null
  useEffect(() => {
    if (isWaiting) return
    if (isNewOfOther(seenId.current, last, emptySince.current)) {
      setAnnouncement(`${last.senderName}: ${last.text}`)
    }
    if (lastId === null && seenId.current !== null) {
      emptySince.current = Date.now()
    }
    seenId.current = lastId
  }, [last, lastId, isWaiting])
  const isLastDeleted = last?.notice === 'deleted'
  useEffect(() => {
    if (isLastDeleted) setAnnouncement('')
  }, [isLastDeleted, lastId])
  return announcement
}

const CLOCK_GAP_MS = 30_000

function isNewOfOther(
  seenId: string | null | undefined,
  last: Message | undefined,
  emptySince: number
): last is Message {
  if (seenId === undefined || !last || last.isOwn) return false
  if (seenId === null) return last.sentAt >= emptySince - CLOCK_GAP_MS
  return seenId !== last.id
}
