import { useQuery } from '@tanstack/react-query'

import { type PresenceState } from '@/application/ports/Presence'

import { useChatApp } from './chatAppContext'

/**
 * Online or last seen (profile panel); null when hidden, or for no one.
 * Kept live by LiveUpdates.
 */
export function usePresence(userId: string | null): PresenceState | null {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: ['presence', accountKey, userId],
    enabled: userId !== null && app.fetchPresence !== null,
    queryFn: () =>
      userId === null ? null : (app.fetchPresence?.(userId) ?? null)
  })
  return data ?? null
}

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
