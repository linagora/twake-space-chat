import { type InputMethod } from '@/application/analytics/events'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type NotificationSchedule } from '@/domain/notificationSchedule'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type SaveNotificationSchedule = (
  schedule: NotificationSchedule,
  input: InputMethod
) => Promise<Result<RoomRequestError>>

/**
 * Keeps the notification schedule in the account data (D764), counted
 * without its time zone: the zone tells where the user lives.
 */
export function makeSaveNotificationSchedule(deps: {
  accountPrefs: Pick<AccountPrefs, 'saveNotificationSchedule'>
  analytics: Analytics
}): SaveNotificationSchedule {
  const { accountPrefs, analytics } = deps
  return (schedule, input) =>
    tracked(
      analytics,
      {
        name: 'notification_schedule_changed',
        enabled: schedule.enabled,
        days: schedule.days.length,
        start: schedule.start,
        end: schedule.end,
        input
      },
      () => accountPrefs.saveNotificationSchedule(schedule),
      errorCode => ({ name: 'notification_schedule_failed', errorCode })
    )
}
