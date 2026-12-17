import { type CalendarAvailability } from '@/application/ports/CalendarAvailability'
import { type Directory } from '@/application/ports/Directory'
import { ignoreExpected } from '@/domain/expected'

export type FetchBusyUntil = (userId: string) => Promise<number | null>

export function makeFetchBusyUntil(deps: {
  directory: Directory
  calendarAvailability: CalendarAvailability
  now?: () => number
}): FetchBusyUntil {
  const { directory, calendarAvailability, now = Date.now } = deps
  return async userId => {
    try {
      const email = (await directory.fetchContact(userId))?.emails[0]
      if (!email) return null
      return (
        (await calendarAvailability.busyUntil([email], now())).get(email) ??
        null
      )
    } catch (error) {
      ignoreExpected(error, 'ToM or the calendar out of reach is no busy line')
      return null
    }
  }
}
