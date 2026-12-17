import { useMemo } from 'react'

import { useI18n as useTwakeI18n } from 'twake-i18n'

import { formatCount } from '@/ds/text'

export type Translate = (
  key: string,
  options?: Record<string, unknown>
) => string

export function useI18n(): { t: Translate; lang: string } {
  const { t, lang } = useTwakeI18n()
  const translate = useMemo<Translate>(
    () => (key, options) => {
      const text = t(key, options)
      const count = options?.smart_count
      if (typeof count !== 'number') return text
      const written = formatCount(count, lang)
      return written === String(count)
        ? text
        : text.replace(
            new RegExp(`(?<!\\d)${String(count)}(?!\\d)`, 'g'),
            written
          )
    },
    [t, lang]
  )
  return { t: translate, lang }
}
