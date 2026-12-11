import { type Contact } from '@/domain/contact'
import { InMemoryCalendarAvailability } from '@/test/fakes/InMemoryCalendarAvailability'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'

import { makeFetchBusyUntil } from './busy'

// « In a meeting until 15:00 »: the use case turns the Matrix id of a person
// shown into the end of their busy time, null for anything else.
const H = 3_600_000
const NOW = Date.UTC(2026, 11, 10, 14, 0)
const BOB = '@bob:localhost'

const bob = (emails: readonly string[]): Contact => ({
  userId: BOB,
  displayName: 'Bob',
  firstName: null,
  lastName: null,
  emails,
  phones: [],
  avatarUrl: null
})

function setUp(contacts: readonly Contact[]): {
  calendar: InMemoryCalendarAvailability
  fetchBusyUntil: (userId: string) => Promise<number | null>
} {
  const calendar = new InMemoryCalendarAvailability()
  return {
    calendar,
    fetchBusyUntil: makeFetchBusyUntil({
      directory: new InMemoryDirectory({ contacts }),
      calendarAvailability: calendar,
      now: () => NOW
    })
  }
}

describe('fetchBusyUntil', () => {
  it('gives the end of the busy time of a person known to ToM by their address', async () => {
    const { calendar, fetchBusyUntil } = setUp([bob(['bob@twake.test'])])
    calendar.setBusy('bob@twake.test', [
      { start: NOW - H, end: NOW + H },
      { start: NOW + H, end: NOW + 2 * H }
    ])

    expect(await fetchBusyUntil(BOB)).toBe(NOW + 2 * H)
    expect(calendar.asked).toEqual([{ emails: ['bob@twake.test'], now: NOW }])
  })

  it('is null for someone who is free', async () => {
    const { calendar, fetchBusyUntil } = setUp([bob(['bob@twake.test'])])
    calendar.setBusy('bob@twake.test', [{ start: NOW + H, end: NOW + 2 * H }])

    expect(await fetchBusyUntil(BOB)).toBeNull()
  })

  it('is null, and asks the calendar nothing, for a person without an address', async () => {
    const { calendar, fetchBusyUntil } = setUp([bob([])])
    calendar.setBusy('bob@twake.test', [{ start: NOW - H, end: NOW + H }])

    expect(await fetchBusyUntil(BOB)).toBeNull()
    expect(calendar.asked).toEqual([])
  })

  it('is null, and asks the calendar nothing, for a person ToM does not know', async () => {
    const { calendar, fetchBusyUntil } = setUp([])

    expect(await fetchBusyUntil('@ghost:localhost')).toBeNull()
    expect(calendar.asked).toEqual([])
  })

  it('is null when ToM cannot be read, never an error', async () => {
    const directory = new InMemoryDirectory({ contacts: [bob(['b@t.test'])] })
    directory.fetchContact = () => Promise.reject(new Error('ToM is down'))
    const fetchBusyUntil = makeFetchBusyUntil({
      directory,
      calendarAvailability: new InMemoryCalendarAvailability(),
      now: () => NOW
    })

    expect(await fetchBusyUntil(BOB)).toBeNull()
  })

  it('is null when the calendar fails, never an error', async () => {
    const { calendar, fetchBusyUntil } = setUp([bob(['bob@twake.test'])])
    calendar.busyUntil = () => Promise.reject(new Error('CORS'))

    expect(await fetchBusyUntil(BOB)).toBeNull()
  })
})
