import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

import { type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { placeMessage, type PlacedMessage } from './scrollMemory'
import { isAimedAt, SCROLL_KEYS } from './useReaderMoves'

export function useReadOlderPage(
  roomId: string,
  anchorEventId: string | null | undefined
): () => Promise<void> {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return async () => {
    const result = await app.messages.loadOlderMessages(
      roomId,
      'pointer',
      anchorEventId ?? undefined
    )
    if (!result.ok) throw new Error(result.error)
    await queryClient.invalidateQueries({
      queryKey: chatKeys.chatView(accountKey, roomId)
    })
  }
}

export function useOlderPages({
  hasOlderMessages,
  hiddenAbove,
  shownMessages,
  showOlder,
  readOlderPage,
  toBottom,
  scroller,
  atBottomRef,
  placeRef
}: {
  hasOlderMessages: boolean
  hiddenAbove: number
  shownMessages: readonly Message[]
  showOlder: () => void
  readOlderPage: () => Promise<void>
  toBottom: () => void
  scroller: RefObject<HTMLDivElement | null>
  atBottomRef: RefObject<boolean>
  placeRef: RefObject<PlacedMessage | null>
}): {
  loadOlder: { isPending: boolean; mutate: () => void }
  canLoadOlder: boolean
} {
  const follow = useKeptAbovePage({
    firstShownId: shownMessages[0]?.id,
    scroller,
    atBottomRef,
    toBottom
  })
  const loadOlder = useMutation({
    mutationFn: async () => {
      follow()
      atBottomRef.current = false
      placeRef.current = null
      if (hiddenAbove > 0) showOlder()
      else await readOlderPage()
    }
  })
  const canLoadOlder =
    (hasOlderMessages || hiddenAbove > 0) && !loadOlder.isPending
  useOlderAtTop(scroller, canLoadOlder, loadOlder.mutate)
  return { loadOlder, canLoadOlder }
}

function useKeptAbovePage({
  firstShownId,
  scroller,
  atBottomRef,
  toBottom
}: {
  firstShownId: string | undefined
  scroller: RefObject<HTMLDivElement | null>
  atBottomRef: RefObject<boolean>
  toBottom: () => void
}): () => void {
  const followed = useRef<FollowedMessage | null>(null)
  useLayoutEffect(() => {
    const message = followed.current
    if (!message || message.messageId === firstShownId) return
    followed.current = null
    message.stop()
    const element = scroller.current
    if (atBottomRef.current) toBottom()
    else if (element) placeMessage(element, message.messageId, message.offset)
  }, [firstShownId, scroller, atBottomRef, toBottom])
  useEffect(() => () => followed.current?.stop(), [])
  return () => {
    followed.current?.stop()
    followed.current = followMessage(scroller.current, firstShownId)
  }
}

type FollowedMessage = PlacedMessage & { stop: () => void }

function followMessage(
  element: HTMLElement | null,
  messageId: string | undefined
): FollowedMessage | null {
  const target = messageId && document.getElementById(`message-${messageId}`)
  if (!element || !target) return null
  const offsetNow = (): number =>
    target.getBoundingClientRect().top - element.getBoundingClientRect().top
  const message: FollowedMessage = {
    messageId,
    offset: offsetNow(),
    stop: () => {
      element.removeEventListener('scroll', onScroll)
    }
  }
  function onScroll(): void {
    message.offset = offsetNow()
  }
  element.addEventListener('scroll', onScroll, { passive: true })
  return message
}

function useOlderAtTop(
  scroller: RefObject<HTMLDivElement | null>,
  canLoadOlder: boolean,
  mutate: () => void
): void {
  useEffect(() => {
    const element = scroller.current
    if (!element || !canLoadOlder) return
    const atTop = (): void => {
      if (element.clientHeight > 0 && element.scrollTop <= 0) mutate()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (SCROLL_KEYS.has(event.key) && isAimedAt(event, element)) atTop()
    }
    if (
      element.clientHeight > 0 &&
      element.scrollHeight <= element.clientHeight
    )
      mutate()
    element.addEventListener('wheel', atTop, { passive: true })
    element.addEventListener('touchmove', atTop, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      element.removeEventListener('wheel', atTop)
      element.removeEventListener('touchmove', atTop)
      window.removeEventListener('keydown', onKey)
    }
  }, [scroller, canLoadOlder, mutate])
}
