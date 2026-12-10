import { type ReactElement, type ReactNode } from 'react'

import { Box, type Theme } from '@linagora/twake-mui'

// Longhands: the shorthand is not read back by every browser-like engine
const ROUND = {
  borderTopLeftRadius: '20px',
  borderTopRightRadius: '20px',
  borderBottomLeftRadius: '20px',
  borderBottomRightRadius: '20px'
} as const

/**
 * The glass of a pill over the messages: the paper of the theme at 40 %, and
 * the messages under it blurred (8 px) so the text stays readable. A callback
 * value of `sx`, as it needs the theme to set the alpha.
 *
 * Used by: pillSurface, PinnedPill.
 */
export const glassSurface = {
  backgroundColor: (theme: Theme) =>
    theme.alpha(theme.vars.palette.background.paper, 0.4),
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)'
} as const

/**
 * The look of a pill over the messages: rounded, a thin border, a shadow and
 * the glass of `glassSurface` (D914; D913 had an opaque paper).
 *
 * Used by: ActionPill.
 */
export const pillSurface = () =>
  ({
    ...ROUND,
    border: 1,
    borderColor: 'divider',
    boxShadow: 1,
    ...glassSurface
  }) as const

/**
 * The actions of a header in one rounded group, a pill with a thin border and
 * a shadow from the theme, on translucent glass (D914).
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
