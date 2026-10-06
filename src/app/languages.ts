export const SUPPORTED_LANGUAGES = [
  'en',
  'fr',
  'de',
  'es',
  'it',
  'ru',
  'vi'
] as const
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]

/** The language of the browser when it is supported, English otherwise. */
export function findPreferredLanguage(
  tag: string | undefined
): SupportedLanguage {
  const base = tag?.slice(0, 2).toLowerCase()
  return SUPPORTED_LANGUAGES.find(lang => lang === base) ?? 'en'
}
