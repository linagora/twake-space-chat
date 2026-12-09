import { type Contact } from './contact'
import { type MeetingContent } from './extensions'
import {
  MAX_PREFILLED_ATTENDEES,
  meetingMessageText,
  meetingTile,
  meetingWhen,
  newEventUrl,
  pickAttendees,
  readCreatedMeeting,
  readMeetingContent,
  toMeetingContent,
  type CreatedMeeting,
  type MeetingAttendees
} from './meeting'
import { type Message } from './message'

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
 * The meeting a message carries (D769, updates D672): the sender writes it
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
  url: 'https://twake.test/calendar/events/uid-1',
  // Every attendee, the organizer too, as Calendar counts them (v2)
  attendees: [
    { email: 'alice@twake.test', name: 'Alice Martin' },
    { email: 'carol@twake.test', name: null }
  ]
}

/**
 * The meeting as a message carries it (meeting card v2, orchestrator,
 * 2026-11-20): its attendees by their Matrix id and their name, never their
 * address, which every member of the room would read.
 */
type AnnouncedMeeting = NonNullable<Message['calendarEvent']>

const ANNOUNCED: AnnouncedMeeting = {
  ...CREATED,
  attendees: [
    { userId: '@alice:twake.test', name: 'Alice Martin' },
    { userId: null, name: 'Carol' },
    { userId: null, name: null }
  ]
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
  url: 'https://twake.test/calendar/events/uid-1',
  attendees: [
    { user_id: '@alice:twake.test', name: 'Alice Martin' },
    { user_id: null, name: 'Carol' },
    { user_id: null, name: null }
  ]
}

/** The key with these attendees, read back. */
const attendeesRead = (
  attendees: unknown
): AnnouncedMeeting['attendees'] | undefined =>
  readMeetingContent({ ...CONTENT, attendees })?.attendees

describe('the meeting a message carries', () => {
  it('is written with the names of the key of the message', () => {
    expect(toMeetingContent(ANNOUNCED)).toEqual(CONTENT)
  })

  it('is read back as the meeting that was sent', () => {
    expect(readMeetingContent(toMeetingContent(ANNOUNCED))).toEqual(ANNOUNCED)
  })

  it('is read back for an all-day meeting without links', () => {
    const allDay: AnnouncedMeeting = {
      ...ANNOUNCED,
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
    ).toEqual({ ...ANNOUNCED, videoConferenceUrl: null, url: null })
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
      url: null,
      attendees: []
    })
  })

  // A message sent before the attendees were carried (D769, v1)
  it('reads a key without attendees as a meeting nobody is listed in', () => {
    const { attendees: _attendees, ...v1 } = CONTENT

    expect(readMeetingContent(v1)).toEqual({ ...ANNOUNCED, attendees: [] })
  })

  it.each([
    ['a text', '@alice:twake.test'],
    ['a record', { user_id: '@alice:twake.test', name: 'Alice' }],
    ['nothing', null]
  ])('reads attendees given as %s as nobody', (_case, attendees) => {
    expect(attendeesRead(attendees)).toEqual([])
  })

  // Any member can send the key: a list is no wall of avatars in the room
  it('keeps at most 100 attendees of the key, the first ones', () => {
    const many = Array.from({ length: 150 }, (_, i) => ({
      user_id: `@u${String(i)}:twake.test`,
      name: null
    }))

    const attendees = attendeesRead(many)

    expect(attendees).toHaveLength(100)
    expect(attendees?.[0]).toEqual({ userId: '@u0:twake.test', name: null })
  })

  it.each([
    ['an address', 'alice@twake.test'],
    ['an id without its server', '@alice'],
    ['an id without its @', 'alice:twake.test'],
    ['an empty id', ''],
    ['a number', 42]
  ])('keeps an attendee whose id is %s, without that id', (_case, userId) => {
    expect(
      attendeesRead([
        { user_id: userId, name: 'Alice Martin' },
        { user_id: '@bob:twake.test', name: null }
      ])
    ).toEqual([
      { userId: null, name: 'Alice Martin' },
      { userId: '@bob:twake.test', name: null }
    ])
  })

  it('keeps the id of a server with its port', () => {
    expect(
      attendeesRead([{ user_id: '@bob:twake.test:8448', name: null }])
    ).toEqual([{ userId: '@bob:twake.test:8448', name: null }])
  })

  // Counted, drawn as a generic avatar: the count stays Calendar's
  it('keeps an attendee with neither id nor name, and reads a name that is no text as none', () => {
    expect(attendeesRead([{}, { user_id: null, name: 7 }])).toEqual([
      { userId: null, name: null },
      { userId: null, name: null }
    ])
  })

  it('drops an attendee that is no record', () => {
    expect(
      attendeesRead([
        '@dan:twake.test',
        null,
        3,
        { user_id: null, name: 'Carol' }
      ])
    ).toEqual([{ userId: null, name: 'Carol' }])
  })

  // A key written by another client, or by a draft of v2, with addresses
  it('reads no address from the key, whatever it holds', () => {
    const attendees = attendeesRead([
      { email: 'alice@twake.test', name: 'Alice Martin' },
      { user_id: '@bob:twake.test', email: 'bob@twake.test', name: null },
      { user_id: null, name: 'carol@twake.test' }
    ])

    expect(attendees).toEqual([
      { userId: null, name: 'Alice Martin' },
      { userId: '@bob:twake.test', name: null },
      { userId: null, name: null }
    ])
  })

  it('writes no address in the key', () => {
    const content = toMeetingContent(ANNOUNCED)

    expect(content.attendees).toEqual(CONTENT.attendees)
    expect(JSON.stringify(content)).not.toMatch(/[^"@\s]+@[^"@\s]+/)
  })
})

/*
 * The attendees Calendar gives back with the event it created (CREATE
 * intent, contract of 2026-11-20: `attendees: { email, name | null }[]`,
 * every attendee, the organizer too). Read as untrusted, as the rest.
 */
describe('the attendees of the meeting Calendar created', () => {
  /** What the intent gives back, with these attendees. */
  const created = (attendees: unknown): Record<string, unknown> => ({
    uid: 'uid-1',
    title: 'Sprint review',
    start: '2026-11-12T09:00:00Z',
    end: '2026-11-12T10:00:00Z',
    allDay: false,
    timeZone: 'Europe/Paris',
    videoConferenceUrl: null,
    url: null,
    attendees
  })

  it('keeps every attendee, with their name or none', () => {
    expect(
      readCreatedMeeting(
        created([
          { email: 'alice@twake.test', name: 'Alice Martin' },
          { email: 'carol@twake.test', name: null }
        ])
      )?.attendees
    ).toEqual([
      { email: 'alice@twake.test', name: 'Alice Martin' },
      { email: 'carol@twake.test', name: null }
    ])
  })

  it('reads an event without attendees as nobody listed', () => {
    const { attendees: _attendees, ...withoutAttendees } = created([])

    expect(readCreatedMeeting(withoutAttendees)?.attendees).toEqual([])
  })

  it.each([
    ['no list', 'alice@twake.test'],
    ['a record', { email: 'alice@twake.test' }],
    ['nothing', null]
  ])('reads attendees given as %s as nobody', (_case, attendees) => {
    expect(readCreatedMeeting(created(attendees))?.attendees).toEqual([])
  })

  it.each([
    ['no address', { name: 'Bob' }],
    ['an address that is no text', { email: 42, name: 'Bob' }],
    ['an empty address', { email: '', name: 'Bob' }],
    ['no record', 'bob@twake.test'],
    ['nothing', null]
  ])('drops an attendee with %s, keeps the others', (_case, attendee) => {
    expect(
      readCreatedMeeting(
        created([attendee, { email: 'carol@twake.test', name: null }])
      )?.attendees
    ).toEqual([{ email: 'carol@twake.test', name: null }])
  })

  it('reads a name that is no text as no name', () => {
    expect(
      readCreatedMeeting(created([{ email: 'carol@twake.test', name: 7 }]))
        ?.attendees
    ).toEqual([{ email: 'carol@twake.test', name: null }])
  })

  // Any client can send the key: a list is no wall of avatars in the room
  it('keeps at most 100 attendees, the first ones', () => {
    const many = Array.from({ length: 150 }, (_, i) => ({
      email: `u${String(i)}@twake.test`,
      name: null
    }))

    const attendees = readCreatedMeeting(created(many))?.attendees

    expect(attendees).toHaveLength(100)
    expect(attendees?.[0]).toEqual({ email: 'u0@twake.test', name: null })
  })
})

/*
 * The date and hours of a meeting, one line, in the text of the message (in
 * the zone of the meeting). The card says it in its own short words, in the
 * zone of the reader (design « B modified », meetingCardWhen.spec.ts).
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

  // The text of the other clients stays the v1 text: no list of addresses
  it('leaves the attendees out of the text of the message', () => {
    const text = meetingMessageText(CREATED, 'en', 'UTC')

    expect(text).toBe(
      meetingMessageText({ ...CREATED, attendees: [] }, 'en', 'UTC')
    )
    expect(text).not.toMatch(/alice@|carol@|Alice Martin/)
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

/*
 * The date tile of a meeting in the « Meetings » of a room (lot 3): the
 * short month and the day it starts, for the reader; an all-day meeting is
 * the same day everywhere.
 */
describe('the date tile of a meeting', () => {
  // 23:30 UTC on 31 January: already 1 February in Tokyo
  const lateEvening = {
    start: '2099-01-31T23:30:00.000Z',
    allDay: false
  }

  it('gives the short month and the day it starts', () => {
    expect(meetingTile(lateEvening, 'en', 'UTC')).toEqual({
      month: 'Jan',
      day: '31'
    })
  })

  it('gives the month and the day in the zone of the reader', () => {
    expect(meetingTile(lateEvening, 'en', 'Asia/Tokyo')).toEqual({
      month: 'Feb',
      day: '1'
    })
  })

  it('gives the same day of an all-day meeting in any zone', () => {
    const allDay = { start: '2099-01-05T00:00:00.000Z', allDay: true }

    for (const zone of ['America/New_York', 'Asia/Tokyo', 'UTC']) {
      expect(meetingTile(allDay, 'en', zone)).toEqual({
        month: 'Jan',
        day: '5'
      })
    }
  })

  it('names the month in the language of the reader', () => {
    expect(meetingTile(lateEvening, 'fr', 'UTC').month).toBe('janv.')
  })
})

/*
 * A series picked in Twake Calendar (Clément, 2026-12-03) goes to the room as
 * a card whose key carries its recurrence: the rule, the dates excluded and
 * the occurrences changed (`recurrence_id`, as the key is written in snake
 * case). Read as untrusted, since any member can send the key; a key without
 * it (the cards of before) is a meeting that happens once.
 */
describe('the recurrence a message carries', () => {
  const SERIES: NonNullable<AnnouncedMeeting['recurrence']> = {
    rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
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
  const SERIES_KEY = {
    rrule: 'FREQ=WEEKLY;BYDAY=MO,WE',
    exdates: ['2026-11-16T10:00:00'],
    overrides: [
      {
        recurrence_id: '2026-11-18T10:00:00',
        start: '2026-11-18T14:00:00',
        end: '2026-11-18T15:00:00',
        cancelled: false
      },
      {
        recurrence_id: '2026-11-23T10:00:00',
        start: '2026-11-23T10:00:00',
        end: '2026-11-23T11:00:00',
        cancelled: true
      }
    ]
  }
  const series: AnnouncedMeeting = { ...ANNOUNCED, recurrence: SERIES }
  const keyWith = (recurrence: unknown): unknown => ({
    ...CONTENT,
    recurrence
  })
  const recurrenceRead = (recurrence: unknown): unknown =>
    readMeetingContent(keyWith(recurrence))?.recurrence ?? null

  it('is written under the key, its occurrences changed by `recurrence_id`', () => {
    expect(toMeetingContent(series)).toEqual({
      ...CONTENT,
      recurrence: SERIES_KEY
    })
  })

  it('is read back as the series that was sent', () => {
    expect(readMeetingContent(toMeetingContent(series))).toEqual(series)
  })

  it('writes no recurrence for a meeting that happens once', () => {
    for (const once of [ANNOUNCED, { ...ANNOUNCED, recurrence: null }]) {
      expect(toMeetingContent(once).recurrence ?? null).toBeNull()
    }
  })

  it('reads a key without recurrence, as the cards of before, as a one-off', () => {
    const meeting = readMeetingContent(CONTENT)

    expect(meeting).toEqual(ANNOUNCED)
    expect(meeting?.recurrence ?? null).toBeNull()
  })

  it('reads a null recurrence as a one-off', () => {
    expect(recurrenceRead(null)).toBeNull()
  })

  it('reads an all-day series whose exceptions are dates', () => {
    const allDay = {
      ...ANNOUNCED,
      start: '2026-11-09T00:00:00.000Z',
      end: '2026-11-10T00:00:00.000Z',
      allDay: true,
      recurrence: {
        rrule: 'FREQ=DAILY;COUNT=5',
        exdates: ['2026-11-11'],
        overrides: [
          {
            recurrenceId: '2026-11-12',
            start: '2026-11-13',
            end: '2026-11-14',
            cancelled: false
          }
        ]
      }
    }

    expect(readMeetingContent(toMeetingContent(allDay))).toEqual(allDay)
  })

  it('reads an all-day start and end as midnight UTC or as a date', () => {
    const asDate = readMeetingContent({
      ...CONTENT,
      all_day: true,
      start: '2026-11-09',
      end: '2026-11-10'
    })

    expect(Date.parse(asDate?.start ?? '')).toBe(Date.UTC(2026, 10, 9))
    expect(Date.parse(asDate?.end ?? '')).toBe(Date.UTC(2026, 10, 10))
  })

  it.each([
    ['a string', 'FREQ=DAILY'],
    ['a number', 7],
    ['an array', [SERIES_KEY]],
    ['a rule that is no text', { ...SERIES_KEY, rrule: 3 }],
    ['an empty rule', { ...SERIES_KEY, rrule: '' }],
    ['no rule', { exdates: [], overrides: [] }],
    ['exdates that are no list', { ...SERIES_KEY, exdates: 'x' }],
    ['an exdate that is no text', { ...SERIES_KEY, exdates: [1] }],
    ['overrides that are no list', { ...SERIES_KEY, overrides: 'x' }],
    ['an override that is no record', { ...SERIES_KEY, overrides: [null] }],
    [
      'an override without its `recurrence_id`',
      { ...SERIES_KEY, overrides: [{ start: 'a', end: 'b', cancelled: true }] }
    ],
    [
      'an override whose `cancelled` is no boolean',
      {
        ...SERIES_KEY,
        overrides: [{ ...SERIES_KEY.overrides[0], cancelled: 'yes' }]
      }
    ]
  ])('drops %s and keeps the meeting as a one-off', (_case, recurrence) => {
    const meeting = readMeetingContent(keyWith(recurrence))

    expect(meeting?.recurrence ?? null).toBeNull()
    expect(meeting).toMatchObject({ uid: 'uid-1', title: 'Sprint review' })
  })

  it('keeps at most a bounded number of dates excluded and occurrences changed', () => {
    const recurrence = readMeetingContent(
      keyWith({
        rrule: 'FREQ=DAILY',
        exdates: Array.from({ length: 5000 }, () => '2027-01-01T10:00:00'),
        overrides: Array.from({ length: 5000 }, () => ({
          ...SERIES_KEY.overrides[0]
        }))
      })
    )?.recurrence

    expect(recurrence?.exdates.length ?? 0).toBeLessThan(5000)
    expect(recurrence?.overrides.length ?? 0).toBeLessThan(5000)
  })

  const dayOf = (i: number): string =>
    new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 19)
  const changeKey = (i: number): Record<string, unknown> => ({
    recurrence_id: dayOf(i),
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
      const recurrence = readMeetingContent(
        keyWith({
          rrule: 'FREQ=DAILY',
          exdates: order(upTo(5000)).map(dayOf),
          overrides: order(upTo(5000)).map(changeKey)
        })
      )?.recurrence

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

    const meeting = readMeetingContent(
      keyWith({ rrule, exdates: [], overrides: [] })
    )

    expect(meeting?.recurrence ?? null).toBeNull()
    expect(meeting).toMatchObject({ uid: 'uid-1', title: 'Sprint review' })
  })

  it('keeps no rule far longer than any rule needs', () => {
    const rrule = `FREQ=DAILY;BYDAY=${'MO,'.repeat(10_000)}MO`

    const recurrence = readMeetingContent(
      keyWith({ rrule, exdates: [], overrides: [] })
    )?.recurrence

    expect(recurrence?.rrule.length ?? 0).toBeLessThan(rrule.length)
  })
})
