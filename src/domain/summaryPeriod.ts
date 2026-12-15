/** A period the user asks Twake Assistant to summarise (extends D933). */
export type SummaryPeriod =
  | { kind: 'today' }
  | { kind: 'days'; days: 7 | 30 }
  /** `from` and `to`: 'YYYY-MM-DD' in the time zone of the user, both included. */
  | { kind: 'range'; from: string; to: string }

/** A period as two instants, in ms since the epoch. */
export interface SummaryBounds {
  fromTs: number
  toTs: number
}

const DAY = 24 * 60 * 60 * 1000

/** Local midnight of a 'YYYY-MM-DD' date, `end` for its last millisecond. */
function localDay(date: string, end: boolean): number {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  return end
    ? new Date(year, month - 1, day, 23, 59, 59, 999).getTime()
    : new Date(year, month - 1, day).getTime()
}

/** The instants a period covers, as seen from `now` (local time zone). */
export function summaryBounds(
  period: SummaryPeriod,
  now: number
): SummaryBounds {
  switch (period.kind) {
    case 'today': {
      const start = new Date(now)
      start.setHours(0, 0, 0, 0)
      return { fromTs: start.getTime(), toTs: now }
    }
    case 'days':
      return { fromTs: now - period.days * DAY, toTs: now }
    case 'range':
      return {
        fromTs: localDay(period.from, false),
        toTs: localDay(period.to, true)
      }
  }
}

/** What analytics counts of a pick: the kind, never a date. */
export type SummaryPick = 'unread' | 'today' | 'days7' | 'days30' | 'range'

export function summaryPickOf(period: SummaryPeriod | 'unread'): SummaryPick {
  if (period === 'unread') return 'unread'
  if (period.kind === 'days') return period.days === 7 ? 'days7' : 'days30'
  return period.kind
}
