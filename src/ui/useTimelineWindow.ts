import { useCallback, useState } from 'react'

import { type Message } from '@/domain/message'
import { type RoomLine } from '@/domain/roomLine'
import {
  olderStartOf,
  timelineWindowOf,
  type WindowReach,
  type WindowStart
} from '@/domain/timelineWindow'

import { savedPosition } from './scrollMemory'

export interface ShownTimeline {
  messages: readonly Message[]
  lines: readonly RoomLine[] | undefined
}

export function useTimelineWindow({
  roomId,
  shown,
  reach,
  anchor = null
}: {
  roomId: string
  shown: ShownTimeline
  reach: WindowReach
  anchor?: string | null
}): {
  shown: ShownTimeline
  hiddenAbove: number
  showOlder: () => void
} {
  const [kept, setKept] = useState<{
    anchor: string | null
    start: WindowStart
    left: string | null
  }>(() => ({ anchor, start: null, left: leftAtOf(roomId) }))
  const isSameView = kept.anchor === anchor
  const start = isSameView ? kept.start : null
  const left = isSameView ? kept.left : null
  const part = timelineWindowOf(shown.messages, shown.lines, start, {
    ...reach,
    ids: [...reach.ids, left]
  })
  if (part.start !== kept.start || !isSameView) {
    setKept({ anchor, start: part.start, left })
  }
  const { messages } = shown
  const { hiddenAbove } = part
  const showOlder = useCallback(() => {
    setKept({ anchor, start: olderStartOf(messages, hiddenAbove), left })
  }, [anchor, messages, hiddenAbove, left])
  return {
    shown: { messages: part.messages, lines: part.lines },
    hiddenAbove,
    showOlder
  }
}

function leftAtOf(roomId: string): string | null {
  const saved = savedPosition(roomId)
  return saved && saved !== 'bottom' ? saved.messageId : null
}
