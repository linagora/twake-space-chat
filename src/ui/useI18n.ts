import { useMemo } from 'react'

import { useI18n as useTwakeI18n } from 'twake-i18n'

import { formatCount } from '@/ds/text'

/** `t('key', { name: 'x', smart_count: 2 })`: what the types of twake-i18n omit. */
export type Translate = (
  key: string,
  options?: Record<string, unknown>
) => string

/**
 * The translations of the app: `t` and the language shown.
 *
 * How it works: it wraps the `t` of twake-i18n (Polyglot) so that every
 * `smart_count` reads with the separators of the language, « 1,284 members »,
 * « 1 284 membres » (Dxxx). Polyglot needs the number itself to pick the
 * plural form (its rules compare with `===`), and writes it as digits: those
 * digits are then written again with the separators of the language.
 *
 * Used by: every screen of `ui/`.
 */
export function useI18n(): { t: Translate; lang: string } {
  const { t, lang } = useTwakeI18n()
  // The same function while the language stays: effects list `t` among
  // their dependencies, a new one each render would run them again
  const translate = useMemo<Translate>(
    () => (key, options) => {
      const text = t(key, options)
      const count = options?.smart_count
      if (typeof count !== 'number') return text
      const written = formatCount(count, lang)
      // ponytail: below 1000 the digits are the same, nothing is replaced;
      // above, another number of the same digits in that text would be
      // written again too (none in the locales)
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
