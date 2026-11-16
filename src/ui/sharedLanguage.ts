import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { STORAGE_KEYS } from '@/domain/extensions'

import {
  readDisplayPreferences,
  saveDisplayPreferences,
  type DisplayPreferences
} from './displayPreferences'
import { useSharedOverride } from './useSharedOverride'
import { useSharedSettings } from './useThemeMode'

/** The choice of this device, set aside while the shared language wins. */
const LOCAL_LANGUAGE_STORAGE_KEY = STORAGE_KEYS.localLanguage

/**
 * The language of the common settings (D67) when Chat has it (`fr-FR` is
 * French); null when the user chose none there or one Chat lacks,
 * undefined while ToM has not told.
 */
export function useSharedLanguage(): SupportedLanguage | null | undefined {
  const settings = useSharedSettings()
  if (!settings) return undefined
  const base = settings.language?.slice(0, 2).toLowerCase()
  return SUPPORTED_LANGUAGES.find(lang => lang === base) ?? null
}

function toLanguage(value: string | null): DisplayPreferences['language'] {
  return SUPPORTED_LANGUAGES.find(lang => lang === value) ?? 'auto'
}

/**
 * Puts the language of the common settings over the one of this device, as
 * `SharedTheme` does for the theme: kept on the device, so the next start
 * shows it at once; the choice of the device comes back once it is removed.
 */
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
