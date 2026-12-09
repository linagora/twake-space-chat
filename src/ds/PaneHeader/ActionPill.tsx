import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

// Longhands: the shorthand is not read back by every browser-like engine
const ROUND = {
  borderTopLeftRadius: '20px',
  borderTopRightRadius: '20px',
  borderBottomLeftRadius: '20px',
  borderBottomRightRadius: '20px'
} as const

/**
 * The look of a pill over the messages: rounded, a thin border, a shadow, the
 * opaque
 * paper of the theme so what scrolls under it never shows through.
 *
 * Used by: ActionPill, PaneHeader (its title zone when the header floats).
 */
export const pillSurface = () =>
  ({
    ...ROUND,
    border: 1,
    borderColor: 'divider',
    boxShadow: 1,
    backgroundColor: 'background.paper'
  }) as const

/**
 * The actions of a header in one rounded group, a pill with a thin border and
 * a shadow from the theme, its background the opaque paper of the theme:
 * messages that scroll under it never show through.
 *
 * Used by: ChatPaneHeader (the header of a room).
 */
export function ActionPill({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="header-actions"
      sx={{
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        gap: 0.25,
        px: 0.5,
        height: 40,
        ...pillSurface()
      }}
    >
      {children}
    </Box>
  )
}
