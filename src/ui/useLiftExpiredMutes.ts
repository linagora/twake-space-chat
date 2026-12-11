import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { refreshAccount } from './queries'

/** setTimeout keeps a delay in 32 bits: a longer one fires at once. */
const MAX_DELAY_MS = 2 ** 31 - 1

/**
 * Sets a room muted for a while back to « All messages » when its end has
 * passed (at start, and at the exact end), and re-arms one timer for the
 * nearest end left. Re-armed when the account data changes, so a mute chosen
 * in the dialog or on another device gets its timer.
 *
 * How: an effect owns one `setTimeout` and one `app.subscribe`; both are
 * released on unmount, and an answer that comes after it is ignored.
 * Used by: LiveUpdates
 */
export function useLiftExpiredMutes(): void {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()

  useEffect(() => {
    let isActive = true
    let timer: ReturnType<typeof setTimeout> | null = null

    const arm = async (): Promise<void> => {
      const now = Date.now()
      const end = await app.rooms.nextMuteEnd(now).catch(() => null)
      if (!isActive) return
      if (timer) clearTimeout(timer)
      timer = null
      if (end === null) return
      timer = setTimeout(
        () => void lift(),
        Math.min(Math.max(end - now, 0), MAX_DELAY_MS)
      )
    }
    const lift = async (): Promise<void> => {
      const rooms = await app.rooms
        .applyExpiredMutes(Date.now())
        .catch(() => [])
      if (!isActive) return
      if (rooms.length > 0) void refreshAccount(queryClient, accountKey)
      await arm()
    }

    void lift()
    const unsubscribe = app.subscribe(changes => {
      if (changes.some(change => change.kind === 'account')) void arm()
    })
    return () => {
      isActive = false
      if (timer) clearTimeout(timer)
      unsubscribe()
    }
  }, [app, accountKey, queryClient])
}
