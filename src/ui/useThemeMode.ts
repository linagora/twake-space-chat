import { useEffect } from 'react'

import { useColorScheme } from '@linagora/twake-mui'

export type ThemeMode = 'light' | 'dark' | 'system'

/** Where MUI keeps the choice of the user on this device. */
const MODE_STORAGE_KEY = 'mui-mode'

/**
 * The theme of the user: light, dark, or the one of the system. Until the
 * user chooses, the system decides (twake-mui starts in light).
 */
export function useThemeMode(): {
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
} {
  const { mode, setMode } = useColorScheme()

  useEffect(() => {
    let hasChoice = false
    try {
      hasChoice = localStorage.getItem(MODE_STORAGE_KEY) !== null
    } catch {
      // Storage blocked: follow the system each time
    }
    if (!hasChoice) setMode('system')
  }, [setMode])

  return { mode: mode ?? 'system', setMode }
}
