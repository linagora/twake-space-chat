import {
  embedNewEventUrl,
  meetingMessageText,
  readCalendarMessage,
  type CreatedMeeting
} from './calendarEmbed'

/*
 * « Schedule a meeting » of the composer (Dxxx): the form of Twake Calendar
 * framed in a dialog of Chat, its messages read, and the message the room
 * gets once the event is created. The contract is the one agreed with
 * Calendar (`twake-calendar:*` messages).
 */

const CALENDAR = 'https://twake.test/calendar'

const created = (
  event: Record<string, unknown>
): { type: string; event: Record<string, unknown> } => ({
  type: 'twake-calendar:event-created',
  event
})

const SENT_EVENT = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/event/uid-1'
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
  ...overrides
})

describe('the address of the framed form', () => {
  it('opens the embedded form of Calendar with each attendee, escaped', () => {
    expect(
      embedNewEventUrl(CALENDAR, ['bob@twake.test', 'eve+team@twake.test'])
    ).toBe(
      `${CALENDAR}/embed/newEvent?attendee=bob%40twake.test&attendee=eve%2Bteam%40twake.test`
    )
  })

  it('opens an empty form without an attendee', () => {
    expect(embedNewEventUrl(CALENDAR, [])).toBe(`${CALENDAR}/embed/newEvent`)
  })
})

describe('a message of the Calendar frame', () => {
  it('reads that the form is ready', () => {
    expect(readCalendarMessage({ type: 'twake-calendar:ready' })).toEqual({
      kind: 'ready'
    })
  })

  it('reads that the user closed the form', () => {
    expect(readCalendarMessage({ type: 'twake-calendar:closed' })).toEqual({
      kind: 'closed'
    })
  })

  it('reads that Calendar wants the user to sign in', () => {
    expect(
      readCalendarMessage({ type: 'twake-calendar:login-required' })
    ).toEqual({ kind: 'login-required' })
  })

  it('reads the event the user created', () => {
    expect(readCalendarMessage(created(SENT_EVENT))).toEqual({
      kind: 'event-created',
      event: SENT_EVENT
    })
  })

  it('reads an event without a video conference or a link to it', () => {
    const { videoConferenceUrl: _video, url: _url, ...bare } = SENT_EVENT
    expect(readCalendarMessage(created(bare))).toEqual({
      kind: 'event-created',
      event: { ...bare, videoConferenceUrl: null, url: null }
    })
  })

  it('reads a null video conference as none', () => {
    expect(
      readCalendarMessage(created({ ...SENT_EVENT, videoConferenceUrl: null }))
    ).toEqual({
      kind: 'event-created',
      event: { ...SENT_EVENT, videoConferenceUrl: null }
    })
  })

  it.each([
    ['nothing', null],
    ['a string', 'twake-calendar:ready'],
    ['a message of another app', { type: 'twake-space:navigate' }],
    ['a type without its prefix', { type: 'ready' }],
    ['an unknown type of Calendar', { type: 'twake-calendar:deleted' }],
    [
      'a created event without its event',
      { type: 'twake-calendar:event-created' }
    ],
    ['a created event without a title', created({ ...SENT_EVENT, title: 3 })],
    [
      'a created event without a start',
      created({ ...SENT_EVENT, start: undefined })
    ],
    ['a created event without an end', created({ ...SENT_EVENT, end: null })],
    [
      'a created event whose start is a number',
      created({ ...SENT_EVENT, start: 1_789_000_000_000 })
    ],
    [
      'a created event whose end is a number',
      created({ ...SENT_EVENT, end: 1_789_000_000_000 })
    ]
  ])('ignores %s', (_case, data) => {
    expect(readCalendarMessage(data)).toBeNull()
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
      // As the room gets it: read from the frame, then written
      const message = readCalendarMessage(
        created({ ...SENT_EVENT, videoConferenceUrl: link, url: link })
      )
      if (message?.kind !== 'event-created') throw new Error('Not read')
      const text = meetingMessageText(message.event, 'en', 'Europe/Paris')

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
    const message = readCalendarMessage(
      created({ ...SENT_EVENT, videoConferenceUrl: link, url: link })
    )
    if (message?.kind !== 'event-created') throw new Error('Not read')
    const lines = meetingMessageText(message.event, 'en', 'Europe/Paris').split(
      '\n'
    )

    // The title, the date, then at most the two links, each a whole address
    expect(lines.length).toBeLessThanOrEqual(4)
    expect(lines).not.toContain('fake line')
    for (const line of lines.slice(2)) {
      expect(line).not.toMatch(/\s/)
      expect(new URL(line).href).toBe(line)
    }
  })

  it('gives a link of Calendar as the browser writes it', () => {
    const message = readCalendarMessage(
      created({
        ...SENT_EVENT,
        videoConferenceUrl: 'HTTPS://Meet.Twake.Test/abc-defg-hij',
        url: 'https://twake.test/calendar/event/../event/uid-1'
      })
    )
    if (message?.kind !== 'event-created') throw new Error('Not read')
    const text = meetingMessageText(message.event, 'en', 'Europe/Paris')

    expect(text).toContain('https://meet.twake.test/abc-defg-hij')
    expect(text).not.toContain('HTTPS://Meet.Twake.Test')
    expect(text).toContain('https://twake.test/calendar/event/uid-1')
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
