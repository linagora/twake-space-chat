import { type AnnouncedMeeting } from './meeting'
import { type RoomMeeting, upcomingMeetings } from './roomMeetings'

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
