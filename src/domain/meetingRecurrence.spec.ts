import { type AnnouncedMeeting } from './meeting'
import { occurrenceAt } from './meetingRecurrence'

const PARIS = 'Europe/Paris'

const MASTER = {
  start: '2026-01-05T09:00:00Z',
  end: '2026-01-05T10:00:00Z'
}

interface Override {
  recurrenceId: string
  start: string
  end: string
  cancelled: boolean
}

interface Seed {
  rrule: string
  exdates?: string[]
  overrides?: Override[]
  start?: string
  end?: string
  timeZone?: string
  allDay?: boolean
}

function series({
  rrule,
  exdates = [],
  overrides = [],
  start = MASTER.start,
  end = MASTER.end,
  timeZone = PARIS,
  allDay = false
}: Seed): AnnouncedMeeting {
  return {
    uid: 'uid-series',
    title: 'Daily',
    start,
    end,
    allDay,
    timeZone,
    videoConferenceUrl: null,
    url: null,
    attendees: [],
    recurrence: { rrule, exdates, overrides }
  }
}

const oneOff = (recurrence?: null): AnnouncedMeeting => ({
  ...series({ rrule: 'FREQ=DAILY' }),
  recurrence
})

function windowAt(
  meeting: AnnouncedMeeting,
  now: string
): { start: string; end: string } | null {
  const found = occurrenceAt(meeting, Date.parse(now))
  return (
    found && {
      start: new Date(found.start).toISOString(),
      end: new Date(found.end).toISOString()
    }
  )
}

const iso = (value: string): string => new Date(value).toISOString()
const slot = (start: string, end: string): { start: string; end: string } => ({
  start: iso(start),
  end: iso(end)
})

describe('a meeting that is no series', () => {
  it.each([
    ['without recurrence', undefined],
    ['with a null recurrence', null]
  ])('is its own occurrence until it ends, %s', (_case, recurrence) => {
    const meeting = oneOff(recurrence)

    expect(windowAt(meeting, '2026-01-01T00:00:00Z')).toEqual(
      slot(MASTER.start, MASTER.end)
    )
    expect(windowAt(meeting, '2026-01-05T09:30:00Z')).toEqual(
      slot(MASTER.start, MASTER.end)
    )
  })

  it('has no occurrence once it has ended, at its very end too', () => {
    const meeting = oneOff()

    expect(windowAt(meeting, '2026-01-05T10:00:00Z')).toBeNull()
    expect(windowAt(meeting, '2026-02-01T00:00:00Z')).toBeNull()
  })
})

describe('a daily meeting', () => {
  const daily = series({ rrule: 'FREQ=DAILY' })

  it('is its master before the master has started', () => {
    expect(windowAt(daily, '2025-12-01T00:00:00Z')).toEqual(
      slot(MASTER.start, MASTER.end)
    )
  })

  it('gives the next occurrence, months after its master', () => {
    expect(windowAt(daily, '2026-03-10T12:00:00Z')).toEqual(
      slot('2026-03-11T10:00:00+01:00', '2026-03-11T11:00:00+01:00')
    )
  })

  it('gives the occurrence that is on until it ends', () => {
    expect(windowAt(daily, '2026-01-20T09:30:00Z')).toEqual(
      slot('2026-01-20T09:00:00Z', '2026-01-20T10:00:00Z')
    )
    expect(windowAt(daily, '2026-01-20T09:00:00Z')).toEqual(
      slot('2026-01-20T09:00:00Z', '2026-01-20T10:00:00Z')
    )
  })

  it('goes on to the next day at the very end of the occurrence', () => {
    expect(windowAt(daily, '2026-01-20T10:00:00Z')).toEqual(
      slot('2026-01-21T09:00:00Z', '2026-01-21T10:00:00Z')
    )
  })

  it('keeps the length of the master', () => {
    const long = series({
      rrule: 'FREQ=DAILY',
      end: '2026-01-05T11:30:00Z'
    })

    expect(windowAt(long, '2026-01-20T12:00:00Z')).toEqual(
      slot('2026-01-21T09:00:00Z', '2026-01-21T11:30:00Z')
    )
  })
})

describe('a weekly meeting', () => {
  it('gives the next day of its BYDAY list', () => {
    const weekly = series({ rrule: 'FREQ=WEEKLY;BYDAY=MO,WE' })

    expect(windowAt(weekly, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-07T09:00:00Z', '2026-01-07T10:00:00Z')
    )
    expect(windowAt(weekly, '2026-01-07T12:00:00Z')).toEqual(
      slot('2026-01-12T09:00:00Z', '2026-01-12T10:00:00Z')
    )
  })

  it.each([
    ['a weekly rule of the five days', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'],
    ['a daily rule limited to the five days', 'FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR']
  ])('skips the weekend with %s', (_case, rrule) => {
    const weekdays = series({ rrule })

    expect(windowAt(weekdays, '2026-01-09T12:00:00Z')).toEqual(
      slot('2026-01-12T09:00:00Z', '2026-01-12T10:00:00Z')
    )
  })

  it('keeps one week out of two with INTERVAL=2', () => {
    const fortnight = series({ rrule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=MO' })

    expect(windowAt(fortnight, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-19T09:00:00Z', '2026-01-19T10:00:00Z')
    )
  })
})

describe('a monthly meeting', () => {
  it('gives the nth weekday of the month (BYDAY with BYSETPOS)', () => {
    const second = series({
      rrule: 'FREQ=MONTHLY;BYDAY=TU;BYSETPOS=2',
      start: '2026-01-13T09:00:00Z',
      end: '2026-01-13T10:00:00Z'
    })

    expect(windowAt(second, '2026-01-14T00:00:00Z')).toEqual(
      slot('2026-02-10T09:00:00Z', '2026-02-10T10:00:00Z')
    )
  })

  it('gives the last weekday of the month (BYSETPOS=-1)', () => {
    const last = series({
      rrule: 'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1',
      start: '2026-01-30T09:00:00Z',
      end: '2026-01-30T10:00:00Z'
    })

    expect(windowAt(last, '2026-03-01T00:00:00Z')).toEqual(
      slot('2026-03-31T08:00:00Z', '2026-03-31T09:00:00Z')
    )
  })
})

describe('the end of a series', () => {
  it('keeps INTERVAL: every third day', () => {
    const third = series({ rrule: 'FREQ=DAILY;INTERVAL=3' })

    expect(windowAt(third, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
  })

  it('stops after COUNT occurrences, the master being the first', () => {
    const three = series({ rrule: 'FREQ=DAILY;COUNT=3' })

    expect(windowAt(three, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-07T09:00:00Z', '2026-01-07T10:00:00Z')
    )
    expect(windowAt(three, '2026-01-07T09:30:00Z')).toEqual(
      slot('2026-01-07T09:00:00Z', '2026-01-07T10:00:00Z')
    )
    expect(windowAt(three, '2026-01-07T10:00:00Z')).toBeNull()
    expect(windowAt(three, '2026-02-01T00:00:00Z')).toBeNull()
  })

  it('stops at UNTIL, the last occurrence allowed', () => {
    const until = series({ rrule: 'FREQ=DAILY;UNTIL=20260107T090000Z' })

    expect(windowAt(until, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-07T09:00:00Z', '2026-01-07T10:00:00Z')
    )
    expect(windowAt(until, '2026-01-07T10:30:00Z')).toBeNull()
  })
})

describe('the exceptions of a series', () => {
  const daily = (
    exdates: string[] = [],
    overrides: Override[] = []
  ): AnnouncedMeeting => series({ rrule: 'FREQ=DAILY', exdates, overrides })

  it('skips an excluded date', () => {
    const meeting = daily(['2026-01-07T10:00:00'])

    expect(windowAt(meeting, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
  })

  it('skips an occurrence cancelled', () => {
    const meeting = daily(
      [],
      [
        {
          recurrenceId: '2026-01-07T10:00:00',
          start: '2026-01-07T10:00:00',
          end: '2026-01-07T11:00:00',
          cancelled: true
        }
      ]
    )

    expect(windowAt(meeting, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
  })

  const MOVED: Override = {
    recurrenceId: '2026-01-07T10:00:00',
    start: '2026-01-07T15:00:00',
    end: '2026-01-07T16:00:00',
    cancelled: false
  }

  it('gives an occurrence moved at its new hours', () => {
    expect(windowAt(daily([], [MOVED]), '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-07T14:00:00Z', '2026-01-07T15:00:00Z')
    )
  })

  it('gives the moved occurrence while the first slot is over but not the new one', () => {
    expect(windowAt(daily([], [MOVED]), '2026-01-07T11:00:00Z')).toEqual(
      slot('2026-01-07T14:00:00Z', '2026-01-07T15:00:00Z')
    )
  })

  it('gives the moved occurrence while it is on, and the next day after it', () => {
    expect(windowAt(daily([], [MOVED]), '2026-01-07T14:30:00Z')).toEqual(
      slot('2026-01-07T14:00:00Z', '2026-01-07T15:00:00Z')
    )
    expect(windowAt(daily([], [MOVED]), '2026-01-07T15:00:00Z')).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
  })

  it('has no occurrence when every one left is cancelled', () => {
    const meeting = series({
      rrule: 'FREQ=DAILY;COUNT=2',
      overrides: [
        {
          recurrenceId: '2026-01-06T10:00:00',
          start: '2026-01-06T10:00:00',
          end: '2026-01-06T11:00:00',
          cancelled: true
        }
      ]
    })

    expect(windowAt(meeting, '2026-01-05T10:00:00Z')).toBeNull()
  })
})

describe('the hours of a series across the changes of time', () => {
  const everyDay = series({ rrule: 'FREQ=DAILY' })

  it('keeps 10:00 in Paris once summer time starts', () => {
    expect(windowAt(everyDay, '2026-03-30T00:00:00Z')).toEqual(
      slot('2026-03-30T08:00:00Z', '2026-03-30T09:00:00Z')
    )
  })

  it('keeps 10:00 in Paris once summer time ends', () => {
    expect(windowAt(everyDay, '2026-10-26T00:00:00Z')).toEqual(
      slot('2026-10-26T09:00:00Z', '2026-10-26T10:00:00Z')
    )
  })

  it('keeps a moved occurrence and an exception on the local hour too', () => {
    const meeting = series({
      rrule: 'FREQ=DAILY',
      exdates: ['2026-03-30T10:00:00']
    })

    expect(windowAt(meeting, '2026-03-30T00:00:00Z')).toEqual(
      slot('2026-03-31T08:00:00Z', '2026-03-31T09:00:00Z')
    )
  })

  it.each(['UTC', 'America/New_York', 'Pacific/Auckland', 'Asia/Kolkata'])(
    'gives the same instants to a reader in %s',
    zone => {
      const before = process.env.TZ
      process.env.TZ = zone
      try {
        expect(windowAt(everyDay, '2026-03-30T00:00:00Z')).toEqual(
          slot('2026-03-30T08:00:00Z', '2026-03-30T09:00:00Z')
        )
        expect(windowAt(everyDay, '2026-10-26T00:00:00Z')).toEqual(
          slot('2026-10-26T09:00:00Z', '2026-10-26T10:00:00Z')
        )
      } finally {
        process.env.TZ = before
      }
    }
  )
})

describe('an all-day series', () => {
  const DAY = {
    start: '2026-01-05T00:00:00.000Z',
    end: '2026-01-06T00:00:00.000Z',
    allDay: true
  }

  it('gives the day itself at noon, its end excluded', () => {
    const daily = series({ rrule: 'FREQ=DAILY', ...DAY })

    expect(windowAt(daily, '2026-01-10T12:00:00Z')).toEqual(
      slot('2026-01-10T00:00:00Z', '2026-01-11T00:00:00Z')
    )
  })

  it('gives the day itself while it is on', () => {
    const daily = series({ rrule: 'FREQ=DAILY', ...DAY })

    expect(windowAt(daily, '2026-01-06T00:00:00Z')).toEqual(
      slot('2026-01-06T00:00:00Z', '2026-01-07T00:00:00Z')
    )
  })

  it('reads the master given as dates, YYYY-MM-DD', () => {
    const daily = series({
      rrule: 'FREQ=DAILY',
      start: '2026-01-05',
      end: '2026-01-06',
      allDay: true
    })

    expect(windowAt(daily, '2026-01-10T12:00:00Z')).toEqual(
      slot('2026-01-10T00:00:00Z', '2026-01-11T00:00:00Z')
    )
  })

  it('skips an excluded day and a cancelled one, given as dates', () => {
    const meeting = series({
      rrule: 'FREQ=DAILY',
      ...DAY,
      exdates: ['2026-01-07'],
      overrides: [
        {
          recurrenceId: '2026-01-08',
          start: '2026-01-08',
          end: '2026-01-09',
          cancelled: true
        }
      ]
    })

    expect(windowAt(meeting, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-06T00:00:00Z', '2026-01-07T00:00:00Z')
    )
    expect(windowAt(meeting, '2026-01-07T00:00:00Z')).toEqual(
      slot('2026-01-09T00:00:00Z', '2026-01-10T00:00:00Z')
    )
  })

  it('gives a day moved, given as dates', () => {
    const meeting = series({
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
      ...DAY,
      overrides: [
        {
          recurrenceId: '2026-01-12',
          start: '2026-01-14',
          end: '2026-01-15',
          cancelled: false
        }
      ]
    })

    expect(windowAt(meeting, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-14T00:00:00Z', '2026-01-15T00:00:00Z')
    )
  })

  it('keeps the days of a master that lasts two days', () => {
    const meeting = series({
      rrule: 'FREQ=WEEKLY;BYDAY=MO',
      start: '2026-01-05T00:00:00.000Z',
      end: '2026-01-07T00:00:00.000Z',
      allDay: true
    })

    expect(windowAt(meeting, '2026-01-08T00:00:00Z')).toEqual(
      slot('2026-01-12T00:00:00Z', '2026-01-14T00:00:00Z')
    )
  })

  it('is the same for a reader west of UTC', () => {
    const before = process.env.TZ
    process.env.TZ = 'America/Los_Angeles'
    try {
      const daily = series({ rrule: 'FREQ=DAILY', ...DAY })

      expect(windowAt(daily, '2026-01-10T12:00:00Z')).toEqual(
        slot('2026-01-10T00:00:00Z', '2026-01-11T00:00:00Z')
      )
    } finally {
      process.env.TZ = before
    }
  })
})

describe('a rule Chat does not support', () => {
  it.each([
    ['every hour', 'FREQ=HOURLY'],
    ['every second', 'FREQ=SECONDLY'],
    ['a daily rule at given hours', 'FREQ=DAILY;BYHOUR=9,15'],
    ['a yearly rule by week number', 'FREQ=YEARLY;BYWEEKNO=20'],
    ['a yearly rule by day of the year', 'FREQ=YEARLY;BYYEARDAY=100']
  ])('is its master alone, until it ends, for %s', (_case, rrule) => {
    const meeting = series({ rrule })

    expect(windowAt(meeting, '2026-01-01T00:00:00Z')).toEqual(
      slot(MASTER.start, MASTER.end)
    )
    expect(windowAt(meeting, '2026-01-05T09:30:00Z')).toEqual(
      slot(MASTER.start, MASTER.end)
    )
    expect(windowAt(meeting, '2026-01-05T10:00:00Z')).toBeNull()
    expect(windowAt(meeting, '2026-06-01T00:00:00Z')).toBeNull()
  })
})

describe('a rule that cannot be read', () => {
  it.each([
    ['COUNT with UNTIL', 'FREQ=DAILY;COUNT=3;UNTIL=20260301'],
    ['an ordinal BYDAY on DAILY', 'FREQ=DAILY;BYDAY=2MO'],
    ['an ordinal BYDAY on WEEKLY', 'FREQ=WEEKLY;BYDAY=-1FR'],
    ['BYMONTHDAY on WEEKLY', 'FREQ=WEEKLY;BYMONTHDAY=15'],
    ['a repeated FREQ', 'FREQ=DAILY;FREQ=WEEKLY'],
    ['a repeated COUNT', 'FREQ=DAILY;COUNT=3;COUNT=5'],
    ['an unknown key', 'FREQ=DAILY;X-FOO=1'],
    ['no FREQ', 'INTERVAL=2;COUNT=5'],
    ['INTERVAL=0', 'FREQ=DAILY;INTERVAL=0'],
    ['COUNT=0', 'FREQ=DAILY;COUNT=0'],
    ['BYMONTH=0', 'FREQ=YEARLY;BYMONTH=0'],
    ['BYMONTH=13', 'FREQ=YEARLY;BYMONTH=13'],
    ['BYMONTHDAY=0', 'FREQ=MONTHLY;BYMONTHDAY=0'],
    ['BYMONTHDAY=32', 'FREQ=MONTHLY;BYMONTHDAY=32'],
    ['BYMONTHDAY=-32', 'FREQ=MONTHLY;BYMONTHDAY=-32'],
    ['BYDAY=XX', 'FREQ=WEEKLY;BYDAY=XX'],
    ['BYDAY=0MO', 'FREQ=MONTHLY;BYDAY=0MO'],
    ['BYDAY=54MO', 'FREQ=YEARLY;BYDAY=54MO'],
    ['BYSETPOS=0', 'FREQ=MONTHLY;BYDAY=MO;BYSETPOS=0'],
    ['a part without value', 'FREQ=DAILY;COUNT'],
    ['a list far too long', `FREQ=MONTHLY;BYMONTHDAY=${'1,'.repeat(500)}1`]
  ])('is the master alone for %s', (_case, rrule) => {
    const meeting = series({ rrule })

    expect(windowAt(meeting, '2026-01-01T00:00:00Z')).toEqual(
      slot(MASTER.start, MASTER.end)
    )
    expect(windowAt(meeting, '2026-01-05T09:30:00Z')).toEqual(
      slot(MASTER.start, MASTER.end)
    )
    expect(windowAt(meeting, '2026-01-05T10:00:00Z')).toBeNull()
    expect(windowAt(meeting, '2026-01-06T08:00:00Z')).toBeNull()
    expect(windowAt(meeting, '2026-02-02T08:00:00Z')).toBeNull()
  })
})

describe('UNTIL', () => {
  const lastDay = (
    rrule: string,
    start = MASTER.start,
    end = MASTER.end
  ): (string | null)[] => {
    const meeting = series({ rrule, start, end })
    return ['2026-01-10', '2026-01-11'].map(
      day => windowAt(meeting, `${day}T00:00:00Z`)?.start ?? null
    )
  }

  it.each([
    ['a date alone', 'FREQ=DAILY;UNTIL=20260110', '2026-01-10T09:00:00.000Z'],
    [
      'the very start of the occurrence, in UTC',
      'FREQ=DAILY;UNTIL=20260110T090000Z',
      '2026-01-10T09:00:00.000Z'
    ],
    [
      'the very start of the occurrence, as a local time',
      'FREQ=DAILY;UNTIL=20260110T100000',
      '2026-01-10T09:00:00.000Z'
    ],
    [
      'one second before the occurrence, in UTC',
      'FREQ=DAILY;UNTIL=20260110T085959Z',
      null
    ],
    [
      'one second before the occurrence, as a local time',
      'FREQ=DAILY;UNTIL=20260110T095959',
      null
    ]
  ])('includes the occurrence at %s, and none after', (_case, rrule, last) => {
    expect(lastDay(rrule)[0] ?? null).toBe(last)
    expect(lastDay(rrule)[1]).toBeNull()
  })

  it('lasts to the end of that day for an occurrence late in the evening', () => {
    const late = lastDay(
      'FREQ=DAILY;UNTIL=20260110',
      '2026-01-05T22:30:00Z',
      '2026-01-05T23:00:00Z'
    )

    expect(late).toEqual(['2026-01-10T22:30:00.000Z', null])
  })

  it('lasts to the end of that day for an all-day series', () => {
    const meeting = series({
      rrule: 'FREQ=DAILY;UNTIL=20260110',
      allDay: true,
      start: '2026-01-05T00:00:00Z',
      end: '2026-01-06T00:00:00Z'
    })

    expect(windowAt(meeting, '2026-01-10T00:00:00Z')?.start).toBe(
      iso('2026-01-10T00:00:00Z')
    )
    expect(windowAt(meeting, '2026-01-11T00:00:00Z')).toBeNull()
  })
})

describe('the change of time in several zones', () => {
  const HOUR = 3_600_000
  const at = (text: string): number => Date.parse(text)
  const after = (text: string): string =>
    new Date(at(text) + HOUR).toISOString()

  it.each([
    [
      'a gap in Paris (02:30 does not exist: 03:30 CEST)',
      PARIS,
      '2026-01-05T01:30:00Z',
      '2026-03-29T01:30:00Z',
      '2026-03-30T00:30:00Z'
    ],
    [
      'an overlap in Paris (02:30 twice: the first, CEST)',
      PARIS,
      '2026-01-05T01:30:00Z',
      '2026-10-25T00:30:00Z',
      '2026-10-26T01:30:00Z'
    ],
    [
      'a gap in New York (02:30 on 8 March: the offset of EST)',
      'America/New_York',
      '2026-01-05T07:30:00Z',
      '2026-03-08T07:30:00Z',
      '2026-03-09T06:30:00Z'
    ],
    [
      'an overlap in New York (01:30 twice on 1 November: the first, EDT)',
      'America/New_York',
      '2026-01-05T06:30:00Z',
      '2026-11-01T05:30:00Z',
      '2026-11-02T06:30:00Z'
    ]
  ])('keeps the local hour across %s', (_case, timeZone, master, day, next) => {
    const meeting = series({
      rrule: 'FREQ=DAILY',
      timeZone,
      start: master,
      end: after(master)
    })
    const eve = new Date(at(day) - 12 * HOUR).toISOString()

    expect(windowAt(meeting, eve)).toEqual(slot(day, after(day)))
    expect(windowAt(meeting, new Date(at(day) + 1).toISOString())).toEqual(
      slot(day, after(day))
    )
    expect(windowAt(meeting, after(day))).toEqual(slot(next, after(next)))
  })

  it('does not move a weekly series that falls in the gap either', () => {
    const sundays = series({
      rrule: 'FREQ=WEEKLY;BYDAY=SU',
      start: '2026-03-22T01:30:00Z',
      end: '2026-03-22T02:30:00Z'
    })

    expect(windowAt(sundays, '2026-03-23T00:00:00Z')).toEqual(
      slot('2026-03-29T01:30:00Z', '2026-03-29T02:30:00Z')
    )
    expect(windowAt(sundays, '2026-03-29T02:30:00Z')).toEqual(
      slot('2026-04-05T00:30:00Z', '2026-04-05T01:30:00Z')
    )
  })
})

describe('an exception that does not fit the series', () => {
  const NOON = '2026-01-07T12:00:00Z'

  it('does not throw nor give a made-up occurrence for an override given as a bare date', () => {
    const meeting = series({
      rrule: 'FREQ=DAILY',
      overrides: [
        {
          recurrenceId: '2026-01-07',
          start: '2026-01-08',
          end: '2026-01-08',
          cancelled: false
        }
      ]
    })

    expect(() => windowAt(meeting, NOON)).not.toThrow()
    expect(windowAt(meeting, NOON)).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
  })

  it('gives a moved occurrence whose start equals its end until that instant', () => {
    const meeting = series({
      rrule: 'FREQ=DAILY',
      overrides: [
        {
          recurrenceId: '2026-01-07T10:00:00',
          start: '2026-01-07T15:00:00',
          end: '2026-01-07T15:00:00',
          cancelled: false
        }
      ]
    })

    expect(windowAt(meeting, '2026-01-07T13:59:59Z')).toEqual(
      slot('2026-01-07T14:00:00Z', '2026-01-07T14:00:00Z')
    )
    expect(windowAt(meeting, '2026-01-07T14:00:00Z')).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
  })
})

describe('an occurrence moved out of its place', () => {
  const daily = (moved: Override): AnnouncedMeeting =>
    series({ rrule: 'FREQ=DAILY', overrides: [moved] })

  it('is found earlier than its place, at every moment around it', () => {
    const meeting = daily({
      recurrenceId: '2026-01-07T10:00:00',
      start: '2026-01-07T08:00:00',
      end: '2026-01-07T09:00:00',
      cancelled: false
    })
    const moved = slot('2026-01-07T07:00:00Z', '2026-01-07T08:00:00Z')

    expect(windowAt(meeting, '2026-01-07T06:00:00Z')).toEqual(moved)
    expect(windowAt(meeting, '2026-01-07T07:30:00Z')).toEqual(moved)
    expect(windowAt(meeting, '2026-01-07T08:00:00Z')).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
  })

  it('is found later than the next occurrence, at every moment around it', () => {
    const meeting = daily({
      recurrenceId: '2026-01-07T10:00:00',
      start: '2026-01-08T15:00:00',
      end: '2026-01-08T16:00:00',
      cancelled: false
    })

    expect(windowAt(meeting, '2026-01-06T12:00:00Z')).toEqual(
      slot('2026-01-08T09:00:00Z', '2026-01-08T10:00:00Z')
    )
    expect(windowAt(meeting, '2026-01-08T10:00:00Z')).toEqual(
      slot('2026-01-08T14:00:00Z', '2026-01-08T15:00:00Z')
    )
    expect(windowAt(meeting, '2026-01-08T14:30:00Z')).toEqual(
      slot('2026-01-08T14:00:00Z', '2026-01-08T15:00:00Z')
    )
    expect(windowAt(meeting, '2026-01-08T15:00:00Z')).toEqual(
      slot('2026-01-09T09:00:00Z', '2026-01-09T10:00:00Z')
    )
  })
})

describe('the bounds of a rule', () => {
  it('counts the occurrences that were excluded in COUNT', () => {
    const meeting = series({
      rrule: 'FREQ=DAILY;COUNT=3',
      exdates: ['2026-01-06T10:00:00']
    })

    expect(windowAt(meeting, '2026-01-05T10:00:00Z')).toEqual(
      slot('2026-01-07T09:00:00Z', '2026-01-07T10:00:00Z')
    )
    expect(windowAt(meeting, '2026-01-07T10:00:00Z')).toBeNull()
  })
})

describe('the days of the month', () => {
  const monthly = (rrule: string): AnnouncedMeeting =>
    series({
      rrule,
      start: '2026-01-31T09:00:00Z',
      end: '2026-01-31T10:00:00Z'
    })

  it('skips the months that have no 31st with BYMONTHDAY=31', () => {
    const meeting = monthly('FREQ=MONTHLY;BYMONTHDAY=31')

    expect(windowAt(meeting, '2026-02-01T00:00:00Z')).toEqual(
      slot('2026-03-31T08:00:00Z', '2026-03-31T09:00:00Z')
    )
    expect(windowAt(meeting, '2026-03-31T09:00:00Z')).toEqual(
      slot('2026-05-31T08:00:00Z', '2026-05-31T09:00:00Z')
    )
  })

  it('is the last day of every month with BYMONTHDAY=-1', () => {
    const meeting = monthly('FREQ=MONTHLY;BYMONTHDAY=-1')

    expect(windowAt(meeting, '2026-02-01T00:00:00Z')).toEqual(
      slot('2026-02-28T09:00:00Z', '2026-02-28T10:00:00Z')
    )
    expect(windowAt(meeting, '2026-03-01T00:00:00Z')).toEqual(
      slot('2026-03-31T08:00:00Z', '2026-03-31T09:00:00Z')
    )
    expect(windowAt(meeting, '2026-04-01T00:00:00Z')).toEqual(
      slot('2026-04-30T08:00:00Z', '2026-04-30T09:00:00Z')
    )
    expect(windowAt(meeting, '2028-02-01T00:00:00Z')).toEqual(
      slot('2028-02-29T09:00:00Z', '2028-02-29T10:00:00Z')
    )
  })

  it('comes on 29 February only, with a yearly rule', () => {
    const leap = series({
      rrule: 'FREQ=YEARLY',
      start: '2024-02-29T09:00:00Z',
      end: '2024-02-29T10:00:00Z'
    })

    expect(windowAt(leap, '2024-03-01T00:00:00Z')).toEqual(
      slot('2028-02-29T09:00:00Z', '2028-02-29T10:00:00Z')
    )
  })
})

describe('the start of the week with an interval of two weeks', () => {
  const NEW_YORK = 'America/New_York'
  const fortnight = (wkst: string): AnnouncedMeeting =>
    series({
      rrule: `FREQ=WEEKLY;INTERVAL=2;COUNT=4;BYDAY=TU,SU;WKST=${wkst}`,
      start: '1997-08-05T13:00:00Z',
      end: '1997-08-05T14:00:00Z',
      timeZone: NEW_YORK
    })
  const day = (d: number): { start: string; end: string } =>
    slot(
      `1997-08-${String(d).padStart(2, '0')}T13:00:00Z`,
      `1997-08-${String(d).padStart(2, '0')}T14:00:00Z`
    )

  it.each<[string, [number, number, number, number]]>([
    ['MO', [5, 10, 19, 24]],
    ['SU', [5, 17, 19, 31]]
  ])('gives the days the RFC lists with WKST=%s', (wkst, days) => {
    const meeting = fortnight(wkst)

    expect(windowAt(meeting, '1997-08-01T00:00:00Z')).toEqual(day(days[0]))
    days.slice(1).forEach((next, i) => {
      const after = `1997-08-${String(days[i]).padStart(2, '0')}T14:00:00Z`
      expect(windowAt(meeting, after)).toEqual(day(next))
    })
    const last = `1997-08-${String(days[3]).padStart(2, '0')}T14:00:00Z`
    expect(windowAt(meeting, last)).toBeNull()
  })
})

describe('a local time that the change of time cuts', () => {
  const night = (): AnnouncedMeeting =>
    series({
      rrule: 'FREQ=DAILY',
      start: '2026-01-05T01:30:00Z',
      end: '2026-01-05T02:30:00Z'
    })

  it('uses the offset before the gap when the hour does not exist', () => {
    const found = windowAt(night(), '2026-03-28T12:00:00Z')

    expect(found?.start).toBe(iso('2026-03-29T01:30:00Z'))
    expect(Date.parse(found?.end ?? '') - Date.parse(found?.start ?? '')).toBe(
      3_600_000
    )
  })

  it('takes the first occurrence when the hour occurs twice', () => {
    const found = windowAt(night(), '2026-10-24T12:00:00Z')

    expect(found?.start).toBe(iso('2026-10-25T00:30:00Z'))
    expect(Date.parse(found?.end ?? '') - Date.parse(found?.start ?? '')).toBe(
      3_600_000
    )
  })
})

describe('a hostile rule', () => {
  const NOW = Date.parse('2026-12-03T12:00:00Z')
  const QUICK_MS = 2_000

  function isHarmless(meeting: AnnouncedMeeting): boolean {
    const began = performance.now()
    const found = occurrenceAt(meeting, NOW)
    const quick = performance.now() - began < QUICK_MS
    const instants = found ? [found.start, found.end].map(Date.parse) : []
    return quick && instants.every(Number.isFinite)
  }

  it('does not hang on a rule that fires every second since 1970: only its master, long over', () => {
    const everySecond = series({
      rrule: 'FREQ=SECONDLY',
      start: '1970-01-01T00:00:00Z',
      end: '1970-01-01T00:00:01Z'
    })
    const began = performance.now()

    expect(occurrenceAt(everySecond, NOW)).toBeNull()
    expect(performance.now() - began).toBeLessThan(QUICK_MS)
  })

  it('does not hang on a rule that fires every minute since 1970', () => {
    expect(
      isHarmless(
        series({
          rrule: 'FREQ=MINUTELY',
          start: '1970-01-01T00:00:00Z',
          end: '1970-01-01T00:00:30Z'
        })
      )
    ).toBe(true)
  })

  it('has no occurrence for a rule that never matches, and does not hang', () => {
    const never = series({
      rrule: 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30',
      start: '1970-01-05T09:00:00Z',
      end: '1970-01-05T10:00:00Z'
    })
    const began = performance.now()

    expect(occurrenceAt(never, NOW)).toBeNull()
    expect(performance.now() - began).toBeLessThan(QUICK_MS)
  })

  it.each([
    ['text that is no rule', 'this is not a rule'],
    ['an empty rule', ''],
    ['an unknown frequency', 'FREQ=FORTNIGHTLY'],
    ['a count that is no number', 'FREQ=DAILY;COUNT=lots'],
    ['an interval of zero', 'FREQ=DAILY;INTERVAL=0'],
    ['a huge interval', 'FREQ=DAILY;INTERVAL=99999999999999999999'],
    ['an until that is no date', 'FREQ=DAILY;UNTIL=whenever'],
    ['a rule of a million characters', `FREQ=DAILY;BYDAY=${'MO,'.repeat(5e5)}`]
  ])('does not throw nor hang on %s', (_case, rrule) => {
    expect(isHarmless(series({ rrule }))).toBe(true)
  })

  it('does not throw on exceptions that are no dates', () => {
    expect(
      isHarmless(
        series({
          rrule: 'FREQ=DAILY',
          exdates: ['soon', ''],
          overrides: [
            {
              recurrenceId: 'then',
              start: 'x',
              end: 'y',
              cancelled: false
            }
          ]
        })
      )
    ).toBe(true)
  })
})

describe('the examples of RFC 5545', () => {
  function days(meeting: AnnouncedMeeting, count: number): string[] {
    const found: string[] = []
    let cursor = Date.parse(meeting.start)
    while (found.length < count) {
      const next = occurrenceAt(meeting, cursor)
      if (!next) break
      found.push(new Date(next.start).toISOString().slice(0, 10))
      cursor = Date.parse(next.end)
    }
    return found
  }

  const rfc = (
    rrule: string,
    start: string,
    exdates: string[] = []
  ): AnnouncedMeeting =>
    series({
      rrule,
      exdates,
      start: `${start}T09:00:00Z`,
      end: `${start}T10:00:00Z`,
      timeZone: 'UTC'
    })

  describe('a monthly rule on a weekday of the month', () => {
    it('is the second Friday of every month with BYDAY=2FR', () => {
      const second = rfc('FREQ=MONTHLY;BYDAY=2FR', '1997-09-12')

      expect(days(second, 6)).toEqual([
        '1997-09-12',
        '1997-10-10',
        '1997-11-14',
        '1997-12-12',
        '1998-01-09',
        '1998-02-13'
      ])
    })

    it('is the first Friday of every month with BYDAY=1FR (the RFC)', () => {
      const first = rfc('FREQ=MONTHLY;COUNT=10;BYDAY=1FR', '1997-09-05')

      expect(days(first, 12)).toEqual([
        '1997-09-05',
        '1997-10-03',
        '1997-11-07',
        '1997-12-05',
        '1998-01-02',
        '1998-02-06',
        '1998-03-06',
        '1998-04-03',
        '1998-05-01',
        '1998-06-05'
      ])
    })

    it('is the last Monday of every month with BYDAY=-1MO', () => {
      const last = rfc('FREQ=MONTHLY;BYDAY=-1MO', '1997-09-29')

      expect(days(last, 6)).toEqual([
        '1997-09-29',
        '1997-10-27',
        '1997-11-24',
        '1997-12-29',
        '1998-01-26',
        '1998-02-23'
      ])
    })

    it('is the second-to-last Monday with BYDAY=-2MO (the RFC)', () => {
      const penultimate = rfc('FREQ=MONTHLY;COUNT=6;BYDAY=-2MO', '1997-09-22')

      expect(days(penultimate, 8)).toEqual([
        '1997-09-22',
        '1997-10-20',
        '1997-11-17',
        '1997-12-22',
        '1998-01-19',
        '1998-02-16'
      ])
    })
  })

  describe('a yearly rule on the nth weekday of the year', () => {
    it('is the 20th Monday of the year with BYDAY=20MO (the RFC)', () => {
      const twentieth = rfc('FREQ=YEARLY;BYDAY=20MO', '1997-05-19')

      expect(days(twentieth, 3)).toEqual([
        '1997-05-19',
        '1998-05-18',
        '1999-05-17'
      ])
    })
  })

  describe('a rule limited by BYSETPOS', () => {
    const WEEKDAYS = 'MO,TU,WE,TH,FR'

    it('is the first working day of the month with BYSETPOS=1', () => {
      const first = rfc(
        `FREQ=MONTHLY;BYDAY=${WEEKDAYS};BYSETPOS=1`,
        '1997-09-01'
      )

      expect(days(first, 6)).toEqual([
        '1997-09-01',
        '1997-10-01',
        '1997-11-03',
        '1997-12-01',
        '1998-01-01',
        '1998-02-02'
      ])
    })

    it('is the last working day of the month with BYSETPOS=-1', () => {
      const last = rfc(
        `FREQ=MONTHLY;BYDAY=${WEEKDAYS};BYSETPOS=-1`,
        '1997-09-30'
      )

      expect(days(last, 6)).toEqual([
        '1997-09-30',
        '1997-10-31',
        '1997-11-28',
        '1997-12-31',
        '1998-01-30',
        '1998-02-27'
      ])
    })

    it('is the second-to-last working day with BYSETPOS=-2 (the RFC)', () => {
      const penultimate = rfc(
        `FREQ=MONTHLY;BYDAY=${WEEKDAYS};BYSETPOS=-2`,
        '1997-09-29'
      )

      expect(days(penultimate, 6)).toEqual([
        '1997-09-29',
        '1997-10-30',
        '1997-11-27',
        '1997-12-30',
        '1998-01-29',
        '1998-02-26'
      ])
    })

    it('is the 3rd Tuesday, Wednesday or Thursday of the month (the RFC)', () => {
      const third = rfc(
        'FREQ=MONTHLY;COUNT=3;BYDAY=TU,WE,TH;BYSETPOS=3',
        '1997-09-04'
      )

      expect(days(third, 5)).toEqual(['1997-09-04', '1997-10-07', '1997-11-06'])
    })
  })

  describe('a yearly rule with BYMONTH', () => {
    it('is the last Sunday of March with BYMONTH=3 and BYDAY=-1SU', () => {
      const spring = rfc('FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', '1997-03-30')

      expect(days(spring, 4)).toEqual([
        '1997-03-30',
        '1998-03-29',
        '1999-03-28',
        '2000-03-26'
      ])
    })

    it('is every Thursday of March with BYMONTH=3 and BYDAY=TH (the RFC)', () => {
      const thursdays = rfc('FREQ=YEARLY;BYMONTH=3;BYDAY=TH', '1997-03-13')

      expect(days(thursdays, 5)).toEqual([
        '1997-03-13',
        '1997-03-20',
        '1997-03-27',
        '1998-03-05',
        '1998-03-12'
      ])
    })

    it('is the election day every four years, BYMONTHDAY with BYDAY (the RFC)', () => {
      const election = rfc(
        'FREQ=YEARLY;INTERVAL=4;BYMONTH=11;BYDAY=TU;BYMONTHDAY=2,3,4,5,6,7,8',
        '1996-11-05'
      )

      expect(days(election, 3)).toEqual([
        '1996-11-05',
        '2000-11-07',
        '2004-11-02'
      ])
    })
  })

  describe('BYMONTHDAY with BYDAY', () => {
    it('is the first Saturday after the first Sunday of the month (the RFC)', () => {
      const saturday = rfc(
        'FREQ=MONTHLY;BYDAY=SA;BYMONTHDAY=7,8,9,10,11,12,13',
        '1997-09-13'
      )

      expect(days(saturday, 6)).toEqual([
        '1997-09-13',
        '1997-10-11',
        '1997-11-08',
        '1997-12-13',
        '1998-01-10',
        '1998-02-07'
      ])
    })

    it('is every Friday the 13th, the master excluded (the RFC)', () => {
      const unlucky = rfc('FREQ=MONTHLY;BYDAY=FR;BYMONTHDAY=13', '1997-09-02', [
        '1997-09-02T09:00:00'
      ])

      expect(days(unlucky, 5)).toEqual([
        '1998-02-13',
        '1998-03-13',
        '1998-11-13',
        '1999-08-13',
        '2000-10-13'
      ])
    })
  })

  describe('a yearly rule on the last or the 53rd weekday of the year', () => {
    it.each([
      [
        'the last Monday, from a leap year to a common one',
        'FREQ=YEARLY;BYDAY=-1MO',
        '2024-12-30',
        ['2024-12-30', '2025-12-29', '2026-12-28', '2027-12-27', '2028-12-25']
      ],
      [
        'the 53rd Monday, only in the years that have one',
        'FREQ=YEARLY;BYDAY=53MO',
        '2024-12-30',
        ['2024-12-30', '2029-12-31', '2035-12-31']
      ],
      [
        'the 53rd Wednesday of a common year',
        'FREQ=YEARLY;BYDAY=53WE',
        '2025-12-31',
        ['2025-12-31', '2031-12-31']
      ]
    ])('is %s', (_case, rule, start, expected) => {
      expect(days(rfc(rule, start), expected.length)).toEqual(expected)
    })
  })

  describe('a yearly rule on the edge of the year', () => {
    it.each([
      [
        '31 December, from a leap year',
        '2024-12-31',
        ['2024-12-31', '2025-12-31', '2026-12-31', '2027-12-31']
      ],
      [
        '31 December, from a common year',
        '2025-12-31',
        ['2025-12-31', '2026-12-31', '2027-12-31', '2028-12-31']
      ],
      [
        '1 January',
        '2026-01-01',
        ['2026-01-01', '2027-01-01', '2028-01-01', '2029-01-01']
      ]
    ])('keeps %s', (_case, start, expected) => {
      expect(days(rfc('FREQ=YEARLY', start), 4)).toEqual(expected)
    })

    it('keeps 1 January at 00:30 in Paris, which is still 31 December in UTC', () => {
      const newYear = series({
        rrule: 'FREQ=YEARLY',
        start: '2025-12-31T23:30:00Z',
        end: '2026-01-01T00:30:00Z'
      })

      expect(windowAt(newYear, '2026-06-01T00:00:00Z')).toEqual(
        slot('2026-12-31T23:30:00Z', '2027-01-01T00:30:00Z')
      )
    })
  })

  describe('a BYSETPOS beyond the set of the period', () => {
    it('has no occurrence in a month with fewer than five Mondays (BYSETPOS=5)', () => {
      expect(
        days(rfc('FREQ=MONTHLY;BYDAY=MO;BYSETPOS=5', '2026-06-29'), 4)
      ).toEqual(['2026-06-29', '2026-08-31', '2026-11-30', '2027-03-29'])
    })

    it('has no occurrence in a month with fewer than five Mondays (BYSETPOS=-5)', () => {
      expect(
        days(rfc('FREQ=MONTHLY;BYDAY=MO;BYSETPOS=-5', '2026-06-01'), 4)
      ).toEqual(['2026-06-01', '2026-08-03', '2026-11-02', '2027-03-01'])
    })

    it('is the master alone when the position never exists', () => {
      const never = rfc('FREQ=WEEKLY;BYDAY=MO,WE;BYSETPOS=3', '2026-01-05')

      expect(days(never, 4)).toEqual(['2026-01-05'])
    })

    it('keeps the last Friday with BYSETPOS=-1 in a month of five and one of four', () => {
      expect(
        days(rfc('FREQ=MONTHLY;BYDAY=FR;BYSETPOS=-1', '2026-01-30'), 3)
      ).toEqual(['2026-01-30', '2026-02-27', '2026-03-27'])
    })
  })

  describe('a master that the rule does not produce', () => {
    const TUESDAY = '2026-01-06'

    it('is the first occurrence, and the rule goes on from there', () => {
      const unsynchronized = rfc('FREQ=WEEKLY;BYDAY=MO', TUESDAY)

      expect(days(unsynchronized, 4)).toEqual([
        '2026-01-06',
        '2026-01-12',
        '2026-01-19',
        '2026-01-26'
      ])
    })

    it('counts in COUNT', () => {
      const unsynchronized = rfc('FREQ=WEEKLY;BYDAY=MO;COUNT=3', TUESDAY)

      expect(days(unsynchronized, 6)).toEqual([
        '2026-01-06',
        '2026-01-12',
        '2026-01-19'
      ])
    })

    it('is given once when the rule does produce it', () => {
      const synchronized = rfc('FREQ=WEEKLY;BYDAY=MO;COUNT=3', '2026-01-05')

      expect(days(synchronized, 6)).toEqual([
        '2026-01-05',
        '2026-01-12',
        '2026-01-19'
      ])
    })

    it('is left out when it is excluded, and still counts in COUNT', () => {
      const excluded = rfc('FREQ=WEEKLY;BYDAY=MO;COUNT=3', TUESDAY, [
        `${TUESDAY}T09:00:00`
      ])

      expect(days(excluded, 6)).toEqual(['2026-01-12', '2026-01-19'])
    })
  })
})
