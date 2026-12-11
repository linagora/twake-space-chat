import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { type PresenceState } from '@/application/ports/Presence'

import { useChatApp } from './chatAppContext'
import { formatAge, formatTime } from './format'
import { chatKeys } from './queries'
import { type Translate, useI18n } from './useI18n'

// The pace of the poll of the presence (`MatrixPresence`)
const PRESENCE_STALE_MS = 15_000

// One object for every priority watch: the port receives the same options
// whatever the render
const PRIORITY = { priority: true }

/**
 * The person is read again (LiveUpdates) only while a screen shows them.
 * An Effect subscribes on mount and unsubscribes on unmount; `isPriority` is
 * a boolean so that a render never subscribes again. A priority person (the
 * one in focus: profile pane, open direct message) is read every 15 s, the
 * others once a minute (#1297).
 */
function useWatched(userId: string | null, isPriority: boolean): void {
  const { app } = useChatApp()
  const watch = app.profile.watchPresence
  useEffect(() => {
    if (userId === null || !watch) return undefined
    return isPriority ? watch(userId, PRIORITY) : watch(userId)
  }, [watch, userId, isPriority])
}

/**
 * Online or last seen (profile panel); null when hidden, or for no one.
 * Kept live by LiveUpdates. `isPriority`: the person in focus, read more
 * often.
 * Used by: PersonAvatar, ContactRow, usePresenceText.
 */
export function usePresence(
  userId: string | null,
  isPriority = false
): PresenceState | null {
  const { app, accountKey } = useChatApp()
  useWatched(userId, isPriority)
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

/**
 * « Online », « Last seen 5 minutes ago », « Offline »; null when hidden.
 * `isPriority`: the person in focus, read more often.
 * Used by: PersonHero and useConversationRoom (priority).
 */
export function usePresenceText(
  userId: string | null,
  isPriority = false
): string | null {
  const { t, lang } = useI18n()
  return describePresence(usePresence(userId, isPriority), t, lang)
}

/**
 * The words of a presence already read: « Online », « Last seen 5 minutes
 * ago », « Offline »; null when hidden. Used by: usePresenceText, ContactRow
 * (which reads the presence once for its text and its dot, #1356).
 */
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

/**
 * The status a person wrote (D54), fetched each time they are shown (no
 * presence in sliding sync); null when none, or for no one (`null` id).
 * `isPriority`: the person in focus, read more often.
 * Used by: PersonHero and useConversationRoom (priority), StatusDialog,
 * ProfileSettings.
 */
export function useStatus(
  userId: string | null,
  isPriority = false
): string | null {
  const { app, accountKey } = useChatApp()
  useWatched(userId, isPriority)
  const { data } = useQuery({
    // Not refetched by the sync: kept live by LiveUpdates while shown
    queryKey: chatKeys.status(accountKey, userId),
    enabled: userId !== null && app.profile.fetchStatus !== null,
    queryFn: () =>
      userId === null ? null : (app.profile.fetchStatus?.(userId) ?? null)
  })
  return data ?? null
}

// The calendar is read again as often as the status of a person shown at the
// slowest (D474)
const BUSY_REFETCH_MS = 60_000

/**
 * The end (epoch ms) of the meeting a person is in now, from Twake Calendar;
 * null when free, unknown, or without the calendar of the deployment. A
 * TanStack query read again every minute while a screen shows the person.
 * Used by: useBusyText.
 */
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

/**
 * « In a meeting until 15:00 » for a person who is, null otherwise.
 * Used by: PersonHero and useConversationRoom (direct messages).
 */
export function useBusyText(userId: string | null): string | null {
  const { t, lang } = useI18n()
  return describeBusy(useBusyUntil(userId), t, lang)
}

/** The words of a busy time already read, the time in the reader's language. */
export function describeBusy(
  until: number | null,
  t: Translate,
  lang: string
): string | null {
  return until === null
    ? null
    : t('status.busyUntil', { time: formatTime(until, lang) })
}
