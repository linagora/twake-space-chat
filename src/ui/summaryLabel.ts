import { localTime, type SummaryPeriod } from '@/domain/summaryPeriod'

import { type Translate } from './useI18n'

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
  }).formatRange(localTime(period.from), localTime(period.to))
  return t('summary.chipRange', { range })
}
