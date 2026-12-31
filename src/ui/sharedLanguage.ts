import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'

import { useLanguageOf } from './languageWithoutAccount'
import { useSharedSettings } from './useThemeMode'

export function useSharedLanguage(): SupportedLanguage | null | undefined {
  const settings = useSharedSettings()
  if (!settings) return undefined
  const base = settings.language?.slice(0, 2).toLowerCase()
  return SUPPORTED_LANGUAGES.find(lang => lang === base) ?? null
}

export function SharedLanguage(): null {
  useLanguageOf(useSharedLanguage())
  return null
}
