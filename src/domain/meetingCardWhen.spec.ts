import { meetingCardWhen } from './meeting'

const SATURDAY = { start: '2026-11-21T09:00:00Z', end: '2026-11-21T10:00:00Z' }
const meeting = (
  times: { start: string; end: string } = SATURDAY,
  allDay = false
): { start: string; end: string; allDay: boolean } => ({ ...times, allDay })

const zoneWith = (offset: string): RegExp =>
  new RegExp(`^(?:\\S.* \\(${offset}\\)|${offset})$`)

describe('when a meeting is, on its card', () => {
  it('gives the day and the hours on one short line, in French, as the mockup', () => {
    const { when } = meetingCardWhen(meeting(), 'fr', 'Europe/Paris')

    expect(when).toMatch(/^Samedi 21 nov\. · 10:00\s–\s11:00$/)
  })

  it('gives them in English, the weekday long, the month short', () => {
    const { when } = meetingCardWhen(meeting(), 'en', 'Europe/Paris')

    expect(when).toMatch(/^Saturday, Nov 21 · 10:00\s–\s11:00(\sAM)?$/)
  })

  it('never gives the year', () => {
    for (const lang of ['en', 'fr']) {
      expect(meetingCardWhen(meeting(), lang, 'Europe/Paris').when).not.toMatch(
        /2026/
      )
    }
  })

  it('names the zone of the reader on its own, with its offset', () => {
    expect(meetingCardWhen(meeting(), 'fr', 'Europe/Paris').zone).toMatch(
      zoneWith('UTC\\+1')
    )
    expect(meetingCardWhen(meeting(), 'en', 'Europe/Paris').zone).toMatch(
      zoneWith('(?:UTC|GMT)\\+1')
    )
  })

  it('keeps the zone off the line of the day and the hours', () => {
    const { when } = meetingCardWhen(meeting(), 'en', 'Europe/Paris')

    expect(when).not.toMatch(/UTC|GMT|Time|time/)
  })

  it('gives the hours and the offset of the reader, wherever the reader is', () => {
    const { when, zone } = meetingCardWhen(meeting(), 'en', 'America/New_York')

    expect(when).toMatch(/^Saturday, Nov 21 · 0?4:00\s–\s0?5:00(\sAM)?$/)
    expect(zone).toMatch(zoneWith('(?:UTC|GMT)[-−]5'))
  })

  it('gives the offset of the day of the meeting, not the one of today', () => {
    const july = meeting({
      start: '2026-07-18T08:00:00Z',
      end: '2026-07-18T09:00:00Z'
    })

    const { when, zone } = meetingCardWhen(july, 'fr', 'Europe/Paris')

    expect(when).toMatch(/^Samedi 18 juil\. · 10:00\s–\s11:00$/)
    expect(zone).toMatch(zoneWith('UTC\\+2'))
  })

  it('names a reader in UTC once, never as « UTC (UTC+0) »', () => {
    const { when, zone } = meetingCardWhen(meeting(), 'en', 'UTC')

    expect(when).toMatch(/^Saturday, Nov 21 · 0?9:00\s–\s10:00(\sAM)?$/)
    expect(zone).toMatch(/^(?:UTC|GMT)(?:\+0)?$/)
  })

  it('gives the one day of an all-day meeting, in any zone, with no hours and no zone', () => {
    const allDay = meeting(
      { start: '2026-11-09T00:00:00.000Z', end: '2026-11-10T00:00:00.000Z' },
      true
    )

    for (const zone of ['America/New_York', 'Europe/Paris', 'Asia/Tokyo']) {
      expect(meetingCardWhen(allDay, 'en', zone)).toEqual({
        when: 'Monday, Nov 9',
        zone: null
      })
      expect(meetingCardWhen(allDay, 'fr', zone).when).toBe('Lundi 9 nov.')
    }
  })

  it('gives the days of an all-day meeting of several days, its end excluded', () => {
    const days = meeting(
      { start: '2026-11-09T00:00:00.000Z', end: '2026-11-12T00:00:00.000Z' },
      true
    )

    const { when, zone } = meetingCardWhen(days, 'en', 'Europe/Paris')

    expect(when).toMatch(/\b9\b/)
    expect(when).toMatch(/\b11\b/)
    expect(when).not.toMatch(/\b12\b|2026|\d:\d\d/)
    expect(zone).toBeNull()
  })
})
