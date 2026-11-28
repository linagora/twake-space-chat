import enLocale from '@/locales/en.json'

import {
  describeTyping,
  formatAge,
  formatCallDuration,
  formatFileSize,
  formatDay,
  formatListTime,
  formatShortDate,
  formatTime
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

describe('formatFileSize', () => {
  it('gives bytes, kB, MB and GB, one decimal at most', () => {
    expect(formatFileSize(800, 'en')).toBe('800 bytes')
    expect(formatFileSize(3000, 'en')).toBe('3 kB')
    expect(formatFileSize(1_500_000, 'en')).toBe('1.5 MB')
    expect(formatFileSize(2e9, 'en')).toBe('2 GB')
  })
})

describe('formatShortDate', () => {
  it('gives dd/mm/yy', () => {
    expect(formatShortDate(Date.UTC(2026, 9, 8, 12, 0))).toBe('08/10/26')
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

  // #1185: a scheduled message goes on a day to come
  it('says tomorrow in words, by the calendar day and not by 24 hours', () => {
    expect(formatDay(at('2026-10-06T15:00:00'), NOW, 'en')).toBe('Tomorrow')
    expect(formatDay(at('2026-10-06T00:30:00'), NOW, 'en')).toBe('Tomorrow')
    expect(formatDay(at('2026-10-06T23:59:00'), NOW, 'fr')).toBe('Demain')
    expect(formatDay(at('2026-10-05T23:30:00'), NOW, 'en')).toBe('Today')
  })

  it('gives the date from the day after tomorrow on', () => {
    expect(formatDay(at('2026-10-07T00:30:00'), NOW, 'en')).toBe(
      'Wednesday, October 7'
    )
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
    expect(formatListTime(at('2026-10-05T15:05:00'), NOW, 'en', '24h')).toBe(
      '15:05'
    )
    expect(formatListTime(at('2026-10-04T23:00:00'), NOW, 'en')).toBe('Sun')
    expect(formatListTime(at('2026-09-29T08:05:00'), NOW, 'fr')).toBe('mar.')
    expect(formatListTime(at('2026-09-28T08:05:00'), NOW, 'en')).toBe('Sep 28')
    expect(formatListTime(at('2026-07-28T08:05:00'), NOW, 'en')).toBe('Jul 28')
    expect(formatListTime(at('2025-07-28T08:05:00'), NOW, 'en')).toContain('25')
  })
})

// Review of #1359: the formatters are kept for the page; a move of the
// system to another time zone (a trip, a change of the clock settings) must
// still show the times in the new zone, without a reload
describe('after the time zone of the system changes', () => {
  const sentAt = Date.UTC(2026, 9, 5, 14, 32)
  const zone = process.env.TZ
  afterEach(() => {
    process.env.TZ = zone
  })

  it('the time of a row of the room list is in the new zone', () => {
    expect(formatListTime(sentAt, sentAt, 'en', '24h')).toBe('14:32')
    process.env.TZ = 'Asia/Tokyo'
    expect(formatListTime(sentAt, sentAt, 'en', '24h')).toBe('23:32')
  })

  it('the time of a message is in the new zone', () => {
    expect(formatTime(sentAt, 'en', '24h')).toBe('14:32')
    process.env.TZ = 'Asia/Tokyo'
    expect(formatTime(sentAt, 'en', '24h')).toBe('23:32')
  })
})

describe('formatCallDuration', () => {
  // « 16 min 48 sec » under a call line (Clément, 2026-11-13): short units
  // of the language, the zero parts left out
  const plain = (text: string): string => text.replace(/\s/g, ' ')

  it('gives minutes and seconds, seconds alone under a minute', () => {
    expect(formatCallDuration(1_008_000, 'en')).toBe('16 min 48 sec')
    expect(formatCallDuration(56_000, 'en')).toBe('56 sec')
  })

  it('adds the hours, and drops a zero part', () => {
    expect(formatCallDuration(3_723_000, 'en')).toBe('1 hr 2 min 3 sec')
    expect(formatCallDuration(60_000, 'en')).toBe('1 min')
  })

  it('is « 0 sec » for a call of no length', () => {
    expect(formatCallDuration(0, 'en')).toBe('0 sec')
  })

  it('speaks the language of the interface', () => {
    expect(plain(formatCallDuration(1_008_000, 'fr'))).toBe('16 min 48 s')
  })
})

describe('describeTyping', () => {
  const en: Record<string, unknown> = enLocale.chat
  const t = (key: string, options: Record<string, unknown> = {}): string => {
    const text = en[key.replace('chat.', '')]
    return (typeof text === 'string' ? text : key).replace(
      /%\{(\w+)\}/g,
      (_, k: string) => String(options[k])
    )
  }

  it('says nothing when nobody types, in a group or a direct chat', () => {
    expect(describeTyping([], t)).toBeNull()
    expect(describeTyping([], t, true)).toBeNull()
  })

  it('shows only « is typing… » in a direct chat, without the name', () => {
    expect(describeTyping(['Pierre Martin'], t, true)).toBe('is typing…')
  })

  it('shows the same in a direct chat when two names are reported', () => {
    expect(describeTyping(['Pierre Martin', 'Anna'], t, true)).toBe(
      'is typing…'
    )
  })

  it('names the full display name of one person in a group', () => {
    expect(describeTyping(['Pierre Martin'], t)).toBe(
      'Pierre Martin is typing…'
    )
  })

  it('names two people in a group', () => {
    expect(describeTyping(['A', 'B'], t)).toBe('A and B are typing…')
  })

  it('says several people from three names in a group', () => {
    expect(describeTyping(['A', 'B', 'C'], t)).toBe(
      'Several people are typing…'
    )
  })
})
