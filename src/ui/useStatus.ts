import { useQuery } from '@tanstack/react-query'

import { useChatApp } from './chatAppContext'

/**
 * The status a person wrote (D54), fetched each time they are shown (no
 * presence in sliding sync); null when none, or for no one (`null` id).
 */
export function useStatus(userId: string | null): string | null {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    // Not refetched by the sync (LiveUpdates): only when shown again
    queryKey: ['status', accountKey, userId],
    enabled: userId !== null && app.fetchStatus !== null,
    queryFn: () =>
      userId === null ? null : (app.fetchStatus?.(userId) ?? null)
  })
  return data ?? null
}
