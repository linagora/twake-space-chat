import { formatAge, formatTime } from './format'

describe('formatTime', () => {
  it('gives hours and minutes in UTC, as the tests run', () => {
    expect(formatTime(Date.UTC(2026, 9, 5, 14, 32), 'en')).toMatch(/2:32/)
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
