import { useRef, useState, type RefObject } from 'react'
import { useSearchParams } from 'react-router'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { type PlacedMessage } from './scrollMemory'
import { useFarBack } from './useFarBack'
import { useOlderPages, useReadOlderPage } from './useOlderPages'
import {
  isReaderScroll,
  pageAtReaderScroll,
  useReaderMoves
} from './useReaderMoves'
import { dayStartOf, useDateJump, useLinkJump } from './useTimelineJumps'
import { lastIdOf, useTimelinePlace } from './useTimelinePlace'
import {
  useTimelineWindow,
  type ShownTimeline,
  type WindowHold
} from './useTimelineWindow'

/** No jump asked for: the pane has no view far back to read. */
const ignoreAnchor = (): undefined => undefined

/**
 * The scroll of the message list: stays at the bottom while messages
 * arrive, counts those that come below a reader who went up, reads older
 * pages back (by the button, by the reader scrolling up, to reach a date)
 * and keeps the reader where they were.
 *
 * How it works: it puts together hooks that share three refs (the list,
 * whether the reader is at the bottom, the message kept in place):
 * `useReaderMoves` (the reader's own scrolling), `useTimelinePlace` (the
 * bottom, the opening, the place kept), `useLinkJump` and `useDateJump`
 * (a linked message, a date), `useOlderPages` (the next page up, which
 * keeps the first message the window shows where the reader saw it).
 *
 * A linked message out of what is loaded (a pin, a link far back) is reached
 * by one jump: the hook sets the anchor (`onAnchor`), ChatPane reads the view
 * around it, the pages below come as the reader goes down
 * (`useFarBack`), and the anchor goes once the view meets the latest
 * messages or on « Jump to latest ».
 *
 * Of what it holds, the list mounts a window (`useTimelineWindow`): the
 * pages above it show from memory before one is asked from the server.
 *
 * Used by: ChatPane.
 */
export function useTimelineHistory({
  roomId,
  view,
  focusEventId,
  firstUnreadId = null,
  isHidden = false,
  isUnreadKnown = true,
  isLoadingHistory,
  anchorEventId,
  onAnchor = ignoreAnchor,
  isJumping,
  onDateJumpFailed: onFailed,
  scroller,
  shown: listed
}: {
  roomId: string
  view: ChatView | null | undefined
  /** The message a link points to (`?event=`): scrolled to. */
  focusEventId: string | null
  /** The first message unread when the room opened: where a room never left opens. */
  firstUnreadId?: string | null
  /** The list is put away (a thread shows instead): its place comes back with it. */
  isHidden?: boolean
  /**
   * False until the room says what is unread, its history read back to it:
   * where it opens depends on it.
   */
  isUnreadKnown?: boolean
  /** Older messages are on their way: the window does not grow up with them. */
  isLoadingHistory?: boolean
  /** The message far back the view is around (a jump), null: the latest. */
  anchorEventId?: string | null
  /** Jumps to a message far back, or back to the latest messages (null). */
  onAnchor?: (anchorEventId: string | null) => void
  /** The view of a new anchor is on its way: the previous one shows. */
  isJumping?: boolean
  /** A page or the first message the date jump asked for failed: tell the reader. */
  onDateJumpFailed?: () => void
  scroller: RefObject<HTMLDivElement | null>
  /** What the timeline lists, before the window: the messages of the view by default. */
  shown?: ShownTimeline
}): {
  /** What the list mounts: the window over what it lists. */
  shown: ShownTimeline
  /** Messages held above the window: older history to show. */
  hiddenAbove: number
  loadOlder: { isPending: boolean; mutate: () => void }
  /** Down to the last message, and the next ones to arrive are shown. */
  stickToBottom: () => void
  /** For the Timeline: whether the reader is at the bottom. */
  atBottom: RefObject<boolean>
  /** The reader left the bottom (re-renders, unlike `atBottom`). */
  isAway: boolean
  /** Messages of others that came since the reader left the bottom. */
  newBelow: number
  onScroll: (isAtBottom: boolean) => void
  /** Keeps the message the reader was on where it was while heights change. */
  keepPlace: () => void
  /** Notes where the reader is, before the list is put away. */
  leave: () => void
} {
  const [searchParams] = useSearchParams()
  const atBottom = useRef(true)
  // The message put back at its place, until the reader moves: images and
  // videos load after it and change the heights above (D83)
  const place = useRef<PlacedMessage | null>(null)
  const refs = { scroller, atBottomRef: atBottom, placeRef: place }
  const movedByReaderAt = useReaderMoves(scroller, place)

  const messages = view?.messages ?? []
  // « Go to a date »: the window reaches its first message held at once
  const focusDate = searchParams.get('date')
  const opening = useStillReader({
    isReady: isUnreadKnown,
    isLoading: isLoadingHistory === true,
    firstUnreadId,
    movedByReaderAt
  })
  const timelineWindow = useTimelineWindow({
    roomId,
    shown: listed ?? { messages, lines: view?.lines },
    reach: {
      ids: [opening.reachId, focusEventId],
      since: dayStartOf(focusDate)
    },
    anchor: anchorEventId,
    hold: opening.hold
  })
  const { hiddenAbove, showOlder } = timelineWindow
  const { toBottom, leave, keepPlace } = useTimelinePlace({
    roomId,
    messages,
    isHidden,
    isUnreadKnown,
    focusEventId,
    firstUnreadId,
    hasScrolledFirst: opening.hold.isPlaceKept,
    ...refs
  })
  const { stickToBottom, dropLink } = useLinkJump({
    focusEventId,
    messages,
    anchorEventId,
    onAnchor,
    toBottom,
    ...refs
  })
  const farBack = useFarBack({
    roomId,
    view,
    anchorEventId,
    isJumping,
    scroller,
    // Its link goes with the anchor, else it would be asked again
    onDrop: dropLink
  })
  const readOlderPage = useReadOlderPage(roomId, anchorEventId)
  const { app } = useChatApp()
  useDateJump({
    focusDate,
    view,
    readOlderPage,
    readFirstMessageId: () => app.messages.fetchFirstMessageId(roomId),
    onFailed
  })
  const { loadOlder, canLoadOlder } = useOlderPages({
    hasOlderMessages: Boolean(view?.hasOlderMessages),
    hiddenAbove,
    shownMessages: timelineWindow.shown.messages,
    showOlder,
    readOlderPage,
    toBottom,
    ...refs
  })
  const away = useAwayFromBottom(messages, farBack.isDetached)

  return {
    shown: timelineWindow.shown,
    hiddenAbove,
    loadOlder,
    stickToBottom,
    atBottom,
    leave,
    keepPlace,
    isAway: away.isAway,
    newBelow: away.newBelow,
    onScroll: isAtBottom => {
      away.follow(isAtBottom)
      opening.noteScroll()
      // The end of a view far back is no bottom: a page that comes below
      // it is not followed down, the reader reads it
      if (anchorEventId && farBack.isDetached) atBottom.current = false
      pageAtReaderScroll(
        scroller.current,
        movedByReaderAt.current,
        canLoadOlder ? loadOlder.mutate : null,
        farBack.loadNewer
      )
    }
  }
}

/**
 * A reader who scrolls before the room could place them (its count and its
 * history on the way) is never moved: the opening leaves them there, and the
 * window does not widen above them up to the first unread.
 *
 * How it works: state set by the scroll (`noteScroll`) of the reader alone,
 * before `isReady`.
 */
function useStillReader({
  isReady,
  isLoading,
  firstUnreadId,
  movedByReaderAt
}: {
  isReady: boolean
  isLoading: boolean
  firstUnreadId: string | null
  movedByReaderAt: RefObject<number>
}): {
  /** What the window must reach for the opening: none while not known. */
  reachId: string | null
  hold: WindowHold
  noteScroll: () => void
} {
  const [hasScrolled, setScrolled] = useState(false)
  return {
    reachId: isLoading || hasScrolled ? null : firstUnreadId,
    hold: { isLoading, isPlaceKept: hasScrolled },
    noteScroll: () => {
      if (!isReady && isReaderScroll(movedByReaderAt.current)) setScrolled(true)
    }
  }
}

/**
 * Whether the reader left the bottom, and how many messages of others came
 * below since: state set by the scroll (`follow`), which re-renders only on
 * a change, unlike the `atBottom` ref.
 */
function useAwayFromBottom(
  messages: readonly Message[],
  isDetached: boolean
): {
  isAway: boolean
  newBelow: number
  follow: (isAtBottom: boolean) => void
} {
  // The last message the reader saw at the bottom, once they left it
  const [leftAtId, setLeftAtId] = useState<string | null>(null)
  const lastId = lastIdOf(messages)
  return {
    // Far back, the latest messages are away even at the end of the list
    isAway: leftAtId !== null || isDetached,
    newBelow: countNewBelow(messages, leftAtId),
    // Only a change re-renders: the scroll fires on every frame
    follow: isAtBottom => {
      setLeftAtId(current =>
        isAtBottom ? null : (current ?? (lastId || null))
      )
    }
  }
}

/** Messages of others below `leftAtId`, the last one seen at the bottom. */
function countNewBelow(
  messages: readonly Message[],
  leftAtId: string | null
): number {
  const leftAt =
    leftAtId === null ? -1 : messages.findIndex(m => m.id === leftAtId)
  return leftAt < 0
    ? 0
    : messages
        .slice(leftAt + 1)
        .filter(message => !message.isOwn && message.notice !== 'deleted')
        .length
}
