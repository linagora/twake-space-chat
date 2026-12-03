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

/*
 * « Pick from my calendar » (Clément, 2026-12-03): the intent PICK gives
 * back the event as CREATE does, its start and end those of the master of a
 * series, and its `recurrence`: null, or the rule (RFC 5545 text), the dates
 * excluded and the occurrences changed. Read as untrusted, as the rest.
 */
describe('the recurrence of the event Calendar gives for a pick', () => {
  const SERIES = {
    rrule: 'FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261231T090000Z',
    exdates: ['2026-11-16T10:00:00'],
    overrides: [
      {
        recurrenceId: '2026-11-18T10:00:00',
        start: '2026-11-18T14:00:00',
        end: '2026-11-18T15:00:00',
        cancelled: false
      },
      {
        recurrenceId: '2026-11-23T10:00:00',
        start: '2026-11-23T10:00:00',
        end: '2026-11-23T11:00:00',
        cancelled: true
      }
    ]
  }

  it('reads the rule, the dates excluded and the occurrences changed', () => {
    expect(read({ ...RESULT, recurrence: SERIES }).recurrence).toEqual(SERIES)
  })

  it('reads an event of Calendar without recurrence as a one-off', () => {
    expect(read(RESULT).recurrence ?? null).toBeNull()
    expect(read({ ...RESULT, recurrence: null }).recurrence ?? null).toBeNull()
  })

  it('keeps the rest of the event as it was read before', () => {
    const { recurrence: _recurrence, ...meeting } = read({
      ...RESULT,
      recurrence: SERIES
    })

    expect(meeting).toEqual(RESULT)
  })

  it('reads a series with no date excluded and no occurrence changed', () => {
    const daily = { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }

    expect(read({ ...RESULT, recurrence: daily }).recurrence).toEqual(daily)
  })

  it.each([
    ['a string', 'FREQ=DAILY'],
    ['a number', 7],
    ['an array', [SERIES]],
    ['a series without a rule', { ...SERIES, rrule: undefined }],
    ['a series whose rule is no text', { ...SERIES, rrule: 42 }],
    ['a series whose rule is empty', { ...SERIES, rrule: '' }],
    ['a series whose exdates are no list', { ...SERIES, exdates: 'x' }],
    ['a series whose exdates hold a number', { ...SERIES, exdates: [3] }],
    ['a series whose overrides are no list', { ...SERIES, overrides: {} }],
    [
      'a series with an override that is no record',
      { ...SERIES, overrides: ['x'] }
    ],
    [
      'a series with an override without an id',
      {
        ...SERIES,
        overrides: [{ start: 'a', end: 'b', cancelled: false }]
      }
    ]
  ])('drops %s and keeps the event as a one-off', (_case, recurrence) => {
    const meeting = read({ ...RESULT, recurrence })

    expect(meeting.recurrence ?? null).toBeNull()
    expect(meeting).toMatchObject({ uid: 'uid-1', title: 'Sprint review' })
  })

  it('keeps at most a bounded number of dates excluded and of occurrences changed', () => {
    const many = {
      rrule: 'FREQ=DAILY',
      exdates: Array.from(
        { length: 5000 },
        (_, i) => `2027-01-01T10:${String(i)}`
      ),
      overrides: Array.from({ length: 5000 }, (_, i) => ({
        recurrenceId: `2027-01-01T10:${String(i)}`,
        start: '2027-01-01T10:00:00',
        end: '2027-01-01T11:00:00',
        cancelled: true
      }))
    }

    const { recurrence } = read({ ...RESULT, recurrence: many })

    expect(recurrence?.exdates.length ?? 0).toBeLessThan(5000)
    expect(recurrence?.overrides.length ?? 0).toBeLessThan(5000)
  })

  // The day of the i-th occurrence of a daily, as a local time
  const dayOf = (i: number): string =>
    new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 19)
  const change = (i: number): Record<string, unknown> => ({
    recurrenceId: dayOf(i),
    start: dayOf(i),
    end: dayOf(i),
    cancelled: true
  })
  const upTo = (n: number): number[] => Array.from({ length: n }, (_, i) => i)

  it.each([
    ['oldest first', false],
    ['latest first', true]
  ])(
    'keeps the LATEST dates excluded and occurrences changed past the bound, given %s',
    (_case, reversed) => {
      const order = (list: number[]): number[] =>
        reversed ? [...list].reverse() : list
      const { recurrence } = read({
        ...RESULT,
        recurrence: {
          rrule: 'FREQ=DAILY',
          exdates: order(upTo(5000)).map(dayOf),
          overrides: order(upTo(5000)).map(change)
        }
      })

      const kept = recurrence?.exdates ?? []
      const changed = (recurrence?.overrides ?? []).map(o => o.recurrenceId)
      expect(kept.length).toBeLessThan(5000)
      expect(changed.length).toBeLessThan(5000)
      // A coming cancellation is never lost to an old one
      expect(kept).toContain(dayOf(4999))
      expect(kept).not.toContain(dayOf(0))
      expect(changed).toContain(dayOf(4999))
      expect(changed).not.toContain(dayOf(0))
    }
  )

  it('drops a rule that is too long whole, and keeps the meeting as a one-off', () => {
    // Cut short, it would still be a rule, but not this one: it would never end
    const rrule = `FREQ=DAILY;X-FILL=${'a'.repeat(10_000)};COUNT=2`

    const meeting = read({
      ...RESULT,
      recurrence: { rrule, exdates: [], overrides: [] }
    })

    expect(meeting.recurrence ?? null).toBeNull()
    expect(meeting).toMatchObject({ uid: 'uid-1', title: 'Sprint review' })
  })

  it('keeps no rule that is far longer than any rule needs', () => {
    const rrule = `FREQ=DAILY;BYDAY=${'MO,'.repeat(10_000)}MO`

    const { recurrence } = read({
      ...RESULT,
      recurrence: { rrule, exdates: [], overrides: [] }
    })

    expect(recurrence?.rrule.length ?? 0).toBeLessThan(rrule.length)
  })

  // Until their page is open, Calendar may give the day alone (contract)
  it('reads an all-day start and end given as a date, or as midnight UTC', () => {
    const asDate = read({
      ...RESULT,
      allDay: true,
      start: '2026-11-09',
      end: '2026-11-10'
    })
    const asInstant = read({
      ...RESULT,
      allDay: true,
      start: '2026-11-09T00:00:00.000Z',
      end: '2026-11-10T00:00:00.000Z'
    })

    expect(Date.parse(asDate.start)).toBe(Date.UTC(2026, 10, 9))
    expect(Date.parse(asDate.end)).toBe(Date.UTC(2026, 10, 10))
    expect(Date.parse(asInstant.start)).toBe(Date.UTC(2026, 10, 9))
    expect(Date.parse(asInstant.end)).toBe(Date.UTC(2026, 10, 10))
  })

  it('reads an all-day series whose dates are given as dates', () => {
    const recurrence = {
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
      exdates: ['2026-11-16'],
      overrides: [
        {
          recurrenceId: '2026-11-23',
          start: '2026-11-24',
          end: '2026-11-25',
          cancelled: false
        }
      ]
    }

    expect(
      read({
        ...RESULT,
        allDay: true,
        start: '2026-11-09',
        end: '2026-11-10',
        recurrence
      }).recurrence
    ).toEqual(recurrence)
  })
})

/*
 * The text of the message of a series (Clément, 2026-12-03): every Matrix
 * client reads it, so it gives the day and hours of the occurrence on or
 * next, not those of the master, which may be months old. The meeting in the
 * key keeps the master's start and the recurrence. A series already over
 * gives the master's dates; a one-off is unchanged. `Date` is frozen at the
 * clock of the spec.
 */
describe('the message the room gets for a series', () => {
  const DAILY = { rrule: 'FREQ=DAILY', exdates: [], overrides: [] }
  /** A daily made in June, 09:00 – 10:00 in its zone. */
  const daily = (overrides: Partial<CreatedMeeting> = {}): CreatedMeeting =>
    aMeeting({
      start: '2026-06-01T09:00:00Z',
      end: '2026-06-01T10:00:00Z',
      timeZone: 'UTC',
      recurrence: DAILY,
      ...overrides
    })
  const clockAt = (iso: string): void => {
    jest.useFakeTimers({ now: new Date(iso) })
  }

  afterEach(() => {
    jest.useRealTimers()
  })

  it('gives the day of its next occurrence, not the day of its master', () => {
    clockAt('2026-11-25T12:00:00Z')

    const text = meetingMessageText(daily(), 'en', 'UTC')

    // Tomorrow, 26 November, 9:00 – 10:00
    expect(text).toContain('November')
    expect(text).toMatch(/\b26\b/)
    expect(text).toMatch(/\b9:00/)
    expect(text).toMatch(/\b10:00/)
    expect(text).not.toContain('June')
  })

  it('gives the occurrence that is on, not the next one', () => {
    clockAt('2026-11-25T09:30:00Z')

    const text = meetingMessageText(daily(), 'en', 'UTC')

    expect(text).toContain('November')
    expect(text).toMatch(/\b25\b/)
    expect(text).not.toMatch(/\b26\b/)
    expect(text).not.toContain('June')
  })

  it('names the day in the language of the user', () => {
    clockAt('2026-11-25T12:00:00Z')

    const text = meetingMessageText(daily(), 'fr', 'UTC')

    expect(text).toContain('novembre')
    expect(text).toMatch(/\b26\b/)
    expect(text).not.toContain('juin')
  })

  // 09:00 in Paris is 07:00Z in June (summer time), 08:00Z in November
  it('gives the hours of the occurrence in the zone of the meeting, across the change of time', () => {
    clockAt('2026-11-25T12:00:00Z')

    const text = meetingMessageText(
      daily({
        start: '2026-06-01T07:00:00Z',
        end: '2026-06-01T08:00:00Z',
        timeZone: 'Europe/Paris'
      }),
      'en',
      'America/New_York'
    )

    expect(text).toContain('November')
    expect(text).toMatch(/\b9:00/)
    expect(text).toMatch(/\bGMT\+1\b/)
    expect(text).not.toMatch(/GMT\+2/)
  })

  it('gives the dates of the master once the series is over', () => {
    clockAt('2026-11-25T12:00:00Z')

    const text = meetingMessageText(
      daily({
        recurrence: { rrule: 'FREQ=DAILY;COUNT=3', exdates: [], overrides: [] }
      }),
      'en',
      'UTC'
    )

    expect(text).toContain('June')
    expect(text).toMatch(/\b1\b/)
    expect(text).not.toContain('November')
  })

  it('gives the dates of a one-off, as before', () => {
    clockAt('2026-11-25T12:00:00Z')

    const text = meetingMessageText(
      aMeeting({
        start: '2026-06-01T09:00:00Z',
        end: '2026-06-01T10:00:00Z',
        timeZone: 'UTC'
      }),
      'en',
      'UTC'
    )

    expect(text).toContain('June')
    expect(text).not.toContain('November')
  })
})
