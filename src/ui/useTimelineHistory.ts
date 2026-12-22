import { useEffect, useRef, useState, type RefObject } from 'react'
import { useSearchParams } from 'react-router'

import { reportDiagnostic } from '@/app/errorReporting'
import { watchConversationScroll } from '@/app/twakeSpace'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'
import { type StuckTrigger } from '@/ds/Timeline/stuckWatch'

import { useChatApp } from './chatAppContext'
import { type PlacedMessage } from './scrollMemory'
import { useFarBack } from './useFarBack'
import { useOlderPages, useReadOlderPage } from './useOlderPages'
import { pageAtReaderScroll, useReaderMoves } from './useReaderMoves'
import { useDateJump, useLinkJump, windowSinceOf } from './useTimelineJumps'
import { lastIdOf, useTimelinePlace } from './useTimelinePlace'
import { useTimelineWindow, type ShownTimeline } from './useTimelineWindow'

const ignoreAnchor = (): undefined => undefined

export function useTimelineHistory({
  roomId,
  view,
  focusEventId,
  firstUnreadId = null,
  isHidden = false,
  isUnreadKnown = true,
  anchorEventId,
  onAnchor = ignoreAnchor,
  isJumping,
  onDateJumpFailed: onFailed,
  scroller,
  shown: listed
}: {
  roomId: string
  view: ChatView | null | undefined
  focusEventId: string | null
  firstUnreadId?: string | null
  isHidden?: boolean
  isUnreadKnown?: boolean
  anchorEventId?: string | null
  onAnchor?: (anchorEventId: string | null) => void
  isJumping?: boolean
  onDateJumpFailed?: () => void
  scroller: RefObject<HTMLDivElement | null>
  shown?: ShownTimeline
}): {
  shown: ShownTimeline
  hiddenAbove: number
  loadOlder: { isPending: boolean; mutate: () => void }
  stickToBottom: () => void
  atBottom: RefObject<boolean>
  isAway: boolean
  newBelow: number
  onScroll: (isAtBottom: boolean) => void
  onStuck: (trigger: StuckTrigger) => void
  keepPlace: () => void
  leave: () => void
} {
  const [searchParams] = useSearchParams()
  const atBottom = useRef(true)
  const place = useRef<PlacedMessage | null>(null)
  const refs = { scroller, atBottomRef: atBottom, placeRef: place }
  const movedByReaderAt = useReaderMoves(scroller, place)
  useEffect(() => {
    const element = scroller.current
    return element && !isHidden ? watchConversationScroll(element) : undefined
  }, [scroller, isHidden])

  const messages = view?.messages ?? []
  const focusDate = searchParams.get('date')
  const timelineWindow = useTimelineWindow({
    roomId,
    shown: listed ?? { messages, lines: view?.lines },
    reach: {
      ids: [firstUnreadId, focusEventId],
      since: windowSinceOf(focusDate)
    },
    anchor: anchorEventId
  })
  const { hiddenAbove, showOlder } = timelineWindow
  const { toBottom, leave, keepPlace } = useTimelinePlace({
    roomId,
    messages,
    isHidden,
    isUnreadKnown,
    focusEventId,
    firstUnreadId,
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
  const reportedRoom = useRef<string | null>(null)
  const away = useAwayFromBottom(messages, farBack.isDetached)

  return {
    shown: timelineWindow.shown,
    hiddenAbove,
    loadOlder,
    stickToBottom,
    atBottom,
    leave,
    keepPlace,
    onStuck: () => {
      // Once per opening: the check runs on every resize and focus.
      if (reportedRoom.current === roomId) return
      reportedRoom.current = roomId
      reportDiagnostic(new Error('timeline off bottom'), {
        area: 'timeline',
        operation: 'stay-at-bottom'
      })
    },
    isAway: away.isAway,
    newBelow: away.newBelow,
    onScroll: isAtBottom => {
      away.follow(isAtBottom)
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

function useAwayFromBottom(
  messages: readonly Message[],
  isDetached: boolean
): {
  isAway: boolean
  newBelow: number
  follow: (isAtBottom: boolean) => void
} {
  const [leftAtId, setLeftAtId] = useState<string | null>(null)
  const lastId = lastIdOf(messages)
  return {
    isAway: leftAtId !== null || isDetached,
    newBelow: countNewBelow(messages, leftAtId),
    follow: isAtBottom => {
      setLeftAtId(current =>
        isAtBottom ? null : (current ?? (lastId || null))
      )
    }
  }
}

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
