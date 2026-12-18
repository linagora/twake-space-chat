import { type Translate } from './useI18n'

export function describeError(
  t: Translate,
  code: string | null | undefined
): string {
  return t(`errors.${code ?? 'unknown'}`, { _: t('errors.unknown') })
}
