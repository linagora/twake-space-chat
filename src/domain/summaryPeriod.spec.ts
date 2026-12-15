import {
  summaryBounds,
  summaryPickOf,
  type SummaryPeriod
} from './summaryPeriod'

// Bounds of a period to summarise, in the time zone of the user: built here
// with local Date constructors so the spec holds in any zone.
const NOW = new Date(2026, 11, 15, 14, 30, 0).getTime()
const DAY = 24 * 60 * 60 * 1000

describe('the bounds of a period to summarise', () => {
  it('today runs from local midnight to now', () => {
    expect(summaryBounds({ kind: 'today' }, NOW)).toEqual({
      fromTs: new Date(2026, 11, 15, 0, 0, 0, 0).getTime(),
      toTs: NOW
    })
  })

  it.each([7, 30] as const)(
    'the last %i days run from now minus that many days to now',
    days => {
      const period: SummaryPeriod = { kind: 'days', days }
      expect(summaryBounds(period, NOW)).toEqual({
        fromTs: NOW - days * DAY,
        toTs: NOW
      })
    }
  )

  it('a custom range runs from local midnight of From to the end of the To day, both inclusive', () => {
    const bounds = summaryBounds(
      { kind: 'range', from: '2026-12-01', to: '2026-12-15' },
      NOW
    )
    expect(bounds.fromTs).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).getTime())
    expect(bounds.toTs).toBe(new Date(2026, 11, 15, 23, 59, 59, 999).getTime())
  })

  it('a one-day range covers that whole day', () => {
    const { fromTs, toTs } = summaryBounds(
      { kind: 'range', from: '2026-12-10', to: '2026-12-10' },
      NOW
    )
    expect(new Date(fromTs).getHours()).toBe(0)
    expect(new Date(toTs).getDate()).toBe(10)
    expect(new Date(toTs).getHours()).toBe(23)
  })
})

describe('what analytics counts of a pick', () => {
  it.each([
    ['unread', 'unread'],
    [{ kind: 'today' }, 'today'],
    [{ kind: 'days', days: 7 }, 'days7'],
    [{ kind: 'days', days: 30 }, 'days30'],
    [{ kind: 'range', from: '2026-12-01', to: '2026-12-15' }, 'range']
  ] as const)('%j is counted as %s', (pick, kind) => {
    expect(summaryPickOf(pick)).toBe(kind)
  })
})
