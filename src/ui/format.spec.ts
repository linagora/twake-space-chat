import {
  formatAge,
  formatDay,
  formatListTime,
  formatTime,
  isSameDay
} from './format'

describe('formatTime', () => {
  it('gives hours and minutes in UTC, as the tests run', () => {
    expect(formatTime(Date.UTC(2026, 9, 5, 14, 32), 'en')).toMatch(/2:32/)
  })

  it('forces a 24-hour or a 12-hour clock whatever the language', () => {
    const at = Date.UTC(2026, 9, 5, 14, 32)
    expect(formatTime(at, 'en', '24h')).toBe('14:32')
    expect(formatTime(at, 'fr', '12h')).toMatch(/02:32\s?PM/i)
  })
})

describe('formatAge', () => {
  const NOW = Date.UTC(2026, 9, 5, 12, 0)

  it('says minutes, hours and days in the given language', () => {
    expect(formatAge(NOW - 120_000, NOW, 'en')).toBe('2 minutes ago')
    expect(formatAge(NOW - 3 * 3_600_000, NOW, 'en')).toBe('3 hours ago')
    expect(formatAge(NOW - 2 * 86_400_000, NOW, 'fr')).toBe('avant-hier')
  })
})

const at = (iso: string): number => new Date(iso).getTime()
const NOW = at('2026-10-05T15:00:00')

describe('formatDay', () => {
  it('says today and yesterday in words, with a capital', () => {
    expect(formatDay(at('2026-10-05T08:00:00'), NOW, 'en')).toBe('Today')
    expect(formatDay(at('2026-10-04T23:00:00'), NOW, 'fr')).toBe('Hier')
  })

  it('gives the date, and the year only when it is not this one', () => {
    expect(formatDay(at('2026-10-01T10:00:00'), NOW, 'en')).toBe(
      'Thursday, October 1'
    )
    expect(formatDay(at('2025-12-31T10:00:00'), NOW, 'en')).toContain('2025')
  })
})

describe('formatListTime', () => {
  it('gives the time today, the day this week, the date before, the year when it is another', () => {
    expect(formatListTime(at('2026-10-05T08:05:00'), NOW, 'en')).toMatch(/8:05/)
    expect(formatListTime(at('2026-10-04T23:00:00'), NOW, 'en')).toBe('Sun')
    expect(formatListTime(at('2026-09-29T08:05:00'), NOW, 'fr')).toBe('mar.')
    expect(formatListTime(at('2026-09-28T08:05:00'), NOW, 'en')).toBe('Sep 28')
    expect(formatListTime(at('2026-07-28T08:05:00'), NOW, 'en')).toBe('Jul 28')
    expect(formatListTime(at('2025-07-28T08:05:00'), NOW, 'en')).toContain('25')
  })
})

describe('isSameDay', () => {
  it('compares calendar days, not 24 hours', () => {
    expect(
      isSameDay(at('2026-10-05T00:10:00'), at('2026-10-05T23:50:00'))
    ).toBe(true)
    expect(
      isSameDay(at('2026-10-04T23:50:00'), at('2026-10-05T00:10:00'))
    ).toBe(false)
  })
})
