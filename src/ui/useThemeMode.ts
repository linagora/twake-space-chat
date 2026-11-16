import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useColorScheme } from '@linagora/twake-mui'

import { STORAGE_KEYS } from '@/domain/extensions'
import { type SharedSettings } from '@/domain/twakeServices'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useSharedOverride } from './useSharedOverride'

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
const LOCAL_MODE_STORAGE_KEY = STORAGE_KEYS.localTheme

function toThemeMode(value: string | null | undefined): ThemeMode {
  return value === 'light' || value === 'dark' ? value : 'system'
}

const NO_SHARED_SETTINGS: SharedSettings = { theme: null, language: null }

const SHARED_SETTINGS_REFRESH_MS = 5 * 60_000

/**
 * The common settings of the user (D38, D67), the same for every Twake app;
 * undefined while ToM has not told. Nothing pushes their changes to the
 * browser, so ToM is asked again (D68).
 */
export function useSharedSettings(): SharedSettings | undefined {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: chatKeys.sharedSettings(accountKey),
    queryFn: () =>
      app.settings.fetchSharedSettings?.() ??
      Promise.resolve(NO_SHARED_SETTINGS),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
    refetchInterval: SHARED_SETTINGS_REFRESH_MS,
    // Not while the tab is hidden: it asks again on focus
    refetchIntervalInBackground: false
  })
  return data
}

/**
 * The theme of the common settings (D38); null when the user chose none
 * there, undefined while ToM has not told.
 */
function useSharedTheme(): ThemeMode | null | undefined {
  const theme = useSharedSettings()?.theme
  // `auto` of the common settings is the theme of the system
  return theme === 'auto' ? 'system' : theme
}

/**
 * Gives the bar of the browser the colour of `mode` (D634): every
 * `theme-color` meta of public/index.html takes the colour of that scheme,
 * or, for the theme of the system, its own back (each meta names its scheme
 * in `media`). The colours of the page are kept in `data-scheme-colour`.
 */
export function paintBrowserBar(mode: ThemeMode): void {
  const metas = [
    ...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  ]
  for (const meta of metas) meta.dataset.schemeColour ??= meta.content
  const chosen = document.querySelector<HTMLMetaElement>(
    `meta[name="theme-color"][media*="prefers-color-scheme: ${mode}"]`
  )?.dataset.schemeColour
  for (const meta of metas)
    meta.content = chosen ?? meta.dataset.schemeColour ?? meta.content
}

/**
 * Puts the theme of the common settings over the one of this device, once
 * signed in. MUI keeps it, so the next start shows it at once. The choice of
 * the device is set aside, and comes back once the shared theme is removed.
 * The bar of the browser follows the theme in use (an Effect: the metas are
 * outside React).
 */
export function SharedTheme(): null {
  const shared = useSharedTheme()
  const { mode, setMode } = useColorScheme()
  useEffect(() => {
    paintBrowserBar(toThemeMode(mode))
  }, [mode])
  useSharedOverride({
    shared,
    stashKey: LOCAL_MODE_STORAGE_KEY,
    readCurrent: () => toThemeMode(localStorage.getItem(MODE_STORAGE_KEY)),
    restore: local => {
      setMode(toThemeMode(local))
    },
    apply: setMode
  })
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
