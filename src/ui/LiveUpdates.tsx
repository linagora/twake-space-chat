import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { type Change } from '@/application/ports/ChatRepository'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount, refreshChanges } from './queries'
import { useLiftExpiredMutes } from './useLiftExpiredMutes'
import { myBotKey, useMyAssistantRoomId, useMyBot } from './useMyBot'

const REFETCH_DELAY_MS = 150
const TYPING_LIST_DELAY_MS = 1_000

const isSyncAnswer = (change: Change): boolean =>
  change.kind === 'sync' || change.kind === 'all'

export function LiveUpdates(): null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const botUserId = useMyBot()?.userId ?? null
  const assistantRoomId = useMyAssistantRoomId()
  const formerRoom = useRef<{ accountKey: string; roomId: string } | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    let isAccepting = false
    const acceptInvites = (): void => {
      if (isAccepting) return
      isAccepting = true
      void app.rooms
        .acceptInvites()
        .then(count => {
          if (count > 0) void refreshAccount(queryClient, accountKey)
          return count
        })
        .catch(() => undefined)
        .finally(() => {
          isAccepting = false
        })
    }
    acceptInvites()
    let pending: Change[] = []
    let typingTimer: ReturnType<typeof setTimeout> | null = null
    const refetchPending = (isFirstSync: boolean): void => {
      if (timer) clearTimeout(timer)
      timer = null
      const changed = pending
      pending = []
      void refreshChanges(queryClient, accountKey, changed, isFirstSync)
    }
    let isFirstSync = true
    const unsubscribe = app.subscribe((changes?: readonly Change[]) => {
      acceptInvites()
      const told = changes ?? [{ kind: 'all' as const }]
      pending.push(...told)
      if (told.some(change => change.kind === 'typing')) {
        typingTimer ??= setTimeout(() => {
          typingTimer = null
          void refreshChanges(queryClient, accountKey, [{ kind: 'sync' }])
        }, TYPING_LIST_DELAY_MS)
      }
      if (isFirstSync && told.some(isSyncAnswer)) {
        isFirstSync = false
        refetchPending(true)
        return
      }
      timer ??= setTimeout(() => {
        refetchPending(false)
      }, REFETCH_DELAY_MS)
    })
    return () => {
      unsubscribe()
      if (timer) clearTimeout(timer)
      if (typingTimer) clearTimeout(typingTimer)
    }
  }, [app, accountKey, queryClient])

  useEffect(() => {
    let isCurrent = true
    void app.contacts
      .fetchContactNames()
      .then(() => {
        if (!isCurrent) return undefined
        return Promise.all(
          [
            chatKeys.rooms(accountKey),
            chatKeys.chatViewAll(accountKey),
            chatKeys.contactNames(accountKey)
          ].map(queryKey => queryClient.invalidateQueries({ queryKey }))
        )
      })
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [app, accountKey, queryClient])

  useEffect(
    () =>
      app.calls.callControls?.subscribeMembers(() => {
        void queryClient.invalidateQueries({
          queryKey: chatKeys.calls(accountKey)
        })
      }),
    [app, accountKey, queryClient]
  )

  useEffect(
    () =>
      app.profile.subscribeStatuses?.((userId, status, presence) => {
        queryClient.setQueryData(chatKeys.status(accountKey, userId), status)
        queryClient.setQueryData(
          chatKeys.presence(accountKey, userId),
          presence
        )
      }),
    [app, accountKey, queryClient]
  )

  useLiftExpiredMutes()

  useEffect(() => app.profile.watchDoNotDisturbPresence?.(), [app])

  useEffect(
    () =>
      botUserId === null
        ? undefined
        : app.assistant.watchMyAssistantKeys?.(botUserId, () => {
            void queryClient.invalidateQueries({
              queryKey: myBotKey(accountKey)
            })
          }),
    [app, accountKey, botUserId, queryClient]
  )

  useEffect(() => {
    const former = formerRoom.current
    formerRoom.current =
      assistantRoomId === null ? null : { accountKey, roomId: assistantRoomId }
    if (
      former?.accountKey !== accountKey ||
      assistantRoomId !== null ||
      botUserId === null
    ) {
      return
    }
    void app.assistant
      .fetchMyBotAgain?.()
      .then(answer => queryClient.setQueryData(myBotKey(accountKey), answer))
  }, [app, accountKey, assistantRoomId, botUserId, queryClient])

  return null
}
