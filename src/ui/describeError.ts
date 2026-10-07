import { type Translate } from './useI18n'

/**
 * What an error code means, in a sentence for the user: never the code
 * itself (`request_failed`); a general one for a code without its own.
 */
export function describeError(
  t: Translate,
  code: string | null | undefined
): string {
  return t(`errors.${code ?? 'unknown'}`, { _: t('errors.unknown') })
}
