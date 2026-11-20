import {
  useQuery,
  useQueryClient,
  type UseQueryResult
} from '@tanstack/react-query'
import { useEffect } from 'react'

import { type ScheduledMessage } from '@/domain/scheduledMessage'

import { useChatApp } from './chatAppContext'
import { formatCallDuration } from './format'
import { canScheduleQuery, chatKeys, scheduledMessagesQuery } from './queries'
import { showToast } from './toasts'
import { type Translate } from './useI18n'

/**
 * Reads the scheduled messages of a room again when a message reaches it:
 * the server sends a scheduled message without telling, so the arrival of
 * the message is the only sign. An Effect, because it subscribes to the
 * changes of the app (`app.subscribe`), outside React.
 *
 * Used by: useScheduledMessages.
 */
function useReadOnArrival(roomId: string, isOn: boolean): void {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!isOn) return undefined
    const queryKey = chatKeys.scheduled(accountKey, roomId)
    return app.subscribe(changes => {
      // ponytail: one request per message received while some are scheduled
      // here; with none, a message scheduled on another device shows at the
      // next opening of the room or focus of the window
      const held =
        queryClient.getQueryData<readonly ScheduledMessage[]>(queryKey) ?? []
      const hasArrival = changes.some(
        change =>
          change.kind === 'all' ||
          (change.kind === 'timeline' && change.roomId === roomId)
      )
      if (hasArrival && held.length > 0)
        void queryClient.invalidateQueries({ queryKey })
    })
  }, [app, accountKey, roomId, isOn, queryClient])
}

/**
 * The scheduled messages of a room (#1185), from the server alone.
 *
 * How it works: two TanStack queries, the list asked only once the server
 * said it schedules messages (`canSchedule`; false where `isOffered` is, as
 * in a thread, and nothing is asked). The list is read again when a message
 * reaches this room while some are scheduled (`useReadOnArrival`), so that a
 * delivered one leaves the list. No polling. `refresh` reads it again after an action.
 *
 * Used by: useScheduleMessage (the composer), ScheduledMessagesView.
 */
export function useScheduledMessages(
  roomId: string,
  isOffered = true
): {
  /** Undefined until the server answered. */
  canSchedule: boolean | undefined
  list: UseQueryResult<readonly ScheduledMessage[]>
  refresh: () => Promise<void>
} {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: canSchedule } = useQuery({
    ...canScheduleQuery(app, accountKey),
    enabled: isOffered && app.scheduled !== null
  })
  const isOn = isOffered && canSchedule === true
  const list = useQuery({
    ...scheduledMessagesQuery(app, accountKey, roomId),
    enabled: isOn
  })
  useReadOnArrival(roomId, isOn)
  return {
    canSchedule: isOffered && app.scheduled !== null ? canSchedule : false,
    list,
    refresh: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.scheduled(accountKey, roomId)
      })
  }
}

/** Why a schedule, or an action on a scheduled message, failed. */
interface ScheduleFailure {
  error: string
  maxDelayMs?: number
}

function failureText(
  t: Translate,
  lang: string,
  { error, maxDelayMs }: ScheduleFailure,
  fallback: string
): string {
  switch (error) {
    case 'delay_too_long':
      return maxDelayMs === undefined
        ? t('chat.scheduleTooLong')
        : t('chat.scheduleTooLongMax', {
            max: formatCallDuration(maxDelayMs, lang)
          })
    case 'too_many':
      return t('chat.scheduleTooMany')
    case 'not_in_future':
      return t('chat.scheduleNotInFuture')
    default:
      return t(fallback)
  }
}

/**
 * The error toast of « Schedule message »: it stays until closed.
 * `fallback`: the sentence of a failure that has none of its own.
 *
 * Used by: useScheduleMessage, ScheduledMessagesView.
 */
export function showScheduleFailed(
  t: Translate,
  lang: string,
  failure: ScheduleFailure,
  fallback = 'chat.scheduleFailed'
): void {
  showToast({
    message: failureText(t, lang, failure, fallback),
    isError: true,
    testId: 'schedule-failed-toast'
  })
}
