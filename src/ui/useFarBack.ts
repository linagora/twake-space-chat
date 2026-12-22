import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, type RefObject } from 'react'

import { type ChatView } from '@/application/useCases/fetchChatView'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

export function useFarBack({
  roomId,
  view,
  anchorEventId,
  isJumping,
  scroller,
  onDrop
}: {
  roomId: string
  view: ChatView | null | undefined
  anchorEventId: string | null | undefined
  isJumping: boolean | undefined
  scroller: RefObject<HTMLDivElement | null>
  onDrop: () => void
}): {
  isDetached: boolean
  loadNewer: () => void
} {
  const isDetached = Boolean(view?.hasNewerMessages)
  const isAnchorView = Boolean(anchorEventId && view && !isJumping)
  const loadNewer = useNewerPages(
    roomId,
    isAnchorView && isDetached ? anchorEventId : null,
    scroller
  )
  useDropAnchor(roomId, isAnchorView && !isDetached ? view : null, onDrop)
  return { isDetached, loadNewer }
}

function useNewerPages(
  roomId: string,
  from: string | null | undefined,
  scroller: RefObject<HTMLDivElement | null>
): () => void {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { mutate, isPending, submittedAt } = useMutation({
    mutationFn: async (anchorEventId: string) => {
      await app.messages.loadNewerMessages(roomId, anchorEventId)
      await queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
    }
  })
  const next = isPending ? null : from
  useEffect(() => {
    const element = scroller.current
    if (
      next &&
      element &&
      element.clientHeight > 0 &&
      element.scrollHeight <= element.clientHeight
    ) {
      mutate(next)
    }
  }, [next, mutate, scroller, submittedAt])
  return () => {
    if (next) mutate(next)
  }
}

function useDropAnchor(
  roomId: string,
  joined: ChatView | null | undefined,
  onDrop: () => void
): void {
  const { accountKey } = useChatApp()
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!joined) return
    queryClient.setQueryData(chatKeys.chatView(accountKey, roomId), joined)
    onDrop()
    // `onDrop` is new at each render: the Effect runs again, and does
    // nothing until a view drops
  }, [joined, queryClient, accountKey, roomId, onDrop])
}
