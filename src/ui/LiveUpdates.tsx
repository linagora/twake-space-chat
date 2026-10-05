import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

const REFETCH_DELAY_MS = 150

/**
 * Refetches what the screens show when the client says something changed
 * (new message, read state...). Bursts are merged into one refetch.
 */
export function LiveUpdates(): null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = app.subscribe(() => {
      timer ??= setTimeout(() => {
        timer = null
        void queryClient.invalidateQueries({
          // Pictures do not change with a message: they stay cached
          predicate: query =>
            query.queryKey[1] === accountKey && query.queryKey[0] !== 'media'
        })
      }, REFETCH_DELAY_MS)
    })
    return () => {
      unsubscribe()
      if (timer) clearTimeout(timer)
    }
  }, [app, accountKey, queryClient])

  return null
}

export { chatKeys }
