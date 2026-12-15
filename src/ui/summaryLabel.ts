import { type SummaryPeriod } from '@/domain/summaryPeriod'

import { type Translate } from './useI18n'

/** A 'YYYY-MM-DD' date as a local Date. */
function localDate(date: string): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/**
 * The chip of the assistant for a period: « Summarise today », « Summarise
 * the last 7 days », « Summarise 1 – 15 Dec » (the range as the language of
 * the user writes it).
 */
export function summaryLabel(
  period: SummaryPeriod,
  t: Translate,
  lang: string
): string {
  if (period.kind === 'today') return t('summary.chipToday')
  if (period.kind === 'days')
    return t('summary.chipDays', { days: period.days })
  const range = new Intl.DateTimeFormat(lang, {
    day: 'numeric',
    month: 'short'
  }).formatRange(localDate(period.from), localDate(period.to))
  return t('summary.chipRange', { range })
}
