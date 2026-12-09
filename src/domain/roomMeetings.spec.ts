import { type AnnouncedMeeting } from './meeting'
import {
  allMeetings,
  isMeetingOn,
  type RoomMeeting,
  upcomingMeetings
} from './roomMeetings'

/*
 * The meetings associated with a room (lot 3 of « Meetings in Chat »,
 * Clément, 2026-11-20 and 2026-11-25): its info pane shows the next ones not
 * yet ended, the soonest first. A pointer whose target cannot be read (an
 * encrypted room, the event gone) has no date: it is kept, after the others,
 * so that it can still be removed.
 */

const NOW = Date.parse('2026-11-25T12:00:00Z')

const meeting = (
  title: string,
  start: string,
  end: string
): AnnouncedMeeting => ({
  uid: `uid-${title}`,
  title,
  start,
  end,
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: null,
  attendees: []
})

const at = (id: string, start: string, end: string): RoomMeeting => ({
  id,
  meeting: meeting(id, start, end)
})

const ids = (meetings: readonly RoomMeeting[]): string[] =>
  meetings.map(entry => entry.id)

describe('upcomingMeetings', () => {
  it('has none in a room without a meeting', () => {
    expect(upcomingMeetings([], NOW)).toEqual([])
  })

  it('puts the soonest first, whatever the order of the room', () => {
    const meetings = [
      at('friday', '2026-11-27T09:00:00Z', '2026-11-27T10:00:00Z'),
      at('thursday', '2026-11-26T09:00:00Z', '2026-11-26T10:00:00Z'),
      at('next-week', '2026-12-02T09:00:00Z', '2026-12-02T10:00:00Z')
    ]

    expect(ids(upcomingMeetings(meetings, NOW))).toEqual([
      'thursday',
      'friday',
      'next-week'
    ])
  })

  it('leaves out the meetings already ended', () => {
    const meetings = [
      at('yesterday', '2026-11-24T09:00:00Z', '2026-11-24T10:00:00Z'),
      at('tomorrow', '2026-11-26T09:00:00Z', '2026-11-26T10:00:00Z')
    ]

    expect(ids(upcomingMeetings(meetings, NOW))).toEqual(['tomorrow'])
  })

  it('keeps a meeting going on now: started, not yet ended', () => {
    const meetings = [
      at('now', '2026-11-25T11:30:00Z', '2026-11-25T12:30:00Z'),
      at('later', '2026-11-25T15:00:00Z', '2026-11-25T16:00:00Z')
    ]

    expect(ids(upcomingMeetings(meetings, NOW))).toEqual(['now', 'later'])
  })

  it('takes a meeting that ends right now as ended', () => {
    const meetings = [
      at('just-ended', '2026-11-25T11:00:00Z', '2026-11-25T12:00:00Z')
    ]

    expect(upcomingMeetings(meetings, NOW)).toEqual([])
  })

  it('keeps an all-day meeting of today until the end of its day', () => {
    const today: RoomMeeting = {
      id: 'today',
      meeting: {
        ...meeting('today', '2026-11-25T00:00:00Z', '2026-11-26T00:00:00Z'),
        allDay: true
      }
    }

    expect(ids(upcomingMeetings([today], NOW))).toEqual(['today'])
  })

  it('keeps a meeting whose details cannot be read, after the dated ones', () => {
    const unreadable: RoomMeeting = { id: 'unreadable', meeting: null }
    const meetings = [
      unreadable,
      at('tomorrow', '2026-11-26T09:00:00Z', '2026-11-26T10:00:00Z')
    ]

    expect(ids(upcomingMeetings(meetings, NOW))).toEqual([
      'tomorrow',
      'unreadable'
    ])
  })
})

/*
 * A series picked in Twake Calendar (Clément, 2026-12-03) is listed at its
 * next occurrence, however old its master: the master of a daily made in June
 * is still « tomorrow at 9:00 » in November. An ended series goes with the
 * ended meetings.
 */
describe('a series among the meetings of a room', () => {
  const series = (
    id: string,
    rrule: string,
    start = '2026-06-01T09:00:00Z',
    end = '2026-06-01T10:00:00Z'
  ): RoomMeeting => ({
    id,
    meeting: {
      ...meeting(id, start, end),
      recurrence: { rrule, exdates: [], overrides: [] }
    }
  })

  it('is upcoming at its next occurrence, sorted by it among the others', () => {
    const meetings = [
      at('after', '2026-11-26T12:00:00Z', '2026-11-26T13:00:00Z'),
      series('daily', 'FREQ=DAILY'),
      at('before', '2026-11-26T08:00:00Z', '2026-11-26T08:30:00Z')
    ]

    // The daily is tomorrow at 11:00 in Paris (10:00Z in November: the hour
    // of the master, 09:00Z in June, holds across the change of time), between the two
    expect(ids(upcomingMeetings(meetings, NOW))).toEqual([
      'before',
      'daily',
      'after'
    ])
  })

  it('is kept while an occurrence is on', () => {
    const meetings = [series('daily', 'FREQ=DAILY')]
    const during = Date.parse('2026-11-25T10:30:00Z')

    expect(ids(upcomingMeetings(meetings, during))).toEqual(['daily'])
  })

  it('is left out of the upcoming ones, and listed with the ended, once over', () => {
    const meetings = [
      at('long-ago', '2026-03-01T09:00:00Z', '2026-03-01T10:00:00Z'),
      series('over', 'FREQ=DAILY;COUNT=3'),
      at('tomorrow', '2026-11-26T09:00:00Z', '2026-11-26T10:00:00Z')
    ]

    expect(ids(upcomingMeetings(meetings, NOW))).toEqual(['tomorrow'])
    expect(ids(allMeetings(meetings, NOW))).toEqual([
      'tomorrow',
      'over',
      'long-ago'
    ])
  })

  it('is listed once by « See all », at its next occurrence', () => {
    const meetings = [
      at('ended', '2026-03-01T09:00:00Z', '2026-03-01T10:00:00Z'),
      series('daily', 'FREQ=DAILY'),
      at('soon', '2026-11-25T15:00:00Z', '2026-11-25T16:00:00Z')
    ]

    expect(ids(allMeetings(meetings, NOW))).toEqual(['soon', 'daily', 'ended'])
  })

  describe('« on »', () => {
    const dailyOf = (rrule: string): AnnouncedMeeting => ({
      ...meeting('daily', '2026-06-01T09:00:00Z', '2026-06-01T10:00:00Z'),
      recurrence: { rrule, exdates: [], overrides: [] }
    })
    const daily = dailyOf('FREQ=DAILY')

    it('is on during an occurrence, not only during its master', () => {
      expect(isMeetingOn(daily, Date.parse('2026-11-25T10:30:00Z'))).toBe(true)
    })

    it('is not on between two occurrences', () => {
      expect(isMeetingOn(daily, Date.parse('2026-11-25T11:00:00Z'))).toBe(false)
      expect(isMeetingOn(daily, Date.parse('2026-11-25T09:30:00Z'))).toBe(false)
    })

    it('is not on once the series is over', () => {
      const over = dailyOf('FREQ=DAILY;COUNT=3')

      expect(isMeetingOn(over, Date.parse('2026-11-25T10:30:00Z'))).toBe(false)
    })
  })
})
