import { type Contact } from './contact'
import { type MeetingContent } from './extensions'
import {
  MAX_PREFILLED_ATTENDEES,
  meetingMessageText,
  meetingWhen,
  newEventUrl,
  pickAttendees,
  readMeetingContent,
  toMeetingContent,
  type CreatedMeeting,
  type MeetingAttendees
} from './meeting'

const OWN = '@alice:twake.test'

const member = (
  userId: string,
  isBot = false
): { userId: string; isBot: boolean } => ({ userId, isBot })

const person = (userId: string, emails: readonly string[]): Contact => ({
  userId,
  displayName: userId,
  firstName: null,
  lastName: null,
  emails,
  phones: [],
  avatarUrl: null
})

describe('pickAttendees', () => {
  it('invites the other members by the address in the address book', () => {
    expect(
      pickAttendees(
        [member(OWN), member('@bob:twake.test')],
        [
          person(OWN, ['alice@twake.test']),
          person('@bob:twake.test', ['bob@twake.test'])
        ],
        OWN
      )
    ).toEqual({ emails: ['bob@twake.test'], missingCount: 0 })
  })

  it('counts a person without an address, never a bot', () => {
    expect(
      pickAttendees(
        [
          member('@carol:other.test'),
          member('@dan:twake.test'),
          member('@bot_x:twake.test', true)
        ],
        [person('@dan:twake.test', [])],
        OWN
      )
    ).toEqual({ emails: [], missingCount: 2 })
  })

  describe('at the limit of what a link can carry', () => {
    const inRoomOf = (count: number): MeetingAttendees => {
      const ids = Array.from(
        { length: count },
        (_, i) => `@u${String(i)}:t.test`
      )
      return pickAttendees(
        ids.map(id => member(id)),
        ids.map(id => person(id, [`${id.slice(1)}@t.test`])),
        OWN
      )
    }

    it('prefills everybody', () => {
      expect(inRoomOf(MAX_PREFILLED_ATTENDEES).emails).toHaveLength(
        MAX_PREFILLED_ATTENDEES
      )
    })

    it('prefills nobody past it', () => {
      const count = MAX_PREFILLED_ATTENDEES + 1
      expect(inRoomOf(count)).toEqual({ emails: [], missingCount: count })
    })
  })
})

describe('newEventUrl', () => {
  it('names each attendee, their address escaped', () => {
    const url = new URL(
      newEventUrl('https://calendar.twake.test', [
        'bob+team@twake.test',
        'carol@twake.test'
      ])
    )

    expect(url.origin + url.pathname).toBe(
      'https://calendar.twake.test/newEvent'
    )
    expect(url.searchParams.getAll('attendee')).toEqual([
      'bob+team@twake.test',
      'carol@twake.test'
    ])
  })

  it('opens an empty form without an attendee', () => {
    expect(newEventUrl('https://calendar.twake.test', [])).toBe(
      'https://calendar.twake.test/newEvent'
    )
  })
})

/*
 * The meeting a message carries (Dxxx, updates D672): the sender writes it
 * under `app.twake.chat.meeting` beside the text, every reader reads it back
 * as untrusted, since any member, with any client, can send that key.
 */
const CREATED: CreatedMeeting = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1'
}

/** The key as a message carries it, for a meeting of Calendar. */
const CONTENT: MeetingContent = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  all_day: false,
  time_zone: 'Europe/Paris',
  video_conference_url: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1'
}

describe('the meeting a message carries', () => {
  it('is written with the names of the key of the message', () => {
    expect(toMeetingContent(CREATED)).toEqual(CONTENT)
  })

  it('is read back as the meeting that was sent', () => {
    expect(readMeetingContent(toMeetingContent(CREATED))).toEqual(CREATED)
  })

  it('is read back for an all-day meeting without links', () => {
    const allDay: CreatedMeeting = {
      ...CREATED,
      start: '2026-11-09T00:00:00.000Z',
      end: '2026-11-10T00:00:00.000Z',
      allDay: true,
      videoConferenceUrl: null,
      url: null
    }

    expect(readMeetingContent(toMeetingContent(allDay))).toEqual(allDay)
  })

  it.each([
    ['nothing', null],
    ['a string', 'Sprint review'],
    ['an array', [CONTENT]],
    ['a meeting without a title', { ...CONTENT, title: undefined }],
    ['a meeting whose title is no text', { ...CONTENT, title: 42 }],
    ['a meeting without a start', { ...CONTENT, start: undefined }],
    ['a meeting without an end', { ...CONTENT, end: null }],
    ['a meeting whose start is no date', { ...CONTENT, start: 'soon' }],
    ['a meeting whose end is a number', { ...CONTENT, end: 1_789_000_000_000 }],
    [
      'a meeting that ends before it starts',
      { ...CONTENT, start: '2026-11-12T10:00:00Z', end: '2026-11-12T09:00:00Z' }
    ]
  ])('reads no meeting from %s', (_case, value) => {
    expect(readMeetingContent(value)).toBeNull()
  })

  it('reads a meeting that starts and ends at once', () => {
    const instant = {
      ...CONTENT,
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T09:00:00Z'
    }

    expect(readMeetingContent(instant)).toMatchObject({
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T09:00:00Z'
    })
  })

  it.each([
    ['a script', 'javascript:alert(1)'],
    ['a data address', 'data:text/html,<b>hi</b>'],
    ['another protocol', 'ftp://files.twake.test/agenda'],
    ['no address at all', 'not a link'],
    ['no text', 42]
  ])('keeps the meeting but none of its links that is %s', (_case, link) => {
    expect(
      readMeetingContent({ ...CONTENT, video_conference_url: link, url: link })
    ).toEqual({ ...CREATED, videoConferenceUrl: null, url: null })
  })

  it('reads a link as the browser writes it, one line', () => {
    const read = readMeetingContent({
      ...CONTENT,
      video_conference_url: 'HTTPS://Meet.Twake.Test/abc\nfake line'
    })

    expect(read?.videoConferenceUrl).not.toMatch(/\s/)
    expect(read?.videoConferenceUrl).toMatch(/^https:\/\/meet\.twake\.test\//)
  })

  // Any client can send the key: a title is no wall of text in the room
  it('cuts a title too long to read in a card', () => {
    const title = 'Sprint review '.repeat(100)

    const read = readMeetingContent({ ...CONTENT, title })

    expect(read).not.toBeNull()
    expect(read?.title.length).toBeLessThanOrEqual(200)
    expect(title.startsWith(read?.title ?? '-')).toBe(true)
    expect(read?.title.length).toBeGreaterThan(0)
  })

  it('reads a meeting whose other fields are missing or of another type', () => {
    expect(
      readMeetingContent({
        title: 'Sprint review',
        start: '2026-11-12T09:00:00Z',
        end: '2026-11-12T10:00:00Z',
        uid: 7,
        all_day: 'yes',
        time_zone: null
      })
    ).toEqual({
      uid: '',
      title: 'Sprint review',
      start: '2026-11-12T09:00:00Z',
      end: '2026-11-12T10:00:00Z',
      allDay: false,
      timeZone: '',
      videoConferenceUrl: null,
      url: null
    })
  })
})

/*
 * The date and hours of a meeting, one line: the same words in the text of
 * the message (in the zone of the meeting) and in the card (in the zone of
 * the reader), so the two never drift apart.
 */
describe('when a meeting is', () => {
  it('gives the date and the hours in the zone it is asked for, named', () => {
    // 09:00Z is 4:00 AM in New York in November, 10:00 in Paris
    const when = meetingWhen(CREATED, 'en', 'America/New_York')

    expect(when).toContain('November')
    expect(when).toMatch(/\b12\b/)
    expect(when).toMatch(/\b4:00\b/)
    expect(when).toMatch(/\b5:00\b/)
    expect(when).toMatch(/\bEST\b/)
    expect(when).not.toMatch(/\b10:00\b|GMT\+1/)
  })

  it('gives them in the language it is asked for', () => {
    expect(meetingWhen(CREATED, 'fr', 'Europe/Paris')).toContain('novembre')
  })

  it('gives the one day of an all-day meeting, in any zone, never its hours', () => {
    const allDay: CreatedMeeting = {
      ...CREATED,
      start: '2026-11-09T00:00:00.000Z',
      end: '2026-11-10T00:00:00.000Z',
      allDay: true
    }

    for (const zone of ['America/New_York', 'Asia/Tokyo', 'UTC']) {
      const when = meetingWhen(allDay, 'en', zone)
      expect(when).toMatch(/\b9\b/)
      expect(when).not.toMatch(/\b(8|10)\b/)
      expect(when).not.toMatch(/\d:\d\d/)
    }
  })

  it('is the line of the message, in the zone of the meeting', () => {
    const text = meetingMessageText(CREATED, 'en', 'America/New_York')

    expect(text.split('\n')[1]).toBe(meetingWhen(CREATED, 'en', 'Europe/Paris'))
  })

  it('is the line of the message, in the zone of the sender when the meeting names none', () => {
    const zoneless = { ...CREATED, timeZone: '' }
    const text = meetingMessageText(zoneless, 'fr', 'America/New_York')

    expect(text.split('\n')[1]).toBe(
      meetingWhen(zoneless, 'fr', 'America/New_York')
    )
  })

  it('is the line of the message for an all-day meeting', () => {
    const allDay: CreatedMeeting = {
      ...CREATED,
      start: '2026-11-09T00:00:00.000Z',
      end: '2026-11-12T00:00:00.000Z',
      allDay: true
    }
    const text = meetingMessageText(allDay, 'en', 'Asia/Tokyo')

    expect(text.split('\n')[1]).toBe(meetingWhen(allDay, 'en', 'Asia/Tokyo'))
  })
})
