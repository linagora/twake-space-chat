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

/** What the timeline lists. */
export interface ShownTimeline {
  messages: readonly Message[]
  lines: readonly RoomLine[] | undefined
}

/**
 * The messages an open room mounts: the latest page, reaching back to the
 * first unread, to where the reader left the room and to a linked message,
 * then widened as the reader goes up (`timelineWindowOf`, domain).
 *
 * How it works: the start of the window is state of the conversation pane,
 * which is keyed by room, so each open starts again from the latest page.
 * The window is computed during render; when it reaches further up than the
 * start kept (a message to show came), the start kept is updated during that
 * render, so it never shrinks once the reason to widen goes (the link leaves
 * the address, the unread are read). A jump far back, or back to the latest
 * messages, is another view: its window starts again from its latest page,
 * without the place the room was left at, which was for its opening.
 *
 * Used by: useTimelineHistory.
 */
export function useTimelineWindow({
  roomId,
  shown,
  reach,
  anchor = null
}: {
  roomId: string
  shown: ShownTimeline
  /** What the window must show when held: the first unread, a linked one, a day. */
  reach: WindowReach
  /** The message far back the view is around, null: the latest. */
  anchor?: string | null
}): {
  shown: ShownTimeline
  /** Messages held above the first one shown. */
  hiddenAbove: number
  /** Shows the next page up, from what is held. */
  showOlder: () => void
} {
  // Where the reader left the room, read once as it opens (lazy initial
  // state): it is saved again when they leave or the list is put away
  const [kept, setKept] = useState<{
    anchor: string | null
    start: WindowStart
    left: string | null
  }>(() => ({ anchor, start: null, left: leftAtOf(roomId) }))
  // A new anchor is a new view: its window starts again, as a `key` would
  const isSameView = kept.anchor === anchor
  const start = isSameView ? kept.start : null
  const left = isSameView ? kept.left : null
  const part = timelineWindowOf(shown.messages, shown.lines, start, {
    ...reach,
    ids: [...reach.ids, left]
  })
  // Kept during render, not in an Effect: the message to show is in the
  // list of this very render, where the opening scrolls to it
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

/** The message the reader left the room at, none when they left it at the bottom. */
function leftAtOf(roomId: string): string | null {
  const saved = savedPosition(roomId)
  return saved && saved !== 'bottom' ? saved.messageId : null
}
