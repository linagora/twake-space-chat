import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount } from './queries'
import { myBotKey, useMyBot } from './useMyBot'

const REFETCH_DELAY_MS = 150

/**
 * Refetches what the screens show when the client says something changed
 * (new message, read state...). Bursts are merged into one refetch.
 */
export function LiveUpdates(): null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const botUserId = useMyBot()?.userId ?? null

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = app.subscribe(() => {
      timer ??= setTimeout(() => {
        timer = null
        void refreshAccount(queryClient, accountKey)
      }, REFETCH_DELAY_MS)
    })
    return () => {
      unsubscribe()
      if (timer) clearTimeout(timer)
    }
  }, [app, accountKey, queryClient])

  // Someone joined or left a call: the queries of the calls are read again,
  // once for every screen that shows one
  useEffect(
    () =>
      app.calls.callControls?.subscribeMembers(() => {
        void queryClient.invalidateQueries({
          queryKey: chatKeys.calls(accountKey)
        })
      }),
    [app, accountKey, queryClient]
  )

  // The live statuses (D54) replace what the screens fetched
  useEffect(
    () =>
      app.profile.subscribeStatuses?.((userId, status, presence) => {
        queryClient.setQueryData(['status', accountKey, userId], status)
        queryClient.setQueryData(['presence', accountKey, userId], presence)
      }),
    [app, accountKey, queryClient]
  )

  // The assistant got a new device or identity: trusted again on the word
  // of ToM (D27), whose new answer the screens read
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

  return null
}
