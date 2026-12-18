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

function useReadOnArrival(roomId: string, isOn: boolean): void {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!isOn) return undefined
    const queryKey = chatKeys.scheduled(accountKey, roomId)
    return app.subscribe(changes => {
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

export function useScheduledMessages(
  roomId: string,
  isOffered = true
): {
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
