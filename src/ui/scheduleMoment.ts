import { type ScheduledMessage } from '@/domain/scheduledMessage'

const MINUTE = 60_000
const two = (value: number): string => String(value).padStart(2, '0')

export function toFieldValue(epochMs: number): string {
  const date = new Date(epochMs)
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`
}

export function earliestFieldValue(now: number): string {
  return toFieldValue(Math.ceil(now / MINUTE) * MINUTE)
}

export function futureMomentOf(value: string, now: number): number | null {
  const at = new Date(value).getTime()
  return Number.isNaN(at) || at <= now ? null : at
}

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
