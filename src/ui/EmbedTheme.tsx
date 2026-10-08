import { useEffect, useSyncExternalStore } from 'react'

import { useColorScheme } from '@linagora/twake-mui'

import { getSpaceTheme, subscribeSpaceTheme } from '@/app/twakeSpace'

/**
 * Inside Twake Space, the theme of its page (D69): a change of the common
 * settings shows at once, without waiting for ToM to be asked again (D68).
 * Set only when it differs from the theme shown, so that a choice of the
 * system stays one. Renders nothing.
 */
export function EmbedTheme(): null {
  const theme = useSyncExternalStore(subscribeSpaceTheme, getSpaceTheme)
  const { mode, systemMode, setMode } = useColorScheme()
  const shown = mode === 'system' ? systemMode : mode

  useEffect(() => {
    if (theme === null || shown === undefined || theme === shown) return
    setMode(theme)
  }, [theme, shown, setMode])

  return null
}
