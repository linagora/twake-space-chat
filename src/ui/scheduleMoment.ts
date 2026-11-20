// The moments of « Schedule message » (#1185) as a native `datetime-local`
// field writes them: the wall clock of the device, to the minute.
import { type ScheduledMessage } from '@/domain/scheduledMessage'

const MINUTE = 60_000
const two = (value: number): string => String(value).padStart(2, '0')

/** « 2026-12-01T14:30 », the moment on the clock of the device. */
export function toFieldValue(epochMs: number): string {
  const date = new Date(epochMs)
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`
}

/** The first minute the field offers: now, rounded up. */
export function earliestFieldValue(now: number): string {
  return toFieldValue(Math.ceil(now / MINUTE) * MINUTE)
}

/**
 * The moment a field value names, in epoch milliseconds; null when it is
 * empty, unreadable or not after `now`. A string without a zone is read on
 * the clock of the device, as the field wrote it.
 */
export function futureMomentOf(value: string, now: number): number | null {
  const at = new Date(value).getTime()
  return Number.isNaN(at) || at <= now ? null : at
}

/** The messages by day of delivery on the device, in the order given. */
export function groupByDay(
  messages: readonly ScheduledMessage[]
): { day: number; messages: ScheduledMessage[] }[] {
  const days: { day: number; messages: ScheduledMessage[] }[] = []
  for (const message of messages) {
    const day = new Date(message.sendAt).setHours(0, 0, 0, 0)
    const last = days.at(-1)
    if (last?.day === day) last.messages.push(message)
    else days.push({ day, messages: [message] })
  }
  return days
}
