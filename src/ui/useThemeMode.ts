import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useColorScheme } from '@linagora/twake-mui'

import { STORAGE_KEYS } from '@/domain/extensions'
import { type SharedSettings } from '@/domain/twakeServices'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useSharedOverride } from './useSharedOverride'

export type ThemeMode = 'light' | 'dark' | 'system'

const MODE_STORAGE_KEY = 'mui-mode'

export function followSystemByDefault(): void {
  try {
    if (localStorage.getItem(MODE_STORAGE_KEY) === null) {
      localStorage.setItem(MODE_STORAGE_KEY, 'system')
    }
  } catch {
    // Storage blocked: twake-mui keeps its light theme
  }
}
const LOCAL_MODE_STORAGE_KEY = STORAGE_KEYS.localTheme

function toThemeMode(value: string | null | undefined): ThemeMode {
  return value === 'light' || value === 'dark' ? value : 'system'
}

const NO_SHARED_SETTINGS: SharedSettings = { theme: null, language: null }

const SHARED_SETTINGS_REFRESH_MS = 5 * 60_000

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
    refetchIntervalInBackground: false
  })
  return data
}

function useSharedTheme(): ThemeMode | null | undefined {
  const theme = useSharedSettings()?.theme
  return theme === 'auto' ? 'system' : theme
}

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
