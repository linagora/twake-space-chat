import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { type PresenceState } from '@/application/ports/Presence'

import { useChatApp } from './chatAppContext'
import { formatAge, formatTime } from './format'
import { chatKeys } from './queries'
import { type Translate, useI18n } from './useI18n'

const PRESENCE_STALE_MS = 15_000

const PRIORITY = { priority: true }

function useWatched(userId: string | null, isPriority: boolean): void {
  const { app } = useChatApp()
  const watch = app.profile.watchPresence
  useEffect(() => {
    if (userId === null || !watch) return undefined
    return isPriority ? watch(userId, PRIORITY) : watch(userId)
  }, [watch, userId, isPriority])
}

export function usePresence(
  userId: string | null,
  isPriority = false
): PresenceState | null {
  const { app, accountKey } = useChatApp()
  useWatched(userId, isPriority)
  const { data } = useQuery({
    queryKey: chatKeys.presence(accountKey, userId),
    enabled: userId !== null && app.profile.fetchPresence !== null,
    staleTime: PRESENCE_STALE_MS,
    queryFn: () =>
      userId === null ? null : (app.profile.fetchPresence?.(userId) ?? null)
  })
  return data ?? null
}

export function usePresenceText(
  userId: string | null,
  isPriority = false
): string | null {
  const { t, lang } = useI18n()
  return describePresence(usePresence(userId, isPriority), t, lang)
}

export function describePresence(
  presence: PresenceState | null,
  t: Translate,
  lang: string
): string | null {
  if (!presence) return null
  if (presence.isDoNotDisturb) return t('status.dnd')
  if (presence.isOnline) return t('profile.online')
  return presence.lastActiveAt !== null
    ? t('profile.lastSeen', {
        when: formatAge(presence.lastActiveAt, Date.now(), lang)
      })
    : t('profile.offline')
}

export function useStatus(
  userId: string | null,
  isPriority = false
): string | null {
  const { app, accountKey } = useChatApp()
  useWatched(userId, isPriority)
  const { data } = useQuery({
    queryKey: chatKeys.status(accountKey, userId),
    enabled: userId !== null && app.profile.fetchStatus !== null,
    queryFn: () =>
      userId === null ? null : (app.profile.fetchStatus?.(userId) ?? null)
  })
  return data ?? null
}

const BUSY_REFETCH_MS = 60_000

function useBusyUntil(userId: string | null): number | null {
  const { app, accountKey } = useChatApp()
  const fetchBusyUntil = app.profile.fetchBusyUntil
  const { data } = useQuery({
    queryKey: chatKeys.busy(accountKey, userId),
    enabled: userId !== null && fetchBusyUntil !== null,
    refetchInterval: BUSY_REFETCH_MS,
    queryFn: () => (userId === null ? null : (fetchBusyUntil?.(userId) ?? null))
  })
  return data ?? null
}

export function useBusyText(userId: string | null): string | null {
  const { t, lang } = useI18n()
  return describeBusy(useBusyUntil(userId), t, lang)
}

export function describeBusy(
  until: number | null,
  t: Translate,
  lang: string
): string | null {
  return until === null
    ? null
    : t('status.busyUntil', { time: formatTime(until, lang) })
}
