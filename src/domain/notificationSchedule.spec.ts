import {
  isWithinSchedule,
  nextScheduleChange,
  readNotificationSchedule,
  type NotificationSchedule
} from './notificationSchedule'

/*
 * The notification schedule of the account (need of Clément, 2026-11-20):
 * the user chooses when they are told (09:00–18:00, Monday to Friday);
 * outside it, nothing notifies. Kept in the global account data
 * `app.twake.chat.notification_schedule` as
 * `{ enabled, timezone, days: [ISO, 1 = Monday .. 7 = Sunday], start: "HH:MM", end: "HH:MM" }`.
 *
 * Notifications are on inside [start, end) on a listed day, read in the time
 * zone of the schedule, whatever the zone of the machine (Jest runs in UTC).
 * When end <= start the window spans midnight and belongs to the day it
 * starts: 22:00–06:00 on Monday is Monday 22:00 to Tuesday 06:00. No schedule,
 * a disabled one or a broken one: always within, never silenced by an error.
 *
 * Every instant is written in UTC, its wall time in the zone in a comment
 * (checked with Intl.DateTimeFormat).
 */

const at = (iso: string): Date => new Date(iso)

const OFFICE: NotificationSchedule = {
  enabled: true,
  timezone: 'Europe/Paris',
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00'
}

/** 22:00 to 06:00 on the days given, in Paris. */
const nights = (days: number[]): NotificationSchedule => ({
  enabled: true,
  timezone: 'Europe/Paris',
  days,
  start: '22:00',
  end: '06:00'
})

describe('a schedule of office hours, Monday to Friday 09:00–18:00 in Paris', () => {
  it('notifies from 09:00 on a listed day: the start is in', () => {
    // Mon 16/11/2026 09:00 Paris
    expect(isWithinSchedule(OFFICE, at('2026-11-16T08:00:00Z'))).toBe(true)
  })

  it('notifies until 17:59', () => {
    // Mon 17:59 Paris
    expect(isWithinSchedule(OFFICE, at('2026-11-16T16:59:00Z'))).toBe(true)
  })

  it('is quiet from 18:00: the end is out', () => {
    // Mon 18:00 Paris
    expect(isWithinSchedule(OFFICE, at('2026-11-16T17:00:00Z'))).toBe(false)
  })

  it('is quiet before 09:00', () => {
    // Mon 08:59 Paris
    expect(isWithinSchedule(OFFICE, at('2026-11-16T07:59:00Z'))).toBe(false)
  })

  it('is quiet on a day not listed, at a listed hour', () => {
    // Sat 21/11/2026 10:00 Paris
    expect(isWithinSchedule(OFFICE, at('2026-11-21T09:00:00Z'))).toBe(false)
  })
})

describe('hours with minutes: 08:45–17:15 on Monday in Paris', () => {
  const quarters = { ...OFFICE, days: [1], start: '08:45', end: '17:15' }

  it('is out at 08:44 and in at 08:45', () => {
    // Mon 16/11 08:44 and 08:45 Paris
    expect(isWithinSchedule(quarters, at('2026-11-16T07:44:00Z'))).toBe(false)
    expect(isWithinSchedule(quarters, at('2026-11-16T07:45:00Z'))).toBe(true)
  })

  it('is in at 17:14 and out at 17:15', () => {
    // Mon 16/11 17:14 and 17:15 Paris
    expect(isWithinSchedule(quarters, at('2026-11-16T16:14:00Z'))).toBe(true)
    expect(isWithinSchedule(quarters, at('2026-11-16T16:15:00Z'))).toBe(false)
  })
})

describe('a single day: Wednesday 09:00–18:00 in Paris', () => {
  const wednesday = { ...OFFICE, days: [3] }

  it('is in on Wednesday, out on Tuesday and Thursday at the same hour', () => {
    // Wed 18/11, Tue 17/11, Thu 19/11, 10:00 Paris
    expect(isWithinSchedule(wednesday, at('2026-11-18T09:00:00Z'))).toBe(true)
    expect(isWithinSchedule(wednesday, at('2026-11-17T09:00:00Z'))).toBe(false)
    expect(isWithinSchedule(wednesday, at('2026-11-19T09:00:00Z'))).toBe(false)
  })

  it('a Sunday-only schedule is in on Sunday', () => {
    // Sun 22/11 10:00 Paris
    expect(
      isWithinSchedule({ ...OFFICE, days: [7] }, at('2026-11-22T09:00:00Z'))
    ).toBe(true)
  })
})

describe('the time zone of the schedule, not the one of the machine', () => {
  it('reads the hour in the zone of the schedule: 08:00 UTC is 09:00 in Paris', () => {
    // 08:30 UTC, out of 09:00–18:00 if read in UTC; Mon 09:30 Paris
    expect(isWithinSchedule(OFFICE, at('2026-11-16T08:30:00Z'))).toBe(true)
  })

  it('the same instant is in for Paris and out for New York', () => {
    const newYork = { ...OFFICE, timezone: 'America/New_York' }
    // Mon 14:30 Paris, Mon 08:30 New York
    const instant = at('2026-11-16T13:30:00Z')

    expect(isWithinSchedule(OFFICE, instant)).toBe(true)
    expect(isWithinSchedule(newYork, instant)).toBe(false)
  })

  it('reads the day in the zone of the schedule: Monday in UTC is already Tuesday in Paris', () => {
    const tuesdayNight = {
      ...OFFICE,
      days: [2],
      start: '00:00',
      end: '06:00'
    }
    // Mon 23:30 UTC, Tue 17/11 00:30 Paris
    expect(isWithinSchedule(tuesdayNight, at('2026-11-16T23:30:00Z'))).toBe(
      true
    )
  })
})

describe('the changes of daylight saving time (Paris: 29/03/2026 and 25/10/2026)', () => {
  it('09:00 is the wall time in summer, before the clocks go back', () => {
    // Fri 23/10/2026 09:30 CEST (UTC+2)
    expect(isWithinSchedule(OFFICE, at('2026-10-23T07:30:00Z'))).toBe(true)
  })

  it('09:00 is the wall time in winter, after the clocks went back', () => {
    // Mon 26/10/2026 08:30 CET (UTC+1): out; 09:30 CET: in
    expect(isWithinSchedule(OFFICE, at('2026-10-26T07:30:00Z'))).toBe(false)
    expect(isWithinSchedule(OFFICE, at('2026-10-26T08:30:00Z'))).toBe(true)
  })

  it('09:00 is the wall time in winter, before the clocks go forward', () => {
    // Fri 27/03/2026 08:30 CET: out; 09:30 CET: in
    expect(isWithinSchedule(OFFICE, at('2026-03-27T07:30:00Z'))).toBe(false)
    expect(isWithinSchedule(OFFICE, at('2026-03-27T08:30:00Z'))).toBe(true)
  })

  it('09:00 is the wall time in summer, after the clocks went forward', () => {
    // Mon 30/03/2026 08:30 CEST: out; 09:30 CEST: in
    expect(isWithinSchedule(OFFICE, at('2026-03-30T06:30:00Z'))).toBe(false)
    expect(isWithinSchedule(OFFICE, at('2026-03-30T07:30:00Z'))).toBe(true)
  })

  it('a night across the spring change ends at 06:00 wall time, one hour shorter', () => {
    // Saturday 22:00 CET to Sunday 06:00 CEST: seven hours, not eight
    const saturdayNight = nights([6])

    // Sat 28/03 22:00 CET: in
    expect(isWithinSchedule(saturdayNight, at('2026-03-28T21:00:00Z'))).toBe(
      true
    )
    // Sun 29/03 05:30 CEST: in
    expect(isWithinSchedule(saturdayNight, at('2026-03-29T03:30:00Z'))).toBe(
      true
    )
    // Sun 06:00 CEST: out
    expect(isWithinSchedule(saturdayNight, at('2026-03-29T04:00:00Z'))).toBe(
      false
    )
    // Sun 06:30 CEST: out (eight hours after 22:00 CET would still be in)
    expect(isWithinSchedule(saturdayNight, at('2026-03-29T04:30:00Z'))).toBe(
      false
    )
  })

  it('a night across the autumn change ends at 06:00 wall time, one hour longer', () => {
    // Saturday 22:00 CEST to Sunday 06:00 CET: nine hours, not eight
    const saturdayNight = nights([6])

    // Sun 25/10 02:30 CEST, before the clocks go back: in
    expect(isWithinSchedule(saturdayNight, at('2026-10-25T00:30:00Z'))).toBe(
      true
    )
    // Sun 05:30 CET: in (eight hours after 22:00 CEST would be out)
    expect(isWithinSchedule(saturdayNight, at('2026-10-25T04:30:00Z'))).toBe(
      true
    )
    // Sun 06:00 CET: out
    expect(isWithinSchedule(saturdayNight, at('2026-10-25T05:00:00Z'))).toBe(
      false
    )
  })
})

describe('a window that spans midnight belongs to the day it starts', () => {
  const mondayNight = nights([1])

  it('22:00 on Monday is in: the start', () => {
    // Mon 16/11 22:00 Paris
    expect(isWithinSchedule(mondayNight, at('2026-11-16T21:00:00Z'))).toBe(true)
  })

  it('05:59 on Tuesday is in: the night of Monday goes on', () => {
    // Tue 17/11 05:59 Paris
    expect(isWithinSchedule(mondayNight, at('2026-11-17T04:59:00Z'))).toBe(true)
  })

  it('06:00 on Tuesday is out: the end', () => {
    // Tue 06:00 Paris
    expect(isWithinSchedule(mondayNight, at('2026-11-17T05:00:00Z'))).toBe(
      false
    )
  })

  it('05:00 on Monday is out: that is the night of Sunday, not listed', () => {
    // Mon 16/11 05:00 Paris
    expect(isWithinSchedule(mondayNight, at('2026-11-16T04:00:00Z'))).toBe(
      false
    )
  })

  it('22:30 on Tuesday is out: Tuesday is not listed', () => {
    // Tue 17/11 22:30 Paris
    expect(isWithinSchedule(mondayNight, at('2026-11-17T21:30:00Z'))).toBe(
      false
    )
  })
})

describe('the night of Sunday runs into Monday', () => {
  const sundayNight = nights([7])

  it('is in from 22:00 on Sunday', () => {
    // Sun 22/11 22:00 and 23:00 Paris
    expect(isWithinSchedule(sundayNight, at('2026-11-22T21:00:00Z'))).toBe(true)
    expect(isWithinSchedule(sundayNight, at('2026-11-22T22:00:00Z'))).toBe(true)
  })

  it('is still in at 05:59 on Monday, and out at 06:00', () => {
    // Mon 23/11 05:59 and 06:00 Paris
    expect(isWithinSchedule(sundayNight, at('2026-11-23T04:59:00Z'))).toBe(true)
    expect(isWithinSchedule(sundayNight, at('2026-11-23T05:00:00Z'))).toBe(
      false
    )
  })

  it('is out at 23:00 on Monday: Monday is not listed', () => {
    // Mon 23/11 23:00 Paris
    expect(isWithinSchedule(sundayNight, at('2026-11-23T22:00:00Z'))).toBe(
      false
    )
  })
})

describe('a start equal to the end: the whole 24 h from the start (D764)', () => {
  const mondayFromNine = {
    ...OFFICE,
    days: [1],
    start: '09:00',
    end: '09:00'
  }

  it('is in from 09:00 on Monday until 08:59 on Tuesday', () => {
    // Mon 16/11 09:00 and Tue 17/11 08:59 Paris
    expect(isWithinSchedule(mondayFromNine, at('2026-11-16T08:00:00Z'))).toBe(
      true
    )
    expect(isWithinSchedule(mondayFromNine, at('2026-11-17T07:59:00Z'))).toBe(
      true
    )
  })

  it('is out at 09:00 on Tuesday, and before 09:00 on Monday', () => {
    // Tue 17/11 09:00 and Mon 16/11 08:59 Paris
    expect(isWithinSchedule(mondayFromNine, at('2026-11-17T08:00:00Z'))).toBe(
      false
    )
    expect(isWithinSchedule(mondayFromNine, at('2026-11-16T07:59:00Z'))).toBe(
      false
    )
  })
})

describe('no schedule to follow: always within', () => {
  // Sat 21/11 03:00 Paris: out of any office hours
  const saturdayNight = at('2026-11-21T02:00:00Z')

  it('without a schedule', () => {
    expect(isWithinSchedule(null, saturdayNight)).toBe(true)
  })

  it('with a schedule turned off', () => {
    expect(isWithinSchedule({ ...OFFICE, enabled: false }, saturdayNight)).toBe(
      true
    )
  })

  it('with a time zone that does not exist: never silenced by an error', () => {
    expect(
      isWithinSchedule({ ...OFFICE, timezone: 'Mars/Olympus' }, saturdayNight)
    ).toBe(true)
  })

  it('with content of the account data that cannot be read', () => {
    expect(
      isWithinSchedule(readNotificationSchedule('junk'), saturdayNight)
    ).toBe(true)
  })
})

describe('the schedule read from the account data', () => {
  const CONTENT = {
    enabled: true,
    timezone: 'Europe/Paris',
    days: [1, 2, 3, 4, 5],
    start: '09:00',
    end: '18:00'
  }

  it('reads a well-formed schedule as it is', () => {
    expect(readNotificationSchedule(CONTENT)).toEqual(CONTENT)
  })

  it('reads a schedule turned off, its hours kept', () => {
    expect(readNotificationSchedule({ ...CONTENT, enabled: false })).toEqual({
      ...CONTENT,
      enabled: false
    })
  })

  it('reads a schedule written by a later version, its new fields aside', () => {
    expect(
      readNotificationSchedule({ ...CONTENT, holidays: ['2026-12-25'] })
    ).toMatchObject(CONTENT)
  })

  it('reads Sunday, day 7', () => {
    expect(readNotificationSchedule({ ...CONTENT, days: [7] })).toEqual({
      ...CONTENT,
      days: [7]
    })
  })

  it('reads a single day', () => {
    expect(readNotificationSchedule({ ...CONTENT, days: [3] })?.days).toEqual([
      3
    ])
  })

  it('is no schedule without a day: an empty list would silence everything', () => {
    expect(readNotificationSchedule({ ...CONTENT, days: [] })).toBeNull()
  })

  it('drops the days it does not know, as the module does (D764): [1, 8] is Monday', () => {
    expect(readNotificationSchedule({ ...CONTENT, days: [1, 8] })).toEqual({
      ...CONTENT,
      days: [1]
    })
    expect(
      readNotificationSchedule({ ...CONTENT, days: [0, 1] })?.days
    ).toEqual([1])
  })

  it('is no schedule when no listed day is a day of the week', () => {
    expect(readNotificationSchedule({ ...CONTENT, days: [0, 8] })).toBeNull()
  })

  it.each<[string, unknown]>([
    ['nothing', undefined],
    ['null', null],
    ['a string', 'junk'],
    ['an empty object', {}],
    ['enabled that is no boolean', { ...CONTENT, enabled: 'yes' }],
    ['no time zone', { ...CONTENT, timezone: undefined }],
    ['a time zone that is no string', { ...CONTENT, timezone: 1 }],
    ['days that are no list', { ...CONTENT, days: '1,2,3' }],
    ['a day that is no whole number', { ...CONTENT, days: [1.5] }],
    ['a day that is a string', { ...CONTENT, days: ['1'] }],
    ['no start', { ...CONTENT, start: undefined }],
    ['a start that is no time', { ...CONTENT, start: 'nine' }],
    ['an hour 24', { ...CONTENT, end: '24:00' }],
    ['a minute 60', { ...CONTENT, start: '09:60' }],
    ['an end that is a number', { ...CONTENT, end: 1800 }]
  ])('is no schedule for malformed content: %s', (_case, content) => {
    expect(readNotificationSchedule(content)).toBeNull()
  })
})

/*
 * The next change of the hours, for the line under the switch (D768): it
 * describes the schedule, never a state of the account (the module or a
 * moon set by hand may differ). `isToday`: before midnight of today, in the
 * zone of the schedule.
 */
describe('the next change of the hours', () => {
  it('within the hours: they end at 18:00 today', () => {
    // Mon 16/11 10:00 Paris
    expect(nextScheduleChange(OFFICE, at('2026-11-16T09:00:00Z'))).toEqual({
      isWithin: true,
      day: 1,
      time: '18:00',
      isToday: true
    })
  })

  it('before the hours: they begin at 09:00 today', () => {
    // Mon 16/11 08:00 Paris
    expect(nextScheduleChange(OFFICE, at('2026-11-16T07:00:00Z'))).toEqual({
      isWithin: false,
      day: 1,
      time: '09:00',
      isToday: true
    })
  })

  it('on Friday evening: they begin on Monday at 09:00, not today', () => {
    // Fri 20/11 20:00 Paris
    expect(nextScheduleChange(OFFICE, at('2026-11-20T19:00:00Z'))).toEqual({
      isWithin: false,
      day: 1,
      time: '09:00',
      isToday: false
    })
  })

  it('on Saturday: they begin on Monday at 09:00', () => {
    // Sat 21/11 10:00 Paris
    expect(nextScheduleChange(OFFICE, at('2026-11-21T09:00:00Z'))).toEqual({
      isWithin: false,
      day: 1,
      time: '09:00',
      isToday: false
    })
  })

  it('in a night of Monday: it ends on Tuesday at 06:00', () => {
    // Mon 16/11 23:00 Paris
    expect(nextScheduleChange(nights([1]), at('2026-11-16T22:00:00Z'))).toEqual(
      { isWithin: true, day: 2, time: '06:00', isToday: false }
    )
  })

  it('every day for 24 h: no change ever, and it answers', () => {
    const always = {
      ...OFFICE,
      days: [1, 2, 3, 4, 5, 6, 7],
      start: '09:00',
      end: '09:00'
    }

    expect(nextScheduleChange(always, at('2026-11-16T09:00:00Z'))).toBeNull()
  })

  it('Monday and Tuesday for 24 h each: on Monday the hours end on Wednesday at 09:00', () => {
    const twoDays = { ...OFFICE, days: [1, 2], start: '09:00', end: '09:00' }

    // Mon 16/11 10:00 Paris: Monday's window runs into Tuesday's
    expect(nextScheduleChange(twoDays, at('2026-11-16T09:00:00Z'))).toEqual({
      isWithin: true,
      day: 3,
      time: '09:00',
      isToday: false
    })
  })

  it('a time zone that does not exist: no change to tell', () => {
    expect(
      nextScheduleChange(
        { ...OFFICE, timezone: 'Mars/Olympus' },
        at('2026-11-16T09:00:00Z')
      )
    ).toBeNull()
  })
})
