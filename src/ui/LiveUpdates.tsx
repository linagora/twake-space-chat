import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { type Change } from '@/application/ports/ChatRepository'

import { useChatApp } from './chatAppContext'
import { chatKeys, refreshAccount, refreshChanges } from './queries'
import { useLiftExpiredMutes } from './useLiftExpiredMutes'
import { myBotKey, useMyAssistantRoomId, useMyBot } from './useMyBot'

const REFETCH_DELAY_MS = 150
/** The room list shows who types: read again at this pace for a typing. */
const TYPING_LIST_DELAY_MS = 1_000

/** A whole response of the sync was read: told as `sync`, or as `all`. */
const isSyncAnswer = (change: Change): boolean =>
  change.kind === 'sync' || change.kind === 'all'

/**
 * Refetches what the screens show when the client says something changed
 * (new message, read state...). Bursts are merged into one refetch, except
 * the first answer of the sync, which is read at once.
 */
export function LiveUpdates(): null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const botUserId = useMyBot()?.userId ?? null
  const assistantRoomId = useMyAssistantRoomId()
  // The room of the assistant at the last render, and its account
  const formerRoom = useRef<{ accountKey: string; roomId: string } | null>(null)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    // A room the user is invited to is joined at once (D186)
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
    // What changed since the last refetch; a call without it is unknown
    let pending: Change[] = []
    let typingTimer: ReturnType<typeof setTimeout> | null = null
    const refetchPending = (isFirstSync: boolean): void => {
      if (timer) clearTimeout(timer)
      timer = null
      const changed = pending
      pending = []
      void refreshChanges(queryClient, accountKey, changed, isFirstSync)
    }
    // The first answer of the sync of this account goes to the screen without
    // the delay: under a slow server it is the wait of the start-up. An
    // « all » told before that answer takes this pass instead (accepted).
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
        // A read begun before this answer would show the list of before it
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

  // The lists and views answered with Matrix names if ToM was slow to give
  // the names of the contacts (D302): read again once they are in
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
        queryClient.setQueryData(chatKeys.status(accountKey, userId), status)
        queryClient.setQueryData(
          chatKeys.presence(accountKey, userId),
          presence
        )
      }),
    [app, accountKey, queryClient]
  )

  // A mute whose end has passed is lifted by any open client
  useLiftExpiredMutes()

  // Do not disturb goes out as the presence of the user: the others see the
  // moon (D652)
  useEffect(() => app.profile.watchDoNotDisturbPresence?.(), [app])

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

  // The assistant left its room, as it does when its owner deletes it
  // (/delete): ToM says whether the user still has it, and the screens show
  // its answer, the activation instead once it is gone (D152)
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
