import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { STORAGE_KEYS } from '@/domain/extensions'

import {
  readDisplayPreferences,
  saveDisplayPreferences,
  type DisplayPreferences
} from './displayPreferences'
import { useSharedOverride } from './useSharedOverride'
import { useSharedSettings } from './useThemeMode'

const LOCAL_LANGUAGE_STORAGE_KEY = STORAGE_KEYS.localLanguage

export function useSharedLanguage(): SupportedLanguage | null | undefined {
  const settings = useSharedSettings()
  if (!settings) return undefined
  const base = settings.language?.slice(0, 2).toLowerCase()
  return SUPPORTED_LANGUAGES.find(lang => lang === base) ?? null
}

function toLanguage(value: string | null): DisplayPreferences['language'] {
  return SUPPORTED_LANGUAGES.find(lang => lang === value) ?? 'auto'
}

export function SharedLanguage(): null {
  const shared = useSharedLanguage()
  useSharedOverride({
    shared,
    stashKey: LOCAL_LANGUAGE_STORAGE_KEY,
    readCurrent: () => readDisplayPreferences().language,
    restore: local => {
      saveDisplayPreferences({ language: toLanguage(local) })
    },
    apply: language => {
      saveDisplayPreferences({ language })
    }
  })
  return null
}
