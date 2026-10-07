import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

const REFETCH_DELAY_MS = 150

/**
 * Refetches what the screens show when the client says something changed
 * (new message, read state...). Bursts are merged into one refetch.
 */
// The status (D54) is fetched each time a person is shown, not at each sync,
// and the assistant (D27) once per page: each refetch would ask ToM again
const NOT_FROM_SYNC = [
  'media',
  'contacts',
  'person',
  'sharedTheme',
  'status',
  'myBot'
]

export function LiveUpdates(): null {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null
    const unsubscribe = app.subscribe(() => {
      timer ??= setTimeout(() => {
        timer = null
        void queryClient.invalidateQueries({
          // Pictures do not change with a message, and the contacts, the
          // common settings and the assistant of ToM do not come from the
          // sync: they stay cached
          predicate: query =>
            query.queryKey[1] === accountKey &&
            !NOT_FROM_SYNC.includes(String(query.queryKey[0]))
        })
      }, REFETCH_DELAY_MS)
    })
    return () => {
      unsubscribe()
      if (timer) clearTimeout(timer)
    }
  }, [app, accountKey, queryClient])

  // The live statuses (D54) replace what the screens fetched
  useEffect(
    () =>
      app.subscribeStatuses?.((userId, status) => {
        queryClient.setQueryData(['status', accountKey, userId], status)
      }),
    [app, accountKey, queryClient]
  )

  return null
}

export { chatKeys }
