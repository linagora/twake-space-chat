import { useCallback, useState } from 'react'

import { type Message } from '@/domain/message'
import { type RoomLine } from '@/domain/roomLine'
import {
  FROM_OLDEST,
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

/** While older history loads, up to where the reader stopped. */
export interface WindowHold {
  /** Older history is on its way: it stays above the window as it comes. */
  isLoading: boolean
  /** The reader scrolled meanwhile: it stays above once loaded too. */
  isPlaceKept: boolean
}

const NO_HOLD: WindowHold = { isLoading: false, isPlaceKept: false }

interface KeptWindow {
  anchor: string | null
  start: WindowStart
  left: string | null
  /** A window from the oldest held, kept on a message while history loads. */
  isOnHold: boolean
}

/**
 * The window kept, as the view being rendered reads it. A new anchor is a new
 * view: its window starts again, as a `key` would. A window put on hold, once
 * loaded and the reader still, starts from the oldest held again.
 */
function viewOf(
  kept: KeptWindow,
  anchor: string | null,
  hold: WindowHold
): Omit<KeptWindow, 'anchor'> {
  if (kept.anchor !== anchor)
    return { start: null, left: null, isOnHold: false }
  const isReleased = kept.isOnHold && !hold.isLoading && !hold.isPlaceKept
  return isReleased
    ? { start: FROM_OLDEST, left: kept.left, isOnHold: false }
    : kept
}

/**
 * While older history loads, a window from the oldest held stays on that
 * message, by its id: what comes above it moves nothing on screen.
 */
function startToKeep(
  start: WindowStart,
  view: { isOnHold: boolean },
  hold: WindowHold,
  oldest: Message | undefined
): { start: WindowStart; isOnHold: boolean } {
  return hold.isLoading && start === FROM_OLDEST && oldest
    ? { start: oldest.id, isOnHold: true }
    : { start, isOnHold: view.isOnHold }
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
  anchor = null,
  hold = NO_HOLD
}: {
  roomId: string
  shown: ShownTimeline
  /** What the window must show when held: the first unread, a linked one, a day. */
  reach: WindowReach
  /** The message far back the view is around, null: the latest. */
  anchor?: string | null
  hold?: WindowHold
}): {
  shown: ShownTimeline
  /** Messages held above the first one shown. */
  hiddenAbove: number
  /** Shows the next page up, from what is held. */
  showOlder: () => void
} {
  // Where the reader left the room, read once as it opens (lazy initial
  // state): it is saved again when they leave or the list is put away
  const [kept, setKept] = useState<KeptWindow>(() => ({
    anchor,
    start: null,
    left: leftAtOf(roomId),
    isOnHold: false
  }))
  const view = viewOf(kept, anchor, hold)
  const { left } = view
  const part = timelineWindowOf(shown.messages, shown.lines, view.start, {
    ...reach,
    ids: [...reach.ids, left]
  })
  const { messages } = shown
  const { start, isOnHold } = startToKeep(part.start, view, hold, messages[0])
  // Kept during render, not in an Effect: the message to show is in the
  // list of this very render, where the opening scrolls to it
  if (
    start !== kept.start ||
    isOnHold !== kept.isOnHold ||
    anchor !== kept.anchor
  ) {
    setKept({ anchor, start, left, isOnHold })
  }
  const { hiddenAbove } = part
  const showOlder = useCallback(() => {
    const older = olderStartOf(messages, hiddenAbove)
    setKept({ anchor, start: older, left, isOnHold })
  }, [anchor, messages, hiddenAbove, left, isOnHold])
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
