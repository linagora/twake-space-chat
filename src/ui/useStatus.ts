import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { type PresenceState } from '@/application/ports/Presence'

import { useChatApp } from './chatAppContext'
import { formatAge } from './format'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

// The pace of the poll of the presence (`MatrixPresence`)
const PRESENCE_STALE_MS = 15_000

/** The person is read again (LiveUpdates) only while a screen shows them. */
function useWatched(userId: string | null): void {
  const { app } = useChatApp()
  const watch = app.profile.watchPresence
  useEffect(
    () => (userId === null || !watch ? undefined : watch(userId)),
    [watch, userId]
  )
}

/**
 * Online or last seen (profile panel); null when hidden, or for no one.
 * Kept live by LiveUpdates.
 */
export function usePresence(userId: string | null): PresenceState | null {
  const { app, accountKey } = useChatApp()
  useWatched(userId)
  const { data } = useQuery({
    queryKey: chatKeys.presence(accountKey, userId),
    enabled: userId !== null && app.profile.fetchPresence !== null,
    // Kept live by LiveUpdates: a row mounted again reads no one again
    staleTime: PRESENCE_STALE_MS,
    queryFn: () =>
      userId === null ? null : (app.profile.fetchPresence?.(userId) ?? null)
  })
  return data ?? null
}

/** « Online », « Last seen 5 minutes ago », « Offline »; null when hidden. */
export function usePresenceText(userId: string | null): string | null {
  const { t, lang } = useI18n()
  const presence = usePresence(userId)
  if (!presence) return null
  if (presence.isOnline) return t('profile.online')
  return presence.lastActiveAt !== null
    ? t('profile.lastSeen', {
        when: formatAge(presence.lastActiveAt, Date.now(), lang)
      })
    : t('profile.offline')
}

/**
 * The status a person wrote (D54), fetched each time they are shown (no
 * presence in sliding sync); null when none, or for no one (`null` id).
 */
export function useStatus(userId: string | null): string | null {
  const { app, accountKey } = useChatApp()
  useWatched(userId)
  const { data } = useQuery({
    // Not refetched by the sync: kept live by LiveUpdates while shown
    queryKey: chatKeys.status(accountKey, userId),
    enabled: userId !== null && app.profile.fetchStatus !== null,
    queryFn: () =>
      userId === null ? null : (app.profile.fetchStatus?.(userId) ?? null)
  })
  return data ?? null
}
