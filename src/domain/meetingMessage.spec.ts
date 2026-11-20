import {
  meetingMessageText,
  readCreatedMeeting,
  type CreatedMeeting
} from './meeting'

/*
 * « Schedule a meeting » of the composer (D672): the event Twake Calendar
 * gives back to the intent `CREATE io.cozy.calendar.events` (README of
 * twake-calendar-frontend, « Cozy-stack intents »), read, and the message the
 * room gets once it is created. What Calendar gives is read as untrusted: a
 * result of another shape is no meeting.
 */

/** The result of the intent, as Calendar gives it once the event is saved. */
const RESULT = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  // Every attendee, the organizer too (contract of 2026-11-20)
  attendees: [
    { email: 'alice@twake.test', name: 'Alice Martin' },
    { email: 'bob@twake.test', name: null }
  ]
}

const aMeeting = (overrides: Partial<CreatedMeeting> = {}): CreatedMeeting => ({
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: null,
  attendees: [],
  ...overrides
})

/** The meeting the room is told of, for a result of Calendar. */
function read(result: unknown): CreatedMeeting {
  const meeting = readCreatedMeeting(result)
  if (meeting === null) throw new Error('Not read as a meeting')
  return meeting
}

describe('the event Calendar created, as the intent gives it', () => {
  it('reads the event the user created', () => {
    expect(readCreatedMeeting(RESULT)).toEqual(RESULT)
  })

  it('reads an event without a video conference or a link to it', () => {
    const { videoConferenceUrl: _video, url: _url, ...bare } = RESULT
    expect(readCreatedMeeting(bare)).toEqual({
      ...bare,
      videoConferenceUrl: null,
      url: null
    })
  })

  it('reads a null video conference as none', () => {
    expect(readCreatedMeeting({ ...RESULT, videoConferenceUrl: null })).toEqual(
      { ...RESULT, videoConferenceUrl: null }
    )
  })

  it('reads an all-day event', () => {
    const allDay = {
      ...RESULT,
      start: '2026-11-09T00:00:00.000Z',
      end: '2026-11-10T00:00:00.000Z',
      allDay: true
    }
    expect(readCreatedMeeting(allDay)).toEqual(allDay)
  })

  // Calendar answers null when the form was closed without saving
  it.each([
    ['nothing (cancelled)', null],
    ['undefined', undefined],
    ['a string', 'uid-1'],
    ['a number', 42],
    ['an array', [RESULT]],
    ['the answer of another intent', { status: 'sent' }],
    ['an event without a title', { ...RESULT, title: 3 }],
    ['an event without a start', { ...RESULT, start: undefined }],
    ['an event without an end', { ...RESULT, end: null }],
    [
      'an event whose start is a number',
      { ...RESULT, start: 1_789_000_000_000 }
    ],
    ['an event whose end is a number', { ...RESULT, end: 1_789_000_000_000 }],
    ['an event whose start is no date', { ...RESULT, start: 'tomorrow-ish' }]
  ])('reads no meeting from %s', (_case, result) => {
    expect(readCreatedMeeting(result)).toBeNull()
  })
})

describe('the message the room gets for a new meeting', () => {
  it('starts with the title of the meeting', () => {
    const text = meetingMessageText(aMeeting(), 'en', 'Europe/Paris')

    expect(text.split('\n')[0]).toContain('Sprint review')
  })

  it('gives the date and the hours in the language of the user', () => {
    const english = meetingMessageText(aMeeting(), 'en', 'Europe/Paris')
    const french = meetingMessageText(aMeeting(), 'fr', 'Europe/Paris')

    expect(english).toContain('November')
    expect(english).toMatch(/\b12\b/)
    expect(french).toContain('novembre')
    expect(french).toMatch(/\b12\b/)
    // 09:00Z is 10:00 in Paris
    for (const text of [english, french]) {
      expect(text).toMatch(/\b10:00/)
      expect(text).toMatch(/\b11:00/)
    }
  })

  // Review of #1050 (2026-11-07): the readers of a room are not all in one
  // zone; the hours are those the meeting was set in, its zone named
  it('gives the hours in the zone of the meeting, named, whoever reads', () => {
    const text = meetingMessageText(
      aMeeting({
        start: '2026-11-12T10:00:00Z',
        end: '2026-11-12T11:00:00Z',
        timeZone: 'Europe/Paris'
      }),
      'en',
      'America/New_York'
    )

    // 10:00Z is 11:00 in Paris in November; Intl spaces are U+202F, U+2009
    expect(text).toMatch(/11:00\sAM\s–\s12:00\sPM\sGMT\+1\b/)
    // Never the hours of the one who sent it (5:00 AM in New York)
    expect(text).not.toMatch(/\b5:00/)
  })

  it.each([
    ['gives no zone', ''],
    ['gives a zone that does not exist', 'Mars/Olympus_Mons']
  ])(
    'gives the hours in the zone of the sender, named, when Calendar %s',
    (_case, timeZone) => {
      // The zone of the browser of the sender (coordinator, 2026-11-07)
      const text = meetingMessageText(
        aMeeting({ timeZone }),
        'en',
        'America/New_York'
      )

      // 09:00Z is 4:00 AM in New York in November
      expect(text).toContain('Sprint review')
      expect(text).toMatch(/\b4:00\b/)
      expect(text).toMatch(/\b5:00\b/)
      expect(text).toMatch(/\bEST\b/)
      expect(text).not.toMatch(/\b10:00\b|GMT\+1/)
    }
  )

  it('gives both days of a meeting over two days', () => {
    const text = meetingMessageText(
      aMeeting({ start: '2026-11-12T09:00:00Z', end: '2026-11-13T16:00:00Z' }),
      'en',
      'Europe/Paris'
    )

    expect(text).toMatch(/\b12\b/)
    expect(text).toMatch(/\b13\b/)
  })

  // As Calendar sends it: both days at midnight UTC, the end excluded (RFC 5545)
  describe('an all-day meeting', () => {
    const allDay = (start: string, end: string): CreatedMeeting =>
      aMeeting({ start, end, allDay: true })

    it('gives its one day, never the next', () => {
      const text = meetingMessageText(
        allDay('2026-11-09T00:00:00.000Z', '2026-11-10T00:00:00.000Z'),
        'en',
        'Europe/Paris'
      )

      expect(text).toContain('November')
      expect(text).toMatch(/\b9\b/)
      expect(text).not.toMatch(/\b10\b/)
      // Dates only: no hour, no zone
      expect(text).not.toMatch(/\d:\d\d/)
      expect(text).not.toMatch(/\b(GMT|UTC)\b/)
    })

    it('gives its one day west of UTC too, never the day before', () => {
      const text = meetingMessageText(
        allDay('2026-11-09T00:00:00.000Z', '2026-11-10T00:00:00.000Z'),
        'en',
        'America/New_York'
      )

      expect(text).toMatch(/\b9\b/)
      expect(text).not.toMatch(/\b8\b/)
      expect(text).not.toMatch(/\b10\b/)
    })

    it('gives its first and last days, the end excluded', () => {
      const text = meetingMessageText(
        allDay('2026-11-09T00:00:00.000Z', '2026-11-12T00:00:00.000Z'),
        'en',
        'America/New_York'
      )

      expect(text).toMatch(/\b9\b/)
      expect(text).toMatch(/\b11\b/)
      expect(text).not.toMatch(/\b12\b/)
      expect(text).not.toMatch(/\b8\b/)
    })
  })

  it.each([
    ['a script', 'javascript:alert(1)'],
    ['a data address', 'data:text/html,<b>hi</b>'],
    ['another protocol', 'ftp://files.twake.test/agenda']
  ])(
    'leaves out a link of Calendar that is %s, not a web page',
    (_case, link) => {
      // As the room gets it: read from the result of the intent, then written
      const text = meetingMessageText(
        read({ ...RESULT, videoConferenceUrl: link, url: link }),
        'en',
        'Europe/Paris'
      )

      expect(text).not.toContain(link)
      expect(text).toContain('Sprint review')
    }
  )

  // Review of #1050 (2026-11-07): a link of Calendar is one line of the
  // message, never more
  it.each([
    ['a line break', 'https://meet.twake.test/abc\nfake line'],
    ['a carriage return', 'https://meet.twake.test/abc\r\nfake line'],
    ['spaces', 'https://twake.test/calendar/event/uid 1 fake line']
  ])('adds no line for a link of Calendar with %s', (_case, link) => {
    const lines = meetingMessageText(
      read({ ...RESULT, videoConferenceUrl: link, url: link }),
      'en',
      'Europe/Paris'
    ).split('\n')

    // The title, the date, then at most the two links, each a whole address
    expect(lines.length).toBeLessThanOrEqual(4)
    expect(lines).not.toContain('fake line')
    for (const line of lines.slice(2)) {
      expect(line).not.toMatch(/\s/)
      expect(new URL(line).href).toBe(line)
    }
  })

  it('gives a link of Calendar as the browser writes it', () => {
    const text = meetingMessageText(
      read({
        ...RESULT,
        videoConferenceUrl: 'HTTPS://Meet.Twake.Test/abc-defg-hij',
        url: 'https://twake.test/calendar/events/../events/uid-1'
      }),
      'en',
      'Europe/Paris'
    )

    expect(text).toContain('https://meet.twake.test/abc-defg-hij')
    expect(text).not.toContain('HTTPS://Meet.Twake.Test')
    expect(text).toContain('https://twake.test/calendar/events/uid-1')
    expect(text).not.toContain('/../')
  })

  it('gives the link of the video conference and the link of the event', () => {
    const text = meetingMessageText(
      aMeeting({
        videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
        url: 'https://twake.test/calendar/event/uid-1'
      }),
      'en',
      'Europe/Paris'
    )

    expect(text).toContain('https://meet.twake.test/abc-defg-hij')
    expect(text).toContain('https://twake.test/calendar/event/uid-1')
  })

  it('says nothing of a link the meeting does not have', () => {
    const text = meetingMessageText(aMeeting(), 'en', 'Europe/Paris')

    expect(text).not.toMatch(/null|undefined|https?:/)
  })
})
