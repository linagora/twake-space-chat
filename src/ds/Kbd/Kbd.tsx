// Local design system: a key of the keyboard, drawn as a small key cap.
import { type ReactElement, type ReactNode } from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

/**
 * A key or a combination (« ⌘ + K ») as the app shows it everywhere: the
 * font of the text around it (not the monospace of the browser), a thin
 * border, the paper behind it and round corners. The colours are CSS
 * variables of the theme (`theme.vars`), so they follow the light or dark
 * scheme. A combination stays on one line unless its caller allows wrapping.
 *
 * Used by: Spotlight (the keys at its bottom), ShortcutsSettings,
 * ShortcutsDialog.
 */
export function Kbd({
  children,
  wrap = false
}: {
  children: ReactNode
  wrap?: boolean
}): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Box
      component="kbd"
      sx={{
        px: 0.75,
        borderRadius: '6px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: palette.background.paper,
        fontFamily: 'inherit',
        display: wrap ? 'inline-block' : undefined,
        whiteSpace: wrap ? 'normal' : 'nowrap',
        overflowWrap: wrap ? 'anywhere' : undefined
      }}
    >
      {children}
    </Box>
  )
}
