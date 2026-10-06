import { useI18n as useTwakeI18n } from 'twake-i18n'

/** `t('key', { name: 'x', smart_count: 2 })`: what the types of twake-i18n omit. */
export type Translate = (
  key: string,
  options?: Record<string, unknown>
) => string

export function useI18n(): { t: Translate; lang: string } {
  const { t, lang } = useTwakeI18n()
  return { t: t, lang }
}
