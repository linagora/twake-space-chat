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
 * The actions of a header in one rounded group, a pill with a thin border and
 * a shadow from the theme, its background the paper of the theme a little
 * translucent: it stays readable over messages that scroll under it.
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
      sx={theme => ({
        display: 'flex',
        alignItems: 'center',
        flexShrink: 0,
        gap: 0.25,
        px: 0.5,
        height: 40,
        ...ROUND,
        border: 1,
        borderColor: 'divider',
        boxShadow: 1,
        backgroundColor: theme.alpha(theme.vars.palette.background.paper, 0.85)
      })}
    >
      {children}
    </Box>
  )
}
