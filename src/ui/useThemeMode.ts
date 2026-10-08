import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useColorScheme } from '@linagora/twake-mui'

import { type SharedSettings } from '@/domain/twakeServices'

import { useChatApp } from './chatAppContext'

export type ThemeMode = 'light' | 'dark' | 'system'

/** Where MUI keeps the choice of the user on this device. */
const MODE_STORAGE_KEY = 'mui-mode'

/**
 * Until the user chooses, the system decides (twake-mui starts in light).
 * Runs before the first render, so that MUI reads it at once.
 */
export function followSystemByDefault(): void {
  try {
    if (localStorage.getItem(MODE_STORAGE_KEY) === null) {
      localStorage.setItem(MODE_STORAGE_KEY, 'system')
    }
  } catch {
    // Storage blocked: twake-mui keeps its light theme
  }
}
/** The choice of this device, set aside while the shared theme wins. */
const LOCAL_MODE_STORAGE_KEY = 'twake-chat.local-theme'

function toThemeMode(value: string | null): ThemeMode {
  return value === 'light' || value === 'dark' ? value : 'system'
}

const NO_SHARED_SETTINGS: SharedSettings = { theme: null, language: null }

const SHARED_SETTINGS_REFRESH_MS = 60_000

/**
 * The common settings of the user (D38, D67), the same for every Twake app;
 * undefined while ToM has not told. Nothing pushes their changes to the
 * browser, so ToM is asked again (D68).
 */
export function useSharedSettings(): SharedSettings | undefined {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: ['sharedSettings', accountKey],
    queryFn: () =>
      app.fetchSharedSettings?.() ?? Promise.resolve(NO_SHARED_SETTINGS),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: SHARED_SETTINGS_REFRESH_MS
  })
  return data
}

/**
 * The theme of the common settings (D38); null when the user chose none
 * there, undefined while ToM has not told.
 */
export function useSharedTheme(): ThemeMode | null | undefined {
  const theme = useSharedSettings()?.theme
  // `auto` of the common settings is the theme of the system
  return theme === 'auto' ? 'system' : theme
}

/**
 * Puts the theme of the common settings over the one of this device, once
 * signed in. MUI keeps it, so the next start shows it at once. The choice of
 * the device is set aside, and comes back once the shared theme is removed.
 */
export function SharedTheme(): null {
  const shared = useSharedTheme()
  const { setMode } = useColorScheme()
  useEffect(() => {
    // ToM has not answered: the theme in place stays
    if (shared === undefined) return
    try {
      const local = localStorage.getItem(LOCAL_MODE_STORAGE_KEY)
      if (shared && local === null) {
        localStorage.setItem(
          LOCAL_MODE_STORAGE_KEY,
          toThemeMode(localStorage.getItem(MODE_STORAGE_KEY))
        )
      }
      if (!shared && local !== null) {
        localStorage.removeItem(LOCAL_MODE_STORAGE_KEY)
        setMode(toThemeMode(local))
      }
    } catch {
      // Storage blocked: nothing is kept, the shared theme still applies
    }
    if (shared) setMode(shared)
  }, [shared, setMode])
  return null
}

/**
 * The theme of the user: light, dark, or the one of the system. `shared`
 * when it comes from the common settings: then it is changed there only.
 */
export function useThemeMode(): {
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
  shared: boolean
} {
  const { mode, setMode } = useColorScheme()
  const sharedMode = useSharedTheme()

  return {
    mode: sharedMode ?? mode ?? 'system',
    setMode,
    shared: Boolean(sharedMode)
  }
}
